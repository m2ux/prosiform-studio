<template>
  <div class="mode-switch title-no-drag">
    <icon-tooltip
      :content="readingLabel"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="readingLabel"
        :aria-pressed="reading"
        :disabled="modeDisabled"
        @click.stop="toggleReading"
      >
        <el-icon :size="15">
          <Reading />
        </el-icon>
      </button>
    </icon-tooltip>
    <icon-tooltip
      :content="wysiwygLabel"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="wysiwygLabel"
        :aria-pressed="wysiwygMode"
        :disabled="modeDisabled"
        @click.stop="selectWysiwyg"
      >
        <el-icon :size="15">
          <EditPen />
        </el-icon>
      </button>
    </icon-tooltip>
    <icon-tooltip
      :content="sourceLabel"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="sourceLabel"
        :aria-pressed="sourceMode"
        :disabled="modeDisabled"
        @click.stop="toggleSource"
      >
        <svg
          class="title-bar-line-icon"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4" />
        </svg>
      </button>
    </icon-tooltip>
    <icon-tooltip
      :content="splitLabel"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="splitLabel"
        :aria-pressed="splitMode"
        :disabled="modeDisabled"
        @click.stop="toggleSplit"
      >
        <svg
          class="title-bar-line-icon"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="M1.5 2.5h13v11h-13zM8 2.5v11M3.5 6h2.5M3.5 8.5h2.5M3.5 11h1.5" />
        </svg>
      </button>
    </icon-tooltip>
    <icon-tooltip
      :content="t('titleBar.halves')"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="t('titleBar.halves')"
        :aria-pressed="paneArrangement === 'halves'"
        :disabled="arrangementDisabled"
        @click.stop="toggleArrangement('halves')"
      >
        <svg
          class="title-bar-line-icon"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="M1.5 2.5h13v11h-13zM8 2.5v11" />
        </svg>
      </button>
    </icon-tooltip>
    <icon-tooltip
      :content="t('titleBar.quarters')"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="t('titleBar.quarters')"
        :aria-pressed="paneArrangement === 'quarters'"
        :disabled="arrangementDisabled"
        @click.stop="toggleArrangement('quarters')"
      >
        <svg
          class="title-bar-line-icon"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="M1.5 2.5h13v11h-13zM8 2.5v11M1.5 8h13" />
        </svg>
      </button>
    </icon-tooltip>
    <icon-tooltip
      v-if="paneStore.isSplit"
      :content="t('titleBar.rotatePanes')"
      placement="bottom-end"
    >
      <button
        type="button"
        class="title-bar-button"
        :aria-label="t('titleBar.rotatePanes')"
        :disabled="!currentFile || currentFile.modeChanging"
        @click.stop="paneStore.ROTATE_PANES()"
      >
        <el-icon :size="15">
          <Switch />
        </el-icon>
      </button>
    </icon-tooltip>
  </div>
</template>

<script setup lang="ts">
import { hasConfigExtension } from '@shared/markdownExtensions'
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { EditPen, Reading, Switch } from '@element-plus/icons-vue'
import IconTooltip from '@/components/iconTooltip/index.vue'
import bus from '@/bus'
import { useCommandCenterStore } from '@/store/commandCenter'
import { useEditorStore } from '@/store/editor'
import { usePreferencesStore } from '@/store/preferences'
import { useLayoutStore } from '@/store/layout'
import { usePaneStore } from '@/store/panes'
import type { PaneArrangement } from '@shared/types/applicationState'

const { t } = useI18n()
const editorStore = useEditorStore()
const { currentFile } = storeToRefs(editorStore)
const { sourceCode } = storeToRefs(usePreferencesStore())
const commandCenter = useCommandCenterStore()
const layoutStore = useLayoutStore()
const { splitPreview, paneArrangement, modeBeforeSplit } = storeToRefs(layoutStore)
const paneStore = usePaneStore()
const arrangementDisabled = computed(() => currentFile.value?.modeChanging ||
  (!currentFile.value && !paneStore.hasCollapsedPanes))

const modeDisabled = computed(() => !currentFile.value || currentFile.value.modeChanging ||
  hasConfigExtension(currentFile.value.pathname))
const reading = computed(() => !!currentFile.value?.readOnly)
// Source mode stays switched on while reading, but the document is not shown as source.
const showingSource = computed(() => sourceCode.value && !reading.value)
// Source and split are shown as separate modes, though split runs inside source mode.
const sourceMode = computed(() => showingSource.value && !splitPreview.value)
const splitMode = computed(() => showingSource.value && splitPreview.value)
// Exactly one of reading, WYSIWYG, source and split is shown as the current mode.
const wysiwygMode = computed(() => !reading.value && !sourceCode.value)

const withShortcut = (label: string, commandId: string): string => {
  const accelerator = commandCenter.getAccelerator(commandId)
  return accelerator ? `${label} (${accelerator})` : label
}

const readingLabel = computed(() => withShortcut(t('readingMode.title'), 'view.read-only-mode'))
const sourceLabel = computed(() => withShortcut(t('menu.view.sourceCodeMode'), 'view.source-code-mode'))
const splitLabel = computed(() => t('titleBar.splitView'))
const wysiwygLabel = computed(() => t('titleBar.wysiwyg'))

const toggleSourceEntry = (): void => {
  bus.emit('view:toggle-view-entry', 'sourceCode')
}

const toggleReading = (): void => {
  const file = currentFile.value
  if (file) void editorStore.SET_READ_ONLY(file.id, !file.readOnly)
}

// Leaving reading mode already returns to source mode when it is switched on.
const leaveReading = async(): Promise<void> => {
  const file = currentFile.value
  if (file?.readOnly) await editorStore.SET_READ_ONLY(file.id, false)
}

// Choosing the current mode again keeps it, so one mode always stays selected.
const selectWysiwyg = async(): Promise<void> => {
  if (!currentFile.value || wysiwygMode.value) return
  await leaveReading()
  splitPreview.value = false
  if (sourceCode.value) toggleSourceEntry()
}

// From split view, Source keeps the source and closes the preview.
const toggleSource = async(): Promise<void> => {
  if (!currentFile.value) return
  const wasShowing = showingSource.value
  await leaveReading()
  if (splitPreview.value) {
    splitPreview.value = false
    if (!sourceCode.value) toggleSourceEntry()
  } else if (!wasShowing) {
    if (!sourceCode.value) toggleSourceEntry()
  } else {
    toggleSourceEntry()
  }
}

const leaveSplit = async(): Promise<void> => {
  const mode = modeBeforeSplit.value
  splitPreview.value = false
  if (sourceCode.value && !mode?.sourceCode) toggleSourceEntry()
  if (mode?.readingTabId) await editorStore.SET_READ_ONLY(mode.readingTabId, true)
}

const toggleSplit = async(): Promise<void> => {
  const file = currentFile.value
  if (!file) return
  if (splitMode.value) {
    await leaveSplit()
    return
  }

  const previousMode = { sourceCode: sourceCode.value, readingTabId: file.readOnly ? file.id : undefined }
  await leaveReading()
  if (currentFile.value?.id !== file.id || file.readOnly) return
  modeBeforeSplit.value = previousMode
  splitPreview.value = true
  if (!sourceCode.value) toggleSourceEntry()
}

// Choosing the active arrangement again returns to one pane.
const toggleArrangement = async(arrangement: PaneArrangement): Promise<void> => {
  if (arrangementDisabled.value) return
  if (paneArrangement.value === arrangement) {
    paneStore.SET_ARRANGEMENT('single')
    return
  }
  if (splitMode.value) await leaveSplit()
  paneStore.SET_ARRANGEMENT(arrangement)
}
</script>

<style scoped>
.mode-switch {
  -webkit-app-region: no-drag;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 100%;
}
</style>

<style scoped src="./titleBarButton.css"></style>
