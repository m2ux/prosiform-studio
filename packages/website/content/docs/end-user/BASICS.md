# Basics

## Getting started

Prosiform Studio is a realtime preview editor for markdown with various markdown extensions. You can simply write and edit text and Prosiform Studio hides all unnecessary syntax elements. You can see [key bindings](KEYBINDINGS.md) or command palette (<kbd>CmdOrCtrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>) for all available commands or start a new line and type `/` to get an overlay with available text elements. Prosiform Studio provides a minimal and simple interface and in the next sections you can learn more about the interface and features.

![](../assets/marktext-default.png)

### Interface

#### Toggle sidebar

Toggle the sidebar with <kbd>CmdOrCtrl</kbd>+<kbd>J</kbd>. It contains the filesystem explorer and find-in-files search.

The document outline is independent of the sidebar. Use `View → Show Table of Contents` or <kbd>CmdOrCtrl</kbd>+<kbd>K</kbd> to expand or collapse it. When expanded, it occupies a separate column even in narrow windows. Choose its left or right position in Preferences → General → Sidebar, and drag the divider beside the editor to resize it. If the columns cannot fit, scroll the workspace horizontally to keep the document readable. When collapsed, hover or focus its icon to preview the outline in a floating panel. Documents without headings show an empty state in the outline.

#### Toggle tabs

Prosiform Studio can be used as a single editor but opens all files in a separate tab. Tabs can be shown or hidden through the View menu and reordered by drag and drop. The shortcut is <kbd>Option</kbd>+<kbd>Command</kbd>+<kbd>B</kbd> on macOS and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> on Linux and Windows.

**Want to use tabs without showing them?**

You can hide the tab bar from the title bar or the View menu and use key bindings such as <kbd>Ctrl</kbd>+<kbd>Tab</kbd> to cycle through tabs.

![](../assets/marktext-interface-1.png)

#### Switch between editor modes

Use the View menu to switch between the WYSIWYG and source-code editor. The shortcut is <kbd>Option</kbd>+<kbd>Command</kbd>+<kbd>S</kbd> on macOS and <kbd>Ctrl</kbd>+<kbd>E</kbd> on Linux and Windows. The realtime preview editor is the default editor with many features. A detailed overview of all features can be found [here](EDITING.md).

The mode buttons at the right of the title bar show which mode the document is in, with exactly one selected: Reading Mode, WYSIWYG Editing, Source Code Mode, or Source and Preview. Switching Reading Mode or Source Code Mode off returns to WYSIWYG Editing.

The Source and Preview button opens the source-code editor beside a rendered, read-only preview that follows your edits and your scrolling. Select Source Code Mode to keep only the source, or Source and Preview again to return to the mode you had selected when you opened it. Each window remembers the mode.

#### Split the window into panes

The Split into Halves and Split into Quarters buttons at the right of the title bar show documents side by side, in two panes or a 2×2 grid. Each pane has its own tab bar listing the documents it has shown, and a document's tab moves to whichever pane shows it. The focused pane, whose active tab is underlined in the accent colour, holds the document you edit; the other panes show read-only renders that update as you type. Click a pane's text or one of its tabs to edit that document there. Switching, cycling and closing tabs, including Close Others, Close Saved and Close All, act on that pane's tabs. Drag a tab onto another pane's tab bar to move the document to that pane. Each folder keeps its own panes: selecting another folder in the folder rail sets the panes aside, and selecting the folder again brings them back. A document you open while a pane is empty goes into that pane instead of replacing the one you are editing.

Use Rotate Panes in the title bar to swap the two halves or move each quarter to the next position, wrapping the fourth to the first. Tab bars, focus and scroll positions move with their panes.

Following a link to a local file opens it in the pane after the one the link is in, so the document you are reading stays in place. With halves, links open in the other half. With quarters, a link in the first pane opens in the second, a link there opens in the third, and so on, wrapping from the fourth pane back to the first, so you can follow a chain of links across the panes. Select the active layout button again to return to one pane. Source and Preview and the pane layouts replace each other: closing Source and Preview brings back the panes it replaced. Each window remembers its panes.

#### Typewriter and focus mode

Use <kbd>CmdOrCtrl</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd> for focus mode. Typewriter mode uses <kbd>Option</kbd>+<kbd>Command</kbd>+<kbd>T</kbd> on macOS and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd> on Linux and Windows.

<h4 align="center">:smile_cat:Edit modes:dog:</h4>

|        Source Code        |          Typewriter           |          Focus           |
| :-----------------------: | :---------------------------: | :----------------------: |
| ![](../assets/source.gif) | ![](../assets/typewriter.gif) | ![](../assets/focus.gif) |

## Open and modify markdown files

### Open your first file

You can use the menu `File -> Open File` or press <kbd>CmdOrCtrl</kbd>+<kbd>O</kbd> to open a file dialog to choose a markdown file. Another way to is to launch Prosiform Studio with directories or files via command line.

### Save your edited file

After some modifications you can save your file via <kbd>CmdOrCtrl</kbd>+<kbd>S</kbd> or use _save as_ to use a different file name.

### Open a directory

Prosiform Studio also has support to open a directory via <kbd>CmdOrCtrl</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> through the File menu. After opening a directory, the sidebar tree shows supported files and directories, subject to watcher exclusions. The tree view allows you to open further files, browse and modify files or directories inside the opened root directory. You can also use quick open (<kbd>CmdOrCtrl</kbd>+<kbd>P</kbd>) to quickly open a file from the opened root directory or editor and navigate via arrow keys or select a file via mouse. Quick open lists recently opened files first, followed by matching files from the opened folder. The File → Open Recent → Search Recent… menu opens a dedicated picker for recently opened files and folders (macOS: <kbd>Control</kbd>+<kbd>R</kbd>). Use the sidebar search control to find text in files.

![](../assets/marktext-interface-2.png)

### Move files and folders

In the 0.24.0 development version, drag a file or subfolder onto another folder in the same sidebar root, then confirm the move. Drop onto the empty space below the tree to move an item back to the folder's top level. Hover over a collapsed folder to expand it, or hold near the tree's upper or lower edge to scroll. Dropping onto a file moves the dragged item into that file's parent folder; the receiving folder is highlighted during the drag. Moving a folder includes all its contents, including resources hidden from the sidebar.

This changes the actual location on disk. Open documents keep their edits and save to the new path. Relative links and image paths are not rewritten and may need updating. Existing destination names are never intentionally replaced or merged. Close affected documents in other Prosiform Studio windows before moving them. Multiple selections, cross-root or cross-volume moves, linked paths, drag-to-copy and custom ordering are not supported by this interaction.

### Preview tabs

Since 0.23.0, single-clicking a sidebar file opens it in a reusable preview tab by default. Opening another sidebar file replaces that preview. Double-click the file or edit its content to keep the tab open. Disable `openFilesInPreviewMode` under Preferences → General if every sidebar file should open in a regular tab.

Preview tabs describe how tabs are reused; the document's Reading Mode is a separate setting.

### Multiple folders in one window

> [!NOTE]
> Multiple folder roots and the resizable Opened Files section are available in the 0.24.0 development version.

Use `File → Add Folder…`, the plus button on the folder rail, or the command palette's **Add Folder…** command to add a folder to the current window. Each folder gets an icon on the folder rail, the narrow strip at the window edge beside the file pane. The icon shows the first letter of the folder's name, and the icons are colored along a gradient so they are easy to tell apart.

Right-click a subfolder in the file pane and choose **Add Folder** to pin it to the rail and show its contents.

The **Home** icon at the top of the rail opens your OS home directory by default. Opening a Markdown file from your file manager or the command line sets Home to that file's folder. When you open several files together, Home uses the folder of the first existing file. You can also right-click a folder in the file pane and choose **Set as Home**. Right-click the **Home** icon and choose **Previous Home** to restore the last location or **Reset Home to Default** to restore the OS home directory. Prosiform Studio remembers both Home locations across restarts.

Right-click a folder rail icon and clear **Show Hidden Files** to hide dot-prefixed files and folders in the file pane. Prosiform Studio remembers this setting across restarts.

Select a folder's icon to show its files in the file pane. Each folder keeps its own set of tabs: files inside a folder open in its tab set, and untitled documents or files from outside every folder join the folder that is selected when you open them. Selecting another icon switches both the file list and the tabs, and returns to the tab you last used in that folder; the other folders' tabs stay open in the background. Selecting the current folder's icon again collapses or expands the file pane; a ring around the icon shows the pane is open. While the pane is collapsed, hover over or focus the current folder's icon to preview the pane. Opening a file that belongs to another folder, for example from Quick Open, switches to that folder.

Right-click a folder's icon for its context menu, which can create files, remove the folder from the window (this does not delete it from disk), or retry an unavailable folder. When a folder is removed, its open tabs move to the folder that takes its place on the rail. Session restoration restores every folder, its collapsed directories and the folder each tab belongs to.

The folder rail follows the file pane to the left or right edge of the window. Themes can recolor the icons by setting `--folderRailStartColor` and `--folderRailEndColor` in **Custom CSS**.

Find in files searches across available roots. When Opened Files is expanded and contains more than four tabs, drag the divider beneath it to adjust the section's maximum height.

### Reading Mode

Since 0.23.0, Reading Mode applies to each document tab separately. Toggle it from the View menu or the Reading Mode button at the right of the title bar. Use <kbd>Control</kbd>+<kbd>Command</kbd>+<kbd>R</kbd> on macOS or <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>R</kbd> on Linux and Windows.

Reading Mode allows selection, copying and navigation while preventing document edits. Enabling it keeps unsaved changes in memory and pauses autosave for that tab; return to Edit Mode to continue editing and saving. It does not change the file's permissions on disk.

Existing documents open in Reading Mode by default. Set `defaultOpenMode` in Preferences → General to `edit` to open them for editing instead; new and untitled documents always open for editing. The [CLI](CLI.md) also accepts `--read-only` for a specific invocation.

### Preview a link

Rest the pointer on a local text link or a link to a heading in the same document for one second to open a preview. This works while reading or editing, in the split panes, and on clickable nodes in Mermaid diagrams. A Markdown heading link shows its section. A link without a `#fragment` shows the file from the start. The header shows the link's title and target, and notes when the file or section is missing. When a Markdown fragment names no heading, the pane shows the whole file at the element it names.

Rest on a link inside a pane to open another pane beside it, so you can follow a chain of references. The panes move with their source links when you scroll the document. Moving back into an earlier pane closes the panes opened from it. Move the pointer away to dismiss the panes after a short delay, or press <kbd>Escape</kbd> to dismiss them immediately. Clicking a link still follows it.

Links to folders show their immediate contents, up to 200 entries. Hover over a subfolder or text file in the list to open its preview.

Resting on a link to a web page shows a card with the site's icon and name and an **Open** button that opens the page in your browser. Preview panes and cards replace native link tooltips. Reading Mode shows a target tooltip for links without a preview. Linked nodes in Mermaid diagrams underline their label while the pointer is over them.

### Configuration files

Open a `.json`, `.yaml`, `.yml`, or `.toml` file from the file pane, **Open File**, or a local link. Use the mode icons in the title bar or **View → Configuration Modes**.

- **Preview** opens by default and groups the data into collapsible sections, lists and tables.
- **WYSIWYG** uses the same layout. Click a value to edit it in place. Enter applies a single-line edit and Escape cancels. Use Ctrl+Enter (⌘+Enter on macOS) to apply a multiline edit.
- **Edit** shows highlighted source with a folding gutter. Use it to change keys, value types or the document’s structure. An explicitly read-only tab allows source inspection with editing disabled.

Use the normal save and undo commands for the same draft in every mode. Close a tab before changing its filename between Markdown and a configuration format. In a whole-file link preview, hover over a path to preview its target relative to the configuration file. Web addresses use the same preview settings as Markdown links.

A Structured Keys link such as `[Review cap](policy.yaml#/review/cap)` selects a value in a `.yaml` or `.json` file. Hover to see the value as JSON, including quotes around strings. Click in Reading Mode or Ctrl-click (⌘-click on macOS) while editing to reveal the key. Each step names an exact mapping key. Use `~1` for a slash and `~0` for a tilde. Wrap a destination containing spaces in angle brackets, as in `[Review cap](<my policy.yaml#/review/cap>)`.

Studio follows the substitutions recorded by the latest successful bundle generation in that window. For a link outside that selection, Studio checks the document’s default substitution pairs. If the default preset declares `data.files`, it must list both the requested file and its replacement. An unresolved pointer or missing key gives an error.

### Document statistics

Hover over the title-bar counter to see words, paragraphs, characters, characters including spaces and an approximate language-model token count, along with file creation and modification times when available. With a selection, counts show the selection followed by the whole document. Click the counter to cycle the metric displayed in the title bar.

When a folder is open, the popover also lists the current folder and each subfolder down to the one holding the selection in the file pane, or the current document when nothing is selected there. Each folder shows the approximate tokens and the number of Markdown files it contains, subfolders included. It uses the same file search and exclusions as Quick Open, counts unsaved edits in open tabs, and recalculates each time the popover opens. Token counts assume about four characters per token, or one per Chinese, Japanese or Korean character; real counts differ between models.

## Themes

Follow System Theme is enabled on first launch. To choose a fixed theme from the Theme menu, disable Follow System Theme first. Alternatively, keep it enabled and choose the light and dark theme variants in Preferences → Theme.

## Preferences

Use the settings window for exposed preferences, or edit `preferences.json` in the [application data directory](APPLICATION_DATA_DIRECTORY.md). Detailed information about the preference file can be found [here](PREFERENCES.md).

- General application settings
- Settings that control the editor appearance
- Markdown related settings
- The application theme
- Options how images are handled

![](../assets/marktext-settings.png)
