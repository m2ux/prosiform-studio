<template>
  <div
    class="editor-with-tabs"
    :class="{ 'has-bundle-output': showBundleOutput }"
    :style="{ 'max-width': `calc(100vw - ${effectiveSideBarWidth}px)`, '--editor-min-width': `${MIN_EDITOR_WIDTH}px` }"
  >
    <tabs v-show="showTabBar && !isSplit" />
    <div class="container">
      <document-outline />
      <div
        ref="documentArea"
        class="document-body"
        :class="paneArrangement !== 'single' && `is-${paneArrangement}`"
        :style="paneGridStyle"
        @dragover.capture="overPaneSlot"
        @dragleave="leavePaneGrid"
        @drop.capture="dropOnPaneSlot"
      >
        <div
          class="document-pane is-focused"
          :class="{ 'is-pane-drop-target': draggedPane && paneDropSlot === focusedPane }"
          :style="paneArea(focusedPane)"
          :data-pane="focusedPane"
        >
          <template v-if="isSplit">
            <tabs
              v-if="showTabBar"
              :pane="focusedPane"
            />
            <div
              v-else
              class="pane-title"
            >
              {{ currentFile?.filename }}
            </div>
          </template>
          <div
            class="pane-body"
            :class="{ 'is-split': sourceCode && splitPreview }"
          >
            <link-preview-code
              v-if="configFile"
              v-bind="configFile"
              class="config-source"
              source
            />
            <editor
              v-show="!configFile"
              :markdown="configFile ? '' : markdown"
              :cursor="cursor"
              :text-direction="textDirection"
              :platform="platform"
            />
            <source-code
              v-if="sourceCode"
              :markdown="markdown"
              :muya-index-cursor="muyaIndexCursor"
              :text-direction="textDirection"
            />
            <split-preview
              v-if="sourceCode && splitPreview"
              :text-direction="textDirection"
            />
          </div>
        </div>
        <template v-if="isSplit">
          <div
            v-for="{ pane, file, config } in otherPanes"
            :key="paneViewKeys[pane]"
            class="document-pane"
            :class="{ 'is-pane-drop-target': draggedPane && paneDropSlot === pane }"
            :style="paneArea(pane)"
            :data-pane="pane"
          >
            <tabs
              v-if="showTabBar"
              :pane="pane"
            />
            <div
              v-else
              class="pane-title"
            >
              {{ file?.filename }}
            </div>
            <link-preview-code
              v-if="config"
              v-bind="config"
              class="config-source pane-body"
              source
              @click="paneStore.FOCUS_PANE(pane)"
            />
            <pane-preview
              v-else
              class="pane-body"
              :pane="pane"
              :document-id="paneDocumentIds[pane] ?? null"
              :text-direction="textDirection"
            />
          </div>
          <div
            v-for="axis in paneDividers"
            :key="axis"
            class="pane-divider"
            :class="[`is-${axis}`, { 'is-dragging': dividerDrag?.axis === axis }]"
            role="separator"
            :aria-orientation="axis === 'column' ? 'vertical' : 'horizontal'"
            :aria-valuemin="MIN_PANE_SHARE"
            :aria-valuemax="100 - MIN_PANE_SHARE"
            :aria-valuenow="paneShares[axis]"
            tabindex="0"
            @pointerdown="startDividerDrag($event, axis)"
            @pointermove="moveDivider"
            @lostpointercapture="dividerDrag = undefined"
            @keydown="resizeDividerWithKeyboard($event, axis)"
          />
        </template>
      </div>
    </div>
    <tab-notifications />
    <link-preview :document-area="documentArea" />
  </div>
</template>

<script setup lang="ts">
import { useLayoutStore } from '@/store/layout'
import { MIN_EDITOR_WIDTH } from '@/util/editorLayout'
import { computed, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useEditorStore } from '@/store/editor'
import { PANE_DRAG_TYPE, usePaneStore } from '@/store/panes'
import { useProjectStore } from '@/store/project'
import DocumentOutline from './outline.vue'
import Tabs from './tabs.vue'
import Editor from './editor.vue'
import SourceCode from './sourceCode.vue'
import SplitPreview from './splitPreview.vue'
import PanePreview from './panePreview.vue'
import type { IFileState } from '@shared/types/files'
import { usePreviewRenderOptions } from './previewOptions'
import { hasConfigExtension } from '@shared/markdownExtensions'
import LinkPreviewCode from '../linkPreview/linkPreviewCode'
import LinkPreview from '../linkPreview/index.vue'
import TabNotifications from './notifications.vue'

defineProps<{
  markdown: string
  // Tab cursor payloads cross the store boundary as unknown.
  cursor: unknown
  muyaIndexCursor?: unknown
  sourceCode: boolean
  showTabBar: boolean
  textDirection: string
  platform: string
}>()

const { effectiveSideBarWidth, showBundleOutput, splitPreview, paneArrangement, paneDocumentIds, focusedPane } =
  storeToRefs(useLayoutStore())
const editorStore = useEditorStore()
const { currentFile } = storeToRefs(editorStore)
const renderOptions = usePreviewRenderOptions()
const configSource = (file?: IFileState | null) => file && hasConfigExtension(file.pathname)
  ? { key: file.id, pathname: file.pathname, content: file.markdown, selection: file.configKey }
  : null
const configFile = computed(() => configSource(currentFile.value))
const paneStore = usePaneStore()
const projectStore = useProjectStore()
const { isSplit, paneCount, paneViewKeys, draggedPane } = storeToRefs(paneStore)
const documentArea = ref<HTMLDivElement | null>(null)
const paneDropSlot = ref<number | null>(null)

type DividerAxis = 'column' | 'row'
const MIN_PANE_SHARE = 20
const paneShares = reactive({ column: 50, row: 50 })
const paneDividers = computed<DividerAxis[]>(() => paneArrangement.value === 'quarters' ? ['column', 'row'] : ['column'])
const dividerDrag = ref<{ axis: DividerAxis; pointerId: number; origin: number; share: number; span: number }>()
const paneTracks = (share: number): string =>
  `minmax(0, ${share}fr) var(--pane-divider-size) minmax(0, ${100 - share}fr)`
const paneGridStyle = computed(() => isSplit.value ? {
  '--pane-columns': paneTracks(paneShares.column),
  '--pane-rows': paneTracks(paneShares.row)
} : undefined)

const setPaneShare = (axis: DividerAxis, share: number): void => {
  paneShares[axis] = Math.max(MIN_PANE_SHARE, Math.min(100 - MIN_PANE_SHARE, Math.round(share)))
}

const startDividerDrag = (event: PointerEvent, axis: DividerAxis): void => {
  if (!event.isPrimary || event.button !== 0 || !documentArea.value) return
  const divider = event.currentTarget as HTMLElement
  const columns = axis === 'column'
  const span = columns
    ? documentArea.value.clientWidth - divider.offsetWidth
    : documentArea.value.clientHeight - divider.offsetHeight
  if (span <= 0) return
  event.preventDefault()
  divider.setPointerCapture(event.pointerId)
  dividerDrag.value = { axis, pointerId: event.pointerId, origin: columns ? event.clientX : event.clientY, share: paneShares[axis], span }
}

const moveDivider = (event: PointerEvent): void => {
  const drag = dividerDrag.value
  if (drag?.pointerId !== event.pointerId) return
  const position = drag.axis === 'column' ? event.clientX : event.clientY
  setPaneShare(drag.axis, drag.share + (position - drag.origin) / drag.span * 100)
}

const resizeDividerWithKeyboard = (event: KeyboardEvent, axis: DividerAxis): void => {
  const increase = axis === 'column' ? 'ArrowRight' : 'ArrowDown'
  const decrease = axis === 'column' ? 'ArrowLeft' : 'ArrowUp'
  let share = paneShares[axis]
  if (event.key === increase) share += 5
  else if (event.key === decrease) share -= 5
  else if (event.key === 'Home') share = MIN_PANE_SHARE
  else if (event.key === 'End') share = 100 - MIN_PANE_SHARE
  else return
  event.preventDefault()
  setPaneShare(axis, share)
}

watch(paneArrangement, () => { dividerDrag.value = undefined })

const paneSlot = (event: DragEvent): number | null => {
  const source = draggedPane.value
  if (!isSplit.value || !source || source.root !== projectStore.activeRoot?.key) return null
  const target = event.target instanceof Element ? event.target.closest('[data-pane].document-pane') : null
  if (!target) return null
  const index = Number(target.getAttribute('data-pane'))
  return index === source.index ? null : index
}

const overPaneSlot = (event: DragEvent): void => {
  if (!event.dataTransfer?.types.includes(PANE_DRAG_TYPE)) return
  paneDropSlot.value = paneSlot(event)
  if (paneDropSlot.value === null) return
  event.preventDefault()
  event.stopPropagation()
  event.dataTransfer.dropEffect = 'move'
}

const leavePaneGrid = (event: DragEvent): void => {
  if (!(event.relatedTarget instanceof Node && documentArea.value?.contains(event.relatedTarget))) {
    paneDropSlot.value = null
  }
}

const dropOnPaneSlot = (event: DragEvent): void => {
  const source = draggedPane.value
  const index = paneSlot(event)
  if (!source || index === null || event.dataTransfer?.getData(PANE_DRAG_TYPE) !== String(source.index)) return
  event.preventDefault()
  event.stopPropagation()
  paneDropSlot.value = null
  draggedPane.value = null
  paneStore.MOVE_PANE(source.index, index)
}

const otherPanes = computed(() =>
  Array.from({ length: paneCount.value }, (_, pane) => pane)
    .filter(pane => pane !== focusedPane.value)
    .map(pane => {
      const file = editorStore.tabs.find(tab => tab.id === paneDocumentIds.value[pane])
      return { pane, file, config: configSource(file) }
    })
)

// Panes occupy odd-numbered tracks. The dividers use the tracks between them.
const paneArea = (pane: number): Record<string, string> | undefined =>
  isSplit.value ? { gridRow: pane < 2 ? '1' : '3', gridColumn: pane % 2 === 0 ? '1' : '3' } : undefined
</script>

<style scoped>
.editor-with-tabs {
  position: relative;
  height: 100%;
  flex: 1;
  min-width: 0;
  container-type: inline-size;
  display: flex;
  flex-direction: column;

  overflow: hidden;
  background: var(--editorBgColor);
  & > .container {
    display: flex;
    position: relative;
    min-height: 0;
    flex: 1;
    overflow-x: auto;
    overflow-y: hidden;
  }
}
.editor-with-tabs.has-bundle-output > .container {
  scrollbar-width: none;
}
.document-body {
  flex: 1;
  min-width: var(--editor-min-width);
  container-type: inline-size;
  height: 100%;
  overflow: hidden;
}
.document-body.is-halves,
.document-body.is-quarters {
  --pane-divider-size: 6px;
  display: grid;
  grid-template-columns: var(--pane-columns);
  grid-template-rows: minmax(0, 1fr);
}
.document-body.is-quarters {
  grid-template-rows: var(--pane-rows);
}
.pane-divider {
  position: relative;
  touch-action: none;
  user-select: none;
}
.pane-divider::after {
  position: absolute;
  inset: 0;
  margin: auto;
  background: var(--editorColor10);
  pointer-events: none;
  content: '';
}
.pane-divider.is-column {
  grid-column: 2;
  grid-row: 1 / -1;
  cursor: col-resize;
}
.pane-divider.is-column::after {
  width: 1px;
}
.pane-divider.is-row {
  grid-column: 1 / -1;
  grid-row: 2;
  cursor: row-resize;
}
.pane-divider.is-row::after {
  height: 1px;
}
.pane-divider:hover::after,
.pane-divider.is-dragging::after {
  background: var(--editorColor50);
}
.pane-divider:focus-visible {
  outline: 2px solid var(--focusColor);
  outline-offset: -2px;
}
.document-pane {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.document-pane.is-pane-drop-target::after {
  position: absolute;
  inset: 0;
  z-index: 2;
  border: 2px solid var(--focusColor);
  pointer-events: none;
  content: '';
}
.document-body.is-halves > .document-pane,
.document-body.is-quarters > .document-pane {
  box-shadow: inset 0 0 0 0.5px var(--editorColor10);
}
.pane-title {
  flex: none;
  padding: 3px 12px;
  overflow: hidden;
  color: var(--editorColor50);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  text-overflow: ellipsis;
  border-bottom: 1px solid var(--editorColor10);
}
.document-pane.is-focused > .pane-title {
  color: var(--editorColor);
  box-shadow: inset 0 -2px 0 var(--themeColor);
}
/* Only the focused pane's active tab carries the accent, marking which document is edited. */
.document-pane:not(.is-focused) :deep(.tabs-container > li.active::after) {
  background: var(--editorColor30);
}
.document-pane :deep(.editor-tabs) {
  flex: none;
  box-shadow: none;
  border-bottom: 1px solid var(--editorColor10);
}
.pane-body {
  position: relative;
  flex: 1;
  min-height: 0;
  container-type: inline-size;
}
/* Source on the left and its rendered preview on the right, sharing the width equally. The
   hidden WYSIWYG editor stays absolutely positioned behind them. */
.pane-body.is-split {
  display: flex;
}
.pane-body.is-split > :deep(.source-code),
.pane-body.is-split > .split-preview {
  flex: 1 1 0;
  min-width: 0;
}
.config-source {
  box-sizing: border-box;
  height: 100%;
  overflow: auto;
  margin: 0;
  padding: 24px;
  color: var(--editorColor);
  background: var(--editorBgColor);
  user-select: text;
  font-family: v-bind('renderOptions.codeFontFamily');
  font-size: v-bind('renderOptions.codeFontSize + "px"');
  line-height: 1.6;
}
.config-source :deep(mark) {
  background: var(--selectionColor);
  outline: 2px solid var(--themeColor);
  color: inherit;
}
.container:has(.is-resizing) {
  cursor: col-resize;
  user-select: none;
}
</style>
