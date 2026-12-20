import fs from 'fs/promises'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  instances: [] as Array<{ options: unknown; emit: (name: string, ...args: unknown[]) => void }>
}))
vi.mock('chokidar', () => ({
  default: {
    watch: (_pathname: string, options: unknown) => {
      const listeners = new Map<string, (...args: unknown[]) => void>()
      const watcher = {
        options,
        on: (name: string, handler: (...args: unknown[]) => void) => {
          listeners.set(name, handler)
          return watcher
        },
        close: vi.fn(),
        emit: (name: string, ...args: unknown[]) => listeners.get(name)?.(...args)
      }
      mocks.instances.push(watcher)
      return watcher
    }
  }
}))
vi.mock('main_renderer/filesystem/markdown', () => ({
  loadMarkdownFile: vi.fn(async() => ({ markdown: '# Note' }))
}))
import { loadMarkdownFile } from 'main_renderer/filesystem/markdown'
import Watcher from 'main_renderer/filesystem/watcher'

describe('project watcher lifecycle (#2222)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mocks.instances.length = 0
  })

  it('drops an async read that finishes after an open file watcher has been released', async() => {
    let finish!: (value: never) => void
    const stat = vi.spyOn(fs, 'stat').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }) as never
    )
    const send = vi.fn()
    const win = { id: 1, isDestroyed: () => false, webContents: { send } }
    const watcher = new Watcher({
      getItem: () => [],
      getAll: () => ({}),
      getPreferredEol: () => 'lf'
    } as never)
    watcher.watch(win as never, '/project/note.md', 'file')
    mocks.instances[0].emit('add', '/project/note.md')
    await vi.waitFor(() => expect(stat).toHaveBeenCalled())
    watcher.unwatch(win as never, '/project/note.md', 'file')
    finish({ birthtime: new Date(), mtimeMs: 1 } as never)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['note.md', 'config.yaml'])('reads content for opened %s but not for the sidebar tree', async(name) => {
    const pathname = '/project/' + name
    vi.spyOn(fs, 'stat').mockResolvedValue({ birthtime: new Date(0), mtimeMs: 1 } as never)
    vi.mocked(loadMarkdownFile).mockClear()
    const send = vi.fn()
    const win = { id: 1, webContents: { send } }
    const watcher = new Watcher({
      getItem: () => [],
      getAll: () => ({}),
      getPreferredEol: () => 'lf'
    } as never)
    watcher.watch(win as never, '/project', 'dir')
    watcher.watch(win as never, pathname, 'file')

    mocks.instances[0].emit('add', pathname, { birthtime: new Date(0), mtimeMs: 1 })
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send.mock.calls[0][0]).toBe('mt::update-object-tree')
    expect(send.mock.calls[0][1].change).not.toHaveProperty('data')
    expect(loadMarkdownFile).not.toHaveBeenCalled()

    mocks.instances[1].emit('add', pathname)
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    expect(send.mock.calls[1][0]).toBe('mt::update-file')
    expect(send.mock.calls[1][1].change.data).toEqual({ markdown: '# Note' })
  })

  it('lists configuration files alongside Markdown under the same watcher exclusions', () => {
    const send = vi.fn()
    const watcher = new Watcher({
      getItem: (key: string) => key === 'treePathExcludePatterns' ? ['private.*'] : false
    } as never)
    watcher.watch({ id: 1, webContents: { send } } as never, '/project', 'dir', {
      rootKey: 'root', watchToken: 'current', directoryToken: 'scan', onStatus: vi.fn()
    })
    const directory = mocks.instances[0]
    const { ignored } = directory.options as {
      ignored: (pathname: string, stats: { isDirectory: () => boolean }) => boolean
    }
    const stats = { isDirectory: () => false, birthtime: new Date(0), mtimeMs: 1 }
    const names = ['doc.md', 'config.JSON', 'config.yaml', 'config.yml', 'config.toml']
    for (const name of names) {
      const pathname = '/project/' + name
      expect(ignored(pathname, stats)).toBe(false)
      directory.emit('add', pathname, stats)
    }
    for (const name of ['private.md', 'private.yaml', 'node_modules/a.json', 'a.csv', 'file.yml.bak']) {
      expect(ignored('/project/' + name, stats)).toBe(true)
    }
    directory.emit('ready')
    expect(send.mock.calls[0][1].entries).toEqual(names.map(name =>
      expect.objectContaining({ name, isFile: true, isMarkdown: name === 'doc.md' })
    ))
    directory.emit('add', '/project/later.toml', stats)
    expect(send).toHaveBeenLastCalledWith('mt::update-object-tree', expect.objectContaining({
      type: 'add', change: expect.objectContaining({ name: 'later.toml', isMarkdown: false })
    }))
  })

  it('publishes only direct children in the directory snapshot and reports a missing root', async() => {
    const send = vi.fn()
    const onStatus = vi.fn()
    const watcher = new Watcher({ getItem: () => [] } as never)
    watcher.watch({ id: 1, webContents: { send } } as never, '/project', 'dir', {
      rootKey: 'root',
      watchToken: 'current',
      directoryToken: 'scan',
      onStatus
    })
    expect(mocks.instances[0].options).toMatchObject({ depth: 0 })
    mocks.instances[0].emit('addDir', '/project/child')
    mocks.instances[0].emit('addDir', '/project/child/nested')
    mocks.instances[0].emit('add', '/project/alpha.md', { birthtime: new Date(0), mtimeMs: 1 })
    mocks.instances[0].emit('change', '/project/alpha.md', { mtimeMs: 2 })
    expect(send).not.toHaveBeenCalled()
    mocks.instances[0].emit('ready')
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith('mt::project-directory-snapshot', {
      rootKey: 'root', watchToken: 'current', directory: '/project', directoryToken: 'scan',
      entries: [
        expect.objectContaining({ pathname: '/project/child' }),
        expect.objectContaining({ pathname: '/project/alpha.md', mtimeMs: 2 })
      ]
    }))
    mocks.instances[0].emit('unlinkDir', '/project')
    expect(onStatus).toHaveBeenCalledWith('unavailable')
  })

  it('ignores only affected open-file deletions while a move is in progress', async() => {
    const send = vi.fn()
    const observeFile = vi.fn()
    const win = { id: 1, webContents: { send } }
    const watcher = new Watcher({ getItem: () => [] } as never, observeFile)
    watcher.watch(win as never, '/project/chapter/a.md', 'file')
    watcher.watch(win as never, '/project/chapter/b.md', 'file')
    watcher.watch(win as never, '/project/unrelated.md', 'file')
    watcher.watch(win as never, '/project', 'dir')
    let finish = () => {}
    const moving = watcher.withIgnoredFileDeletions(win as never, [
      '/project/chapter/a.md', '/project/chapter/b.md'
    ], () => new Promise<void>(resolve => { finish = resolve }))

    mocks.instances[0].emit('unlink', '/project/chapter/a.md')
    mocks.instances[1].emit('unlink', '/project/chapter/b.md')
    expect(send).not.toHaveBeenCalled()
    expect(observeFile).not.toHaveBeenCalled()

    mocks.instances[2].emit('unlink', '/project/unrelated.md')
    expect(observeFile).toHaveBeenCalledExactlyOnceWith(win, {
      type: 'unlink', change: { pathname: '/project/unrelated.md' }
    })
    mocks.instances[3].emit('unlink', '/project/chapter/a.md')
    expect(send).toHaveBeenCalledWith('mt::update-object-tree', {
      type: 'unlink', change: { pathname: '/project/chapter/a.md' }
    })

    finish()
    await moving
    mocks.instances[0].emit('unlink', '/project/chapter/a.md')
    expect(observeFile).toHaveBeenLastCalledWith(win, {
      type: 'unlink', change: { pathname: '/project/chapter/a.md' }
    })
  })

  it('keeps other windows observable and releases the deletion barrier after failure', async() => {
    const observeFile = vi.fn()
    const send = vi.fn()
    const win = { id: 1, webContents: { send } }
    const other = { id: 2, webContents: { send } }
    const watcher = new Watcher({ getItem: () => [] } as never, observeFile)
    watcher.watch(win as never, '/project/a.md', 'file')
    watcher.watch(other as never, '/project/a.md', 'file')
    await expect(watcher.withIgnoredFileDeletions(win as never, ['/project/a.md'], async() => {
      mocks.instances[0].emit('unlink', '/project/a.md')
      mocks.instances[1].emit('unlink', '/project/a.md')
      expect(observeFile).toHaveBeenCalledExactlyOnceWith(other, {
        type: 'unlink', change: { pathname: '/project/a.md' }
      })
      throw new Error('Move failed')
    })).rejects.toThrow('Move failed')
    mocks.instances[0].emit('unlink', '/project/a.md')
    expect(observeFile).toHaveBeenLastCalledWith(win, {
      type: 'unlink', change: { pathname: '/project/a.md' }
    })
  })

  it('reconciles a suppressed deletion through the normal observer and renderer path on failure', async() => {
    vi.spyOn(fs, 'stat').mockRejectedValue(Object.assign(new Error('Missing'), { code: 'ENOENT' }))
    const send = vi.fn()
    const observeFile = vi.fn()
    const win = { id: 1, webContents: { send } }
    const watcher = new Watcher({ getItem: () => [] } as never, observeFile)
    watcher.watch(win as never, '/project/a.md', 'file')
    await expect(watcher.withIgnoredFileDeletions(win as never, ['/project/a.md'], async() => {
      mocks.instances[0].emit('unlink', '/project/a.md')
      expect(send).not.toHaveBeenCalled()
      throw new Error('Move failed')
    })).rejects.toThrow('Move failed')
    const deletion = { type: 'unlink', change: { pathname: '/project/a.md' } }
    expect(observeFile).toHaveBeenCalledExactlyOnceWith(win, deletion)
    expect(send).toHaveBeenCalledExactlyOnceWith('mt::update-file', deletion)
  })

  it('does not replay a suppressed deletion if the source exists again after failure', async() => {
    vi.spyOn(fs, 'stat').mockResolvedValue({} as never)
    const send = vi.fn()
    const observeFile = vi.fn()
    const win = { id: 1, webContents: { send } }
    const watcher = new Watcher({ getItem: () => [] } as never, observeFile)
    watcher.watch(win as never, '/project/a.md', 'file')
    await expect(watcher.withIgnoredFileDeletions(win as never, ['/project/a.md'], async() => {
      mocks.instances[0].emit('unlink', '/project/a.md')
      throw new Error('Move failed')
    })).rejects.toThrow('Move failed')
    expect(send).not.toHaveBeenCalled()
    expect(observeFile).not.toHaveBeenCalled()
  })
})
