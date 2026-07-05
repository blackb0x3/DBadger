# DBadger Settings Feature Audit

Date: 2026-07-05

Scope: audit only. No implementation changes are proposed here as patches.

Assumption update: there is no fixed alpha deadline and scope is intentionally
open. Under that constraint, the recommendation changes from "ship the current
settings system with targeted cleanup" to "use alpha as the point where settings
storage, privacy boundaries, and the modal UX become structurally correct."

Visual evidence captured with `~/screenshot-windows.exe`:

- `audit-screenshots/monitor-1-current.png` captured physical monitor index `1`; it was blank apart from the Windows taskbar.
- `audit-screenshots/monitor-2-primary-current.png` captured physical monitor index `2`; it showed DBadger with the Settings modal open on the "Editor guides" page.

## Executive Summary

The settings feature is functional and reasonably robust, but I would not treat
the current shape as the foundation to carry through alpha if there is no
deadline pressure. The current code has strong normalization, sensible defaults,
tests around legacy migrations, and a useful declarative UI schema. The main
issue is not correctness; it is that the single "settings" file now mixes three
different kinds of data:

1. User preferences, such as editor display, result defaults, appearance, and notifications.
2. Workspace state, such as scratchpad session, active project path, recent files/projects, active connection id, and live tool-window layout.
3. User content, such as Query History entries, app snippets, and app-scoped stored variables.

With scope off the table, I would make these foundational changes before v0.1.0:

- Replace integer settings versioning with a string semver schema version, starting at `"1.0.0"`.
- Split preferences, session state, user content, and history into separate stores instead of only documenting the distinction.
- Redesign the Settings modal controls: boolean settings should become compact switches or checkbox rows, selects and numeric inputs should have fixed practical widths, and the nested card styling should be reduced.
- Either expose or remove `workspace.defaultNewTabConnectionMode`; it is currently persisted and used but intentionally absent from the settings UI.
- Add a complete privacy/storage management section for Query History and other local data.

## Current Structure

Settings are stored as `AppConfig/dbadger/settings.json` from `src/lib/settings.ts`. The payload currently has this shape:

```json
{
  "version": 12,
  "settings": {
    "workspace": {},
    "editor": {},
    "results": {},
    "layout": {},
    "notifications": {},
    "appearance": {},
    "project": {},
    "queryHistory": {},
    "diagnostics": {},
    "variables": {},
    "snippets": {},
    "recentFiles": [],
    "recentProjects": [],
    "activeProjectRootPath": null
  }
}
```

The visible Settings modal is driven by `src/lib/settingsSchema.ts` and rendered generically by `src/components/SettingsPanel.tsx`. It exposes 54 fields:

| Area | Exposed fields | Notes |
| --- | ---: | --- |
| Workspace | 6 | Tab switching, startup restore, close confirmations, active connection restore |
| Editor | 10 | Display, typography, optional Monaco features, indentation |
| Results | 10 | Table display, row limit, initial pane, output format behavior |
| Layout | 15 | Tool-window startup/default side for seven windows, editor/results split |
| Notifications | 3 | Toast count and durations |
| Appearance | 2 | App and editor colour schemes |
| Project | 4 | Hidden files, query-file filtering, folder restore, Find + Replace refresh |
| Query History | 3 | Enabled, max entries, max age |
| Diagnostics | 1 | Debug console logging |

The settings file also persists data that is not exposed in the Settings modal:

- `workspace.scratchpadSession`
- `workspace.restoreSessionOnLaunch`, a legacy aggregate derived from split project/scratchpad settings
- `workspace.defaultNewTabConnectionMode`
- `workspace.activeConnectionId`
- `layout.toolWindows`, including dock widths, tab order, floating modal geometry, active tool windows, and open ids
- `project.expandedPaths`
- `queryHistory.entries`, including raw query text and sampled result data
- `variables.app`
- `snippets.app`
- `recentFiles`
- `recentProjects`
- `activeProjectRootPath`

Connections are correctly stored separately in `dbadger/connections.json`, which is a good precedent for splitting other non-preference data later.

## What Works Well

- The declarative settings tree is a good foundation. `SETTINGS_TREE` keeps UI copy, grouping, search keywords, paths, and controls in one place.
- The normalizers are defensive. Malformed values generally fall back to defaults or bounded values instead of crashing.
- Legacy compatibility is covered. Tests exercise versions 1 through 12 and specific migrations like dock widths, Query History, diagnostics, app snippets, and split session restore.
- Runtime saves are queued in `useAppSettings`, which reduces write races between independent settings updates.
- Settings export uses the same persisted payload shape as normal saves.
- Query History settings correctly prune entries by count and age and clear entries when history is disabled during normalization.

## Structure Findings

### 1. Preferences, State, and Content Are Blended

This is the largest structural concern. A settings export currently includes app snippets, app variables, recent paths, scratchpad query text, active project path, and Query History entries. Some of that is valuable to back up, but it is not all "preferences".

Recommended direction:

- Keep true preferences in `settings.json`.
- Move app-scoped snippets to a dedicated app library file, analogous to project `.dbadgersnippets`.
- Move app-scoped non-secret variables to a dedicated app variables file, analogous to project `.dbadgervars`.
- Move Query History entries to a dedicated history store.
- Move recent files/projects, active project path, scratchpad session, and live layout geometry into an app state/session file.

With no deadline pressure, this split should happen before alpha rather than
after. Settings storage is a compatibility contract. If DBadger launches alpha
with user content and runtime session state embedded in `settings.json`, every
future cleanup has to migrate real users' private local data. It is cleaner to
ship alpha with the intended boundaries from the start.

### 2. Hidden Persisted Fields Need a Decision

`workspace.defaultNewTabConnectionMode` is still part of the settings type and is used by tab creation logic, but `settingsSchema.test.ts` asserts that it is not exposed in the settings tree.

This should be resolved before launch:

- Expose it as "New query tabs use active connection" vs "Start disconnected", or
- Remove the setting and hard-code the current default behavior.

Leaving hidden persisted behavior in place makes support harder because users cannot discover or change it without editing JSON.

### 3. `restoreSessionOnLaunch` Is Now Legacy State

`workspace.restoreSessionOnLaunch` is derived from `restoreProjectOnLaunch || restoreScratchpadOnLaunch`. It exists for compatibility with older settings, but it is no longer an independent preference.

Recommended for semver settings v1.0.0:

- Keep reading it only as a legacy input.
- Stop writing it in the canonical v1.0.0 settings payload, or mark it as deprecated in the payload until a later major cleanup.

### 4. Layout Defaults Are Over-Granular in the Modal

The persisted layout model makes sense because tool-window state is complex. The visible settings UI is too granular: seven tool windows each expose "open on startup" and "default side", creating 14 settings in one page.

Better launch UX:

- Render this as a compact table with one row per tool window.
- Use a checkbox/switch for "Open on startup".
- Use a compact segmented control or small select for "Default side".
- Add a separate "Reset layout" action for live tool-window state instead of making users reason about default side plus current layout state.

### 5. Some Settings Are More Advanced Than Launch-Critical

Notification duration settings, debug console logging, and tool-window default side are useful but not common first-run decisions. They are better under an "Advanced" grouping or visually deemphasized.

This does not mean remove them immediately. It means they should not dominate the primary settings navigation.

## Granularity Recommendations

### Make Less Granular

- Combine `Editor > Display > Word wrap`, `Editor guides`, `Typography`, and `Editor extras` into one "Editor display" page with sections. The current tree has too many single-concern pages.
- Combine `Workspace > Tabs`, `Session`, `Safety`, and `Connections` into fewer pages. Each is small enough to read together.
- Combine `Results > Table display`, `Execution`, and `Output format` into two pages: "Results display" and "Execution defaults".
- Collapse the seven tool-window default sections into a single table.

### Keep Granular

- Keep Query History retention separate because it has privacy implications.
- Keep Appearance separate because app theme and editor theme are discoverable, user-facing choices.
- Keep Project browser behavior separate from workspace session behavior because filesystem visibility and Find + Replace refresh have different mental models.

### Make More Granular

- Split Query History into "Recording" and "Retention" if more privacy settings are added.
- Split persisted data management from preferences: "Clear history", "Clear recent files", and "Clear recent projects" should not be buried next to ordinary preference toggles.

## Settings to Add Before Alpha

Highest value:

- Local data and privacy controls:
  - Record Query History.
  - Record query text.
  - Record result snapshots.
  - Maximum snapshot rows/documents per result set instead of the current fixed 100-row internal limit.
  - Record failed queries.
  - Clear Query History.
  - Clear recent files/projects.
  - Clear saved scratchpad session.
  - Clear schema and completion caches.
- New tab connection behavior:
  - Expose `workspace.defaultNewTabConnectionMode` if it remains supported.
- Settings import:
  - Export exists, but import is not visible in the current settings code path. If export is launch-facing, import should either exist or export should be framed as backup/debug.
- Query execution safety:
  - Query timeout, including an explicit "no timeout" option.
  - Confirm before running a query without an effective row limit, if any adapters can execute unbounded reads.
  - Confirm before running potentially destructive SQL if detection can be implemented conservatively.
  - Default behavior when a selection exists: execute selection vs execute whole editor.
- Schema and completion behavior:
  - Auto-load schema on connection activation.
  - Schema cache policy: cache until refresh, cache for session, or time-based TTL.
  - Clear schema cache for all connections.

Also worth adding before alpha if the surrounding feature support exists:

- App theme "Follow system" if Tauri/window theme support is reliable.
- Editor font family, because font size and ligatures are already exposed.
- Editor cursor style.
- Autocomplete enable/disable.
- Completion prewarm enable/disable.
- Trim trailing whitespace on save.
- Insert final newline on save.
- Format on save or format on run if a formatter is introduced.
- Result export defaults such as CSV header inclusion, delimiter, or null rendering.
- Default result export format.
- Maximum rendered cell length before truncating in the table UI.
- Copy selected cells format: TSV, CSV, JSON, or SQL values.
- Remember table column widths/order if table customization is introduced.
- A "Reset layout" action distinct from "Reset all settings".
- Restore previous layout on launch.
- Open results panel after query: always, when results exist, or never.
- Custom query-file extensions.
- Project tree/search excludes such as `node_modules`, `.git`, `target`, `dist`, and build output folders.
- Follow symlinks in project search.
- Confirm before replacing across files.
- Persist diagnostics logs.
- Diagnostics retention limit.
- Export diagnostics bundle with redaction.
- Import settings from an exported settings file.
- Export/import choices that make clear what is included: preferences only,
  preferences plus snippets/variables, or full local backup.

I would be disciplined about the distinction between foundational settings and
polish settings. Foundational settings are privacy, persistence, safety, cache,
and import/export boundaries. Polish settings are editor typography, cursor
style, table presentation, and convenience defaults. Both are valid with no
deadline, but foundational settings should be implemented first because they
shape storage, migration, and support contracts.

## Storage Redesign Recommendation

With scope available, I would split the current `settings.json` into explicit
stores before alpha:

| Store | Suggested file | Contents |
| --- | --- | --- |
| Preferences | `settings.json` | User-controlled preferences shown in Settings, plus non-UI preferences that are intentionally supported |
| Session state | `session.json` | Scratchpad session, active project path, active connection id, recent files/projects, expanded project paths |
| Layout state | `layout.json` or `session.json` | Live dock widths, active tool-window tabs, floating modal geometry, tool-window order |
| Query History | `query-history.json` | Query History entries, result snapshots, failure entries |
| App snippets | `snippets.json` | App-scoped snippets, mirroring project `.dbadgersnippets` shape where practical |
| App variables | `variables.json` | App-scoped non-secret variables; secret values remain in keychain |

This does not require losing the existing normalizers. The migration path can
load numeric versions 1-12 from the old combined file, normalize them once, then
write the new split stores with semver versions. The app should keep a migration
backup of the old combined file until the write succeeds.

The result is more files, but better semantics:

- Preferences export can be small and safe.
- Full local backup can intentionally include history, snippets, variables, and session state.
- Query History privacy is easier to reason about.
- Future settings migrations are less likely to touch raw query text or user-authored snippets.
- Resetting preferences no longer has to special-case active project path, active connection id, expanded folders, snippets, variables, and history.

## Settings to Consider Removing or Moving

Remove from canonical settings payload, with migration support:

- `workspace.restoreSessionOnLaunch`, because it is now derived legacy state.

Either expose or remove:

- `workspace.defaultNewTabConnectionMode`.

Move out of `settings.json` eventually:

- `queryHistory.entries`
- `snippets.app`
- `variables.app`
- `recentFiles`
- `recentProjects`
- `workspace.scratchpadSession`
- `workspace.activeConnectionId`
- `activeProjectRootPath`
- `project.expandedPaths`
- `layout.toolWindows` live geometry/order state

Consider hiding under Advanced rather than removing:

- Toast duration settings.
- Diagnostics debug console logging.
- Tool-window default side.

## Settings Modal Design Audit

The modal is usable, but it feels oversized and visually heavy for a settings surface.

Observed from `audit-screenshots/monitor-2-primary-current.png` and `src/components/SettingsPanel.tsx`:

- The modal width is `w-[min(1714px,96vw)]`, which is extremely wide on a 4K display.
- The content grid uses a fixed 280px sidebar and lets the main panel expand to the rest of the modal.
- Boolean choices are rendered as two large radio cards in `md:grid-cols-2`.
- Select controls use `.db-input`, which is `width: 100%`, so dropdowns span the entire settings row.
- Numeric inputs are capped at `max-w-[520px]`, which is better, but still wide for small integer values.
- Sections are nested cards: a rounded outer section contains another rounded bordered panel of fields.
- Border radii are large: 28px modal, 24px sections, 20px field panels, 18px inputs.
- The header includes a literal backticked storage path in user-facing copy.
- "Setting Page" is visible as a kicker, which reads like implementation language rather than product language.
- The selected radio option has a radio indicator and a "Selected" pill, which is redundant.

Recommended design changes:

- Reduce modal max width to roughly 1120-1280px.
- Use a row layout for most settings:
  - Label and description on the left.
  - Control on the right with a fixed max width.
- Use switches or checkboxes for booleans instead of two-card radio groups.
- Use compact segmented controls for two- or three-option enums.
- Cap dropdown width around 280-360px.
- Cap integer fields around 120-180px, with min/max help text beside or below the control.
- Replace the nested card-within-card structure with flat sections separated by dividers.
- Reduce border radius to match the rest of a productivity app: roughly 8-12px for panels/controls, with larger radius only where the design system explicitly needs it.
- Remove the "Setting Page" kicker.
- Replace the storage-path sentence with a small "Storage" detail in an Advanced/About area, or use plain text without backticks.
- Add visible focus treatment for card/switch controls.

With no deadline pressure, I would replace the current generic "choice card"
renderer as part of the redesign rather than iterating around it. The schema can
stay declarative, but it needs richer control types:

- `switch` for booleans.
- `checkbox` where the setting is literally inclusion/exclusion.
- `segmented` for short enums with two or three options.
- `select` for longer option lists.
- `number` with compact sizing metadata.
- `table` or `matrix` for repeated settings such as tool-window defaults.
- `action` for destructive/local-data operations such as clearing history.

This would let the modal become a dense productivity settings surface instead of
a sequence of large marketing-style option cards.

Accessibility concerns to address:

- The modal root should have `role="dialog"` and `aria-modal="true"`.
- The modal should be labelled by the Settings heading.
- Focus should move into the modal when opened and return to the trigger on close.
- Escape should close the modal unless a save operation is blocking.
- The navigation tree can remain button-based, but the selected item should expose `aria-current` or equivalent state.

## Semver Settings Versioning Recommendation

Replace integer versioning with a string semver schema version starting at `"1.0.0"`.

Recommended canonical payload:

```json
{
  "version": "1.0.0",
  "settings": {}
}
```

Alternative payload if the team wants to distinguish app version from settings schema more explicitly:

```json
{
  "settingsSchemaVersion": "1.0.0",
  "settings": {}
}
```

I would keep the existing `version` key and change its type to string. It is the least disruptive file shape and matches the user-facing request to move settings versioning to semver.

Suggested version semantics:

- Patch: normalization changes, UI grouping/copy changes, new defaults that do not alter persisted shape.
- Minor: new optional persisted fields, new enum options with backward-compatible defaults, non-destructive storage splits where old data is still migrated.
- Major: removing fields, renaming fields, changing field meaning, or destructive storage moves.

Migration approach:

1. Add `CURRENT_SETTINGS_VERSION = "1.0.0"`.
2. Change `StoredAppSettings.version` from literal `12` to a semver string type.
3. Keep the existing numeric migrators for versions 1-12.
4. Treat numeric version 12 as equivalent to pre-semver legacy and normalize it into the v1.0.0 canonical shape on the next save/export.
5. Accept `"1.0.0"` directly through the normal current-shape normalizer.
6. Add a tiny semver parser/comparator locally rather than adding a dependency.
7. Log the string version on load/save/export.
8. Update tests:
   - Saves write `"1.0.0"`.
   - Exports write `"1.0.0"`.
   - Numeric version 12 still loads.
   - Numeric versions 1-11 still migrate.
   - Malformed versions fall back safely.
   - Future incompatible major versions do not silently overwrite user data.

The final point is important. The current unknown-version behavior returns defaults. With semver, a future major version should probably fail with a clear "settings file is from a newer DBadger version" error rather than quietly loading defaults and risking overwrite on the next save.

## Alpha Priority

Recommended before v0.1.0:

1. Switch settings persistence version to semver `"1.0.0"` while keeping numeric migration support.
2. Split preferences, session/layout state, Query History, app snippets, and app variables into separate stores.
3. Decide whether to expose or remove `workspace.defaultNewTabConnectionMode`.
4. Add complete local-data privacy controls: clear history, clear recent files/projects, clear scratchpad session, and explain what is stored locally.
5. Redesign the Settings modal around compact controls, fixed-width inputs, flatter sections, and an accessible dialog lifecycle.
6. Add settings import/export choices with explicit inclusion scopes.
7. Reorganize the settings tree so common preferences are easy to scan and advanced/debug options are less prominent.

Lower priority, but still reasonable before alpha if nearby work makes it cheap:

- Result export defaults.
- Theme "Follow system".
- Editor font family.
- Query execution timeout/default cancellation behavior.

## Bottom Line

The current settings architecture is good enough to keep working, but it is not
the shape I would intentionally launch as DBadger's alpha compatibility
contract. With no deadline pressure, use v0.1.0 to establish the right boundary:
semver settings, preference-only settings storage, separate local-content stores,
explicit privacy controls, and a compact accessible modal. That creates a cleaner
foundation than shipping the catch-all file and migrating away from it later.
