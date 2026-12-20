<template>
  <div
    class="configuration-tab"
    @keydown="handleHistory"
  >
    <config-edit
      v-if="view.mode === 'edit'"
      :pathname="file.pathname"
      :content="file.markdown"
      :selection="file.configKey"
      :read-only="file.readOnly"
      :folds="view.folds"
      @edit="editor.EDIT_CONFIGURATION(file, $event)"
      @undo="editor.REPLAY_CONFIGURATION(file, false)"
      @redo="editor.REPLAY_CONFIGURATION(file, true)"
    />
    <config-data
      v-else
      ref="data"
      :pathname="file.pathname"
      :content="file.markdown"
      :editable="view.mode === 'wysiwyg' && !file.readOnly"
      :selection="file.configKey"
      :collapsed="view.collapsed"
      :draft="view.draft"
      :update-draft="active => view.draft.active = active"
      @edit="editor.EDIT_CONFIGURATION(file, $event)"
      @open-source="editor.SET_CONFIGURATION_MODE('edit')"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import type { IFileState } from '@shared/types/files'
import { configurationView } from '@/services/configurationTabs'
import { useEditorStore } from '@/store/editor'
import bus from '@/bus'
import ConfigData from './ConfigData.vue'
import ConfigEdit from './ConfigEdit.vue'

const props = defineProps<{ file: IFileState }>()
const editor = useEditorStore()
const view = configurationView(props.file)
const data = ref<InstanceType<typeof ConfigData> | null>(null)
const finish = () => data.value?.finishEdit() ?? true
const undo = () => { if (editor.currentFile?.id === props.file.id) editor.REPLAY_CONFIGURATION(props.file, false) }
const redo = () => { if (editor.currentFile?.id === props.file.id) editor.REPLAY_CONFIGURATION(props.file, true) }

function handleHistory(event: KeyboardEvent): void {
  if (view.mode === 'edit' || !(event.metaKey || event.ctrlKey) || event.altKey ||
    (event.target instanceof Element && event.target.closest('input, textarea'))) return
  const key = event.key.toLowerCase()
  if (key !== 'z' && key !== 'y') return
  event.preventDefault()
  if (key === 'y' || event.shiftKey) redo()
  else undo()
}

onMounted(() => {
  view.finishEdit = finish
  bus.on('undo', undo)
  bus.on('redo', redo)
})
onBeforeUnmount(() => {
  if (view.finishEdit === finish) delete view.finishEdit
  bus.off('undo', undo)
  bus.off('redo', redo)
})
</script>

<style scoped>
.configuration-tab {
  height: 100%;
  min-height: 0;
  width: 100%;
  overflow: auto;
  color: var(--editorColor);
  background: var(--editorBgColor);
}
</style>
