import path from 'node:path'
import type { WebContents } from 'electron'
import type { StructuredSelection } from '../filesystem/structured'
import type { LinkWriter } from '@shared/types/linkPreview'

export type LedgerSelection = StructuredSelection & { writer: string }
type WriterSelections = Map<string, StructuredSelection[]>

// A window's most recent successful run defines its active Prosiform context.
const active = new WeakMap<WebContents, WriterSelections>()

export function activateSelections(sender: WebContents, root: string, rows: LedgerSelection[]): void {
  const byWriter: WriterSelections = new Map()
  for (const { writer, requested, effective } of rows) {
    const file = path.resolve(root, writer)
    const selections = byWriter.get(file) ?? []
    selections.push({
      requested: { ...requested, path: path.resolve(root, requested.path) },
      effective: { ...effective, path: path.resolve(root, effective.path) }
    })
    byWriter.set(file, selections)
  }
  active.set(sender, byWriter)
}

export function linkContext(sender: WebContents, source?: LinkWriter) {
  if (source) return { ...source, selections: active.get(sender)?.get(source.writer) }
}
