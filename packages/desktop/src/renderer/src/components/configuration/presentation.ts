import type { ConfigNode } from '@shared/configuration'

export type ConfigPath = readonly number[]

export const fieldId = (path: ConfigPath): string => JSON.stringify(path)

export interface ConfigFieldEditor {
  id: string
  input: string
  error: string
}

export interface ConfigDraft {
  active: (ConfigFieldEditor & { node: ConfigNode; source: string }) | null
}

export interface ConfigPresentation {
  editable: boolean
  collapsed: Set<string>
  selectedId?: string
  active: ConfigFieldEditor | null
  begin: (id: string, input?: string) => Promise<void>
  update: (id: string, input: string) => void
  apply: () => boolean
  cancel: () => void
}
