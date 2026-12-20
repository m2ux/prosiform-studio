import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { expectNoRendererErrors, launchElectron, sendIpcToRenderer } from './helpers'

const fixtures = [
  {
    name: 'policy.json',
    source: '{\n  "group": {\n    "label": "]"\n  }\n}\n',
    edited: '{\n  "group": {\n    "count": 2,\n    "checked": [true]\n  }\n}\n',
    nestedFold: 1,
    key: '.cm-property'
  },
  {
    name: 'policy.yaml',
    source: 'group:\n  label: "]"\n',
    edited: 'group:\n  count: 2\n  checked: true\n',
    nestedFold: 0,
    key: '.cm-atom'
  },
  {
    name: 'policy.yml',
    source: 'group:\n  label: "]"\n',
    edited: 'group:\n  count: 2\n  checked: true\n',
    nestedFold: 0,
    key: '.cm-atom'
  },
  {
    name: 'policy.toml',
    source: '[[group]]\n"label" = "]"\n\n[[group]]\nlabel = "["\n',
    edited: '[[group]]\ncount = 2\nchecked = [true]\n',
    nestedFold: 0,
    key: '.cm-property'
  }
]

for (const theme of ['light', 'dark']) {
  test(`Edit highlights, folds and saves each configuration format in ${theme} mode`, async() => {
    await checkSourceEditing(theme)
  })
}

async function checkSourceEditing(theme: string) {
  const directory = test.info().outputPath('configuration')
  fs.mkdirSync(directory, { recursive: true })
  for (const { name, source } of fixtures) fs.writeFileSync(path.join(directory, name), source)
  const { app, page } = await launchElectron(fixtures.map(({ name }) => path.join(directory, name)), {
    preferences: { theme, followSystemTheme: false, language: 'en', autoSave: false, openFilesInNewWindow: false },
    windowLayout: { showTabBar: true },
    suppressErrorDialog: true
  })
  try {
    for (const { name, source, edited, nestedFold, key } of fixtures) {
      await page.locator('.tabs-container > li').filter({ hasText: name }).click()
      const preview = page.locator('[data-config-mode="preview"]')
      await expect(preview).toHaveAttribute('aria-pressed', 'true')
      await page.locator('[data-config-mode="edit"]').click()
      const editor = page.locator('.config-edit .CodeMirror')
      const opened = editor.locator('.CodeMirror-foldgutter-open').nth(nestedFold)
      const value = editor.locator('.cm-string').filter({ hasText: /^"\]"$/ })
      await expect(value).toBeVisible()
      const keyColor = await editor.locator(key).filter({ hasText: 'label' }).first()
        .evaluate(element => getComputedStyle(element).color)
      await expect(value).not.toHaveCSS('color', keyColor)
      await opened.click()
      await expect(editor.locator('.CodeMirror-foldmarker')).toBeVisible()
      expect(await editor.evaluate(element =>
        (element as HTMLElement & { CodeMirror: { getValue(): string } }).CodeMirror.getValue()
      )).toBe(source)
      await editor.locator('.CodeMirror-foldgutter-folded').click()
      await expect(value).toBeVisible()

      const input = editor.locator('textarea')
      await input.focus()
      await page.keyboard.press('ControlOrMeta+a')
      await expect.poll(() => editor.evaluate(element =>
        (element as HTMLElement & { CodeMirror: { getSelection(): string } }).CodeMirror.getSelection()
      )).toBe(source)
      await page.keyboard.insertText(edited)
      await expect.poll(() => editor.evaluate(element =>
        (element as HTMLElement & { CodeMirror: { getValue(): string } }).CodeMirror.getValue()
      )).toBe(edited)
      const number = editor.locator('.cm-number')
      await expect(number).toHaveText('2')
      await expect(number).not.toHaveCSS('color', keyColor)
      const boolean = editor.locator('.cm-atom, .cm-keyword').filter({ hasText: 'true' })
      await expect(boolean).toBeVisible()
      await expect(boolean).not.toHaveCSS('color', await number.evaluate(element => getComputedStyle(element).color))
      await sendIpcToRenderer(app, 'mt::editor-ask-file-save')
      await expect.poll(() => fs.readFileSync(path.join(directory, name), 'utf8')).toBe(edited)
      await preview.click()
      await expect(page.locator('.config-edit')).toHaveCount(0)
    }
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
  }
}
