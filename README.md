# Tag2Todo

Collect tagged todos from anywhere in your vault into one sidebar. Write `#todo` on a line, say "next tuesday", and it shows up under the right day.

- **One sidebar for every tagged todo**, grouped by date, category or note
- **Natural-language dates**: "friday", "next tuesday", "in 3 days", "dec 12", "12-05"
- **Subtasks and steps**: nested checklists stay nested; numbered ones go in order
- **Recurring todos**: `water plants weekly`, `recur every monday`, `🔁 every month on the 15th`
- **Multiple lists**: `#todo`, `#ideas`, `#backlog`, `#work/todo`, with tabs to switch, or all at once; pick them from your vault's tags right in the sidebar
- **Categories** from nested tags (`#todo/home`, `#ideas/app`), with a multi-select filter and colours
- **Copy as checklist**: the list on screen, as Markdown, ready to paste
- Works on desktop and mobile. Everything stays local; no network access.

<p>
  <img src="docs/images/sidebar-date.png" width="32%" alt="Sidebar grouped by date">
  <img src="docs/images/tag-filter.png" width="32%" alt="Lists and the category filter">
  <img src="docs/images/sidebar-tags.png" width="32%" alt="Tag view with coloured categories">
</p>

## Writing todos

Any line with a list tag is a todo. The tag can go anywhere on the line.

```markdown
#todo call the landlord tomorrow
- [ ] pick up prescription friday #todo/errands
#ideas/app a plant-watering reminder
```

A tag can also head a block. Everything under it, until the next blank line, belongs to it:

```markdown
#todo this weekend
- [ ] Hang art in the hallway
- [ ] Fix the wobbly pan handle

#todo/home plan Sam's birthday dinner saturday
- they like Thai food          ← plain bullets become notes under the todo
- keep it under 8 people
```

Nested lists keep their structure, and a category carries down the indentation until another tag takes over:

```markdown
#todo apartment stuff
	#todo/home fix the bathroom fan
		- [ ] order replacement part          ← home
		#todo/errands return old part to store
			- [ ] find receipt                ← errands
	- [ ] measure the hallway for a rug       ← back to plain #todo
```

In the sidebar, nested todos show up nested under their parent, in every view. A parent goes wherever its earliest open date puts it, and ticking it ticks its open children too.

### Steps in order

Number the checkboxes and they become steps: only the first open one is active, later ones sit greyed out under it until it's done.

```markdown
#todo/gifts dad's birthday 📅 12-20
	1. [ ] get a gift
	2. [ ] wrap it              ← waits for "get a gift"
	3. [ ] mail it by 12-15     ← waits too; its own date still counts
```

A todo is done when its box is ticked (`- [x]`), or, for lines without a checkbox, when it carries `✅ YYYY-MM-DD`. Ticking in the sidebar writes the change back to the note.

## Dates

Dates are read from your own wording: "tomorrow", "next tuesday", "in 3 days", "Dec 12", "this weekend", or numbers: `12-05`, `12/05`, `12-05-26`. A number date without a year means the next one coming up, so in November `1-10` is next January. Numbers are month first by default; switch to day first, or off if things like "pages 10-12" get read as dates. Relative words are read against the note's date (a daily note named `2026-11-26` reads "tomorrow" as the 27th), or the note's creation time otherwise.

- A **dashed** date pill means the date was guessed from your wording. Click the pin to write it into the note as `📅 2026-12-01`, which is the format the [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) plugin uses.
- **While typing** on a todo line, a date phrase pops up a suggestion: replace the phrase with `📅 date`, or keep your wording and add the date. Enter accepts, Esc dismisses.

<img src="docs/images/date-suggest.png" width="420" alt="Date suggestion while typing">

## Recurring todos

```markdown
#todo/home water the plants weekly
#todo stretch recur daily
- [ ] gym #todo repeat mondays and thursdays
- [ ] take out recycling #todo 🔁 every monday 📅 2026-12-07
```

A repeat rule counts when it:

- follows `🔁`,
- follows **recur**, **recurs**, **recurring**, **repeat**, **repeats** or **repeating**, anywhere on the line (`repeat mondays` works without "every"), or
- ends the todo: `water the plants weekly`, `standup every weekday`. Mid-sentence words don't count, so `write the weekly report` stays a one-off. This one can be turned off in settings.

Ticking a recurring todo moves its `📅` date forward in place instead of marking it done. If you missed a few, it jumps to the next date after today rather than piling up.

Rules: `every day`, `every 3 days`, `every other week`, `daily` / `weekly` / `monthly` / `yearly`, `every tuesday`, `every mon, wed and fri`, `every weekday`, `every weekend`, `every month on the 15th`. Add `when done` to count from the day you tick it instead of the due date. Typing "every monday" or "recur weekly" on a todo line offers to turn it into a `🔁` rule with its first date.

## The sidebar

Open it from the ribbon icon or the **Open todos** command.

- **List tabs** across the top switch between lists, or show all of them.
- **Category filter** under the tabs: tap to open, select any number of categories. Collapsed, it shows the selected ones that fit on one line, then `+N`.
- The **⋯ menu** holds the rest:
  - **By date / By tag / By note** groups the list. Within a date group, the most recently edited notes come first.
  - **Show done** shows or hides finished todos.
  - **Copy as checklist** puts the current view on the clipboard as Markdown, respecting the list, grouping, done toggle and filter. The copy has no tags or `📅` markers, so pasting it into a note doesn't create duplicate todos.
  - **Choose lists…** swaps the sidebar for every tag in your vault, as a tree with counts. Tick a tag to make it a list, untick to drop it, then use the back arrow to return. The eye on a tag previews the notes that use it, with the matching lines: tap one to jump there, or open the tag in Search. Handy for tag cleanup.
  - **Plugin settings** opens the settings page.
- Click a todo to jump to its line.

## Settings

| Setting | Default | |
|---|---|---|
| Lists | `todo` | Comma-separated root tags, one per list: `todo, ideas, backlog, work/todo` |
| Due date marker | `📅` | Written before pinned dates |
| Number dates | Month first | How `12-05` is read: month first, day first, or off |
| Repeat words without 🔁 | on | A rule ending the todo (`water plants weekly`) repeats |
| Suggest dates while typing | on | |
| Unscheduled first | on | Undated todos at the top, so they get triaged |
| Colourful categories | on | Colours from your theme's palette |
| Excluded folders | `Templates` | Comma-separated |

## Install

Not in the community plugin directory yet. Until then:

- **BRAT**: install [BRAT](https://github.com/TfTHacker/obsidian42-brat), then *Add beta plugin* with `austinth127/obsidian-tag2todo`.
- **Manually**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/austinth127/obsidian-tag2todo/releases) into `<vault>/.obsidian/plugins/tag2todo/`, then enable it under Community plugins.

## Development

```sh
npm install
npm run dev      # watch build
npm run build    # type-check + production build
npm test         # parser, date and recurrence tests
node demo/build.mjs   # standalone demo page in demo/dist/
```

`src/core/` (parsing, dates, recurrence, edits, export) has no Obsidian imports and is tested with plain Node. The demo runs the real view and parser in a browser through a small `obsidian` shim; screenshots in `docs/images` come from it.

Releases: bump `version` in `manifest.json` and `package.json`, add it to `versions.json`, then push a tag with the same number (`git tag 0.2.0 && git push --tags`). The workflow builds a draft release with the three plugin files.

Ideas and known gaps live in [BACKLOG.md](BACKLOG.md).

## Credits

Date parsing by [chrono](https://github.com/wanasit/chrono). Date and recurrence markers follow the [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) plugin's format.

## License

[MIT](LICENSE)
