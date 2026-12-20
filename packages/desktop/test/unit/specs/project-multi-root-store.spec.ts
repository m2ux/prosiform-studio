import path from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import type { ProjectRoot, ProjectRootsSnapshot, ProjectWatchRequest } from '@shared/types/project'

vi.hoisted(() => {
  Object.assign(window, { path: { sep: '/' } })
})

vi.mock('@/services/notification', () => ({ default: { notify: vi.fn() } }))
vi.mock('@/store/checkpoint', () => ({
  scheduleWindowCheckpoint: vi.fn(),
  requestWindowCheckpoint: vi.fn()
}))

import { useProjectStore } from '@/store/project'
import { usePreferencesStore } from '@/store/preferences'

const listeners = new Map<string, (event: unknown, payload: unknown) => void>()
const currentScope = () => {
  const request = vi.mocked(window.electron.ipcRenderer.send).mock.lastCall?.[1] as ProjectWatchRequest
  const { pathname: directory, token: directoryToken } = request.directories[0]
  return { rootKey: request.rootKey, watchToken: request.watchToken, directory, directoryToken }
}
const root = (pathname: string, watchToken = pathname): ProjectRoot => ({
  key: pathname,
  pathname,
  watchToken,
  status: 'ready'
})
const snapshot = (
  revision: number,
  roots: ProjectRoot[],
  reason: ProjectRootsSnapshot['reason'] = 'add'
): ProjectRootsSnapshot => ({ revision, roots, reason })

const workspace = (...paths: string[]) => ({
  id: 'workspace',
  roots: paths.map(pathname => ({
    id: pathname,
    location: { path: pathname, canonicalPath: pathname, key: pathname }
  }))
})

describe('multi-root renderer state (#2222)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    listeners.clear()
    Object.assign(window, {
      path: path.posix,
      fileUtils: { isSamePathSync: (a: string, b: string) => a === b },
      electron: {
        ipcRenderer: {
          send: vi.fn(),
          invoke: vi.fn(),
          on: (event: string, listener: (event: unknown, payload: unknown) => void) =>
            listeners.set(event, listener)
        }
      }
    })
  })

  it('preserves unchanged trees and cannot resurrect roots from an older snapshot', () => {
    const store = useProjectStore()
    store.APPLY_ROOTS(snapshot(1, [root('/a')]))
    store.roots[0].tree.isCollapsed = true
    store.APPLY_ROOTS(snapshot(2, [root('/a'), root('/b')]))
    expect(store.roots[0].tree.isCollapsed).toBe(true)
    store.APPLY_ROOTS(snapshot(3, [root('/b')], 'remove'))
    store.APPLY_ROOTS(snapshot(2, [root('/a'), root('/b')]))
    expect(store.roots.map((item) => item.pathname)).toEqual(['/b'])
  })

  it('watches the displayed path when reopening a root through an alias', async() => {
    const store = useProjectStore()
    store.APPLY_ROOTS(snapshot(1, [root('/a')]))
    store.START_WATCHING_TREE()
    await nextTick()
    store.APPLY_ROOTS(snapshot(2, [{ ...root('/alias', 'alias'), key: '/a' }], 'replace'))
    await nextTick()
    expect(store.roots[0].tree.pathname).toBe('/alias')
    expect(currentScope().directory).toBe('/alias')
  })

  it('selects a startup folder for a blank tab and preserves a restored unfiled document', () => {
    const store = useProjectStore()
    const folders = workspace('/bundles')
    store.APPLY_ROOTS(snapshot(1, [root('/bundles')], 'restore'))

    store.RESTORE_PROJECT_VIEW(folders, { roots: [] }, { id: 'blank', pathname: '' })
    expect(store.activeRoot?.key).toBe('/bundles')

    store.RESTORE_PROJECT_VIEW(folders, { roots: [] }, { id: 'source', pathname: '/source.md' })
    expect(store.activeRoot).toBeNull()
  })

  it('ignores events outside the current subscription and rejects events after reopening a root', async() => {
    const store = useProjectStore()
    store.APPLY_ROOTS(snapshot(1, [root('/a'), root('/b')]))
    store.LISTEN_FOR_UPDATE_PROJECT()
    store.START_WATCHING_TREE()
    await nextTick()
    const scopeA = currentScope()
    const event = listeners.get('mt::update-object-tree')!
    const change = {
      pathname: '/b/doc.md',
      name: 'doc.md',
      isMarkdown: true,
      isFile: true,
      isDirectory: false
    }
    event({}, { ...scopeA, rootKey: '/b', watchToken: '/b', directory: '/b', type: 'add', change })
    expect(store.roots[0].tree.files).toHaveLength(0)
    expect(store.roots[1].tree.files).toHaveLength(0)
    store.SELECT_ROOT('/b')
    await nextTick()
    const scopeB = currentScope()
    store.SELECT_ROOT('/a')
    await nextTick()
    store.SELECT_ROOT('/b')
    await nextTick()
    event({}, { ...scopeB, type: 'add', change })
    expect(store.roots[1].tree.files).toHaveLength(0)
    event({}, { ...currentScope(), type: 'add', change })
    expect(store.roots[1].tree.files[0].pathname).toBe('/b/doc.md')
  })

  it('sorts configuration files with Markdown and applies hidden-file visibility to both', async() => {
    const preferences = usePreferencesStore()
    preferences.fileSortBy = 'modified'
    preferences.showHiddenSidebarFiles = false
    const store = useProjectStore()
    store.APPLY_ROOTS(snapshot(1, [root('/a')]))
    store.LISTEN_FOR_UPDATE_PROJECT()
    store.START_WATCHING_TREE()
    await nextTick()
    const scope = currentScope()
    const entries = ['.hidden.yaml', 'a.json', 'c.md', '.hidden.md', 'b.toml', 'e.yml'].map((name, mtimeMs) => ({
      name, pathname: '/a/' + name, isFile: true, isDirectory: false, isMarkdown: name.endsWith('.md'), mtimeMs
    }))
    listeners.get('mt::project-directory-snapshot')?.({}, { ...scope, entries })
    const visible = () => store.roots[0].tree.files.filter(store.IS_TREE_ENTRY_VISIBLE).map(file => file.name)
    expect(visible()).toEqual(['a.json', 'c.md', 'b.toml', 'e.yml'])
    listeners.get('mt::update-object-tree')?.({}, {
      ...scope, type: 'change', change: { pathname: '/a/a.json', mtimeMs: 10 }
    })
    preferences.showHiddenSidebarFiles = true
    expect(visible()).toEqual(['.hidden.yaml', 'c.md', '.hidden.md', 'b.toml', 'e.yml', 'a.json'])
  })

  it('uses explicit selection or the active folder for default IO paths', () => {
    const store = useProjectStore()
    store.APPLY_ROOTS(snapshot(1, [root('/a'), root('/b')]))
    expect(store.GET_DEFAULT_DIRECTORY()).toBe('/a')
    store.CHANGE_ACTIVE_ITEM({ pathname: '/b/doc.md' })
    expect(store.GET_DEFAULT_DIRECTORY()).toBe('/b')
    store.APPLY_ROOTS(snapshot(2, [root('/a')], 'remove'))
    expect(store.activeItem).toEqual({})
    expect(store.GET_DEFAULT_DIRECTORY()).toBe('/a')
  })

  it('restores expanded descendants and leaves other descendants collapsed', async() => {
    const store = useProjectStore()
    store.APPLY_ROOTS(snapshot(1, [{ ...root('/a'), status: 'loading' }], 'restore'))
    store.RESTORE_PROJECT_VIEW(workspace('/a'), { roots: [{ rootId: '/a', expandedPaths: ['', 'open'] }] })
    store.LISTEN_FOR_UPDATE_PROJECT()
    store.START_WATCHING_TREE()
    await nextTick()
    const event = listeners.get('mt::update-object-tree')!
    for (const name of ['closed', 'open']) {
      event(
        {},
        { ...currentScope(), type: 'addDir', change: { pathname: `/a/${name}` } }
      )
    }
    store.APPLY_ROOTS(snapshot(2, [root('/a')], 'status'))
    expect(store.roots[0].tree.isCollapsed).toBe(false)
    expect(store.roots[0].tree.folders.map((folder) => folder.isCollapsed)).toEqual([true, false])
    expect(store.CAPTURE_PROJECT_VIEW(workspace('/a')).roots[0].expandedPaths).toEqual(['open'])
  })

  it('labels same-name roots distinctly and keeps unavailable-root fold data', () => {
    const store = useProjectStore()
    store.APPLY_ROOTS(
      snapshot(
        1,
        [root('/work/notes'), { ...root('/home/notes'), status: 'unavailable' }],
        'restore'
      )
    )
    store.RESTORE_PROJECT_VIEW(workspace('/work/notes', '/home/notes'), {
      roots: [{ rootId: '/home/notes', expandedPaths: ['lost-child'] }]
    })
    expect(store.FILE_LABEL('/work/notes/a.md')).toBe('a.md')
    expect(store.FILE_LABEL('/home/notes/a.md')).toContain('/home')
    expect(store.CAPTURE_PROJECT_VIEW(workspace('/work/notes', '/home/notes')).roots[1].expandedPaths).toContain('lost-child')
  })
})
