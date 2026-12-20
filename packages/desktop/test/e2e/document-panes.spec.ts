import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoRendererErrors, launchElectron, waitForEditor, waitForMenuReady } from './helpers'

const writeDocs = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'markspec-panes-'))
  const files: Record<string, string> = {
    'index.md': '# Index\n\n[Bee](b.md) [Cee](c.md) [Dee](d.md) [Eee](e.md)\n',
    'b.md': '# B doc\n\n[On to Cee](c.md)\n',
    'c.md': '# C doc\n\n[On to Dee](d.md)\n',
    'd.md': '# D doc\n\nSome text.\n\n[On to Eee](e.md)\n',
    'e.md': '# E doc\n'
  }
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content)
  return dir
}

// The name of the document a pane shows, from the active tab of its own tab bar.
const ACTIVE_TAB = '.tabs-container > li.active > span:not(.unsaved-dot)'
const pane = (page: Page, index: number) => page.locator(`.document-pane[data-pane="${index}"]`)
const dragTabToPane = async(page: Page, name: string, from: number, to: number) => {
  const tab = await pane(page, from).locator('.tabs-container > li').filter({ hasText: name }).boundingBox()
  const bar = await pane(page, to).locator('.editor-tabs').boundingBox()
  if (!tab || !bar) throw new Error('The tab and receiving tab bar must be visible')
  await page.mouse.move(tab.x + 20, tab.y + tab.height / 2)
  await page.mouse.down()
  await page.mouse.move(bar.x + 40, bar.y + bar.height / 2, { steps: 15 })
  await page.mouse.up()
}
const paneTitles = (page: Page) =>
  page.locator('.document-pane').evaluateAll((panes, selector) =>
    panes
      .map((el) => [Number(el.getAttribute('data-pane')), el.querySelector(selector)?.textContent?.trim() ?? ''] as const)
      .sort((a, b) => a[0] - b[0])
      .map(([, title]) => title), ACTIVE_TAB)
const followLink = async(page: Page, name: string): Promise<void> => {
  await pane(page, 0).locator('.mu-editor').getByRole('link', { name, exact: true }).click()
}

test('split panes open each followed link in the next pane', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([path.join(dir, 'index.md')], {
    preferences: { language: 'en', defaultOpenMode: 'read' }
  })
  const halves = page.getByRole('button', { name: 'Split into Halves' })
  const quarters = page.getByRole('button', { name: 'Split into Quarters' })
  try {
    await waitForEditor(page)
    await waitForMenuReady(app)

    await halves.click()
    await expect(halves).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.document-pane')).toHaveCount(2)
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveCount(0)
    await expect(pane(page, 1)).toHaveText('')

    // Halves: every link from the left opens in the right half; the index stays editable.
    await followLink(page, 'Bee')
    await expect(pane(page, 1).locator('h1')).toContainText('B doc')
    await followLink(page, 'Cee')
    await expect(pane(page, 1).locator('h1')).toContainText('C doc')
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '0')
    expect(await paneTitles(page)).toEqual(['index.md', 'c.md'])

    // The two panes sit side by side, each half the width.
    const left = (await pane(page, 0).boundingBox())!
    const right = (await pane(page, 1).boundingBox())!
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width - 1)
    expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(2)

    // Quarters: a link opens in the pane after the one it is in, so a chain of links walks
    // through the panes in order and wraps from the last to the first.
    await quarters.click()
    await expect(page.locator('.document-pane')).toHaveCount(4)
    await followLink(page, 'Bee')
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('b.md')
    await pane(page, 1).getByRole('link', { name: 'On to Cee' }).click()
    await expect(pane(page, 2).locator(ACTIVE_TAB)).toHaveText('c.md')
    await pane(page, 2).getByRole('link', { name: 'On to Dee' }).click()
    await expect(pane(page, 3).locator('h1')).toContainText('D doc')
    expect(await paneTitles(page)).toEqual(['index.md', 'b.md', 'c.md', 'd.md'])

    // Every link from the first pane keeps opening in the second.
    await followLink(page, 'Dee')
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('d.md')

    // From the last pane the link wraps to the first, which holds the editable document.
    await pane(page, 3).getByRole('link', { name: 'On to Eee' }).click()
    await expect(pane(page, 0).locator(ACTIVE_TAB)).toHaveText('e.md')
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '0')
    await expect(pane(page, 0).locator('.mu-editor h1')).toContainText('E doc')

    // Clicking a preview's text makes that document editable in that pane, even when another
    // pane shows the same document.
    await pane(page, 3).getByText('Some text.').click()
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '3')
    await expect(pane(page, 3).locator('.mu-editor h1')).toContainText('D doc')
    // A document's tab sits in one bar, the pane last focused on it; the other pane still shows it.
    expect(await paneTitles(page)).toEqual(['e.md', '', 'c.md', 'd.md'])
    await expect(pane(page, 1).locator('h1')).toContainText('D doc')

    const userData = await app.evaluate(({ app }) => app.getPath('userData'))
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'state', 'application-state.json'), 'utf8'))
      .session.windows[0].layout.panes.arrangement).toBe('quarters')

    // Choosing quarters again returns to one pane with the focused document.
    await quarters.click()
    await expect(page.locator('.document-pane')).toHaveCount(1)
    await expect(page.locator('.mu-editor h1')).toContainText('D doc')
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('document pane dividers resize both layouts and keep the panes and tabs in place', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([path.join(dir, 'index.md'), path.join(dir, 'e.md')], {
    preferences: { language: 'en', defaultOpenMode: 'read' }
  })
  const grid = page.locator('.document-body')
  const column = grid.locator('[role="separator"][aria-orientation="vertical"]')
  const row = grid.locator('[role="separator"][aria-orientation="horizontal"]')
  const boxOf = async(locator: Locator) => {
    const box = await locator.boundingBox()
    if (!box) throw new Error('Expected the pane or its divider to be visible')
    return box
  }
  const bounds = (index: number) => boxOf(pane(page, index))
  const drag = async(axis: 'column' | 'row', destination: number) => {
    const box = await boxOf(axis === 'column' ? column : row)
    const x = box.x + box.width / 4
    const y = box.y + box.height / 4
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(axis === 'column' ? destination : x, axis === 'row' ? destination : y, { steps: 8 })
    await page.mouse.up()
  }

  try {
    await waitForEditor(page)
    await page.locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    await expect(grid.locator('[role="separator"]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Split into Halves' }).click()
    await expect(row).toHaveCount(0)
    await expect(column).toHaveCSS('cursor', 'col-resize')

    const area = await boxOf(grid)
    const initialLeft = await bounds(0)
    const initialRight = await bounds(1)
    await drag('column', area.x + area.width * 0.65)
    expect((await bounds(0)).width).toBeGreaterThan(initialLeft.width + 30)
    expect((await bounds(1)).width).toBeLessThan(initialRight.width - 30)

    await page.getByRole('button', { name: 'Split into Quarters' }).click()
    await expect(row).toHaveCSS('cursor', 'row-resize')
    await followLink(page, 'Bee')
    await pane(page, 1).getByRole('link', { name: 'On to Cee' }).click()
    await pane(page, 2).getByRole('link', { name: 'On to Dee' }).click()
    await expect.poll(() => paneTitles(page)).toEqual(['index.md', 'b.md', 'c.md', 'd.md'])

    const tabs = grid.locator('.tabs-container > li')
    const initialTabs = await tabs.allTextContents()
    expect(initialTabs).toHaveLength(5)
    const topBefore = await bounds(0)
    const bottomBefore = await bounds(2)
    await drag('column', area.x + area.width * 0.4)
    await drag('row', area.y + area.height * 0.65)
    const [topLeft, topRight, bottomLeft, bottomRight] = await Promise.all([bounds(0), bounds(1), bounds(2), bounds(3)])
    expect(topLeft.width).toBeLessThan(topBefore.width - 30)
    expect(topLeft.height).toBeGreaterThan(topBefore.height + 30)
    expect(bottomLeft.height).toBeLessThan(bottomBefore.height - 30)
    expect(topLeft.width).toBeCloseTo(bottomLeft.width)
    expect(topRight.width).toBeCloseTo(bottomRight.width)
    expect(topLeft.height).toBeCloseTo(topRight.height)
    expect(bottomLeft.height).toBeCloseTo(bottomRight.height)

    for (const [x, y, share] of [[area.x + 1, area.y + 1, '20'], [area.x + area.width - 1, area.y + area.height - 1, '80']] as const) {
      await drag('column', x)
      await drag('row', y)
      await expect(column).toHaveAttribute('aria-valuenow', share)
      await expect(row).toHaveAttribute('aria-valuenow', share)
      for (const index of [0, 1, 2, 3]) {
        const size = await bounds(index)
        expect(size.width).toBeGreaterThan(area.width * 0.15)
        expect(size.height).toBeGreaterThan(area.height * 0.15)
      }
    }
    await column.press('ArrowLeft')
    await expect(column).toHaveAttribute('aria-valuenow', '75')
    await row.press('ArrowUp')
    await expect(row).toHaveAttribute('aria-valuenow', '75')
    expect(await tabs.allTextContents()).toEqual(initialTabs)
    expect(await paneTitles(page)).toEqual(['index.md', 'b.md', 'c.md', 'd.md'])
    await expect(grid.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '0')
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('the title-bar button rotates pane contents, tab bars, focus and scroll positions', async() => {
  const dir = writeDocs()
  for (const name of ['index.md', 'b.md', 'c.md', 'd.md']) {
    fs.appendFileSync(path.join(dir, name), '\n' + 'Document text.\n\n'.repeat(50))
  }
  const { app, page } = await launchElectron([path.join(dir, 'index.md'), path.join(dir, 'b.md')], {
    preferences: { language: 'en', defaultOpenMode: 'read' },
    suppressErrorDialog: true
  })
  const rotate = page.getByRole('button', { name: 'Rotate Panes' })
  const focused = page.locator('.document-pane.is-focused')
  const bar = (index: number) => pane(page, index).locator('.tabs-container > li')
  const scroller = (index: number) => pane(page, index).locator('.editor-component, .pane-preview')
  const setScrollPositions = (positions: number[]) =>
    Promise.all(positions.map((top, index) => scroller(index).evaluate((element, value) => { element.scrollTop = value }, top)))
  const scrollPositions = (count: number) =>
    Promise.all(Array.from({ length: count }, (_, index) => scroller(index).evaluate(element => element.scrollTop)))
  try {
    await waitForEditor(page)
    await expect(rotate).toHaveCount(0)
    await page.locator('.tabs-container > li:visible').filter({ hasText: 'index.md' }).click()
    await page.getByRole('button', { name: 'Split into Halves' }).click()
    await followLink(page, 'Cee')
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('c.md')
    await setScrollPositions([160, 320])
    await expect.poll(() => scrollPositions(2)).toEqual([160, 320])

    await rotate.click()
    await expect.poll(() => paneTitles(page)).toEqual(['c.md', 'index.md'])
    await expect(focused).toHaveAttribute('data-pane', '1')
    await expect(bar(1)).toHaveText(['index.md', 'b.md'])
    await expect(pane(page, 1).locator('.mu-editor h1')).toContainText('Index')
    await expect.poll(() => scrollPositions(2)).toEqual([320, 160])
    await rotate.click()
    await expect.poll(() => paneTitles(page)).toEqual(['index.md', 'c.md'])
    await expect.poll(() => scrollPositions(2)).toEqual([160, 320])

    await page.getByRole('button', { name: 'Split into Quarters' }).click()
    await followLink(page, 'Bee')
    await pane(page, 1).getByRole('link', { name: 'On to Cee' }).click()
    await pane(page, 2).getByRole('link', { name: 'On to Dee' }).click()
    const documents = ['index.md', 'b.md', 'c.md', 'd.md']
    const positions = [180, 270, 360, 450]
    await expect.poll(() => paneTitles(page)).toEqual(documents)
    await setScrollPositions(positions)
    await expect.poll(() => scrollPositions(4)).toEqual(positions)

    for (const [step, expected] of [
      ['d.md', 'index.md', 'b.md', 'c.md'],
      ['c.md', 'd.md', 'index.md', 'b.md'],
      ['b.md', 'c.md', 'd.md', 'index.md'],
      ['index.md', 'b.md', 'c.md', 'd.md']
    ].entries()) {
      await rotate.click()
      await expect.poll(() => paneTitles(page)).toEqual(expected)
      await expect(focused).toHaveAttribute('data-pane', String((step + 1) % 4))
      await expect.poll(() => scrollPositions(4)).toEqual(expected.map(name => positions[documents.indexOf(name)]))
    }
    await expectNoRendererErrors(app)
  } finally {
    await app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a document opened while a pane is empty fills that pane', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([path.join(dir, 'index.md')], { preferences: { language: 'en' } })
  const openFile = (name: string) =>
    app.evaluate(({ BrowserWindow, ipcMain }, pathname) => {
      ipcMain.emit('app-open-file-by-id', BrowserWindow.getAllWindows()[0].id, pathname, {})
    }, path.join(dir, name))
  try {
    await waitForEditor(page)
    await waitForMenuReady(app)
    await page.getByRole('button', { name: 'Split into Halves' }).click()

    await openFile('b.md')
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('b.md')
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '1')
    await expect(pane(page, 1).locator('.mu-editor h1')).toContainText('B doc')
    expect(await paneTitles(page)).toEqual(['index.md', 'b.md'])

    // Both panes in use: the next document replaces the focused one.
    await openFile('c.md')
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('c.md')
    expect(await paneTitles(page)).toEqual(['index.md', 'c.md'])
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a file opened from the file pane fills the empty pane instead of replacing the preview', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([dir], {
    windowLayout: { showSideBar: true, showTabBar: true },
    preferences: { language: 'en', openFilesInPreviewMode: true, autoRevealInSidebar: false }
  })
  const fromTree = (name: string) => page.locator('.project-tree .side-bar-file').filter({ hasText: name })
  try {
    await fromTree('index.md').click()
    await expect(page.locator('.tabs-container > li')).toHaveText(['index.md'])
    await page.getByRole('button', { name: 'Split into Halves' }).click()

    await fromTree('b.md').click()
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('b.md')
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '1')
    expect(await paneTitles(page)).toEqual(['index.md', 'b.md'])

    // With both panes in use, the next file replaces the preview in the focused pane as usual.
    await fromTree('c.md').click()
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('c.md')
    await expect(page.locator('.tabs-container > li:visible')).toHaveCount(2)
    expect(await paneTitles(page)).toEqual(['index.md', 'c.md'])

    // A file already open in a tab also fills an empty pane rather than replacing a document.
    await fromTree('d.md').dblclick()
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('d.md')
    await dragTabToPane(page, 'd.md', 1, 0)
    await expect(pane(page, 0).locator(ACTIVE_TAB)).toHaveText('d.md')
    await pane(page, 0).locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    await page.getByRole('button', { name: 'Split into Quarters' }).click()
    await expect(pane(page, 3)).toBeVisible()
    const empty = (await paneTitles(page)).findIndex((title) => !title)
    expect(empty).toBeGreaterThan(0)
    await fromTree('d.md').click()
    await expect(pane(page, empty).locator(ACTIVE_TAB)).toHaveText('d.md')
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('each pane has its own tab bar', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([path.join(dir, 'index.md'), path.join(dir, 'b.md')], {
    preferences: { language: 'en', defaultOpenMode: 'read' }
  })
  const bar = (index: number) => pane(page, index).locator('.tabs-container > li')
  try {
    await waitForEditor(page)
    await page.locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    await page.getByRole('button', { name: 'Split into Halves' }).click()
    await expect(page.locator('.editor-tabs:visible')).toHaveCount(2)
    await expect(bar(0)).toHaveText(['index.md', 'b.md'])
    await expect(bar(1)).toHaveCount(0)

    // A followed link moves its document to the other pane's bar.
    await pane(page, 0).locator('.mu-editor').getByRole('link', { name: 'Cee', exact: true }).click()
    await expect(bar(1)).toHaveText(['c.md'])

    // Selecting a tab in the right bar shows it there and makes that pane editable.
    await pane(page, 0).locator('.mu-editor').getByRole('link', { name: 'Dee', exact: true }).click()
    await expect(bar(1)).toHaveText(['c.md', 'd.md'])
    await bar(1).filter({ hasText: 'c.md' }).click()
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '1')
    await expect(pane(page, 1).locator('.mu-editor h1')).toContainText('C doc')
    await expect(bar(0)).toHaveText(['index.md', 'b.md'])

    // Closing the right pane's shown tab shows its next tab, leaving the left pane alone.
    await bar(1).filter({ hasText: 'c.md' }).locator('.close-icon').click()
    await expect(bar(1)).toHaveText(['d.md'])
    await expect(pane(page, 1).locator(ACTIVE_TAB)).toHaveText('d.md')
    expect(await paneTitles(page)).toEqual(['index.md', 'd.md'])
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a tab dragged onto another pane bar moves to that pane', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron(
    [path.join(dir, 'index.md'), path.join(dir, 'b.md'), path.join(dir, 'c.md')],
    { preferences: { language: 'en', defaultOpenMode: 'read' } }
  )
  const bar = (index: number) => pane(page, index).locator('.tabs-container > li')
  try {
    await waitForEditor(page)
    await expect(page.locator('.tabs-container > li')).toHaveCount(3)
    await page.locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    await page.getByRole('button', { name: 'Split into Halves' }).click()
    await expect(bar(0)).toHaveText(['index.md', 'b.md', 'c.md'])

    await dragTabToPane(page, 'b.md', 0, 1)
    await expect(bar(1)).toHaveText(['b.md'])
    await expect(bar(0)).toHaveText(['index.md', 'c.md'])
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '1')
    await expect(pane(page, 1).locator('.mu-editor h1')).toContainText('B doc')

    // Dragging the left pane's shown tab away leaves its next tab showing there.
    await dragTabToPane(page, 'index.md', 0, 1)
    await expect(bar(1)).toHaveCount(2)
    await expect(bar(0)).toHaveText(['c.md'])
    expect(await paneTitles(page)).toEqual(['c.md', 'index.md'])
    await expect(page.locator('body > .gu-mirror')).toHaveCount(0)
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('dragged pane positions return when the four-pane layout is reopened', async() => {
  const dir = writeDocs()
  const userDataDir = path.join(dir, 'profile')
  const { app, page } = await launchElectron([path.join(dir, 'index.md'), path.join(dir, 'c.md')], {
    userDataDir,
    suppressErrorDialog: true,
    preferences: { language: 'en', defaultOpenMode: 'read' }
  })
  const grip = (index: number) => pane(page, index).getByRole('button', { name: 'Drag pane' })
  const focused = page.locator('.document-pane.is-focused')
  const quarters = page.getByRole('button', { name: 'Split into Quarters' })
  let running = app
  try {
    await waitForEditor(page)
    await page.locator('.tabs-container > li').filter({ hasText: 'index.md' }).click()
    await quarters.click()
    await followLink(page, 'Bee')
    await expect.poll(() => paneTitles(page)).toEqual(['index.md', 'b.md', '', ''])

    await grip(0).dragTo(pane(page, 1).locator('.pane-body'))
    await expect.poll(() => paneTitles(page)).toEqual(['b.md', 'index.md', '', ''])
    await expect(focused).toHaveAttribute('data-pane', '1')
    await expect(pane(page, 1).getByRole('listitem', { name: 'c.md', exact: true })).toBeVisible()

    await grip(0).dragTo(pane(page, 3).locator('.pane-body'))
    await expect.poll(() => paneTitles(page)).toEqual(['', 'index.md', '', 'b.md'])
    await expect(focused).toHaveAttribute('data-pane', '1')
    await expectNoRendererErrors(app)

    await pane(page, 3).getByText('B doc', { exact: true }).click()
    await expect(focused).toHaveAttribute('data-pane', '3')
    await quarters.click()
    await expect(page.locator('.document-pane')).toHaveCount(1)
    await expect(page.locator('.tabs-container > li')).toHaveText(['b.md'])
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userDataDir, 'state', 'application-state.json'), 'utf8'))
      .session.windows[0].layout.panes.collapsedPanes?.['']?.visibleSlots).toEqual([3])
    await app.close()

    const restored = await launchElectron([], { userDataDir, suppressErrorDialog: true })
    running = restored.app
    await expect(restored.page.locator('.tabs-container > li')).toHaveText(['b.md'])
    await restored.page.getByRole('button', { name: 'Split into Quarters' }).click()
    await expect.poll(() => paneTitles(restored.page)).toEqual(['', 'index.md', '', 'b.md'])
    await expect(restored.page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '3')
    await expect(pane(restored.page, 1).getByRole('listitem', { name: 'c.md', exact: true })).toBeVisible()
    await expectNoRendererErrors(restored.app)
  } finally {
    await running.close().catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('switching folders from the rail sets panes aside and restores them', async() => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'markspec-pane-folders-'))
  const alpha = path.join(fixture, 'alpha')
  const beta = path.join(fixture, 'beta')
  for (const [dir, names] of [[alpha, ['a1.md', 'a2.md']], [beta, ['b1.md']]] as const) {
    fs.mkdirSync(dir)
    for (const name of names) fs.writeFileSync(path.join(dir, name), `# ${name}\n`)
  }
  const { app, page } = await launchElectron([alpha], {
    windowLayout: { showSideBar: true, showTabBar: true },
    preferences: { language: 'en', openFilesInPreviewMode: false, autoRevealInSidebar: false, openFolderInNewWindow: false }
  })
  const fromTree = (name: string) => page.locator('.project-tree .side-bar-file').filter({ hasText: name }).dblclick()
  const icons = page.locator('.folder-rail__item')
  try {
    await fromTree('a1.md')
    await page.getByRole('button', { name: 'Split into Halves' }).click()
    await fromTree('a2.md')
    await expect.poll(() => paneTitles(page)).toEqual(['a1.md', 'a2.md'])

    await app.evaluate(({ dialog }, selected) => {
      dialog.showOpenDialog = async() => ({ canceled: false, filePaths: [selected] })
    }, beta)
    await page.locator('.folder-rail .add-folder-button').click()
    await expect(icons).toHaveCount(2)
    // Adding a folder selects it; clicking the active icon again would close the file pane.
    await expect(icons.filter({ hasText: 'B' })).toHaveAttribute('aria-current', 'true')
    // A folder with no open documents shows the empty window instead of panes.
    await expect.poll(() => paneTitles(page)).toEqual([])
    await fromTree('b1.md')
    await expect.poll(() => paneTitles(page)).toEqual(['b1.md', ''])

    await icons.filter({ hasText: 'A' }).click()
    await expect.poll(() => paneTitles(page)).toEqual(['a1.md', 'a2.md'])
    await expect(pane(page, 1).locator('h1')).toContainText('a2.md')

    await icons.filter({ hasText: 'B' }).click()
    await expect.poll(() => paneTitles(page)).toEqual(['b1.md', ''])

    // The set-aside panes are saved with the window.
    const userData = await app.evaluate(({ app }) => app.getPath('userData'))
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'state', 'application-state.json'), 'utf8'))
      .session.windows[0].layout.panes.folderPanes[alpha]?.documentIds.length).toBe(2)
    await expect(page.locator('.el-notification')).toHaveCount(0)
    await expectNoRendererErrors(app)
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(fixture, { recursive: true, force: true })
  }
})

test('Source and Preview and the pane layouts replace each other', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([path.join(dir, 'index.md')], { preferences: { language: 'en' } })
  const halves = page.getByRole('button', { name: 'Split into Halves' })
  const split = page.getByRole('button', { name: 'Source and Preview' })
  const source = page.getByRole('button', { name: /^Source Code Mode/ })
  try {
    await waitForEditor(page)
    await split.click()
    await expect(page.locator('.split-preview')).toBeVisible()

    await halves.click()
    await expect(page.locator('.split-preview')).toHaveCount(0)
    await expect(page.locator('.source-code')).toHaveCount(0)
    await expect(page.locator('.document-pane')).toHaveCount(2)

    await split.click()
    await expect(page.locator('.split-preview')).toBeVisible()
    await expect(page.locator('.document-pane')).toHaveCount(1)
    await expect(halves).toHaveAttribute('aria-pressed', 'false')

    await source.click()
    await split.click()
    await expect(page.locator('.split-preview')).toBeVisible()
    await halves.click()
    await expect(page.locator('.split-preview')).toHaveCount(0)
    await expect(source).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.document-pane')).toHaveCount(2)
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('closing Source and Preview brings back the panes it replaced', async() => {
  const dir = writeDocs()
  const { app, page } = await launchElectron([path.join(dir, 'index.md')], {
    preferences: { language: 'en', defaultOpenMode: 'read' }
  })
  const quarters = page.getByRole('button', { name: 'Split into Quarters' })
  const split = page.getByRole('button', { name: 'Source and Preview' })
  const reading = page.getByRole('button', { name: /^Reading Mode/ })
  try {
    await waitForEditor(page)
    await waitForMenuReady(app)
    await quarters.click()
    await followLink(page, 'Bee')
    await expect(pane(page, 1).locator('h1')).toContainText('B doc')
    await pane(page, 1).getByRole('link', { name: 'On to Cee' }).click()
    await expect(pane(page, 2).locator('h1')).toContainText('C doc')
    expect(await paneTitles(page)).toEqual(['index.md', 'b.md', 'c.md', ''])
    await expect(reading).toHaveAttribute('aria-pressed', 'true')

    await split.click()
    await expect(page.locator('.split-preview')).toBeVisible()
    await expect(page.locator('.document-pane')).toHaveCount(1)

    await split.click()
    await expect(page.locator('.split-preview')).toHaveCount(0)
    await expect(reading).toHaveAttribute('aria-pressed', 'true')
    await expect(quarters).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.document-pane')).toHaveCount(4)
    expect(await paneTitles(page)).toEqual(['index.md', 'b.md', 'c.md', ''])
    await expect(page.locator('.document-pane.is-focused')).toHaveAttribute('data-pane', '0')
    await expectNoRendererErrors(app)
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
