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
