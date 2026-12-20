import { type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import * as actions from '../actions/view'
import { t } from '../../i18n'
import type Keybindings from '../../keyboard/shortcutHandler'
import type Preference from '../../preferences'

// [i18nLabelKey, editorLineWidth]; '' leaves the width to the theme.
const PAGE_WIDTHS: ReadonlyArray<readonly [string, string]> = [
  ['pageWidthDefault', ''],
  ['pageWidthNarrow', '60ch'],
  ['pageWidthMedium', '80ch'],
  ['pageWidthWide', '120ch'],
  ['pageWidthFull', '100%']
]

const pageWidthMenu = (current: string): MenuItemConstructorOptions => {
  const isPreset = PAGE_WIDTHS.some(([, value]) => value === current)
  const submenu: MenuItemConstructorOptions[] = PAGE_WIDTHS.map(([labelKey, value]) => ({
    id: labelKey,
    label: t(`menu.view.${labelKey}`),
    type: 'radio',
    checked: value === current,
    click() {
      actions.setPageWidth(value)
    }
  }))
  // A radio group needs a checked member, so a width set in Preferences gets its own entry.
  if (!isPreset) {
    submenu.push({
      id: 'pageWidthCurrent',
      label: t('menu.view.pageWidthCurrent', { value: current }),
      type: 'radio',
      checked: true,
      click() {
        actions.openPageWidthPreference()
      }
    })
  }
  submenu.push(
    { type: 'separator' },
    {
      label: t('menu.view.pageWidthCustom'),
      click() {
        actions.openPageWidthPreference()
      }
    }
  )
  return { id: 'pageWidthMenu', label: t('menu.view.pageWidth'), submenu }
}

type Side = 'left' | 'right'

// The contents pane always sits between the file pane and the document when they share a side.
const panePositionsMenu = (fileSide: Side, contentsSide: Side): MenuItemConstructorOptions => {
  const radio = (id: string, key: string, checked: boolean, choose: () => void): MenuItemConstructorOptions => ({
    id,
    label: t(`menu.view.${key}`),
    type: 'radio',
    checked,
    click: choose
  })
  return {
    id: 'panePositionsMenu',
    label: t('menu.view.panePositions'),
    submenu: [
      radio('filePaneLeft', 'filePaneLeft', fileSide === 'left', () => actions.setPanePosition('sideBarPosition', 'left')),
      radio('filePaneRight', 'filePaneRight', fileSide === 'right', () => actions.setPanePosition('sideBarPosition', 'right')),
      { type: 'separator' },
      // Separate radio group: a separator ends the group above.
      radio('contentsPaneLeft', 'contentsPaneLeft', contentsSide === 'left', () => actions.setPanePosition('tocPosition', 'left')),
      radio('contentsPaneRight', 'contentsPaneRight', contentsSide === 'right', () => actions.setPanePosition('tocPosition', 'right'))
    ]
  }
}

export default function(keybindings: Keybindings, preferences: Preference): MenuItemConstructorOptions {
  const editorLineWidth = preferences.getItem<string>('editorLineWidth') ?? ''
  const frontmatterCollapsed = preferences.getItem<boolean>('frontmatterCollapsed') ?? false
  const sideBarPosition = preferences.getItem<Side>('sideBarPosition') === 'right' ? 'right' : 'left'
  const tocPosition = preferences.getItem<Side>('tocPosition') === 'right' ? 'right' : 'left'
  const submenu: MenuItemConstructorOptions[] = [
    {
      label: t('menu.view.commandPalette'),
      accelerator: keybindings.getAccelerator('view.command-palette') ?? undefined,
      click(_menuItem, focusedWindow) {
        actions.showCommandPalette(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      type: 'separator'
    },
    {
      id: 'readOnlyModeMenuItem',
      label: t('readingMode.title'),
      type: 'checkbox',
      accelerator: keybindings.getAccelerator('view.read-only-mode') ?? undefined,
      click(_item, focusedWindow) {
        ;(focusedWindow as BrowserWindow | undefined)?.webContents.send('mt::toggle-read-only')
      }
    },
    {
      id: 'sourceCodeModeMenuItem',
      label: t('menu.view.sourceCodeMode'),
      accelerator: keybindings.getAccelerator('view.source-code-mode') ?? undefined,
      type: 'checkbox',
      checked: false,
      click(_item, focusedWindow) {
        actions.toggleSourceCodeMode(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      label: t('configModes.title'),
      submenu: (['preview', 'wysiwyg', 'edit'] as const).map(mode => ({
        label: t('configModes.' + mode),
        click(_item, window) {
          ;(window as BrowserWindow | undefined)?.webContents.send('mt::configuration-mode', mode)
        }
      }))
    },
    {
      id: 'typewriterModeMenuItem',
      label: t('menu.view.typewriterMode'),
      accelerator: keybindings.getAccelerator('view.typewriter-mode') ?? undefined,
      type: 'checkbox',
      checked: false,
      click(_item, focusedWindow) {
        actions.toggleTypewriterMode(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      id: 'focusModeMenuItem',
      label: t('menu.view.focusMode'),
      accelerator: keybindings.getAccelerator('view.focus-mode') ?? undefined,
      type: 'checkbox',
      checked: false,
      click(_item, focusedWindow) {
        actions.toggleFocusMode(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      type: 'separator'
    },
    {
      label: t('menu.view.toggleSidebar'),
      id: 'sideBarMenuItem',
      accelerator: keybindings.getAccelerator('view.toggle-sidebar') ?? undefined,
      type: 'checkbox',
      checked: false,
      click(_item, focusedWindow) {
        actions.toggleSidebar(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      label: t('menu.view.toggleTabbar'),
      id: 'tabBarMenuItem',
      accelerator: keybindings.getAccelerator('view.toggle-tabbar') ?? undefined,
      type: 'checkbox',
      checked: true,
      click(_item, focusedWindow) {
        actions.toggleTabBar(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      label: t('menu.view.toggleTableOfContents'),
      id: 'tocMenuItem',
      type: 'checkbox',
      checked: true,
      accelerator: keybindings.getAccelerator('view.toggle-toc') ?? undefined,
      click(_, focusedWindow) {
        actions.showTableOfContents(focusedWindow as BrowserWindow | undefined)
      }
    },
    {
      label: t('bundles.outputPanel'),
      id: 'bundleOutputMenuItem',
      type: 'checkbox',
      checked: false,
      click(_item, focusedWindow) {
        actions.toggleBundleOutput(focusedWindow as BrowserWindow | undefined)
      }
    },
    panePositionsMenu(sideBarPosition, tocPosition),
    pageWidthMenu(editorLineWidth),
    {
      id: 'frontmatterCollapsedMenuItem',
      label: t('menu.view.collapseMetadata'),
      type: 'checkbox',
      checked: frontmatterCollapsed,
      // The menu is rebuilt whenever this preference changes, so the captured value is current.
      click() {
        actions.setFrontmatterCollapsed(!frontmatterCollapsed)
      }
    },
    {
      type: 'separator'
    },
    {
      label: t('menu.view.reloadImages'),
      accelerator: keybindings.getAccelerator('view.reload-images') ?? undefined,
      click(_item, focusedWindow) {
        actions.reloadImageCache(focusedWindow as BrowserWindow | undefined)
      }
    }
  ]

  const viewMenu: MenuItemConstructorOptions = {
    label: t('menu.view.view'),
    submenu
  }

  if (global.MARKTEXT_DEBUG) {
    submenu.push({
      type: 'separator'
    })
    submenu.push({
      label: t('menu.view.showDeveloperTools'),
      accelerator: keybindings.getAccelerator('view.toggle-dev-tools') ?? undefined,
      click(_item, win) {
        actions.debugToggleDevTools(win as BrowserWindow | undefined)
      }
    })
    submenu.push({
      label: t('menu.view.reloadWindow'),
      accelerator: keybindings.getAccelerator('view.dev-reload') ?? undefined,
      click(_item, focusedWindow) {
        actions.debugReloadWindow(focusedWindow as BrowserWindow | undefined)
      }
    })
  }

  return viewMenu
}
