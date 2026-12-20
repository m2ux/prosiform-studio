import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { WebContents } from 'electron'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activateSelections, linkContext } from 'main_renderer/bundles/selections'
import { resolveLinkPreview } from 'main_renderer/ipc/linkPreview'

describe('desktop structured links', () => {
  let root: string
  const href = 'my%20policy.yaml#%2Freview/a~1b~0'
  const source = '{"unused":123,"selected":{"limit":"7"}}'
  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), 'studio-structured-links-'))
    writeFileSync(path.join(root, 'my policy.yaml'), 'review: {"a/b~": 2}')
    writeFileSync(path.join(root, 'strict.json'), source)
    writeFileSync(path.join(root, 'entry.md'), '[Review](' + href + ')')
  })
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('uses the active window and writer selection for both the preview and the source range', async() => {
    const sender = {} as WebContents
    const entry = { writer: path.join(root, 'entry.md') }
    const resolve = (window: WebContents, writer = entry) => resolveLinkPreview(href, root, 'link', linkContext(window, writer))
    activateSelections(sender, root, [{
      writer: 'entry.md',
      requested: { path: 'my policy.yaml', pointer: ['review', 'a/b~'] },
      effective: { path: 'strict.json', pointer: ['selected', 'limit'] }
    }])
    const start = source.indexOf('"limit"')
    expect(await resolve(sender)).toMatchObject({
      kind: 'text', content: '"7"', pathname: path.join(root, 'strict.json'), anchor: '/selected/limit',
      configKey: { start, end: start + '"limit"'.length }
    })
    expect(await resolve({} as WebContents)).toMatchObject({ content: '2' })
    const other = { writer: path.join(root, 'other.md'), markdown: '' }
    expect(await resolve(sender, other)).toMatchObject({ content: '2' })
    activateSelections(sender, root, [])
    expect(await resolve(sender)).toMatchObject({ content: '2' })
  })

  it('marks a pointer into invalid binary data as unresolved', async() => {
    writeFileSync(path.join(root, 'invalid.yaml'), 'key: 1\0')
    expect(await resolveLinkPreview('invalid.yaml#/key', root)).toMatchObject({ kind: 'missing', anchor: '/key' })
  })

  it.each([
    'absent.json#/name',
    'strict.json#/unknown',
    'strict.json#/selected/limit~',
    'strict.json#/selected/%GG',
    'strict.json#/selected/limit/0'
  ])('returns an unresolved result for %s', async(link) => {
    expect(await resolveLinkPreview(link, root)).toMatchObject({ kind: 'missing' })
  })
})
