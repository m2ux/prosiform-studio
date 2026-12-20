import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { expectNoRendererErrors, launchElectron, sendIpcToRenderer, waitForEditor, waitForMenuReady } from './helpers'

const configs = {
  'caps.json': '{"review": {"cap": "7", "flags": [true, null]}, "other": 5}\n',
  'policy.yaml': '# Policy\n'.repeat(100) + 'review:\n  cap: 7\nother: 5\n',
  'file with spaces.json': '{"limit":3}\n',
  'sample.yml': 'name: sample\n',
  'studio.toml': '[studio]\nname = "sample"\n'
}
const names = Object.keys(configs) as (keyof typeof configs)[]
const pointers = [
  ['Number', 'policy.yaml#/review/cap', '7', 'cap'],
  ['String', 'caps.json#/review/cap', '"7"', '"cap"'],
  ['Sequence', 'caps.json#/review/flags', '[true,null]', '"flags"'],
  ['Spaced', 'file with spaces.json#/limit', '3', '"limit"'],
  ['Mapping', 'policy.yaml#/review', '{"cap":7}', 'review']
]
const broken = ['absent.yaml#/cap', 'policy.yaml#/missing', 'caps.json#/bad~2key']

const destination = (href: string) => href.includes(' ') ? '<' + href + '>' : href

function writeDocs(): string {
  const dir = test.info().outputPath('config')
  fs.mkdirSync(dir, { recursive: true })
  for (const name of names) fs.writeFileSync(path.join(dir, name), configs[name])
  fs.writeFileSync(path.join(dir, 'index.md'), [
    '# Index',
    ...pointers.map(([label, target]) => '[' + label + '](' + destination(target) + ')'),
    ...names.map(name => '[' + name + '](' + destination(name) + ')'),
    ...broken.map((target, index) => '[Broken' + index + '](' + target + ')')
  ].join('\n\n'))
  return dir
}

const link = (page: Page, label: string) => page.locator('.editor-component .mu-link').filter({ hasText: label })

async function expectSource(page: Page, name: keyof typeof configs): Promise<void> {
  const language = name === 'sample.yml' ? 'yaml' : name.split('.')[1]
  const tab = page.locator('.tabs-container > li.active')
  await expect(tab).toHaveText(name)
  await expect(tab.locator('.reading-lock')).toBeVisible()
  const code = page.locator('.config-source code.language-' + language)
  await expect(code).toHaveJSProperty('textContent', configs[name])
  await expect(code.locator(language === 'yaml' ? '.token.key' : '.token.property').first()).toBeVisible()
  expect(await code.evaluate(element => (element as HTMLElement).isContentEditable)).toBe(false)
}

for (const mode of ['edit', 'read']) {
  test('configuration links preview typed values and reveal their keys in ' + mode + ' mode', async() => {
    test.setTimeout(60000)
    const dir = writeDocs()
    const { app, page } = await launchElectron([path.join(dir, 'index.md')], {
      preferences: { language: 'en', defaultOpenMode: mode },
      windowLayout: { showTabBar: true },
      suppressErrorDialog: true
    })
    const preview = page.locator('.link-preview').first()
    const click = (label: string) => link(page, label).click({ modifiers: mode === 'read' ? [] : ['ControlOrMeta'] })
    const back = () => page.locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    try {
      await waitForEditor(page)
      for (const [label, target, value, key] of pointers) {
        await link(page, label).hover()
        await expect(preview.locator('.link-preview-target')).toContainText(target)
        const text = await preview.locator('.link-preview-text').textContent()
        expect(JSON.parse(text ?? '')).toEqual(JSON.parse(value))
        await click(label)
        await expectSource(page, target.split('#')[0] as keyof typeof configs)
        const mark = page.locator('.config-source mark')
        await expect(mark).toHaveText(key)
        await expect(mark).toBeInViewport()
        await back()
      }
      for (const name of names) {
        await link(page, name).hover()
        await expect(preview.locator('.link-preview-text')).toHaveJSProperty('textContent', configs[name])
        await click(name)
        await expectSource(page, name)
        await expect(page.locator('.config-source mark')).toHaveCount(0)
        await back()
      }
      for (const [index, target] of broken.entries()) {
        const label = 'Broken' + index
        await link(page, label).hover()
        await expect(preview.locator('.link-preview-target')).toContainText(target)
        await expect(preview.locator('.link-preview-note')).toBeVisible()
        await expect(preview.locator('.link-preview-text')).toHaveCount(0)
        await click(label)
        const error = page.locator('.el-notification.mt-error')
        await expect(error).toBeVisible()
        await expect(page.locator('.tabs-container > li.active')).toHaveText('index.md')
        await error.locator('.el-notification__closeBtn').click()
        await expect(error).toHaveCount(0)
      }
      await expectNoRendererErrors(app)
    } finally {
      await app.close()
    }
  })
}

for (const changed of [false, true]) {
  test('repeating a pointer reveals the key in a split pane ' + (changed ? 'after a disk edit' : 'after scrolling'), async() => {
    const dir = writeDocs()
    const { app, page } = await launchElectron([path.join(dir, 'index.md')], {
      preferences: { language: 'en', defaultOpenMode: 'read' },
      windowLayout: { showTabBar: true },
      suppressErrorDialog: true
    })
    try {
      await waitForEditor(page)
      await waitForMenuReady(app)
      await page.getByRole('button', { name: 'Split into Halves' }).click()
      const follow = () => link(page, 'Number').click()
      const source = page.locator('.document-pane[data-pane="1"] .config-source')
      const mark = source.locator('mark')
      await follow()
      await expect(mark).toHaveText('cap')
      await expect(source.locator('.token.key').first()).toBeVisible()
      await expect(mark).toBeInViewport()
      await source.evaluate(el => { el.scrollTop = 0 })
      await expect(mark).not.toBeInViewport()
      const content = (changed ? '# Updated\n' : '') + configs['policy.yaml']
      if (changed) fs.writeFileSync(path.join(dir, 'policy.yaml'), content)
      await follow()
      await expect(source).toHaveJSProperty('textContent', content)
      await expect(mark).toHaveText('cap')
      await expect(mark).toBeInViewport()
      await expectNoRendererErrors(app)
    } finally {
      await app.close()
    }
  })
}

test('Save As and rename keep editable documents separate from view-only configurations', async() => {
  const dir = writeDocs()
  const markdown = path.join(dir, 'index.md')
  const config = path.join(dir, 'caps.json')
  const destination = path.join(dir, 'draft.YAML')
  const { app, page } = await launchElectron([config, markdown], {
    preferences: { language: 'en', defaultOpenMode: 'edit' },
    windowLayout: { showTabBar: true },
    suppressErrorDialog: true
  })
  try {
    await page.locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    await waitForEditor(page)
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async() => ({ canceled: false, filePath })
    }, destination)
    await sendIpcToRenderer(app, 'mt::editor-ask-file-save-as')
    await expect(page.getByText(/Configuration files are view-only/).first()).toBeVisible()
    await expect(page.locator('.tabs-container > li.active')).toHaveText('index.md')
    const move = (src: string, dest: string) => page.evaluate(([src, dest]) =>
      window.electron.ipcRenderer.invoke('mt::fs::move', src, dest), [src, dest])
    await expect(move(markdown, destination)).rejects.toThrow(/view-only/)
    await expect(move(config, path.join(dir, 'caps.md'))).rejects.toThrow(/view-only/)
    expect(fs.existsSync(destination)).toBe(false)
    expect(fs.readFileSync(config, 'utf8')).toBe(configs['caps.json'])
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
  }
})

test('an externally deleted configuration closes without a save prompt', async() => {
  const dir = writeDocs()
  const config = path.join(dir, 'caps.json')
  const { app, page } = await launchElectron([path.join(dir, 'index.md'), config], {
    preferences: { language: 'en' },
    windowLayout: { showTabBar: true },
    suppressErrorDialog: true
  })
  try {
    const tab = page.locator('.tabs-container > li').filter({ hasText: 'caps.json' })
    await tab.click()
    await expectSource(page, 'caps.json')
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async() => ({ response: 0, checkboxChecked: false })
    })
    fs.unlinkSync(config)
    await expect(page.getByText(/has been removed on disk/)).toBeVisible()
    await tab.locator('.close-icon').click()
    await expect(tab).toHaveCount(0)
    expect(fs.existsSync(config)).toBe(false)
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
  }
})

for (const from of ['The file pane', 'Open File']) {
  test(from + ' opens highlighted, view-only configuration tabs', async() => {
    const dir = writeDocs()
    fs.writeFileSync(path.join(dir, 'excluded.json'), '{}')
    fs.writeFileSync(path.join(dir, 'ignored.bin'), '')
    const { app, page } = await launchElectron([dir], {
      preferences: { language: 'en', fileSortBy: 'title', treePathExcludePatterns: ['excluded.json'] },
      windowLayout: { showSideBar: true, showTabBar: true },
      suppressErrorDialog: true
    })
    try {
      const tree = page.locator('.project-tree .side-bar-file')
      await expect(tree).toHaveText([...names, 'index.md'].sort())
      for (const name of names) {
        if (from === 'The file pane') {
          await tree.filter({ hasText: name }).click()
        } else {
          await app.evaluate(({ dialog }, file) => {
            dialog.showOpenDialog = async(target: Electron.BaseWindow | Electron.OpenDialogOptions, options?: Electron.OpenDialogOptions) => {
              const settings = options ?? target as Electron.OpenDialogOptions
              const extensions = settings.filters?.flatMap(filter => filter.extensions) ?? []
              const allowed = extensions.includes(file.slice(file.lastIndexOf('.') + 1))
              return { canceled: !allowed, filePaths: allowed ? [file] : [] }
            }
          }, path.join(dir, name))
          await page.evaluate(() => window.electron.ipcRenderer.send('mt::cmd-open-file'))
        }
        await expectSource(page, name)
      }
      await expectNoRendererErrors(app)
    } finally {
      await app.close()
    }
  })
}
