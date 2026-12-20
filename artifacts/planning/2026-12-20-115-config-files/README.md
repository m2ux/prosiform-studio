# Configuration files and Structured Keys

[Studio #115](https://github.com/m2ux/prosiform-studio/issues/115) targets develop. Configuration tabs are view-only.

| Work | Files under packages/desktop | Verification |
| --- | --- | --- |
| Resolve typed values, source ranges and active substitutions | src/main/filesystem/structured*.ts, test/unit/specs/structured*.spec.ts | AC3–5. Test escaping, exact keys, substitutions and errors. |
| List and open configuration files | src/shared/markdownExtensions.ts, src/main/filesystem/{watcher,markdown}.ts, src/renderer/src/{store/treeCtrl.ts,components/sideBar/treeFile.vue}, file pane tests | AC7–8. Test initial listing, updates, exclusions and opening. |
| Show highlighted source and connect both link gestures | Main menu and IPC, shared types, bundle selection, renderer store, editor and preview components, desktop E2E tests | AC1–2, AC4–6, AC8. Exercise both views, preset selection, missing targets, whole files, Open File and the file pane. |
