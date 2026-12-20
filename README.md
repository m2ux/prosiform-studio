<p align="center"><img src="packages/desktop/static/icon.svg" alt="" width="80" height="80"></p>

<h1 align="center">Prosiform Studio</h1>

<p align="center">
  <strong>A Markdown editor for agent specs, skills, and instructions.</strong><br>
  <sub>Linux · macOS · Windows</sub>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <a href="https://github.com/marktext/marktext"><img src="https://img.shields.io/badge/fork%20of-MarkText-555.svg" alt="Fork of MarkText"></a>
</p>

![The editor showing a folder rail, an agent skill in source and preview, and GitHub alerts](docs/assets/markspec.png)

## Why Prosiform Studio

Agentic development runs on Markdown: agent guides, skills, rules, specs, prompts and procedures. These files are read by people and by models, live in folders beside the code, and have to fit in a model's context. Prosiform Studio keeps MarkText's fast, clean editor and adapts it to that work.

## Key Features

### Read and compare documents

- **Reading Mode on open.** Existing documents open in Reading Mode by default. Switch between Reading Mode, WYSIWYG Editing, Source Code Mode, and Source and Preview from the title bar.
- **Source and Preview.** Edit Markdown beside a live, read-only render. Close the split to restore the editor mode and pane layout you had open.
- **Halves and Quarters.** Compare up to four documents. Follow a local link into the next pane, or rotate the panes while keeping each pane's tabs, focus, and scroll position.

### Preview links without leaving the document

- **Local files and folders.** Hover over a link to read a Markdown heading's section, inspect a linked text file, or browse a folder's immediate contents. Follow nested previews across Markdown links and linked Mermaid nodes.
- **Configuration files.** Browse JSON, YAML, and TOML alongside Markdown and open highlighted, read-only source tabs. Hover over a [Structured Keys link](packages/website/content/docs/end-user/BASICS.md#configuration-files) to inspect its value, then follow it to the key.
- **Web links.** See a site card on hover, with richer previews for allowlisted URLs, including remote Markdown and GitHub folders.

### Work across folders

- **Folder rail.** Each workspace folder keeps its own file list, tabs, and pane layout. The title bar toggles the tab bar, and the file pane watches visible directories for changes on demand.

### Write and edit agent files

- **Document and folder token estimates.** Check the approximate language-model tokens in a selection, document, or folder tree, including unsaved edits in open tabs.
- **Editable front matter tables.** View YAML and JSON front matter as tables in Reading Mode and while editing. Edit YAML values in place, or open the source to change the structure.
- **Markdown rendering.** GitHub alerts are enabled by default and render inside list items. Markdown links inside inline code are clickable.
- **Reading and source controls.** Choose a page width, zoom in Reading or Source Code Mode, and use the full-width source editor. Cadmium Prism uses grey-graded headings.

See the [user guide](packages/website/content/docs/end-user/BASICS.md) for pane and preview controls, or the [changelog](packages/website/content/docs/CHANGELOG.md) for changes by release.

## Core editing features

- Realtime preview (WYSIWYG) editing in a distraction-free interface.
- [CommonMark](https://spec.commonmark.org) and [GitHub Flavored Markdown](https://github.github.com/gfm/), with selective [Pandoc Markdown](https://pandoc.org/MANUAL.html#pandocs-markdown) support.
- Math (KaTeX), Mermaid and PlantUML diagrams, front matter and emoji.
- Export to HTML and PDF.
- Many themes, plus source code, typewriter and focus modes.
- Pasting images directly from the clipboard.

## Install

Download the installer for your platform from the [latest release](https://github.com/m2ux/prosiform-studio/releases/latest):

| Platform | Files                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux    | `prosiform-studio-linux-*.AppImage`, `.rpm`, `.snap` or `.tar.gz`, or `markspec_*_amd64.deb` / `markspec_*_arm64.deb` for Ubuntu and Debian |
| macOS    | `prosiform-studio-mac-x64-*.dmg` for Intel Macs, and for Apple silicon Macs under Rosetta 2                                                 |
| Windows  | `prosiform-studio-win-x64-*-setup.exe` or `prosiform-studio-win-arm64-*-setup.exe`                                                          |

Each release lists the SHA-256 of every file in `SHA256SUMS.txt`. Prosiform Studio checks this repository's releases for updates.

Prosiform Studio was released as MarkSpec up to version 0.8.2. To upgrade those installs in place, the Debian package, the `markspec` command, the macOS app bundle `MarkSpec.app` and the `MarkSpec` profile folder keep that name, so an upgrade opens your existing preferences, sessions and workspaces. If no profile exists yet, the app can copy preferences, sessions and keybindings from an installed MarkText profile.

> [!WARNING]
> macOS builds are not signed. After moving Prosiform Studio to Applications, clear the quarantine flag on its bundle, `MarkSpec.app`, once with `xattr -d com.apple.quarantine /Applications/MarkSpec.app`.
>
> Homebrew, Chocolatey, Winget, the Snap Store and other package stores install MarkText, not Prosiform Studio.

To build from source instead:

```bash
git clone https://github.com/m2ux/prosiform-studio.git
cd prosiform-studio
pnpm install
pnpm run dev          # run in development mode
pnpm run build:linux  # or build:mac / build:win to package an installer
```

You need Node.js 22.12 or later and pnpm 10. Platform prerequisites are in the [build guide](packages/website/content/docs/dev/BUILD.md).

## Documentation

- [User documentation](packages/website/content/docs/end-user/)
- [Developer documentation](packages/website/content/docs/dev/)
- [Contributor guide for AI agents](AGENTS.md)

## Contributing

Issues and pull requests are welcome in [this repository](https://github.com/m2ux/prosiform-studio). Please run `pnpm run lint`, `pnpm run typecheck` and `pnpm run test` before opening a pull request.

## Acknowledgements

Prosiform Studio exists because of MarkText and the people who built it.

- MarkText was created by [Luo Ran (Jocs)](https://github.com/Jocs).
- It is developed by the [MarkText contributors](https://github.com/marktext/marktext/graphs/contributors), whose work makes up most of this codebase.
- The editor engine, [Muya](https://github.com/marktext/muya), comes from the same community.

Prosiform Studio keeps MarkText's full commit history, so each contributor's work stays attributed to them. Please support the upstream project at [github.com/marktext/marktext](https://github.com/marktext/marktext).

## License

Prosiform Studio is released under the [MIT License](LICENSE). The original copyright notices for Luo Ran and the MarkText contributors are kept unchanged, as the license requires. Third-party components keep their own licenses. The [Prosiform mark](packages/desktop/static/icon.svg) is distributed with its [Apache License 2.0 attribution](packages/desktop/static/icon.LICENSE).
