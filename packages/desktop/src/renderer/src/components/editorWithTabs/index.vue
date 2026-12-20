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
import { computed, ref } from 'vue'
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

// Panes keep fixed cells, numbered left to right then top to bottom; the editor moves between them.
const paneArea = (pane: number): Record<string, string> | undefined =>
  isSplit.value ? { gridRow: String(Math.floor(pane / 2) + 1), gridColumn: String((pane % 2) + 1) } : undefined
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
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: minmax(0, 1fr);
}
.document-body.is-quarters {
  grid-template-rows: repeat(2, minmax(0, 1fr));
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
