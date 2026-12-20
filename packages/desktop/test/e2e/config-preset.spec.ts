import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { launchElectron, expectNoRendererErrors } from './helpers'

test('a selected preset supplies the file and key for hover and activation', async() => {
  const root = test.info().outputPath('source')
  fs.mkdirSync(root, { recursive: true })
  const source = path.join(root, 'entry.md')
  fs.writeFileSync(source, [
    '---', 'prosiform:', '  review:', '    choice: Read the trial policy.',
    '    data: {files: [policy.json, trial.yaml]}',
    '    subst:', '      pairs:', '        - "policy.json#/review/cap": "trial.yaml#/chosen"',
    '  original:', '    choice: Read the original policy.', '    data: {files: [policy.json]}', '---',
    '# Review', '', 'Check [Limit](policy.json#/review/cap).'
  ].join('\n'))
  fs.writeFileSync(path.join(root, 'trial.yaml'), 'chosen: 12\n')
  fs.writeFileSync(path.join(root, 'policy.json'), '{"review":{"cap":5}}')
  const probe = spawnSync('pf', ['-d', 'json', '-c', '[Review](entry.md "review")'], { cwd: root, encoding: 'utf8' })
  test.skip((probe.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT' || probe.stderr?.includes('unknown field prosiform.review.data'),
    'This integration needs a pf build with Structured Keys.')
  expect(probe.status, probe.stderr).toBe(0)
  const { app, page } = await launchElectron([source], {
    preferences: { language: 'en', defaultOpenMode: 'read', bundleOutputRoot: test.info().outputPath('bundles') },
    suppressErrorDialog: true
  })
  try {
    const link = page.getByRole('link', { name: 'Limit', exact: true })
    await link.hover()
    await expect(page.locator('.link-preview-text')).toHaveText('5')
    await page.keyboard.press('Escape')
    const result = await page.evaluate(source => window.electron.ipcRenderer.invoke('mt::bundle::generate', {
      source, projectRoot: null, href: 'entry.md', title: 'review', label: 'Run', startedAt: Date.now(), picks: []
    }), source)
    expect(result.status, JSON.stringify(result)).toBe('published')
    await page.mouse.move(1, 1)
    await link.hover()
    await expect(page.locator('.link-preview-target')).toHaveText('trial.yaml#/chosen')
    await expect(page.locator('.link-preview-text')).toHaveText('12')
    await link.click()
    await expect(page.locator('[data-config-selected="true"]')).toContainText('chosen')
    await expect(page.locator('.config-data')).toContainText('12')
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
  }
})
