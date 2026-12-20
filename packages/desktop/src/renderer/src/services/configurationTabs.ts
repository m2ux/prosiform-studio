import { reactive } from 'vue'
import type { ConfigDraft } from '@/components/configuration/presentation'
import type { IFileState } from '@shared/types/files'

export type ConfigurationMode = 'preview' | 'wysiwyg' | 'edit'

interface TextChange {
  start: number
  before: string
  after: string
}

interface ConfigurationView {
  mode: ConfigurationMode
  draft: ConfigDraft
  collapsed: Set<string>
  folds: Set<number>
  undo: TextChange[]
  redo: TextChange[]
  finishEdit?: () => boolean
}

const views = new WeakMap<IFileState, ConfigurationView>()

export function configurationView(file: IFileState): ConfigurationView {
  const existing = views.get(file)
  if (existing) return existing
  const view = reactive<ConfigurationView>({
    mode: 'preview', draft: { active: null }, collapsed: new Set(), folds: new Set(), undo: [], redo: []
  })
  views.set(file, view)
  return view
}

export function recordConfigurationEdit(file: IFileState, next: string): void {
  const previous = file.markdown
  if (previous === next) return
  let start = 0
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++
  let tail = 0
  while (tail < previous.length - start && tail < next.length - start &&
    previous[previous.length - tail - 1] === next[next.length - tail - 1]) tail++
  const view = configurationView(file)
  view.undo.push({ start, before: previous.slice(start, previous.length - tail), after: next.slice(start, next.length - tail) })
  if (view.undo.length > 200) view.undo.shift()
  view.redo.length = 0
}

export function replayConfigurationEdit(file: IFileState, redo: boolean): string | undefined {
  const view = configurationView(file)
  const change = (redo ? view.redo : view.undo).pop()
  if (!change) return
  const { start, before, after } = change
  const [remove, insert] = redo ? [before, after] : [after, before]
  if (file.markdown.slice(start, start + remove.length) !== remove) {
    clearConfigurationHistory(file)
    return
  }
  const destination = redo ? view.undo : view.redo
  destination.push(change)
  return file.markdown.slice(0, start) + insert + file.markdown.slice(start + remove.length)
}

export function clearConfigurationHistory(file: IFileState): void {
  const view = configurationView(file)
  view.undo.length = 0
  view.redo.length = 0
}
