import { reactive } from 'vue'
import DOMPurify from 'dompurify'
import type { ILinkHover } from '@muyajs/core'
import { linkWriter, isConfigFilePath, localLinkDestination, resolveWebPreviewLink, type FolderPreviewEntry, type LinkPreviewDestination, type WebPreview } from '@shared/types/linkPreview'

/** How long the pointer rests on a link before its preview opens. */
export const OPEN_DELAY_MS = 1000
/** How long panes stay after the pointer leaves them, so it can move between link and pane. */
export const CLOSE_DELAY_MS = 400

/** The document a hovered link sits in. */
export interface LinkPreviewSource {
  /** -1 for a document view, otherwise the index of the preview pane holding the link. */
  level: number
  pathname: string | null
  webUrl?: string
  repositoryRoot?: string
  /** The source document's Markdown, for links to a fragment of it. */
  markdown?: () => string
}

interface PreviewHover extends Pick<ILinkHover, 'href' | 'title' | 'element'> {
  setTooltipVisible?: ILinkHover['setTooltipVisible']
}

export interface LinkPreviewPane {
  id: number
  href: string
  title: string
  /** Where the link that opened the pane sits on screen, in viewport pixels. */
  anchorRect: { top: number; bottom: number; left: number; right: number }
  pageOffset: { x: number; y: number }
  link: Element
  status: 'markdown' | 'text' | 'folder' | 'missing' | 'external' | 'web' | 'github-folder'
  pathname: string | null
  webUrl?: string
  repositoryRoot?: string
  /** The fragment to show, without `#` and still URL-encoded; empty for the start of the file. */
  anchor: string
  content: string
  entries: FolderPreviewEntry[]
  webContent?: DocumentFragment | Element
  githubCli?: 'connect' | 'unavailable'
  siteSignIn?: boolean
  truncated?: boolean
}

export const linkPreviewState = reactive({ panes: [] as LinkPreviewPane[] })

/** Whether a link targets a web page. */
export const isExternalHref = (href: string): boolean => /^https?:\/\/[^/\s]/i.test(href.replace(/^<(.+)>$/, '$1'))

let nextId = 0
let openTimer: ReturnType<typeof setTimeout> | undefined
let trimTimer: ReturnType<typeof setTimeout> | undefined
let pendingLink: PreviewHover | null = null
// Where the pointer is: over a link in a source, and in which pane (-1 for none).
let hoveredLink: { source: LinkPreviewSource; link: PreviewHover; kind: LinkPreviewDestination } | null = null
let pointerPane = -1
let pageScroll = { x: 0, y: 0 }
let followingScroll = false

const scrollPosition = (link: Element) => {
  let x = 0
  let y = 0
  for (let ancestor = link.parentElement; ancestor; ancestor = ancestor.parentElement) {
    x += ancestor.scrollLeft
    y += ancestor.scrollTop
  }
  return { x, y }
}

const panesToKeep = (): number => {
  let keep = pointerPane + 1
  // The link that opened the next pane keeps it open while the pointer rests on it.
  const opened = hoveredLink ? linkPreviewState.panes[hoveredLink.source.level + 1] : undefined
  if (hoveredLink && opened?.link === hoveredLink.link.element) keep = Math.max(keep, hoveredLink.source.level + 2)
  return keep
}

const scheduleTrim = (): void => {
  clearTimeout(trimTimer)
  if (followingScroll || panesToKeep() >= linkPreviewState.panes.length) return
  trimTimer = setTimeout(() => {
    linkPreviewState.panes.splice(panesToKeep())
  }, CLOSE_DELAY_MS)
}

const dirnameOf = (pathname: string | null): string => (pathname ? window.path.dirname(pathname) : '')

const showWebPreview = (pane: LinkPreviewPane, preview: WebPreview | null): void => {
  if (!preview) return
  if (preview.kind === 'site-sign-in') {
    pane.siteSignIn = true
    return
  }
  if (preview.kind === 'github-cli') {
    pane.githubCli = preview.enabled ? 'unavailable' : 'connect'
    pane.siteSignIn = true
    return
  }
  if (preview.kind === 'github-folder') {
    pane.status = 'github-folder'
    pane.webUrl = pane.href
    pane.entries = preview.entries
    pane.truncated = preview.truncated
    return
  }
  if (preview.kind === 'markdown') {
    pane.status = 'markdown'
    pane.webUrl = preview.url
    pane.repositoryRoot = preview.repositoryRoot
    pane.title = preview.title ?? pane.title
    pane.anchor = URL.parse(pane.href)?.hash.slice(1) ?? ''
    pane.content = preview.markdown
    pane.truncated = preview.truncated
    return
  }
  let content: DocumentFragment | Element
  if (preview.kind === 'image') {
    const image = document.createElement('img')
    image.src = preview.src
    image.alt = ''
    pane.status = 'web'
    pane.webContent = image
    return
  } else if (preview.kind === 'text') {
    content = document.createElement('pre')
    content.textContent = preview.text
  } else {
    const page = DOMPurify.sanitize(preview.html, {
      ALLOWED_TAGS: [
        'main', 'article', 'section', 'div', 'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
        'blockquote', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'strong', 'b', 'em', 'i', 'pre', 'code',
        'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'a'
      ],
      ALLOWED_ATTR: ['href'],
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      RETURN_DOM_FRAGMENT: true
    })
    content = [page.querySelector('main'), page.querySelector('article')].find(section =>
      section?.textContent?.trim()
    ) ?? page
    pane.webUrl = preview.url
    for (const link of content.querySelectorAll('a[href]')) {
      const target = resolveWebPreviewLink(link.getAttribute('href') ?? '', pane.webUrl)
      if (target) link.setAttribute('href', target.href)
      else link.removeAttribute('href')
    }
  }
  if (content.textContent?.trim()) {
    pane.status = 'web'
    pane.webContent = content
    pane.truncated = preview.truncated
  }
}

const fetchWebPreview = (href: string): Promise<WebPreview | null> =>
  window.electron.ipcRenderer.invoke('mt::link-preview::fetch-web', href).catch(() => null)

export async function connectGitHubPreview(pane: LinkPreviewPane): Promise<void> {
  const result = await window.electron.ipcRenderer.invoke('mt::preferences::update', {
    useGitHubCliForPreviews: true
  }).catch(() => null)
  if (result?.status !== 'persisted') {
    pane.githubCli = 'unavailable'
    return
  }
  if (!linkPreviewState.panes.some(openPane => openPane.id === pane.id)) return
  showWebPreview(pane, await fetchWebPreview(pane.href))
}

const open = async(source: LinkPreviewSource, link: PreviewHover, kind: LinkPreviewDestination): Promise<void> => {
  const rect = link.element.getBoundingClientRect()
  const pane: LinkPreviewPane = {
    id: ++nextId,
    href: link.href,
    title: link.title,
    anchorRect: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
    pageOffset: { x: 0, y: 0 },
    link: link.element,
    status: 'markdown',
    pathname: null,
    anchor: '',
    content: '',
    entries: []
  }
  const target = link.href.replace(/^<(.+)>$/, '$1')
  if (kind === 'link' && isExternalHref(target)) {
    pane.status = 'external'
    pane.href = target
    const preview = await fetchWebPreview(target)
    if (pendingLink !== link) return
    showWebPreview(pane, preview)
  } else if (kind === 'link' && target.startsWith('#')) {
    Object.assign(pane, {
      pathname: source.pathname,
      webUrl: source.webUrl,
      repositoryRoot: source.repositoryRoot,
      anchor: target.slice(1),
      content: source.markdown?.() ?? ''
    })
  } else {
    const resolved = await window.electron.ipcRenderer.invoke(
      'mt::link-preview::resolve',
      link.href,
      dirnameOf(source.pathname),
      kind,
      linkWriter(link.href, source.pathname, source.markdown)
    ).catch(() => ({ kind: 'unsupported' } as const))
    if (pendingLink !== link) return
    if (resolved.kind === 'missing' && link.element.classList.contains('mu-frontmatter-link')) return
    if (resolved.kind === 'unsupported') {
      link.setTooltipVisible?.(true)
      return
    }
    pane.status = resolved.kind
    pane.pathname = resolved.pathname
    if (resolved.kind === 'text') {
      if (resolved.anchor) {
        pane.anchor = resolved.anchor
        pane.href = window.path.relative(dirnameOf(source.pathname), resolved.pathname) + '#' + resolved.anchor
      }
      pane.content = resolved.content
      pane.truncated = resolved.truncated
    } else if (resolved.kind === 'folder') {
      pane.entries = resolved.entries
      pane.truncated = resolved.truncated
    } else {
      pane.anchor = resolved.anchor
      if (resolved.kind === 'markdown') pane.content = resolved.content
    }
  }
  if (source.level === -1) pageScroll = scrollPosition(link.element)
  pane.anchorRect = link.element.getBoundingClientRect()
  linkPreviewState.panes.splice(source.level + 1, Infinity, pane)
  scheduleTrim()
}

/** The pointer moved onto a link; its preview opens once the pointer has rested there. */
export function hoverLink(source: LinkPreviewSource, link: PreviewHover, kind: LinkPreviewDestination = 'link'): void {
  if (source.webUrl && kind === 'link' && !link.href.startsWith('#')) {
    const target = resolveWebPreviewLink(link.href, source.webUrl, source.repositoryRoot)
    if (!target) {
      // A previous hover must still be dismissed when moving onto a blocked link.
      if (hoveredLink) leaveLink(hoveredLink.link.element)
      return
    }
    link = { ...link, href: target.href }
  }
  hoveredLink = { source, link, kind }
  clearTimeout(openTimer)
  pendingLink = null
  scheduleTrim()
  if (followingScroll) return
  const fragment = kind === 'link' && /^#./.test(link.href.replace(/^<(.+)>$/, '$1'))
  if (!fragment) {
    const candidate = kind === 'path'
      ? isConfigFilePath(link.href)
      : isExternalHref(link.href) || localLinkDestination(link.href)
    if ((!source.pathname && !source.webUrl) || !candidate) return
  }
  link.setTooltipVisible?.(false)
  if (linkPreviewState.panes[source.level + 1]?.link === link.element) return
  pendingLink = link
  openTimer = setTimeout(() => {
    void open(source, link, kind).finally(() => {
      if (pendingLink === link) pendingLink = null
    })
  }, OPEN_DELAY_MS)
}

/** The pointer left a link. */
export function leaveLink(element: Element): void {
  if (pendingLink?.element === element) {
    clearTimeout(openTimer)
    pendingLink = null
  }
  if (hoveredLink?.link.element === element) hoveredLink = null
  scheduleTrim()
}

/** The pointer moved into preview pane `index`; panes opened from deeper links close. */
export function enterPane(index: number): void {
  pointerPane = index
  scheduleTrim()
}

/** The pointer left preview pane `index`. */
export function leavePane(index: number): void {
  if (pointerPane === index) pointerPane = -1
  scheduleTrim()
}

export function followLinkPreviewScroll(event: Event): void {
  const root = linkPreviewState.panes[0]
  if (!root || !(event.target instanceof Node) || !event.target.contains(root.link)) return
  const position = scrollPosition(root.link)
  const x = pageScroll.x - position.x
  const y = pageScroll.y - position.y
  if (x === 0 && y === 0) return
  pageScroll = position

  // Scrolling moves links under a stationary pointer and can fire hover-out events.
  followingScroll = true
  clearTimeout(trimTimer)
  cancelPendingLinkPreview()
  for (const pane of linkPreviewState.panes) {
    pane.pageOffset.x += x
    pane.pageOffset.y += y
  }
}

export function resumeLinkPreviewHover(event: PointerEvent): void {
  if (!followingScroll || (!event.movementX && !event.movementY)) return
  followingScroll = false
  if (hoveredLink) hoverLink(hoveredLink.source, hoveredLink.link, hoveredLink.kind)
  else scheduleTrim()
}

export function cancelPendingLinkPreview(): void {
  clearTimeout(openTimer)
  pendingLink?.setTooltipVisible?.(true)
  pendingLink = null
}

export function closeLinkPreviews(): void {
  cancelPendingLinkPreview()
  clearTimeout(trimTimer)
  hoveredLink = null
  pointerPane = -1
  followingScroll = false
  linkPreviewState.panes.splice(0)
}
