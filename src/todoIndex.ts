// Vault-wide todo index. Keeps parsed items per file, updates incrementally.
import { App, Events, TFile, getAllTags } from "obsidian";
import { noteReferenceDate, parseTodos, TodoItem } from "./core";
import type { Tag2TodoSettings } from "./settings";

export interface IndexedTodo extends TodoItem {
	file: TFile;
}

export class TodoIndex extends Events {
	private byPath = new Map<string, IndexedTodo[]>();

	constructor(private app: App, private settings: () => Tag2TodoSettings) {
		super();
	}

	all(): IndexedTodo[] {
		return [...this.byPath.values()].flat();
	}

	private excluded(file: TFile): boolean {
		const folders = this.settings()
			.excludeFolders.split(",")
			.map((s) => s.trim().replace(/^\/|\/$/g, ""))
			.filter(Boolean);
		return folders.some((f) => file.path === f || file.path.startsWith(f + "/"));
	}

	private mightHaveTodos(file: TFile): boolean {
		const cache = this.app.metadataCache.getFileCache(file);
		if (!cache) return true; // not cached yet: read it
		const roots = this.settings().rootTags.map((r) => "#" + r.toLowerCase());
		return (getAllTags(cache) ?? []).some((t) => {
			const l = t.toLowerCase();
			return roots.some((root) => l === root || l.startsWith(root + "/"));
		});
	}

	async update(file: TFile, silent = false): Promise<void> {
		const had = this.byPath.has(file.path);
		if (file.extension !== "md" || this.excluded(file) || !this.mightHaveTodos(file)) {
			if (had) {
				this.byPath.delete(file.path);
				if (!silent) this.trigger("changed");
			}
			return;
		}
		const text = await this.app.vault.cachedRead(file);
		const s = this.settings();
		const items = parseTodos(text, {
			rootTags: s.rootTags,
			numericDates: s.numericDates,
			plainRecur: s.plainRecur,
			dateToken: s.dateToken,
			referenceDate: noteReferenceDate(file.basename, new Date(file.stat.ctime)),
		}).map((it) => ({ ...it, file }));
		if (items.length) this.byPath.set(file.path, items);
		else this.byPath.delete(file.path);
		if (!silent && (had || items.length)) this.trigger("changed");
	}

	remove(path: string): void {
		if (this.byPath.delete(path)) this.trigger("changed");
	}

	rename(file: TFile, oldPath: string): void {
		const items = this.byPath.get(oldPath);
		if (!items) return;
		this.byPath.delete(oldPath);
		this.byPath.set(file.path, items.map((i) => ({ ...i, file })));
		this.trigger("changed");
	}

	async rebuild(): Promise<void> {
		this.byPath.clear();
		await Promise.all(this.app.vault.getMarkdownFiles().map((f) => this.update(f, true)));
		this.trigger("changed");
	}
}
