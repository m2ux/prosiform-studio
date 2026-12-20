import type { ConfigKey } from './files'

export interface LinkWriter {
  writer: string
  markdown?: string
}

/** Only a pointer needs the writer's current front matter, including unsaved edits. */
export function linkWriter(href: string, pathname?: string | null, markdown?: () => string): LinkWriter | undefined {
  if (!pathname || !/#(?:\/|%2f)/i.test(href)) return
  return { writer: pathname, markdown: markdown?.() }
}

export interface FolderPreviewEntry {
  name: string
  isDirectory: boolean
  href?: string
}

export const FOLDER_PREVIEW_ENTRIES = 200

/**
 * What a hovered link points at, resolved as clicking it would resolve it.
 * `anchor` is the link's fragment without `#`, still URL-encoded.
 */
export type LinkPreviewTarget =
  | { kind: 'markdown'; pathname: string; anchor: string; content: string }
  | { kind: 'text'; pathname: string; content: string; truncated: boolean; anchor?: string; configKey?: ConfigKey }
  | { kind: 'folder'; pathname: string; entries: FolderPreviewEntry[]; truncated: boolean }
  | { kind: 'missing'; pathname: string; anchor: string }
  | { kind: 'unsupported' }

export type LinkPreviewDestination = 'link' | 'path'

export type WebPreview =
  | { kind: 'html'; html: string; url: string; truncated?: boolean }
  | { kind: 'markdown'; markdown: string; url: string; repositoryRoot?: string; title?: string; truncated?: boolean }
  | { kind: 'text'; text: string; truncated: boolean }
  | { kind: 'image'; src: string }
  | { kind: 'github-folder'; entries: FolderPreviewEntry[]; truncated: boolean }
  | { kind: 'github-cli'; enabled: boolean }
  | { kind: 'site-sign-in' }

export const webPreviewUrl = (href: string): URL | null => {
  const address = href.trim()
  if (!/^https?:\/\//i.test(address) || /\s/.test(address)) return null
  const url = URL.parse(address)
  if (!url || url.username || url.password) return null
  url.hash = ''
  return url
}

export const resolveWebPreviewLink = (href: string, base: string, repositoryRoot?: string): URL | null => {
  const target = href.replace(/^<(.+)>$/, '$1').trim()
  if (!target) return null
  const fromRepositoryRoot = repositoryRoot && /^\/(?![/\\])/.test(target)
  const url = fromRepositoryRoot ? URL.parse(`.${target}`, repositoryRoot) : URL.parse(target, base)
  return url && webPreviewUrl(url.href) ? url : null
}

export const webPreviewRule = (entry: string): { url: URL; wildcard: boolean } | null => {
  const address = entry.trim()
  const wildcard = address.endsWith('/*')
  const base = wildcard ? address.slice(0, -1) : address
  if (base.includes('*') || (wildcard && /[?#]/.test(base))) return null
  const url = webPreviewUrl(base)
  return url ? { url, wildcard } : null
}

export const matchesWebPreviewRule = (url: URL, entry: string): boolean => {
  const rule = webPreviewRule(entry)
  if (!rule) return false
  if (!rule.wildcard) return url.href === rule.url.href
  const basePath = rule.url.pathname
  return url.origin === rule.url.origin &&
    (url.pathname === basePath.slice(0, -1) || url.pathname.startsWith(basePath))
}

export const isConfigFilePath = (value: string): boolean =>
  !!value.trim() && !/[\r\n]/.test(value) && !/^(?![a-z]:[\\/])[a-z][a-z0-9+.-]*:/i.test(value)

/** Parsed Markdown destinations can contain spaces from angle-bracket links. */
export const localLinkDestination = (href: string): string | null => {
  const target = href.replace(/^<(.+)>$/, '$1')
  // A URL scheme has two or more letters; a Windows drive letter has one.
  if (!target || /[\r\n]/.test(target) || target.startsWith('#') || /^[a-z][a-z0-9+.-]+:/i.test(target)) return null
  return target
}
