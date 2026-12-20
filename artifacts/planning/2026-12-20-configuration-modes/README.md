# Configuration file modes — December 2026

> Feature plan · Created 2026-12-20

## Executive Summary

Open JSON, YAML, YML and TOML in **Preview**. Read records as sections and compare repeated records in a table. Choose **WYSIWYG** to change values in place, or **Edit** to work directly with highlighted, foldable source.

The design keeps one source buffer per tab. Changing a review limit should leave a colleague’s comments, ordering and formatting intact. Changing a key, type or list membership is a deliberate source edit.

## Artifacts

| Artifact | What it holds |
| --- | --- |
| [Issue body](issue.md) | Scope, acceptance criteria and test instruments |
| [Layout example](layout.svg) | The same policy in Preview and WYSIWYG |

## Interaction design

![Preview and WYSIWYG for the same policy](layout.svg)

The two panels compare modes. Studio shows one at a time in each tab. Use the existing title-bar controls and View menu, with accessible labels for Preview, WYSIWYG and Edit. Keep the Markdown split editor outside this change. Existing side-by-side document panes still work.

**Confirmed decisions**

- Preview is the initial mode. Returning to an open tab preserves its mode. A linked key opens in context, expanding any collapsed ancestors.
- WYSIWYG fixes the field type. The string `007` stays text. Edit owns type and structure changes.

**Proposed presentation**

| Data | Preview | WYSIWYG |
| --- | --- | --- |
| Object or TOML table | Collapsible section with the exact key, item count and aligned key/value rows | Same heading and fixed key labels |
| List of records with identical ordered scalar keys | Compact table with fixed column names and numbered rows | Edit a cell in place |
| Other list | Numbered items with nested sections where needed | Edit existing scalar items only |
| Text | Unquoted, wrapping text with line breaks preserved | Text input or multiline editor |
| Number | Exact digits with a type label | Numeric text input validated against the format and original type |
| Boolean | True or False badge | Labelled switch |
| TOML date or time | Type label and literal date or time | Validated input retaining the date/time kind and offset semantics |
| Null or empty collection | Explicit Null, Empty list or Empty object label | No editable value until the type or structure changes in Edit |

Use an explicit Empty text indicator for an empty string. Preserve punctuation inside strings and keys. Keep file order even for numeric-looking object keys. On narrow panes, stack a field’s label above its value and collapse wide tables into numbered records. Use native controls, visible focus, text labels and Studio theme colors. Provide a keyboard route to expand, collapse, enter a field, apply and cancel.

### Worked example

```yaml
review:
  cap: 7  # per run
  enabled: true
  code: "007"
reviewers:
  - name: Ada
    role: Owner
  - name: Kai
    role: Observer
```

Follow `policy.yaml#/review/cap`. Preview expands **review** and highlights **cap**. Choose WYSIWYG and change 7 to 12. Enter or the check button applies one undoable edit. Escape cancels. Multiline fields use Ctrl/⌘+Enter to apply and Enter for a newline. Edit now shows `cap: 12  # per run`. Every other byte remains intact. Undo restores 7. A change to the key name or a new reviewer belongs in Edit.

## Delivery order

Start from the configuration tabs in [PR #116](https://github.com/m2ux/prosiform-studio/pull/116) once integrated. Keep that change view-only. Each step below has a testable result.

| Step | Work | Exit check |
| --- | --- | --- |
| 1. Source and session | Give each configuration tab an independent mode and a shared text history. Connect Edit to normal save, recovery, undo and conflict handling. Enable format-specific highlighting and fold controls. | Edit and reopen all four extensions. Fold JSON containers, YAML mappings and sequences, TOML tables and arrays of tables. A string containing brackets must stay intact. |
| 2. Preview | Parse the current draft into ordered nodes with types, paths and source ranges. Render the sections, value rows and tables above. Make Preview the initial view. | Render equivalent fixtures across formats. Verify narrow panes, keyboard focus, light and dark themes, and error locations. |
| 3. WYSIWYG | Reuse the Preview components. Replace one selected literal, reparse and verify its type and the unchanged structure before accepting the edit. | Compare saved files byte for byte outside the edit. Exercise invalid values, cancel, undo and redo. |
| 4. Navigation and release checks | Connect key reveal to each mode and the active preset. Exercise mixed Markdown and configuration sessions. Document the three modes in the user guide. | Follow links into collapsed sections and folded source, including after an unsaved edit. Run the desktop suite, lint, typecheck, build and website checks. |

## Implementation boundaries

**Document and permissions.**
Separate the chosen view from permission to write. Preview disables mutation. It must never discard a pending edit or make a writable draft impossible to save. Explicitly read-only files stay protected in every mode. Revisit [session loading and save guards](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/main/applicationState/sessionHost.ts#L1241-L1280) and the [mode switch](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/renderer/src/components/titleBar/modeSwitch.vue#L167-L192) together. Retain protection against silently rebinding a Markdown tab to a configuration path. Keep configuration content out of the Markdown engine.

**Source editing.**
Reuse Studio’s [CodeMirror modes](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/renderer/src/codeMirror/modes.ts) and editor preferences. Use the fold gutter and the format’s range finder. Check brace and indentation folding against fixtures. Use parsed section boundaries for TOML headings and repeated tables. Keep source folds separate from Preview disclosure state, and carry the selected path across mode changes.

**Lossless field edits.**
Use the [structured selector](https://github.com/m2ux/prosiform-studio/blob/b6448ca186fa6bf702056fe186619c94a1ce1ae3/packages/desktop/src/main/filesystem/structured.ts) as the reference for exact keys and ranges. Keep its narrower Prosiform link rules separate from general configuration parsing. Resolve field identity from decoded key segments and list positions. Locate the literal in the same document revision the user sees. Encode only that value, preserving its style where valid. Verify the result by reparsing before committing it to the editor history. Invalidate stale ranges on every revision.

Check the installed YAML document API and TOML parser against source-range fixtures before choosing any extra parser. The installed TOML parse result exposes typed values. Require exact token positions as separate evidence before enabling field writes. Avoid serializing a whole object to save one value. Guard against numeric precision loss, implicit YAML type changes, duplicate keys and edits with effects beyond one field. For a shared YAML alias or an ambiguous range, explain the limitation beside the field and offer Edit.

**Invalid or changing input.**
Keep incomplete source editable, saveable and recoverable. Preview and WYSIWYG show a located error with a route to Edit when a draft cannot be parsed. Never display an older editable snapshot. Reject an invalid field locally and preserve its draft until corrected or cancelled. On a mode change, commit valid input once or focus the invalid field. A disk change while dirty goes through Studio’s conflict handling. A link into an open dirty tab must resolve against its current text without reloading over the draft.

**Verification.**
Extend the existing configuration and preset desktop scenarios. Include escaped keys, multiline strings, quoted numbers, large integers, nulls, empty containers, comments, CRLF, repeated TOML tables, aliases and malformed input. Verify that navigation reveals the effective key in all three modes without changing a file. Test mixed-tab mode isolation, save conflicts, external deletion, recovery, and explicit read-only opens. Retain whole-file link previews and the existing Structured Keys format scope.

## Links

| Resource | Link |
| --- | --- |
| Feature | [Studio #118](https://github.com/m2ux/prosiform-studio/issues/118) |
| View-only foundation | [Studio #115](https://github.com/m2ux/prosiform-studio/issues/115) |
| Implementation baseline | [PR #116](https://github.com/m2ux/prosiform-studio/pull/116) |

## Delivery verification

[PR #120](https://github.com/m2ux/prosiform-studio/pull/120) targets develop. The reviewed revision is [5f38594a1](https://github.com/m2ux/prosiform-studio/commit/5f38594a1182f334384ee6fc02d1f633537baea0).

- The original title-bar icons switch modes. The labels in the illustrative mockup describe the modes.
- The implemented layout uses distinct surfaces for nested objects, compact numbered lists and wider file paths. Literal-looking text retains a Text label. Ordinary text uses a visually quiet type label available to assistive technology.
- The desktop unit suite passed 1,942 tests with two skipped. The 23 configuration and pane regression tests passed on a private display. Two additional visual checks exercised equivalent light and dark views and an inline numeric edit.
- The build and typecheck passed. Lint reported 156 warnings and zero errors. All 915 translation keys were available in all 14 locales. Four website Markdown tests passed.
- Hosted checks and the required PR approval remain pending.
