# Tag2Todo backlog

Ideas and known gaps, not yet scheduled. Newest at the bottom of each section.

## Ideas

- **iOS widget + notifications** (2026-11-27). Plugins can't do either on iOS directly. Plan: plugin writes a summary file (`Tag2Todo/today.json` or `.md`, no `#todo` inside) on every index change; a desktop keeps it fresh, sync carries it to the phone. Scriptable widget reads it; a Shortcuts time-of-day automation shows a daily "due today" notification. Plugin registers `obsidian://tag2todo?view=today` for tap-through. Open questions: json (needs "sync all other file types") vs md; confirm Scriptable can read Obsidian's on-device folder.
- **Tag reconciler**: find and merge near-duplicate tags (e.g. underscore vs nested variants of the same tag).

## Done

- **Recurring tasks** (2026-11-27): `🔁 every …` rule, ticking rolls 📅 forward in place (option A). Skipped occurrences collapse to one.
- **Copy as checklist** (2026-11-29): toolbar button copies the current view (tab, done toggle, tag filter) as markdown. No `#todo`/📅 in output, so pasting doesn't duplicate todos. Collapsed sections are included.
- **Multiple lists + colours** (2026-11-29): `Lists` setting (todo, ideas, work/todo…), switcher at top of sidebar (All or one list), categories coloured by stable hash of the theme palette. Filters stored as `root/top`; old settings migrate.
- **Number dates + plain repeat words** (2026-11-29): `12-05` (month/day-first/off setting); `recur weekly`, `repeat mondays`, trailing `weekly` count as repeats (trailing form has a toggle).
- **Child tasks + steps** (2026-11-30): nested todos render as a tree under their parent in every view (date view places a tree by its earliest open date). Ticking a parent ticks open children. Numbered checkbox siblings are sequential: later open steps are greyed as waiting.
- **List picker + ⋯ menu** (2026-12-05): "Choose lists…" swaps the sidebar for a tree of every vault tag with counts (from the metadata cache); ticking makes it a list. Grouping, show done, copy and settings moved into a ⋯ menu next to the list tabs.
- **Tag preview** (2026-12-05): eye on each tag in Choose lists shows the notes using it (newest first, up to 3 lines each), jumps to a line, or opens `tag:#…` in Search. For tag cleanup.

## Known gaps

- Tag view: a child in a different category than its parent shows in its own category, not under the parent. Numbered steps need checkboxes (`1. [ ]`); plain `1.` lines stay notes.
- `#todo text` followed by unindented plain lines stays one todo (by choice, 2026-11-27).
- Recurring: no completion history is kept (by design of option A). Bare "monthly"/"weekly" in prose can trigger the typing suggestion; Esc dismisses.
- Colours come from a hash, so two categories can share a colour (8 colours). Could add per-tag colour overrides in settings.
