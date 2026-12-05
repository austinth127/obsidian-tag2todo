import { ItemView, Menu, Notice, TFile, WorkspaceLeaf, getAllTags, parseFrontMatterTags, moment, setIcon } from "obsidian";
import { buildTagTree, TagNode, buildForest, earliestDue, ExportSection, flatten, formatChecklist, fromISO, toISO, TreeNode } from "./core";
import type { IndexedTodo } from "./todoIndex";
import type Tag2TodoPlugin from "./main";
import type { GroupBy } from "./settings";

export const VIEW_TYPE = "tag2todo-todos";

interface Section {
	key: string;
	title: string;
	cls?: string;
	/** Category key to colour the heading by (tag view) */
	colour?: string;
	roots: Node[];
}

type Node = TreeNode<IndexedTodo>;

const count = (roots: Node[]) => flatten(roots).length;

function dayDiff(iso: string, today: Date): number {
	return Math.round((fromISO(iso).getTime() - today.getTime()) / 86400000);
}

const PALETTE = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink"];

/** Stable colour per category key, from the theme's palette. */
function colourFor(key: string): string {
	let h = 2166136261;
	for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
	return `var(--color-${PALETTE[(h >>> 0) % PALETTE.length]})`;
}

function paint(el: HTMLElement, key: string): void {
	el.setCssProps({ "--t2t-c": colourFor(key) });
	el.addClass("is-coloured");
}

/** Category key: "root/top" ("root" alone = no category). */
function catKey(i: { root: string; subtag: string }): string {
	const top = i.subtag.split("/")[0] ?? "";
	return top ? `${i.root}/${top}` : i.root;
}

function dateLabel(iso: string): string {
	const d = dayDiff(iso, fromISO(toISO(new Date())));
	return d === 0 ? "Today" : d === 1 ? "Tomorrow" : d === -1 ? "Yesterday" : moment(iso).format(Math.abs(d) < 180 ? "ddd MMM D" : "MMM D, YYYY");
}

export class TodoView extends ItemView {
	constructor(leaf: WorkspaceLeaf, private plugin: Tag2TodoPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE;
	}
	getDisplayText(): string {
		return "Todos";
	}
	getIcon(): string {
		return "list-checks";
	}

	private ro: ResizeObserver | null = null;

	async onClose(): Promise<void> {
		this.ro?.disconnect();
	}

	async onOpen(): Promise<void> {
		this.registerEvent(this.plugin.index.on("changed", () => this.render()));
		this.render();
	}

	private get s() {
		return this.plugin.settings;
	}

	render(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass("tag2todo-view");
		root.toggleClass("tag2todo-colours", this.s.colours);
		root.toggleClass("is-picking", this.pickerOpen);
		if (this.pickerOpen) {
			this.renderPicker(root);
			return;
		}

		const all = this.plugin.index.all();
		if (this.s.activeRoot && !this.s.rootTags.includes(this.s.activeRoot)) this.s.activeRoot = "";
		const scoped = all.filter((i) => this.inScope(i.root));
		const open = scoped.filter((i) => !i.done);
		const filters = this.activeFilters();
		const visible = scoped.filter((i) => (this.s.showDone || !i.done) && (!filters.length || filters.includes(catKey(i))));

		const sections = this.buildSections(visible, this.s.groupBy);
		this.current = sections;
		this.renderHeader(root, all.filter((i) => !i.done));
		this.renderTagFilter(root, open);

		if (!sections.some((s) => s.roots.length)) {
			const roots = this.s.activeRoot ? [this.s.activeRoot] : this.s.rootTags;
			root.createDiv({ cls: "tag2todo-empty", text: `Nothing tagged ${roots.map((r) => "#" + r).join(", ")}. Nice.` });
			return;
		}
		for (const sec of sections) if (sec.roots.length) this.renderSection(root, sec);
	}

	/** More than one list on screen: labels need the list name. */
	private get multi(): boolean {
		return !this.s.activeRoot && this.s.rootTags.length > 1;
	}

	private inScope(root: string): boolean {
		return !this.s.activeRoot || root === this.s.activeRoot;
	}

	private rootOfKey(key: string): string {
		const l = key.toLowerCase();
		return [...this.s.rootTags].sort((a, b) => b.length - a.length).find((r) => l === r || l.startsWith(r + "/")) ?? "";
	}

	/** Selected categories that belong to the list(s) on screen. */
	private activeFilters(): string[] {
		return this.s.tagFilters.filter((k) => this.inScope(this.rootOfKey(k)));
	}

	private catLabel(key: string): string {
		const root = this.rootOfKey(key);
		const top = key.slice(root.length).replace(/^\//, "");
		if (this.multi) return top ? `${root}/${top}` : root;
		return top || "No category";
	}

	/** Top row: one tab per list, then the ⋯ menu. */
	private renderHeader(root: HTMLElement, open: IndexedTodo[]): void {
		const counts = new Map<string, number>();
		for (const i of open) counts.set(i.root, (counts.get(i.root) ?? 0) + 1);
		const head = root.createDiv({ cls: "tag2todo-head" });
		const bar = head.createDiv({ cls: "tag2todo-lists" });
		const chip = (label: string, value: string, n: number) => {
			const b = bar.createEl("button", { cls: "tag2todo-list-chip" + (this.s.activeRoot === value ? " is-active" : "") });
			b.createSpan({ text: label });
			b.createSpan({ cls: "tag2todo-count", text: String(n) });
			b.onclick = () => void this.update({ activeRoot: value });
		};
		// "work/todo" -> "Work/Todo"
		const title = (r: string) => r.split("/").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("/");
		if (this.s.rootTags.length > 1) {
			chip("All", "", open.length);
			for (const r of this.s.rootTags) chip(title(r), r, counts.get(r) ?? 0);
		} else {
			const r = this.s.rootTags[0]!;
			const b = bar.createDiv({ cls: "tag2todo-list-chip is-active is-static" });
			b.createSpan({ text: title(r) });
			b.createSpan({ cls: "tag2todo-count", text: String(counts.get(r) ?? 0) });
		}

		const more = head.createEl("button", { cls: "tag2todo-icon-btn clickable-icon", attr: { "aria-label": "View options" } });
		setIcon(more, "more-horizontal");
		more.onclick = (e) => this.openMenu(e);
	}

	private openMenu(e: MouseEvent): void {
		const menu = new Menu();
		const modes: [GroupBy, string, string][] = [
			["date", "By date", "calendar"],
			["tag", "By tag", "tag"],
			["note", "By note", "file-text"],
		];
		for (const [m, label, icon] of modes)
			menu.addItem((i) => i.setTitle(label).setIcon(icon).setChecked(this.s.groupBy === m).onClick(() => void this.update({ groupBy: m })));
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle("Show done")
				.setIcon("check-check")
				.setChecked(this.s.showDone)
				.onClick(() => void this.update({ showDone: !this.s.showDone })),
		);
		menu.addItem((i) => i.setTitle("Copy as checklist").setIcon("copy").onClick(() => void this.copyChecklist()));
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle("Choose lists…")
				.setIcon("tags")
				.onClick(() => {
					this.pickerOpen = true;
					this.render();
				}),
		);
		menu.addItem((i) => i.setTitle("Plugin settings").setIcon("settings").onClick(() => this.plugin.openSettings()));
		menu.showAtMouseEvent(e);
	}

	private pickerOpen = false;
	private pickerQuery = "";
	private expanded: Set<string> | null = null;

	private previewTag: string | null = null;

	/** Notes using a tag (or one nested under it), newest first, with the lines it's on. */
	private renderPreview(parent: HTMLElement, tag: string, depth: number): void {
		const box = parent.createDiv({ cls: "tag2todo-preview" });
		box.setCssProps({ "--t2t-depth": String(depth) });
		const hit = (t: string) => {
			const l = t.replace(/^#/, "").toLowerCase();
			return l === tag || l.startsWith(tag + "/");
		};
		const found: { file: TFile; lines: { line: number; tag: string }[]; inProps: boolean }[] = [];
		for (const file of this.app.vault.getMarkdownFiles()) {
			const cache = this.app.metadataCache.getFileCache(file);
			if (!cache) continue;
			const lines = (cache.tags ?? []).filter((t) => hit(t.tag)).map((t) => ({ line: t.position.start.line, tag: t.tag }));
			const inProps = (parseFrontMatterTags(cache.frontmatter) ?? []).some(hit);
			if (lines.length || inProps) found.push({ file, lines, inProps });
		}
		found.sort((a, b) => b.file.stat.mtime - a.file.stat.mtime);

		const head = box.createDiv({ cls: "tag2todo-preview-head" });
		head.createSpan({ text: `${found.length} note${found.length === 1 ? "" : "s"}` });
		const search = head.createEl("a", { text: "Open in search", href: "#" });
		search.onclick = (e) => {
			e.preventDefault();
			if (!this.plugin.openSearch(`tag:#${tag}`)) new Notice("Turn on the core Search plugin to use this");
		};

		const MAX_NOTES = 30;
		const MAX_LINES = 3;
		for (const f of found.slice(0, MAX_NOTES)) {
			const note = box.createDiv({ cls: "tag2todo-preview-note" });
			const title = note.createDiv({ cls: "tag2todo-preview-title", text: f.file.basename });
			title.onclick = () => void this.plugin.openAt(f.file, f.lines[0]?.line ?? -1);
			if (f.inProps) note.createDiv({ cls: "tag2todo-preview-line is-props", text: "in properties" });
			// Distinct lines only: one line can carry the tag twice
			const lines = [...new Map(f.lines.map((l) => [l.line, l])).values()];
			const shown = lines.slice(0, MAX_LINES).map((l) => {
				const el = note.createDiv({ cls: "tag2todo-preview-line" });
				el.onclick = () => void this.plugin.openAt(f.file, l.line);
				return { el, l };
			});
			if (lines.length > MAX_LINES) note.createDiv({ cls: "tag2todo-preview-line is-more", text: `+${lines.length - MAX_LINES} more` });
			void this.app.vault.cachedRead(f.file).then((text) => {
				const all = text.split("\n");
				for (const { el, l } of shown) el.setText((all[l.line] ?? "").trim().replace(/^([-*+]|\d+[.)])\s+(\[.\]\s+)?/, "") || l.tag);
			});
		}
		if (found.length > MAX_NOTES) box.createDiv({ cls: "tag2todo-preview-line is-more", text: `+${found.length - MAX_NOTES} more notes, see search` });
	}

	/** Every tag in the vault with counts; ticking one makes it a list. */
	private renderPicker(root: HTMLElement): void {
		const uses: string[] = [];
		for (const f of this.app.vault.getMarkdownFiles()) {
			const cache = this.app.metadataCache.getFileCache(f);
			if (cache) uses.push(...(getAllTags(cache) ?? []));
		}
		const tree = buildTagTree(uses);
		const lists = new Set(this.s.rootTags);
		// Start with the branches that hold a list open
		if (!this.expanded) {
			this.expanded = new Set();
			for (const r of lists) {
				const parts = r.split("/");
				for (let i = 1; i < parts.length; i++) this.expanded.add(parts.slice(0, i).join("/"));
			}
		}

		const box = root.createDiv({ cls: "tag2todo-picker" });
		const head = box.createDiv({ cls: "tag2todo-picker-head" });
		const back = head.createEl("button", { cls: "tag2todo-icon-btn clickable-icon", attr: { "aria-label": "Back to todos" } });
		setIcon(back, "arrow-left");
		back.onclick = () => {
			this.pickerOpen = false;
			this.pickerQuery = "";
			this.previewTag = null;
			this.render();
		};
		head.createDiv({ cls: "tag2todo-picker-title", text: "Choose lists" });
		box.createDiv({ cls: "tag2todo-picker-hint", text: "Ticked tags are lists. Each one collects its nested tags too." });
		const search = box.createEl("input", { cls: "tag2todo-picker-search", type: "search", placeholder: "Filter tags…", value: this.pickerQuery });
		const body = box.createDiv({ cls: "tag2todo-picker-body" });

		const toggle = (path: string) => {
			const next = lists.has(path) ? this.s.rootTags.filter((r) => r !== path) : [...this.s.rootTags, path];
			if (!next.length) {
				new Notice("Keep at least one list");
				return;
			}
			void this.plugin.setLists(next);
		};

		const row = (n: TagNode, depth: number, label: string, caret: boolean) => {
			const on = lists.has(n.path);
			const r = body.createDiv({ cls: "tag2todo-pickrow" + (on ? " is-list" : "") });
			r.setCssProps({ "--t2t-depth": String(depth) });
			const c = r.createSpan({ cls: "tag2todo-caret" });
			if (caret && n.kids.length) {
				const open = this.expanded!.has(n.path);
				setIcon(c, open ? "chevron-down" : "chevron-right");
				c.onclick = (e) => {
					e.stopPropagation();
					if (open) this.expanded!.delete(n.path);
					else this.expanded!.add(n.path);
					draw();
				};
			}
			const cb = r.createEl("input", { type: "checkbox" });
			cb.checked = on;
			cb.disabled = on && lists.size === 1;
			r.createSpan({ cls: "tag2todo-pickname", text: label });
			const peeking = this.previewTag === n.path;
			if (peeking) r.addClass("is-previewing");
			const eye = r.createEl("button", { cls: "tag2todo-peek clickable-icon", attr: { "aria-label": peeking ? "Hide notes" : "Show notes with this tag" } });
			setIcon(eye, peeking ? "eye-off" : "eye");
			eye.onclick = (e) => {
				e.stopPropagation();
				this.previewTag = peeking ? null : n.path;
				draw();
			};
			r.createSpan({ cls: "tag2todo-count", text: String(n.count) });
			r.onclick = (e) => {
				if (e.target !== cb) e.preventDefault();
				if (!cb.disabled) toggle(n.path);
			};
			if (peeking) this.renderPreview(body, n.path, depth);
		};

		const draw = () => {
			body.empty();
			const q = this.pickerQuery.trim().toLowerCase().replace(/^#/, "");
			if (q) {
				// Flat, full paths
				const hits: TagNode[] = [];
				const walk = (ns: TagNode[]) => ns.forEach((n) => (n.path.includes(q) && hits.push(n), walk(n.kids)));
				walk(tree);
				for (const n of hits.slice(0, 200)) row(n, 0, "#" + n.path, false);
				if (!hits.length) body.createDiv({ cls: "tag2todo-picker-hint", text: "No tags match." });
				return;
			}
			const walk = (ns: TagNode[], d: number) => {
				for (const n of ns) {
					row(n, d, (d ? "" : "#") + n.name, true);
					if (this.expanded!.has(n.path)) walk(n.kids, d + 1);
				}
			};
			walk(tree, 0);
			if (!tree.length) body.createDiv({ cls: "tag2todo-picker-hint", text: "No tags in this vault yet." });
		};
		search.oninput = () => {
			this.pickerQuery = search.value;
			draw();
		};
		draw();
	}

	private current: Section[] = [];

	/** The list as shown: current tab, done toggle and tag filter. Collapsed sections are included. */
	checklistText(): { text: string; count: number } {
		const by = this.s.groupBy;
		const sections: ExportSection[] = this.current.map((sec) => ({
			title: sec.title,
			items: flatten(sec.roots).map(({ node, depth }) => {
				const i = node.item;
				return {
				text: i.text,
				done: i.done,
				// Absolute dates: "Yesterday" goes stale once pasted
				dateLabel: i.due ? moment(i.due.date).format(dayDiff(i.due.date, fromISO(toISO(new Date()))) < 180 ? "ddd MMM D" : "MMM D, YYYY") : undefined,
				recurring: !!i.recur,
				tag: by !== "tag" && (i.subtag || this.multi) ? (this.multi ? (i.subtag ? `${i.root}/${i.subtag}` : i.root) : i.subtag) : undefined,
				group: depth ? undefined : i.group,
				note: by !== "note" && !depth ? i.file.basename : undefined,
				depth,
				notes: i.notes,
				};
			}),
		}));
		const label = { date: "Date", tag: "Tag", note: "Note" }[by];
		const list = this.s.activeRoot ? `#${this.s.activeRoot}` : this.s.rootTags.length > 1 ? "All lists" : "Todos";
		const bits = [`**${list} — by ${label}**`];
		const filters = this.activeFilters();
		if (filters.length) bits.push(filters.map((k) => this.catLabel(k)).join(", "));
		bits.push(moment().format("MMM D, YYYY"));
		return { text: formatChecklist(bits.join(" · "), sections), count: sections.reduce((n, s) => n + s.items.length, 0) };
	}

	private async copyChecklist(): Promise<void> {
		const { text, count } = this.checklistText();
		if (!count) {
			new Notice("Nothing to copy");
			return;
		}
		try {
			await navigator.clipboard.writeText(text);
			new Notice(`Copied ${count} todo${count === 1 ? "" : "s"}`);
		} catch {
			new Notice("Couldn't reach the clipboard");
		}
	}

	/** Accordion of top-level subtags, multi-select. Collapsed: selected tags that fit on one line, then "+N". */
	private renderTagFilter(root: HTMLElement, open: IndexedTodo[]): void {
		const counts = new Map<string, number>();
		for (const i of open) counts.set(catKey(i), (counts.get(catKey(i)) ?? 0) + 1);
		const selected = new Set(this.activeFilters());
		const label = (k: string) => this.catLabel(k);
		const order = (k: string) => this.s.rootTags.indexOf(this.rootOfKey(k));
		// Per list: "No category" first, then A–Z
		const keys = [...new Set([...counts.keys(), ...selected])].sort(
			(a, b) => order(a) - order(b) || (this.rootOfKey(a) === a ? -1 : this.rootOfKey(b) === b ? 1 : a.localeCompare(b)),
		);
		// Keep selections that belong to other lists when changing this one
		const others = this.s.tagFilters.filter((k) => !selected.has(k));

		const box = root.createDiv({ cls: "tag2todo-tags" + (this.s.tagsOpen ? " is-open" : "") });
		const head = box.createDiv({ cls: "tag2todo-tags-head", attr: { role: "button", tabindex: "0", "aria-expanded": String(this.s.tagsOpen) } });
		const caret = head.createSpan({ cls: "tag2todo-caret" });
		setIcon(caret, this.s.tagsOpen ? "chevron-down" : "chevron-right");

		const strip = head.createDiv({ cls: "tag2todo-tags-strip" });
		const more = head.createSpan({ cls: "tag2todo-tags-more" });
		if (!selected.size) {
			strip.createSpan({ cls: "tag2todo-tags-all", text: "All tags" });
		} else {
			// Most-used selected tags first, so the ones that fit are the "top" ones
			const sel = [...selected].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
			for (const k of sel) paint(strip.createSpan({ cls: "tag2todo-chip is-active", text: label(k) }), k);
			const clear = head.createEl("button", { cls: "tag2todo-icon-btn clickable-icon", attr: { "aria-label": "Show all tags" } });
			setIcon(clear, "x");
			clear.onclick = (e) => {
				e.stopPropagation();
				void this.update({ tagFilters: others });
			};
		}
		const toggle = () => void this.update({ tagsOpen: !this.s.tagsOpen });
		head.onclick = toggle;
		head.onkeydown = (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				toggle();
			}
		};

		// Hide trailing chips that overflow the line, count them in "+N"
		const fit = () => {
			const chips = Array.from(strip.querySelectorAll<HTMLElement>(".tag2todo-chip"));
			chips.forEach((c) => c.classList.remove("is-hidden"));
			more.classList.add("is-hidden");
			if (strip.scrollWidth <= strip.clientWidth) return;
			more.classList.remove("is-hidden");
			let hidden = 0;
			for (let i = chips.length - 1; i > 0 && strip.scrollWidth > strip.clientWidth; i--) {
				chips[i]!.classList.add("is-hidden");
				hidden++;
				more.textContent = `+${hidden}`;
			}
			if (!hidden) more.classList.add("is-hidden");
		};
		this.ro?.disconnect();
		this.ro = new ResizeObserver(() => fit());
		this.ro.observe(head);
		requestAnimationFrame(fit);

		if (!this.s.tagsOpen) return;
		const list = box.createDiv({ cls: "tag2todo-taglist" });
		const row = (text: string, n: number, checked: boolean, onToggle: () => void, key?: string) => {
			const r = list.createEl("label", { cls: "tag2todo-tagrow" + (checked ? " is-checked" : "") });
			if (key) paint(r, key);
			const cb = r.createEl("input", { type: "checkbox" });
			cb.checked = checked;
			cb.onchange = onToggle;
			r.createSpan({ cls: "tag2todo-tagname", text });
			r.createSpan({ cls: "tag2todo-count", text: String(n) });
		};
		row("All", open.length, !selected.size, () => void this.update({ tagFilters: others }));
		for (const k of keys) {
			row(
				label(k),
				counts.get(k) ?? 0,
				selected.has(k),
				() => {
					const next = new Set(selected);
					if (next.has(k)) next.delete(k);
					else next.add(k);
					void this.update({ tagFilters: [...others, ...next] });
				},
				k,
			);
		}
	}

	private async update(patch: Partial<typeof this.s>): Promise<void> {
		Object.assign(this.s, patch);
		await this.plugin.saveSettings();
		this.render();
	}

	private buildSections(items: IndexedTodo[], by: GroupBy): Section[] {
		const today = fromISO(toISO(new Date()));
		const tagKey = (i: IndexedTodo) => (i.subtag ? `${i.root}/${i.subtag}` : i.root);
		// Children nest under their parent; in the tag view only within the same category
		const roots = buildForest(items, (i) => i.file.path, by === "tag" ? (c, p) => tagKey(c) === tagKey(p) : undefined);
		const due = new Map(roots.map((r) => [r, earliestDue(r)]));
		const byDue = (a: Node, b: Node) =>
			(due.get(a) ?? "9999").localeCompare(due.get(b) ?? "9999") ||
			b.item.file.stat.mtime - a.item.file.stat.mtime ||
			a.item.line - b.item.line;

		if (by === "date") {
			const secs: Record<string, Section> = {
				overdue: { key: "overdue", title: "Overdue", cls: "is-overdue", roots: [] },
				today: { key: "today", title: "Today", cls: "is-today", roots: [] },
				tomorrow: { key: "tomorrow", title: "Tomorrow", roots: [] },
				week: { key: "week", title: "Next 7 days", roots: [] },
				later: { key: "later", title: "Later", roots: [] },
				none: { key: "none", title: "Unscheduled", cls: "is-unscheduled", roots: [] },
				done: { key: "done", title: "Done", roots: [] },
			};
			// A tree goes where its earliest open date puts it
			for (const r of roots) {
				const date = due.get(r);
				let k = "none";
				if (r.item.done) k = "done";
				else if (date) {
					const d = dayDiff(date, today);
					k = d < 0 ? "overdue" : d === 0 ? "today" : d === 1 ? "tomorrow" : d <= 7 ? "week" : "later";
				}
				secs[k]!.roots.push(r);
			}
			// Within each time bucket: most recently edited note first, then note order
			const byEdited = (a: Node, b: Node) =>
				b.item.file.stat.mtime - a.item.file.stat.mtime || a.item.file.path.localeCompare(b.item.file.path) || a.item.line - b.item.line;
			for (const s of Object.values(secs)) s.roots.sort(byEdited);
			const order = ["overdue", "today", "tomorrow", "week", "later"];
			if (this.s.unscheduledFirst) order.unshift("none");
			else order.push("none");
			order.push("done");
			return order.map((k) => secs[k]!);
		}

		const groups = new Map<string, Node[]>();
		for (const r of roots) {
			const k = by === "tag" ? tagKey(r.item) : r.item.file.path;
			if (!groups.has(k)) groups.set(k, []);
			groups.get(k)!.push(r);
		}
		const first = (k: string) => groups.get(k)![0]!.item;
		const rootIdx = (k: string) => this.s.rootTags.indexOf(first(k).root);
		const keys = [...groups.keys()].sort((a, b) => {
			if (by === "tag") {
				const ra = first(a), rb = first(b);
				return rootIdx(a) - rootIdx(b) || (ra.subtag === "" ? -1 : rb.subtag === "" ? 1 : ra.subtag.localeCompare(rb.subtag));
			}
			// notes: most recently modified first
			return first(b).file.stat.mtime - first(a).file.stat.mtime;
		});
		return keys.map((k) => {
			const f = first(k);
			return {
				key: `${by}:${k}`,
				title: by === "tag" ? (this.multi ? k : f.subtag || "No category") : f.file.basename,
				cls: by === "tag" && !f.subtag && !this.multi ? "is-unscheduled" : undefined,
				colour: by === "tag" ? catKey(f) : undefined,
				roots: by === "note" ? groups.get(k)!.sort((a, b) => a.item.line - b.item.line) : groups.get(k)!.sort(byDue),
			};
		});
	}

	private renderSection(root: HTMLElement, sec: Section): void {
		const collapsed = this.s.collapsed.includes(sec.key);
		const el = root.createDiv({ cls: "tag2todo-section " + (sec.cls ?? "") + (collapsed ? " is-collapsed" : "") });
		if (sec.colour) paint(el, sec.colour);
		const head = el.createDiv({ cls: "tag2todo-section-head" });
		const caret = head.createSpan({ cls: "tag2todo-caret" });
		setIcon(caret, collapsed ? "chevron-right" : "chevron-down");
		head.createSpan({ cls: "tag2todo-section-title", text: sec.title });
		head.createSpan({ cls: "tag2todo-count", text: String(count(sec.roots)) });
		head.onclick = () => {
			const c = new Set(this.s.collapsed);
			if (c.has(sec.key)) c.delete(sec.key);
			else c.add(sec.key);
			void this.update({ collapsed: [...c] });
		};
		if (collapsed) return;

		const list = el.createDiv({ cls: "tag2todo-list" });
		const showNote = this.s.groupBy !== "note";
		const showTag = this.s.groupBy !== "tag";
		for (const { node, depth, parent } of flatten(sec.roots)) this.renderItem(list, node, depth, showNote, showTag, parent?.item);
	}

	private renderItem(list: HTMLElement, node: Node, depth: number, showNote: boolean, showTag: boolean, parent?: IndexedTodo): void {
		const item = node.item;
		const row = list.createDiv({ cls: "tag2todo-item" + (item.done ? " is-done" : "") + (node.waiting && !item.done ? " is-waiting" : "") });
		if (depth) {
			row.addClass("is-nested");
			row.setCssProps({ "--t2t-depth": String(depth) });
		}
		if (node.waiting && !item.done) row.setAttr("aria-label", "Waiting on an earlier step");

		const cb = row.createEl("input", { type: "checkbox", cls: "task-list-item-checkbox" });
		cb.checked = item.done;
		cb.onclick = (e) => {
			e.stopPropagation();
			void this.plugin.toggleDone(item);
		};

		const body = row.createDiv({ cls: "tag2todo-body" });
		body.createDiv({ cls: "tag2todo-text", text: item.text });
		if (item.notes.length) {
			const notes = body.createDiv({ cls: "tag2todo-notes" });
			for (const n of item.notes) {
				const el = notes.createDiv({ cls: "tag2todo-note-line", text: n.text });
				if (n.level) {
					el.addClass("is-nested");
					el.setCssProps({ "--t2t-level": String(n.level) });
				}
			}
		}
		const meta = body.createDiv({ cls: "tag2todo-meta" });

		// A nested todo's date is only worth showing when it's its own
		if (item.due && !(parent && item.dueInherited && parent.due?.date === item.due.date)) {
			const d = dayDiff(item.due.date, fromISO(toISO(new Date())));
			const label = dateLabel(item.due.date);
			const pill = meta.createSpan({
				cls: "tag2todo-pill tag2todo-date" + (d < 0 && !item.done ? " is-overdue" : "") + (item.due.explicit ? "" : " is-inferred"),
				text: label,
				attr: { "aria-label": item.due.explicit ? item.due.date : `Read from "${item.due.phrase}" → ${item.due.date}` },
			});
			if (item.recur) {
				const r = pill.createSpan({ cls: "tag2todo-recur", attr: { "aria-label": `Repeats ${item.recur.text}` } });
				setIcon(r, "repeat");
			}
			if (!item.due.explicit && !item.dueInherited && !item.done && !item.recur) {
				const pin = pill.createSpan({ cls: "tag2todo-pin", attr: { "aria-label": `Pin: write ${this.s.dateToken} ${item.due.date} into the note` } });
				setIcon(pin, "pin");
				pin.onclick = (e) => {
					e.stopPropagation();
					void this.plugin.pinDate(item);
				};
			}
		}
		// Nested rows: the parent already shows the note, and the tag unless it differs
		if (parent) showNote = false;
		if (parent && parent.tag.toLowerCase() === item.tag.toLowerCase()) showTag = false;
		if (showTag && (item.subtag || this.multi)) {
			const text = this.multi ? (item.subtag ? `${item.root}/${item.subtag}` : item.root) : item.subtag;
			paint(meta.createSpan({ cls: "tag2todo-pill tag2todo-tag", text }), catKey(item));
		}
		if (item.group && !depth) meta.createSpan({ cls: "tag2todo-group", text: item.group });
		if (showNote) meta.createSpan({ cls: "tag2todo-note", text: item.file.basename });

		row.onclick = () => void this.plugin.reveal(item);
	}
}
