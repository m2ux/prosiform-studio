import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveLinkPreview } from 'main_renderer/ipc/linkPreview'
import {
  CLOSE_DELAY_MS,
  OPEN_DELAY_MS,
  cancelPendingLinkPreview,
  closeLinkPreviews,
  enterPane,
  hoverLink,
  leaveLink,
  leavePane,
  linkPreviewState,
  type LinkPreviewSource
} from '@/services/linkPreview'

describe('resolveLinkPreview', () => {
  let dir: string
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-link-preview-'))
    fs.mkdirSync(path.join(dir, 'flows'))
    fs.writeFileSync(path.join(dir, 'flows', 'prepare.md'), '# Prepare\n')
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('reads the Markdown file a click would open, with its fragment', async() => {
    expect(await resolveLinkPreview('flows/prepare.md#harness-flow', dir)).toEqual({
      kind: 'markdown',
      pathname: path.join(dir, 'flows', 'prepare.md'),
      anchor: 'harness-flow',
      content: '# Prepare\n'
    })
  })

  it('resolves config paths literally and only previews existing targets', async() => {
    const pathname = path.join(dir, 'flows', 'prepare #100%20.md')
    fs.writeFileSync(pathname, '# Literal path\n')
    expect(await resolveLinkPreview('./flows/prepare #100%20.md', dir, 'path')).toEqual({
      kind: 'markdown', pathname, anchor: '', content: '# Literal path\n'
    })
    expect(await resolveLinkPreview(pathname, dir, 'path')).toMatchObject({ kind: 'markdown', pathname })
    expect(await resolveLinkPreview('ordinary text', dir, 'path')).toEqual({ kind: 'unsupported' })
    expect(await resolveLinkPreview('./flows', dir, 'path')).toMatchObject({ kind: 'folder', pathname: path.join(dir, 'flows') })
    expect(await resolveLinkPreview('https://example.com/a.md', dir, 'path')).toEqual({ kind: 'unsupported' })
  })

  it('lists immediate folder entries with directories first and retains a literal hash in the name', async() => {
    const pathname = path.join(dir, 'project#docs')
    fs.mkdirSync(path.join(pathname, 'archive'), { recursive: true })
    fs.mkdirSync(path.join(pathname, 'reports'))
    fs.writeFileSync(path.join(pathname, 'archive', 'nested.md'), '# Nested')
    fs.writeFileSync(path.join(pathname, 'a.md'), '# A')
    fs.writeFileSync(path.join(pathname, 'z.json'), '{}')
    expect(await resolveLinkPreview('project#docs', dir)).toEqual({
      kind: 'folder',
      pathname,
      entries: [
        { name: 'archive', isDirectory: true },
        { name: 'reports', isDirectory: true },
        { name: 'a.md', isDirectory: false },
        { name: 'z.json', isDirectory: false }
      ],
      truncated: false
    })
    expect(await resolveLinkPreview('project%23docs/reports', dir)).toEqual({
      kind: 'folder', pathname: path.join(pathname, 'reports'), entries: [], truncated: false
    })
  })

  it('previews relative folders with spaces in a parsed Markdown destination', async() => {
    const pathname = path.join(dir, 'shared files')
    fs.mkdirSync(pathname)
    expect(await resolveLinkPreview('../shared files/', path.join(dir, 'flows'))).toEqual({
      kind: 'folder', pathname, entries: [], truncated: false
    })
  })

  it('limits large folder previews to 200 entries', async() => {
    const pathname = path.join(dir, 'many')
    fs.mkdirSync(pathname)
    for (let i = 0; i < 201; i += 1) fs.writeFileSync(path.join(pathname, String(i)), '')
    const result = await resolveLinkPreview('many/', dir)
    expect(result).toMatchObject({ kind: 'folder', pathname, truncated: true })
    if (result.kind === 'folder') expect(result.entries).toHaveLength(200)
  })

  it.each([
    ['a%20config.json', 'a config.json', '{\n  "name": "test"\n}\n'],
    ['config.yaml', 'config.yaml', '# comment\nsetting: café\n'],
    ['log.custom', 'log.custom', 'log entry\n'],
    ['Makefile', 'Makefile', 'all:\n\techo ok\n'],
    ['empty', 'empty', ''],
    ['one-byte', 'one-byte', 'a'],
  ])('reads %s as literal text', async(href, filename, content) => {
    const pathname = path.join(dir, filename)
    fs.writeFileSync(pathname, content)
    expect(await resolveLinkPreview(href, dir)).toEqual({ kind: 'text', pathname, content, truncated: false })
  })

  it('reads BOM-marked UTF-16 and clips long previews at a complete character', async() => {
    fs.writeFileSync(path.join(dir, 'utf16.log'), '\uFEFF日本語\n', 'utf16le')
    expect(await resolveLinkPreview('utf16.log', dir)).toMatchObject({ kind: 'text', content: '日本語\n' })

    const prefix = 'a'.repeat(256 * 1024 - 1)
    fs.writeFileSync(path.join(dir, 'large.log'), `${prefix}é\n`)
    expect(await resolveLinkPreview('large.log', dir)).toMatchObject({ kind: 'text', content: prefix, truncated: true })
  })

  it('reports missing local files and refuses binary files and URLs', async() => {
    fs.writeFileSync(path.join(dir, 'binary.json'), Buffer.from([0x61, 0x00, 0x62]))
    fs.writeFileSync(path.join(dir, 'binary.md'), Buffer.from([0xff]))
    expect(await resolveLinkPreview('gone.md#x', dir)).toEqual({ kind: 'missing', pathname: path.join(dir, 'gone.md'), anchor: 'x' })
    expect(await resolveLinkPreview('gone.json', dir)).toMatchObject({ kind: 'missing' })
    expect(await resolveLinkPreview('https://example.com/a.md', dir)).toEqual({ kind: 'unsupported' })
    expect(await resolveLinkPreview('binary.json', dir)).toEqual({ kind: 'unsupported' })
    expect(await resolveLinkPreview('binary.md', dir)).toEqual({ kind: 'unsupported' })
  })
})

describe('link preview panes', () => {
  const element = (name: string) => {
    const node = document.createElement('a')
    node.textContent = name
    document.body.append(node)
    return node
  }
  const source = (level: number, markdown = '# Top\n\n## Section\n'): LinkPreviewSource => ({
    level,
    pathname: '/docs/index.md',
    markdown: () => markdown
  })
  const hover = (level: number, node: Element, href: string) => {
    const setTooltipVisible = vi.fn()
    hoverLink(source(level), { href, title: '', element: node, setTooltipVisible })
    return setTooltipVisible
  }

  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(window, {
      path: path.posix,
      electron: {
        ipcRenderer: {
          invoke: vi.fn(async(_channel: string, href: string, dirname: string) => ({
            kind: 'markdown',
            pathname: path.posix.join(dirname, href.split('#')[0]),
            anchor: href.split('#')[1] ?? '',
            content: `# ${href}\n`
          }))
        }
      }
    })
  })
  afterEach(() => {
    closeLinkPreviews()
    vi.useRealTimers()
    document.body.replaceChildren()
  })

  it('opens a pane once the pointer has rested on a link, and not for a passing pointer', async() => {
    const passing = element('passing')
    hover(-1, passing, 'a.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS - 1)
    leaveLink(passing)
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes).toHaveLength(0)

    const resting = element('resting')
    const setTooltipVisible = hover(-1, resting, 'flows/b.md#step')
    expect(setTooltipVisible).toHaveBeenCalledExactlyOnceWith(false)
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS - 1)
    expect(linkPreviewState.panes).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(linkPreviewState.panes).toHaveLength(1)
    expect(linkPreviewState.panes[0]).toMatchObject({
      href: 'flows/b.md#step',
      pathname: '/docs/flows/b.md',
      anchor: 'step',
      status: 'markdown'
    })
  })

  it('restores the tooltip when the local target cannot be previewed', async() => {
    vi.mocked(window.electron.ipcRenderer.invoke).mockResolvedValueOnce({ kind: 'unsupported' })
    const setTooltipVisible = hover(-1, element('binary'), 'binary.dat')
    expect(setTooltipVisible).toHaveBeenCalledExactlyOnceWith(false)
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes).toHaveLength(0)
    expect(setTooltipVisible.mock.calls).toEqual([[false], [true]])
  })

  it('shows a missing-file preview only for links outside metadata', async() => {
    const missing = { kind: 'missing', pathname: '/docs/missing.md', anchor: '' } as const
    const invoke = vi.mocked(window.electron.ipcRenderer.invoke)
    invoke.mockResolvedValueOnce(missing).mockResolvedValueOnce(missing)

    const metadata = element('metadata reference')
    metadata.classList.add('mu-frontmatter-link')
    const setTooltipVisible = hover(-1, metadata, 'missing.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(invoke).toHaveBeenCalledExactlyOnceWith('mt::link-preview::resolve', 'missing.md', '/docs', 'link', undefined)
    expect(linkPreviewState.panes).toHaveLength(0)
    expect(setTooltipVisible).toHaveBeenCalledExactlyOnceWith(false)

    leaveLink(metadata)
    hover(-1, element('body link'), 'missing.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes).toHaveLength(1)
    expect(linkPreviewState.panes[0]).toMatchObject({ status: 'missing', pathname: missing.pathname })
  })

  it('restores the tooltip when the pending pane is dismissed', async() => {
    const setTooltipVisible = hover(-1, element('config'), 'config.json')
    closeLinkPreviews()
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes).toHaveLength(0)
    expect(setTooltipVisible.mock.calls).toEqual([[false], [true]])
  })

  it('keeps the parent pane open when an in-flight nested preview is cancelled', async() => {
    hover(-1, element('parent'), 'a.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    enterPane(0)

    vi.mocked(window.electron.ipcRenderer.invoke).mockImplementationOnce(
      () => new Promise(resolve => setTimeout(() => resolve({ kind: 'missing', pathname: '/docs/b.md', anchor: '' }), 100))
    )
    hover(0, element('nested'), 'b.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    cancelPendingLinkPreview()
    await vi.advanceTimersByTimeAsync(100)

    expect(linkPreviewState.panes.map(pane => pane.href)).toEqual(['a.md'])
  })

  it('ignores a file response from an earlier hover over the same link', async() => {
    vi.mocked(window.electron.ipcRenderer.invoke).mockImplementationOnce(
      () => new Promise(resolve => setTimeout(() => resolve({ kind: 'unsupported' }), 100))
    )
    const link = element('link')
    const first = hover(-1, link, 'config.json')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    leaveLink(link)
    const second = hover(-1, link, 'config.json')
    await vi.advanceTimersByTimeAsync(100)
    expect(first).toHaveBeenCalledExactlyOnceWith(false)
    expect(second).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('previews a fragment link from the document it is in', async() => {
    const link = element('section')
    hover(-1, link, '#section')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes[0]).toMatchObject({ pathname: '/docs/index.md', anchor: 'section', content: '# Top\n\n## Section\n' })
    expect(window.electron.ipcRenderer.invoke).not.toHaveBeenCalled()
  })

  it('stacks a pane for a link inside a pane and closes deeper panes when the pointer returns', async() => {
    const first = element('first')
    hover(-1, first, 'a.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    leaveLink(first)
    enterPane(0)
    const inner = element('inner')
    hover(0, inner, 'b.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes.map((pane) => pane.href)).toEqual(['a.md', 'b.md'])

    // Moving from the inner link into the pane it opened keeps both.
    leaveLink(inner)
    leavePane(0)
    enterPane(1)
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS * 2)
    expect(linkPreviewState.panes).toHaveLength(2)

    // Back in the first pane, the pane opened from it closes after a moment.
    leavePane(1)
    enterPane(0)
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS)
    expect(linkPreviewState.panes.map((pane) => pane.href)).toEqual(['a.md'])

    // Leaving every pane closes the rest.
    leavePane(0)
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS)
    expect(linkPreviewState.panes).toHaveLength(0)
  })

  it('keeps a pane while the pointer crosses from its link into it', async() => {
    const link = element('link')
    hover(-1, link, 'a.md')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    leaveLink(link)
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS - 50)
    enterPane(0)
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS)
    expect(linkPreviewState.panes).toHaveLength(1)
  })

  it('opens a card for a web link without reading a file', async() => {
    vi.mocked(window.electron.ipcRenderer.invoke).mockResolvedValueOnce(null)
    hover(-1, element('web'), 'https://example.com/docs')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS)
    expect(linkPreviewState.panes[0]).toMatchObject({ status: 'external', href: 'https://example.com/docs' })
    expect(window.electron.ipcRenderer.invoke).toHaveBeenCalledExactlyOnceWith(
      'mt::link-preview::fetch-web', 'https://example.com/docs'
    )
  })

  it('ignores relative links in an unsaved document and targets it cannot preview', async() => {
    const unsaved = vi.fn()
    hoverLink({ level: -1, pathname: null, markdown: () => '' }, {
      href: 'a.md', title: '', element: element('unsaved'), setTooltipVisible: unsaved
    })
    const mail = hover(-1, element('mail'), 'mailto:someone@example.com')
    await vi.advanceTimersByTimeAsync(OPEN_DELAY_MS * 2)
    expect(linkPreviewState.panes).toHaveLength(0)
    expect(unsaved).not.toHaveBeenCalled()
    expect(mail).not.toHaveBeenCalled()
  })
})
