import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { expectNoRendererErrors, launchElectron, sendIpcToRenderer, waitForEditor } from './helpers'

const mode = (page: Page, value: string) => page.locator('[data-config-mode="' + value + '"]')
function fixtures() {
  const dir = test.info().outputPath('modes')
  fs.mkdirSync(dir, { recursive: true })
  const markdown = path.join(dir, 'notes.md')
  const config = path.join(dir, 'policy.yaml')
  const original = 'review:\r\n  cap: 7  # per run\n  code: "007"\r\n'
  fs.writeFileSync(config, original)
  fs.writeFileSync(markdown, '# Notes\n\n[Cap](policy.yaml#/review/cap) [Draft](policy.yaml#/review/draft)\n')
  return { markdown, config, original }
}

test('field editing shares history with full source and saves only the value bytes', async() => {
  const { config, markdown, original } = fixtures()
  const { app, page } = await launchElectron([markdown, config], {
    preferences: { language: 'en', defaultOpenMode: 'read', autoSave: false },
    windowLayout: { showTabBar: true },
    suppressErrorDialog: true
  })
  const tab = (name: string) => page.locator('.tabs-container > li').filter({ hasText: name })
  try {
    await tab('policy.yaml').click()
    await expect(mode(page, 'preview')).toHaveAttribute('aria-pressed', 'true')
    expect(await page.locator('[data-config-mode]').evaluateAll(buttons => buttons.map(button => ({
      width: button.getBoundingClientRect().width,
      icon: !!button.querySelector('svg'),
      text: button.textContent?.trim()
    })))).toEqual(Array.from({ length: 3 }, () => ({ width: 26, icon: true, text: '' })))
    const data = page.locator('.config-data')
    await expect(data).toContainText('007')
    await expect(data.getByRole('button', { name: 'Edit cap' })).toHaveCount(0)
    await mode(page, 'wysiwyg').click()
    await data.getByRole('button', { name: 'Edit cap' }).click()
    const input = data.locator('.config-field-input')
    await input.fill('"12"')
    await mode(page, 'edit').click()
    await expect(mode(page, 'wysiwyg')).toHaveAttribute('aria-pressed', 'true')
    await expect(data.getByRole('alert')).toBeVisible()
    await input.fill('12')
    await input.press('Enter')
    await mode(page, 'edit').click()
    await expect(page.locator('.config-edit .CodeMirror-code')).toContainText('cap: 12')
    await sendIpcToRenderer(app, 'mt::editor-edit-action', 'undo')
    await expect(page.locator('.config-edit .CodeMirror-code')).toContainText('cap: 7')
    await mode(page, 'preview').click()
    await sendIpcToRenderer(app, 'mt::editor-edit-action', 'redo')
    await expect(data).toContainText('12')
    await mode(page, 'wysiwyg').click()
    await tab('notes.md').click()
    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible()
    await tab('policy.yaml').click()
    await expect(mode(page, 'wysiwyg')).toHaveAttribute('aria-pressed', 'true')
    await sendIpcToRenderer(app, 'mt::editor-ask-file-save')
    await expect.poll(() => fs.readFileSync(config, 'utf8')).toBe(original.replace('cap: 7', 'cap: 12'))
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
  }
})

test('an unsaved key can be previewed and revealed in the current editor mode', async() => {
  const { config, markdown, original } = fixtures()
  const { app, page } = await launchElectron([markdown, config], {
    preferences: { language: 'en', defaultOpenMode: 'read' },
    windowLayout: { showTabBar: true },
    suppressErrorDialog: true
  })
  const selectTab = (name: string) => page.locator('.tabs-container > li').filter({ hasText: name }).click()
  try {
    await selectTab('policy.yaml')
    await mode(page, 'edit').click()
    const cm = page.locator('.config-edit .CodeMirror')
    const setSource = (text: string) => cm.evaluate((element, value) =>
      (element as HTMLElement & { CodeMirror: { setValue: (s: string) => void } }).CodeMirror.setValue(value), text)
    await setSource('review: [')
    await mode(page, 'preview').click()
    await expect(page.locator('.config-data-error')).toBeVisible()
    await page.getByRole('button', { name: 'Edit Source' }).click()
    await setSource('review:\n  draft: 17\n')
    await selectTab('notes.md')
    await waitForEditor(page)
    const link = page.getByRole('link', { name: 'Draft', exact: true })
    await link.hover()
    await expect(page.locator('.link-preview-text')).toHaveText('17')
    await link.click()
    await expect(mode(page, 'edit')).toHaveAttribute('aria-pressed', 'true')
    await expect(cm.locator('.config-edit-key')).toHaveText('draft')
    expect(fs.readFileSync(config, 'utf8')).toBe(original)
    await expectNoRendererErrors(app)
  } finally {
    await app.evaluate(({ app }) => app.exit(0))
  }
})

test('explicitly read-only configuration tabs allow inspection and refuse writes', async() => {
  const { config, original } = fixtures()
  const { app, page } = await launchElectron(['--read-only', config], {
    preferences: { language: 'en', defaultOpenMode: 'edit' },
    windowLayout: { showTabBar: true },
    suppressErrorDialog: true
  })
  try {
    await expect(mode(page, 'preview')).toHaveAttribute('aria-pressed', 'true')
    await expect(mode(page, 'wysiwyg')).toBeDisabled()
    await mode(page, 'edit').click()
    const source = page.locator('.config-edit .CodeMirror')
    await expect(source).toBeVisible()
    await expect.poll(() => source.evaluate(element =>
      (element as HTMLElement & { CodeMirror: { getOption: (name: string) => unknown } }).CodeMirror.getOption('readOnly')
    )).toBeTruthy()
    await sendIpcToRenderer(app, 'mt::editor-ask-file-save')
    expect(fs.readFileSync(config, 'utf8')).toBe(original)
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
  }
})
