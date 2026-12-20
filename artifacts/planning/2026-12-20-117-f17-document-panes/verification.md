# F17 verification

Reviewed head `a07aab1ad7acf27cec75d68926acdbb876f4325d` against `develop` at `610db6473d115318d1557d2676cd54fccfbe277e` in [PR #119](https://github.com/m2ux/prosiform-studio/pull/119).

## Electron divider test

The divider scenario passed on a private Xvfb display. It drove the mouse in two-pane mode and in both axes in four-pane mode. It measured the resulting grid bounds and both ends of travel. It also checked resize cursors, arrow-key resizing, the selected and background tabs, and the active editing pane. This covers AC1, AC2, and AC3.

The complete document-pane and folder-rail suites passed all 24 tests on private Xvfb with `CHOKIDAR_USEPOLLING=1`. The host's inotify quota prevents folder watchers from starting with the default setting.

## Desktop unit tests

The focused pane-store suite passed all 38 tests. The full desktop suite reported 1,920 passed, two skipped, and one failure. The image-path autocomplete test receives `ENOSPC` from `fs.watch` on this host. The same failure reproduced in a separate unchanged `develop` checkout. The GitHub Ubuntu unit-test job passed on the PR head.

## Build and static checks

The production desktop build, typecheck, and diff whitespace check passed. Targeted ESLint reported zero errors and three existing warnings in the two touched files.
