# F17 Document pane dividers

[Hotfix #117](https://github.com/m2ux/prosiform-studio/issues/117) · `f17-document-panes` → `develop`

- [x] Verify the target, scope, and board hold.
- [x] Add the document-grid dividers and run focused Electron and renderer checks.
- [x] Publish [PR #119](https://github.com/m2ux/prosiform-studio/pull/119) and verify its [review evidence](agent-review.json).
- [x] Verify protected merge, [issue closure](https://github.com/m2ux/prosiform-studio/issues/117), and board status.

The document grid owns the column and row proportions for the current editor view. A divider uses pointer capture to resize its axis and reserves a minimum share for each side. Resizing leaves pane slots and tab state in the pane store. The separator follows the existing keyboard resize pattern for desktop panels.

| File | Work | Evidence |
| --- | --- | --- |
| `packages/desktop/src/renderer/src/components/editorWithTabs/index.vue` | Render, size, and move the shared dividers. | AC1–AC3 |
| `packages/desktop/test/e2e/document-panes.spec.ts` | Drag both axes, check bounds and pane contents, and exercise the keyboard control. | Playwright Electron, AC1–AC3 |
