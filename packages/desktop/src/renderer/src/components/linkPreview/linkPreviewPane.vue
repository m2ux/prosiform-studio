<template>
  <section
    ref="paneElement"
    class="link-preview"
    role="dialog"
    :aria-label="t('linkPreview.label', { target: pane.href })"
    :style="position"
    @mouseenter="enterPane(index)"
    @mouseleave="leavePane(index)"
  >
    <header class="link-preview-header">
      <span
        v-if="pane.title"
        class="link-preview-title"
      >{{ pane.title }}</span>
      <span class="link-preview-target">{{ pane.href }}</span>
      <button
        v-if="pane.status === 'web' || pane.webUrl"
        type="button"
        class="link-preview-open"
        @click="followLink(pane.href)"
      >
        {{ t('linkPreview.open') }}
      </button>
      <span
        v-if="note"
        class="link-preview-note"
      >{{ note }}</span>
    </header>
    <div
      ref="scroller"
      class="link-preview-body"
      @contextmenu.capture="onLinkContextMenu"
    >
      <div
        v-show="pane.status === 'markdown'"
        ref="host"
      />
      <link-preview-code
        v-if="pane.status === 'text'"
        class="link-preview-text"
        :pathname="pane.pathname ?? ''"
        :json-value="!!pane.anchor"
        :content="pane.content"
        @value-hover="hoverDestination"
        @value-leave="leaveLink"
      />
      <link-preview-folder
        v-if="pane.status === 'folder' || pane.status === 'github-folder'"
        :entries="pane.entries"
        @entry-hover="hoverFolderEntry"
        @entry-leave="leaveLink"
        @entry-click="followLink"
      />
      <div
        v-if="pane.status === 'web'"
        ref="webHost"
        class="link-preview-web"
        @mouseover="hoverWebLink"
        @mouseout="leaveWebLink"
        @click="followWebLink"
      />
      <div
        v-if="pane.truncated"
        class="link-preview-overflow"
      >
        …
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { Muya, type ILinkHover, type ITocItem } from '@muyajs/core'
import { useEditorStore } from '@/store/editor'
import { showBundleMenu } from '@/services/bundlePreview'
import {
  closeLinkPreviews,
  enterPane,
  hoverLink,
  leaveLink,
  leavePane,
  type LinkPreviewPane
} from '@/services/linkPreview'
import { getTocHeadingScrollTop, resolveTocHeadingElement } from '@/util/tocNavigation'
import { usePreviewRenderOptions } from '../editorWithTabs/previewOptions'
import { resolveWebPreviewLink, type LinkPreviewDestination } from '@shared/types/linkPreview'
import LinkPreviewCode from './linkPreviewCode'
import LinkPreviewFolder from './linkPreviewFolder.vue'

const props = defineProps<{ pane: LinkPreviewPane; index: number; documentArea: HTMLElement | null }>()

// Pixels kept clear around the preview and between it and its link.
const MARGIN = 16
const GAP = 6

const { t } = useI18n()
const editorStore = useEditorStore()
const renderOptions = usePreviewRenderOptions()
const paneElement = ref<HTMLElement | null>(null)
const scroller = ref<HTMLDivElement | null>(null)
const host = ref<HTMLDivElement | null>(null)
const webHost = ref<HTMLDivElement | null>(null)
const preview = shallowRef<Muya | null>(null)
const sectionMissing = ref(false)
const onLinkContextMenu = (event: MouseEvent): void => {
  if (props.pane.status !== 'markdown') return
  showBundleMenu(event, props.pane.pathname ?? undefined)
}

watchEffect(() => {
  const content = props.pane.webContent
  if (webHost.value && content) webHost.value.replaceChildren(content.cloneNode(true))
}, { flush: 'post' })

const note = computed(() => {
  if (props.pane.status === 'missing') return props.pane.anchor ? t('linkPreview.unresolved') : t('linkPreview.fileNotFound')
  return props.pane.status === 'markdown' && sectionMissing.value ? t('linkPreview.sectionNotFound') : ''
})

const layout = shallowRef({ left: 0, right: window.innerWidth, height: window.innerHeight, width: 0 })
const anchor = shallowRef(props.pane.anchorRect)

watch([paneElement, () => props.documentArea, () => props.pane.id], ([pane, area], _, onCleanup) => {
  if (!pane) return
  const clip = area?.parentElement
  const { link, anchorRect } = props.pane
  const measure = () => {
    const documentBounds = area?.getBoundingClientRect()
    const clipBounds = clip?.getBoundingClientRect()
    // The editor's minimum width can extend past its visible area.
    layout.value = {
      left: Math.max(0, documentBounds?.left ?? 0, clipBounds?.left ?? 0),
      right: Math.min(window.innerWidth, documentBounds?.right ?? Infinity, clipBounds?.right ?? Infinity),
      height: window.innerHeight,
      width: pane.getBoundingClientRect().width
    }
    if (link.isConnected) {
      const { x, y } = props.pane.pageOffset
      const { left, right, top, bottom } = link.getBoundingClientRect()
      anchor.value = { left: left - x, right: right - x, top: top - y, bottom: bottom - y }
    } else {
      anchor.value = anchorRect
    }
  }
  const observer = new ResizeObserver(measure)
  for (const element of [pane, area, clip, link.closest('.link-preview')]) {
    if (element) observer.observe(element)
  }
  window.addEventListener('resize', measure)
  measure()
  onCleanup(() => {
    observer.disconnect()
    window.removeEventListener('resize', measure)
  })
}, { flush: 'post' })

// Keep the pane reachable from its link when the content fits in a narrow box.
const position = computed(() => {
  const anchorRect = anchor.value
  const bounds = layout.value
  const maxWidth = Math.max(0, bounds.right - bounds.left - 2 * MARGIN)
  const width = Math.min(bounds.width || maxWidth, maxWidth)
  const center = (anchorRect.left + anchorRect.right) / 2
  const left = Math.min(Math.max(center - width / 2, bounds.left + MARGIN), bounds.right - width - MARGIN)
  const above = anchorRect.top - GAP - MARGIN
  const below = bounds.height - anchorRect.bottom - GAP - MARGIN
  return {
    left: `${left}px`,
    '--link-preview-max-width': `${maxWidth}px`,
    ...(below >= above
      ? { top: `${anchorRect.bottom + GAP}px`, maxHeight: `${below}px` }
      : { bottom: `${bounds.height - anchorRect.top + GAP}px`, maxHeight: `${above}px` })
  }
})

const decode = (anchor: string): string => {
  try {
    return decodeURIComponent(anchor)
  } catch {
    // Not valid percent-encoding (e.g. `#100%`): match it as written.
    return anchor
  }
}

// A heading's section runs to the next heading at the same or a higher level; the pane's header
// already names it, so the heading itself is left out. A fragment that names no heading shows the
// whole file, at the element it names when there is one.
const showSection = (anchor = props.pane.anchor, limitToSection = true): void => {
  const muya = preview.value
  const container = host.value?.querySelector('.mu-container')
  if (!muya || !container || !scroller.value) return
  const blocks = [...container.children]
  for (const block of blocks) block.classList.remove('link-preview-outside')
  sectionMissing.value = false
  scroller.value.scrollTop = 0
  const slug = decode(anchor)
  if (!slug) return
  const toc = muya.getTOC() as ITocItem[]
  const item = toc.find((entry) => entry.githubSlug === slug)
  const heading = item ? resolveTocHeadingElement(container, toc, item.slug) : null
  if (heading) {
    if (!limitToSection) {
      scroller.value.scrollTop = getTocHeadingScrollTop(scroller.value, heading)
      return
    }
    const level = Number(heading.tagName[1])
    const start = blocks.indexOf(heading)
    const end = blocks.findIndex(
      (block, i) => i > start && /^H[1-6]$/.test(block.tagName) && Number(block.tagName[1]) <= level
    )
    blocks.forEach((block, i) => {
      if (i <= start || (end >= 0 && i >= end)) block.classList.add('link-preview-outside')
    })
    return
  }
  sectionMissing.value = true
  const target = container.querySelector(`[id="${CSS.escape(slug)}"]`)
  if (target) scroller.value.scrollTop = getTocHeadingScrollTop(scroller.value, target)
}

const followLink = (href: string): void => {
  const { pathname, webUrl, repositoryRoot, status } = props.pane
  if (webUrl) {
    if (status === 'markdown' && href.startsWith('#')) {
      showSection(href.slice(1), false)
      return
    }
    const target = resolveWebPreviewLink(href, webUrl, repositoryRoot)
    if (target) {
      closeLinkPreviews()
      void window.electron.shell.openExternal(target.href)
    }
    return
  }
  // A fragment link inside a preview points into the previewed file, not the edited one.
  const sameDocument = !pathname || pathname === editorStore.currentFile?.pathname
  const target = href.startsWith('#') && !sameDocument ? `${encodeURI(window.path.basename(pathname!))}${href}` : href
  closeLinkPreviews()
  editorStore.FORMAT_LINK_CLICK({
    data: { href: target },
    writer: { pathname, markdown: props.pane.content },
    dirname: pathname ? window.path.dirname(pathname) : ''
  })
}

const previewSource = () => ({
  level: props.index,
  pathname: props.pane.pathname,
  webUrl: props.pane.webUrl,
  repositoryRoot: props.pane.repositoryRoot,
  markdown: () => props.pane.content
})

const webAnchor = (event: MouseEvent): HTMLAnchorElement | undefined => {
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
  if (anchor instanceof HTMLAnchorElement && webHost.value?.contains(anchor)) return anchor
}
const hoverWebLink = (event: MouseEvent): void => {
  const element = webAnchor(event)
  if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) return
  hoverLink(previewSource(), { element, href: element.href, title: element.title })
}
const leaveWebLink = (event: MouseEvent): void => {
  const element = webAnchor(event)
  if (element && (!(event.relatedTarget instanceof Node) || !element.contains(event.relatedTarget))) leaveLink(element)
}
const followWebLink = (event: MouseEvent): void => {
  const element = webAnchor(event)
  if (!element) return
  event.preventDefault()
  followLink(element.href)
}

const hoverDestination = (href: string, element: Element, kind: LinkPreviewDestination): void => {
  hoverLink(previewSource(), { href, title: '', element }, kind)
}

const hoverFolderEntry = (name: string, element: Element): void => {
  const folder = props.pane.pathname
  if (folder) hoverDestination(window.path.join(folder, name), element, 'path')
  const href = props.pane.entries.find(entry => entry.name === name)?.href
  if (href) hoverDestination(href, element, 'link')
}

const createPreview = (): void => {
  preview.value?.destroy()
  preview.value = null
  if (!host.value || props.pane.status !== 'markdown') return
  host.value.replaceChildren()
  const element = document.createElement('div')
  host.value.appendChild(element)
  // Keep the engine outside Vue proxies, as the editor does.
  const muya = markRaw(new Muya(element, {
    ...renderOptions.value,
    ...(props.pane.webUrl ? { renderEmbeddedContent: false, disableHtml: true } : {}),
    markdown: props.pane.content
  }))
  muya.init({ focus: false })
  muya.on('format-click', ({ formatType, data }: { formatType: string; data: { href?: string | null } }) => {
    if (formatType === 'link' && data?.href) followLink(data.href)
  })
  muya.on('link-hover', (link: ILinkHover) => {
    hoverLink(previewSource(), link)
  })
  muya.on('link-hover-end', (link: ILinkHover) => leaveLink(link.element))
  preview.value = muya
  void nextTick(showSection)
}

// One rendered preview serves every pane shown at this depth.
watch(() => [props.pane.id, props.pane.status, props.pane.webUrl] as const, ([, status, webUrl], [, oldStatus, oldWebUrl]) => {
  scroller.value?.scrollTo(0, 0)
  if (status !== 'markdown' || !preview.value || oldStatus !== status || !!webUrl !== !!oldWebUrl) {
    createPreview()
    return
  }
  preview.value.setContent(props.pane.content)
  void nextTick(showSection)
}, { flush: 'post' })
watch(renderOptions, createPreview, { deep: true })

onMounted(createPreview)
onBeforeUnmount(() => preview.value?.destroy())
</script>

<style scoped>
.link-preview {
  position: fixed;
  z-index: 10003;
  display: flex;
  flex-direction: column;
  width: max-content;
  max-width: var(--link-preview-max-width);
  box-sizing: border-box;
  overflow: hidden;
  color: var(--editorColor);
  background: var(--editorBgColor);
  /* The shadow alone sets the pane apart from a page of the same colour. */
  border-radius: 8px;
  box-shadow: 0 8px 24px -12px rgba(0, 0, 0, 0.35);
}
.link-preview-header {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  align-items: baseline;
  padding: 6px 12px;
  font-size: 12px;
  background: color-mix(in srgb, var(--themeColor) 4%, var(--editorBgColor));
  border-bottom: 1px solid color-mix(in srgb, var(--themeColor) 14%, var(--editorColor10));
}
.link-preview-title {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.link-preview-target {
  color: var(--editorColor50);
  overflow-wrap: anywhere;
}
.link-preview-note {
  color: var(--themeColor);
}
.link-preview-open {
  margin-left: auto;
  color: var(--themeColor);
}
.link-preview-body {
  --link-preview-markdown-start: 74px;
  --link-preview-markdown-end: 50px;
  flex: 0 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior-x: none;
  background: inherit;
}
.link-preview-body::-webkit-scrollbar,
.link-preview-body::-webkit-scrollbar-corner {
  background: var(--editorBgColor);
}
.link-preview-text {
  box-sizing: border-box;
  width: max-content;
  min-width: 100%;
  margin: 0;
  padding: 8px 12px;
  background: inherit;
  font-family: v-bind('renderOptions.codeFontFamily');
  font-size: v-bind('renderOptions.codeFontSize + "px"');
}
.link-preview-web {
  padding: 8px 12px;
  overflow-wrap: anywhere;
}
.link-preview-web :deep(pre) {
  white-space: pre-wrap;
}
.link-preview-web :deep(img) {
  display: block;
  max-width: 100%;
}
.link-preview-overflow {
  padding: 0 12px 8px;
  color: var(--editorColor50);
}
.link-preview-body :deep(.mu-container) {
  /* Inline-size containment keeps the editor column from sizing to its contents. */
  container-type: normal;
  max-width: none;
  padding: 8px var(--link-preview-markdown-end) 8px var(--link-preview-markdown-start);
}
.link-preview-body :deep(.mu-math > .mu-math-render) {
  max-width: max(0px, calc(var(--link-preview-max-width) - var(--link-preview-markdown-start) - var(--link-preview-markdown-end)));
}
.link-preview-body :deep(.mu-code::-webkit-scrollbar) {
  background: transparent;
}
.link-preview-body :deep(.link-preview-outside) {
  display: none !important;
}
</style>
