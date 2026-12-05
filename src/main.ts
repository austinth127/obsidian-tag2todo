import { MarkdownView, Notice, Plugin, TFile, moment } from "obsidian";
import { findDates, formatToken, normaliseRoots, pinDateLine, toggleDoneLine, tokenRegex } from "./core";
import { IndexedTodo, TodoIndex } from "./todoIndex";
import { DEFAULT_SETTINGS, Tag2TodoSettings, Tag2TodoSettingTab } from "./settings";
import { DateSuggest } from "./suggest";
import { TodoView, VIEW_TYPE } from "./view";

export default class Tag2TodoPlugin extends Plugin {
	settings!: Tag2TodoSettings;
	index!: TodoIndex;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.index = new TodoIndex(this.app, () => this.settings);

		this.registerView(VIEW_TYPE, (leaf) => new TodoView(leaf, this));
		this.registerEditorSuggest(new DateSuggest(this));
		this.addSettingTab(new Tag2TodoSettingTab(this.app, this));
		this.addRibbonIcon("list-checks", "Open todos", () => void this.activateView());

		this.addCommand({ id: "open-todos", name: "Open todos", callback: () => void this.activateView() });
		this.addCommand({
			id: "convert-dates-line",
			name: "Convert date phrases on current line",
			editorCallback: (editor) => {
				const line = editor.getCursor().line;
				const text = editor.getLine(line);
				const hits = findDates(text, new Date());
				if (!hits.length) {
					new Notice("No date phrases on this line");
					return;
				}
				let out = text;
				for (const h of [...hits].reverse())
					out = out.slice(0, h.index) + formatToken(this.settings.dateToken, h.date) + out.slice(h.index + h.phrase.length);
				editor.setLine(line, out);
			},
		});
		this.addCommand({ id: "rebuild-index", name: "Rebuild todo index", callback: () => void this.index.rebuild() });

		// metadataCache "changed" fires after a file is re-parsed, so tag prefilter is fresh
		this.registerEvent(this.app.metadataCache.on("changed", (f) => void this.index.update(f)));
		this.registerEvent(this.app.vault.on("delete", (f) => this.index.remove(f.path)));
		this.registerEvent(
			this.app.vault.on("rename", (f, old) => {
				if (f instanceof TFile) this.index.rename(f, old);
			}),
		);

		this.app.workspace.onLayoutReady(() => void this.index.rebuild());
	}

	async loadSettings(): Promise<void> {
		const data = ((await this.loadData()) ?? {}) as Partial<Tag2TodoSettings> & { tagFilter?: string | null; rootTag?: string };
		// v0.1 stored a single tag filter
		if (typeof data.tagFilter === "string" && !data.tagFilters) data.tagFilters = [data.tagFilter];
		delete data.tagFilter;
		// v0.2: one root tag -> list of roots; filters become "root/top"
		if (typeof data.rootTag === "string" && !data.rootTags) {
			const root = data.rootTag.replace(/^#/, "").toLowerCase() || "todo";
			data.rootTags = [root];
			data.tagFilters = (data.tagFilters ?? []).map((t) => (t ? `${root}/${t}` : root));
		}
		delete data.rootTag;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** Replace the set of lists (root tags) and re-index. */
	async setLists(roots: string[]): Promise<void> {
		const s = this.settings;
		const next = normaliseRoots(roots);
		if (!next.length) return;
		s.rootTags = next;
		if (!next.includes(s.activeRoot)) s.activeRoot = "";
		const owns = (k: string) => next.some((r) => k === r || k.startsWith(r + "/"));
		s.tagFilters = s.tagFilters.filter(owns);
		await this.saveSettings();
		await this.index.rebuild();
	}

	openSettings(): void {
		// Not in the public API, but stable for years
		const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
		setting?.open();
		setting?.openTabById(this.manifest.id);
	}

	refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			if (leaf.view instanceof TodoView) leaf.view.render();
		}
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
		if (!leaf) {
			leaf = workspace.getRightLeaf(false) ?? workspace.getLeaf(true);
			await leaf.setViewState({ type: VIEW_TYPE, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	async reveal(item: IndexedTodo): Promise<void> {
		await this.openAt(item.file, item.line);
	}

	/** Open a note with the cursor at the end of a line (or at the top for line -1). */
	async openAt(file: TFile, line: number): Promise<void> {
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file, line >= 0 ? { eState: { line } } : {});
		const view = leaf.view;
		if (line >= 0 && view instanceof MarkdownView) {
			const pos = { line, ch: view.editor.getLine(line).length };
			view.editor.setCursor(pos);
			view.editor.scrollIntoView({ from: pos, to: pos }, true);
		}
	}

	/** Run a query in the core Search pane, if it's on. */
	openSearch(query: string): boolean {
		// Not in the public API, but long-standing
		const search = (this.app as unknown as { internalPlugins?: { getPluginById(id: string): { instance?: { openGlobalSearch(q: string): void } } | null } })
			.internalPlugins?.getPluginById("global-search")?.instance;
		if (!search) return false;
		search.openGlobalSearch(query);
		return true;
	}

	/** Rewrite one line of a file, after checking it still matches what we indexed. */
	private async editLine(item: IndexedTodo, fn: (line: string) => string): Promise<boolean> {
		let ok = false;
		await this.app.vault.process(item.file, (data) => {
			const lines = data.split("\n");
			const cur = lines[item.line];
			if (cur === undefined || cur.replace(/\r$/, "") !== item.raw) return data;
			const cr = cur.endsWith("\r") ? "\r" : "";
			lines[item.line] = fn(item.raw) + cr;
			ok = true;
			return lines.join("\n");
		});
		if (!ok) {
			new Notice("That note changed since it was indexed — refreshing.");
			await this.index.update(item.file);
		}
		return ok;
	}

	/** Open todos nested (at any depth) under this one. */
	private openDescendants(item: IndexedTodo): IndexedTodo[] {
		const inFile = this.index.all().filter((i) => i.file === item.file);
		const out: IndexedTodo[] = [];
		const walk = (line: number) => {
			for (const c of inFile) {
				if (c.parent !== line) continue;
				if (!c.done && !c.recur) out.push(c);
				walk(c.line);
			}
		};
		walk(item.line);
		return out;
	}

	/** Rewrite several lines of one file at once; all must still match the index. */
	private async editLines(items: IndexedTodo[], fn: (line: string, item: IndexedTodo) => string): Promise<boolean> {
		const file = items[0]!.file;
		let ok = false;
		await this.app.vault.process(file, (data) => {
			const lines = data.split("\n");
			const strip = (l: string | undefined) => l?.replace(/\r$/, "");
			if (items.some((i) => strip(lines[i.line]) !== i.raw)) return data;
			for (const i of items) {
				const cr = lines[i.line]!.endsWith("\r") ? "\r" : "";
				lines[i.line] = fn(i.raw, i) + cr;
			}
			ok = true;
			return lines.join("\n");
		});
		if (!ok) {
			new Notice("That note changed since it was indexed — refreshing.");
			await this.index.update(file);
		}
		return ok;
	}

	async toggleDone(item: IndexedTodo): Promise<void> {
		// Finishing a parent finishes its open children too
		if (!item.done && !item.recur) {
			const kids = this.openDescendants(item);
			if (kids.length) {
				const ok = await this.editLines([item, ...kids], (line, it) => toggleDoneLine(line, it, this.settings.dateToken));
				if (ok) new Notice(`Done, with ${kids.length} step${kids.length === 1 ? "" : "s"} under it`);
				return;
			}
		}
		let after = "";
		const ok = await this.editLine(item, (line) => (after = toggleDoneLine(line, item, this.settings.dateToken)));
		if (ok && item.recur && !item.done) {
			const m = tokenRegex(this.settings.dateToken).exec(after);
			if (m?.[1]) new Notice(`Repeats ${item.recur.text}. Next: ${moment(m[1]).format("ddd MMM D")}`);
		}
	}

	async pinDate(item: IndexedTodo): Promise<void> {
		await this.editLine(item, (line) => pinDateLine(line, item, this.settings.dateToken));
	}
}
