# Configuration files and Structured Keys

[Studio #115](https://github.com/m2ux/prosiform-studio/issues/115) targets develop. Configuration tabs are view-only.

| Work | Files under packages/desktop | Verification |
| --- | --- | --- |
| Resolve typed values, source ranges and active substitutions | src/main/filesystem/structured*.ts, test/unit/specs/structured*.spec.ts | AC3–5. Test escaping, exact keys, substitutions and errors. |
| List and open configuration files | src/shared/markdownExtensions.ts, src/main/filesystem/{watcher,markdown}.ts, src/renderer/src/{store/treeCtrl.ts,components/sideBar/treeFile.vue}, file pane tests | AC7–8. Test initial listing, updates, exclusions and opening. |
| Show highlighted source and connect both link gestures | Main menu and IPC, shared types, bundle selection, renderer store, editor and preview components, desktop E2E tests | AC1–2, AC4–6, AC8. Exercise both views, preset selection, missing targets, whole files, Open File and the file pane. |

## Verification

[Studio revision 3c66dd6](https://github.com/m2ux/prosiform-studio/commit/3c66dd6983c97ada3d80178f065915198864770d) on Linux, with Node 22.22.1 and pnpm 10.33.4.

### Desktop unit tests

The desktop suite passed 1,915 tests across 167 files, with two tests skipped. The resolver tests cover percent decoding, exact mapping keys, escaped slashes and tildes, typed values, ambiguous sources and unresolved targets. The integration tests check preset isolation by window and writer. The watcher tests cover initial listing, live additions, changes, exclusions and sorting.

### Build and static checks

The desktop build and typecheck passed. Lint reported 156 warnings and zero errors. Translation validation found all 891 keys in each of the 14 locales.

### Configuration tabs

The four configuration file Playwright tests passed on a private Xvfb display. Reading and editing both preview and reveal strings, numbers, mappings and sequences. Missing files, missing keys and malformed pointers report errors. Bare links, the file pane and Open File each open highlighted, read-only source for JSON, YAML, YML and TOML.

### Active preset

The preset Playwright test passed with the Prosiform [source build at 42bb194](https://github.com/m2ux/prosiform/commit/42bb1946b3acb9b461bbf2d921831eca29f28b31). Before generation, policy.json#/review/cap showed 5. After generating with the review preset, hover showed 12 and activation highlighted chosen in trial.yaml. The system pf executable rejects the data field. The native test skips when pf is absent or reports that unsupported field. Resolver integration runs independently of pf.

## Regression and CI results

All 41 local Electron tests passed on a private display. They cover configuration files and presets, document panes, hover previews, anchor navigation, folder statistics, icons, pane collapse and workspace files.

[PR #116](https://github.com/m2ux/prosiform-studio/pull/116) passed all 12 checks at 3c66dd6983c97ada3d80178f065915198864770d.

- [Desktop end-to-end suite](https://github.com/m2ux/prosiform-studio/actions/runs/50613275173) passed 790 tests with seven skipped.
- [Linux and Windows tests](https://github.com/m2ux/prosiform-studio/actions/runs/50613275128), [lint](https://github.com/m2ux/prosiform-studio/actions/runs/50613275188) and [website validation](https://github.com/m2ux/prosiform-studio/actions/runs/50613275192) passed.
- [PR Build](https://github.com/m2ux/prosiform-studio/actions/runs/50613275168) passed for five platform targets, including the updater metadata check.

## Plan decisions

The user confirmed view-only tabs. No scope changes were made or deferred.

## Five-pass review

[PR #116](https://github.com/m2ux/prosiform-studio/pull/116) targets develop at af761d3f, also the merge base. Review started on 3c66dd6 in a clean worktree and finished on [b6448ca18](https://github.com/m2ux/prosiform-studio/commit/b6448ca186fa6bf702056fe186619c94a1ce1ae3). The following anchors refer to the original revision under packages/desktop/src.

| Severity | Pass | Reproduction and resolution | Regression check |
| --- | --- | --- | --- |
| High | 3 | At main/applicationState/sessionHost.ts:1248 and 1416, Save As and rename could give an editable tab a configuration path. At line 1522, recovery could recreate a deleted configuration. Reject cross-format rebinding and exclude these files from save and deleted-file recovery. | Electron tests exercise Save As, both rename directions and closing after deletion with Save selected. |
| Medium | 2 | At main/filesystem/structured.ts:77, unrelated YAML aliases blocked ordinary links. The default route also ignored file declarations. Read the default preset subtree, match its name case-insensitively and check both declared paths. | Resolver tests cover aliases, mixed case and each absent declaration. |
| Medium | 4 | At renderer/src/components/linkPreview/linkPreviewCode.ts:89 and main/applicationState/sessionHost.ts:889, a repeated activation could leave a key out of view or use stale source. Refresh changed tabs and reveal the key on update. | Split-pane tests follow the same link after scrolling and after inserting lines on disk. |
| Medium | 5 | At main/menu/actions/file.ts:385, parsed angle-bracket filenames with spaces failed the generic whitespace check. Recognize parsed local configuration links before that check. | Edit and Reading Mode tests exercise bare files and pointers with spaces. |
| Low | 1 | At main/filesystem/structured.ts:125 and main/ipc/linkPreview.ts:80, numeric conversion dropped the sign of JSON negative zero and binary targets lost their unresolved state. Preserve JSON tokens and report unresolved pointers. | Resolver tests cover numeric spelling and a binary target. |

GitNexus traced the preview, filesystem and bundle paths. The dependency graph had partial Vue and dynamic-call coverage. Direct source inspection and desktop tests covered tab reuse, session writes and link activation. The fifth pass included a fix and its regression tests.

### Verification at b6448ca18

- Desktop unit tests passed 1,921 with two skipped. Four website Markdown tests passed.
- The build, typecheck and all 892 translation keys across 14 locales passed. Lint reported 156 warnings and zero errors.
- The eight configuration scenarios and the native preset test passed on a private display with the Structured Keys compiler. The broader local run’s final summary was unavailable.
- All 12 hosted checks passed. The [desktop suite](https://github.com/m2ux/prosiform-studio/actions/runs/50618975072) passed 794 tests with seven skipped. [Linux and Windows tests](https://github.com/m2ux/prosiform-studio/actions/runs/50618975015), [lint](https://github.com/m2ux/prosiform-studio/actions/runs/50618975039), [website validation](https://github.com/m2ux/prosiform-studio/actions/runs/50618975073) and [platform builds](https://github.com/m2ux/prosiform-studio/actions/runs/50618975013) passed.

**Verdict**  All reproduced findings are fixed. Ready for the required independent PR approval.
