<template>
  <div
    ref="host"
    class="config-edit"
    :data-format="format"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import type CodeMirror from 'codemirror'
import type { FoldRangeFinder } from 'codemirror/addon/fold/foldcode'
import 'codemirror/mode/javascript/javascript'
import 'codemirror/mode/yaml/yaml'
import 'codemirror/mode/toml/toml'
import 'codemirror/addon/fold/brace-fold'
import 'codemirror/addon/fold/indent-fold'
import 'codemirror/addon/fold/foldgutter'
import 'codemirror/addon/fold/foldgutter.css'
import { usePreferencesStore } from '@/store/preferences'
import { oneDarkThemes, railscastsThemes } from '@/config'
import CodeEditor from '@/codeMirror'
import bus from '@/bus'
import { tomlTableRanges } from '@shared/configuration'
import type { ConfigKey } from '@shared/types/files'

declare module 'codemirror' {
  interface EditorEventMap {
    fold: (editor: CodeMirror.Editor, from: CodeMirror.Position, to: CodeMirror.Position) => void
    unfold: (editor: CodeMirror.Editor, from: CodeMirror.Position, to: CodeMirror.Position) => void
  }
}

const props = defineProps<{
  pathname: string
  content: string
  selection?: ConfigKey
  readOnly: boolean
  folds?: Set<number>
}>()

const emit = defineEmits<{
  edit: [content: string]
  undo: []
  redo: []
}>()

const { theme, codeFontFamily, codeFontSize, sourceFontSize, sourceCodeLineNumbers } =
  storeToRefs(usePreferencesStore())
const host = ref<HTMLDivElement | null>(null)
let editor: CodeMirror.Editor | undefined
let observer: ResizeObserver | undefined
let keyMark: CodeMirror.TextMarker | undefined
let tableRanges: Map<number, CodeMirror.FoldRange> | undefined

const format = computed(() => /\.json$/i.test(props.pathname) ? 'json' :
  /\.toml$/i.test(props.pathname) ? 'toml' : 'yaml')
const mode = computed(() => ({
  json: 'application/json',
  toml: 'text/x-toml',
  yaml: 'text/x-yaml'
})[format.value])
const editorTheme = computed(() => {
  if (railscastsThemes.includes(theme.value)) return 'railscasts'
  if (oneDarkThemes.includes(theme.value)) return 'one-dark'
  return 'default'
})
const fontSize = computed(() => (sourceFontSize.value || codeFontSize.value) + 'px')
const gutters = computed(() => sourceCodeLineNumbers.value
  ? ['CodeMirror-linenumbers', 'CodeMirror-foldgutter']
  : ['CodeMirror-foldgutter'])

const sectionFold: FoldRangeFinder = (cm, position) => {
  if (!tableRanges) {
    tableRanges = new Map()
    try {
      for (const { start, end } of tomlTableRanges(cm.getValue())) {
        const { line } = cm.posFromIndex(start)
        const to = cm.posFromIndex(end)
        if (to.line > line) tableRanges.set(line, { from: CodeEditor.Pos(line, cm.getLine(line).length), to })
      }
    } catch {
      // A draft with an unfinished header still has an editable source view.
    }
  }
  return tableRanges.get(position.line)
}

const foldRange: FoldRangeFinder = (cm, position) => {
  if (format.value === 'toml') return sectionFold(cm, position)
  const brace = CodeEditor.fold.brace(cm, position)
  return brace ?? (format.value === 'yaml' ? CodeEditor.fold.indent(cm, position) : undefined)
}

function foldLocation(cm: CodeMirror.Editor, mark: CodeMirror.TextMarker): CodeMirror.MarkerRange | undefined {
  if (mark === keyMark) return
  const range = mark.find()
  return range && 'from' in range && cm.isFolded(range.from) ? range : undefined
}

function rememberFolds(cm: CodeMirror.Editor): void {
  if (!props.folds) return
  props.folds.clear()
  for (const mark of cm.getAllMarks()) {
    const range = foldLocation(cm, mark)
    if (range) props.folds.add(range.from.line)
  }
}

function revealKey(): void {
  const cm = editor
  if (!cm) return
  cm.operation(() => {
    keyMark?.clear()
    const selection = props.selection
    if (!selection || selection.start < 0 || selection.end > props.content.length ||
        selection.start >= selection.end) return
    const from = cm.posFromIndex(selection.start)
    const to = cm.posFromIndex(selection.end)
    for (const mark of cm.findMarks(from, to)) {
      if (foldLocation(cm, mark)) mark.clear()
    }
    keyMark = cm.markText(from, to, { className: 'config-edit-key' })
    cm.setCursor(from)
    cm.scrollIntoView({ from, to }, 64)
  })
}

function changed(cm: CodeMirror.Editor, changes: CodeMirror.EditorChange[]): void {
  tableRanges = undefined
  if (props.folds?.size) rememberFolds(cm)
  if (!props.readOnly && changes.some(change => change.origin !== 'config-sync')) {
    emit('edit', cm.getValue())
  }
}

function syncContent(content: string): void {
  const cm = editor
  if (!cm) return
  const current = cm.getValue()
  if (current === content) return

  // Keep the cursor and folds outside a change made by undo or reload.
  const limit = Math.min(current.length, content.length)
  let start = 0
  while (start < limit && current[start] === content[start]) start++
  let suffix = 0
  while (suffix < limit - start &&
    current[current.length - 1 - suffix] === content[content.length - 1 - suffix]) suffix++
  cm.replaceRange(content.slice(start, content.length - suffix), cm.posFromIndex(start),
    cm.posFromIndex(current.length - suffix), 'config-sync')
}

function selectAll(): void {
  if (editor?.hasFocus()) editor.execCommand('selectAll')
}

onMounted(() => {
  if (!host.value) return
  const cm = CodeEditor(host.value, {
    value: props.content,
    mode: mode.value,
    readOnly: props.readOnly,
    theme: editorTheme.value,
    lineNumbers: sourceCodeLineNumbers.value,
    lineWrapping: true,
    screenReaderLabel: props.pathname,
    gutters: gutters.value,
    foldGutter: true,
    foldOptions: { rangeFinder: foldRange, minFoldSize: 1, widget: '…' },
    extraKeys: {
      'Ctrl-Z': () => emit('undo'),
      'Cmd-Z': () => emit('undo'),
      'Shift-Ctrl-Z': () => emit('redo'),
      'Shift-Cmd-Z': () => emit('redo'),
      'Ctrl-Y': () => emit('redo'),
      'Ctrl-Alt-[': 'fold',
      'Ctrl-Alt-]': 'unfold'
    }
  })
  editor = cm
  cm.operation(() => {
    for (const line of props.folds ?? []) {
      if (line >= cm.firstLine() && line <= cm.lastLine()) cm.foldCode(line, undefined, 'fold')
    }
  })
  cm.on('changes', changed)
  cm.on('fold', rememberFolds)
  cm.on('unfold', rememberFolds)
  bus.on('selectAll', selectAll)
  observer = new ResizeObserver(() => cm.refresh())
  observer.observe(host.value)
  revealKey()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  bus.off('selectAll', selectAll)
  if (!editor) return
  editor.off('changes', changed)
  editor.off('fold', rememberFolds)
  editor.off('unfold', rememberFolds)
  keyMark?.clear()
  editor.getWrapperElement().remove()
  editor = undefined
})

watch(() => props.content, syncContent)
watch(() => props.selection, revealKey, { flush: 'post' })
watch(() => props.readOnly, value => editor?.setOption('readOnly', value))
watch(editorTheme, value => editor?.setOption('theme', value))
watch(mode, value => {
  tableRanges = undefined
  editor?.setOption('mode', value)
})
watch(sourceCodeLineNumbers, value => {
  editor?.setOption('lineNumbers', value)
  editor?.setOption('gutters', gutters.value)
})
watch([fontSize, codeFontFamily], () => editor?.refresh(), { flush: 'post' })
</script>

<style scoped>
.config-edit {
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--editorBgColor);
}

.config-edit :deep(.CodeMirror) {
  --config-key: #91ceff;
  --config-keyword: #f6a9cd;
  height: 100%;
  color: var(--editorColor);
  background: transparent;
  font-family: v-bind(codeFontFamily);
  font-size: v-bind(fontSize);
  line-height: 1.6;
}

.config-edit :deep(.cm-s-default) {
  --config-key: #125b9a;
  --config-keyword: #83358f;
}

.config-edit :deep(.cm-atom),
.config-edit :deep(.cm-keyword) {
  color: var(--config-keyword);
}

.config-edit :deep(.cm-property),
.config-edit[data-format='yaml'] :deep(.cm-atom) {
  color: var(--config-key);
}

.config-edit :deep(.cm-comment) {
  color: var(--editorColor60);
}

.config-edit :deep(.CodeMirror-lines) {
  padding: 16px 8px;
}

.config-edit :deep(.CodeMirror-gutters) {
  background: var(--editorBgColor);
  border-color: var(--editorColor10);
}

.config-edit :deep(.CodeMirror-foldgutter) {
  width: 1.3em;
}

.config-edit :deep(.CodeMirror-foldmarker) {
  color: var(--themeColor);
  text-shadow: none;
}

.config-edit :deep(.config-edit-key) {
  background: var(--selectionColor);
  outline: 1px solid var(--themeColor);
}
</style>
