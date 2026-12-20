## Overview

Give JSON, YAML, YML and TOML tabs the same choice of working style as Markdown. Open in Preview to read the data, switch to WYSIWYG to change a value in place, or use Edit for the full source.

## Problem

[Configuration tabs](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/renderer/src/components/editorWithTabs/index.vue#L40-L55) display highlighted text. Studio [disables mode switching](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/renderer/src/components/titleBar/modeSwitch.vue#L164-L174) and [blocks saves](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/main/applicationState/sessionHost.ts#L1245-L1252). Reading a list of records requires tracing punctuation and indentation. Changing a single limit requires leaving Studio.

## Proposal

**Preview the data.**
Open each new configuration tab in Preview. Use collapsible sections for objects, aligned rows for fields and numbered lists for arrays. Present repeated records with matching fields as a table. Show types so the text `007` is distinguishable from a number. Hide syntax and preserve literal punctuation inside values.

**Edit values where they appear.**
WYSIWYG uses the same layout. Select a value to edit it with a type-appropriate control. Keep keys, order, nesting, collection size and field types fixed. Changing the example limit from 7 to 12 touches only that value.

![Preview and WYSIWYG side by side. The same review section and reviewers table stay in place while the cap field opens for editing.](https://raw.githubusercontent.com/m2ux/prosiform-studio/engineering/artifacts/planning/2026-12-20-configuration-modes/layout.svg)

**Edit the full source.**
Edit provides format-specific syntax highlighting and code folding. Use it to change the structure or a field’s type. If parsing fails, keep the draft available in Edit and show the location of the problem.

**Keep one document.**
Use the existing mode controls, document history and save workflow. Remember the mode of each open tab. Reveal linked keys in that mode. Switching views must preserve unsaved changes and the source’s formatting. Build on [#115](https://github.com/m2ux/prosiform-studio/issues/115) as a separate change.

## Acceptance Criteria

- [ ] **AC1.** Each newly opened JSON, YAML, YML or TOML tab starts in Preview for valid input (desktop opening tests).
- [ ] **AC2.** Each open tab retains its selected mode when switching tabs or panes (desktop mode tests).
- [ ] **AC3.** Edit supports unrestricted source changes, including keys, structure and scalar types, in every supported format (save and reopen tests).
- [ ] **AC4.** Edit highlights source tokens for the active file’s format (desktop syntax tests).
- [ ] **AC5.** Folding and unfolding a nested region in each format preserves the source (editor folding tests).
- [ ] **AC6.** Preview presents the ordered data without source delimiters and offers no mutation controls (rendering fixtures and keyboard tests).
- [ ] **AC7.** WYSIWYG preserves Preview’s layout and expanded sections when a value receives focus (desktop visual and focus tests).
- [ ] **AC8.** A WYSIWYG edit can change only the selected scalar’s value while preserving its type and the full structure (round-trip and rejected-input tests).
- [ ] **AC9.** A field edit preserves all source outside the edited literal, including comments and whitespace (byte comparison fixtures).
- [ ] **AC10.** Saving, undoing, redoing and switching modes operate on the same draft (desktop history and recovery tests).
- [ ] **AC11.** Invalid source stays available for correction with a located diagnostic and no stale editable fields (malformed-input tests).
- [ ] **AC12.** A Structured Keys link reveals the effective field or source key in the destination tab’s mode (preset and split-pane navigation tests).
- [ ] **AC13.** Externally changed files and explicitly read-only documents retain Studio’s write protections (session conflict and read-only tests).
- [ ] **AC14.** Markdown mode selection and content remain independent of configuration tabs (mixed-tab regression tests).

## References

- **R1.** [Design and delivery plan](https://github.com/m2ux/prosiform-studio/blob/engineering/artifacts/planning/2026-12-20-configuration-modes/README.md) — Layout rules, editing boundaries, delivery order and verification.
- **R2.** [Configuration file support](https://github.com/m2ux/prosiform-studio/issues/115) — File handling and Structured Keys behavior.
- **R3.** [Configuration tabs and links](https://github.com/m2ux/prosiform-studio/pull/116) — Implementation baseline.
