import { App, PluginSettingTab, Setting } from "obsidian";
import type Tag2TodoPlugin from "./main";
import { normaliseRoots } from "./core";

export type GroupBy = "date" | "tag" | "note";

export interface Tag2TodoSettings {
	/** Root tags, one per list: todo, ideas, work/todo… */
	rootTags: string[];
	dateToken: string;
	unscheduledFirst: boolean;
	excludeFolders: string;
	suggestDates: boolean;
	// view state
	groupBy: GroupBy;
	showDone: boolean;
	/** Colour categories (tag pills, chips, tag-view headings) */
	colours: boolean;
	/** Which list the sidebar shows; "" = all lists */
	activeRoot: string;
	/** Selected categories as "root/top" (bare "root" = no category). Empty = show all */
	tagFilters: string[];
	tagsOpen: boolean;
	collapsed: string[];
}

export const DEFAULT_SETTINGS: Tag2TodoSettings = {
	rootTags: ["todo"],
	dateToken: "📅",
	unscheduledFirst: true,
	excludeFolders: "Templates",
	suggestDates: true,
	groupBy: "date",
	showDone: false,
	colours: true,
	activeRoot: "",
	tagFilters: [],
	tagsOpen: false,
	collapsed: [],
};

export class Tag2TodoSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: Tag2TodoPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const save = async (reindex = false) => {
			await this.plugin.saveSettings();
			if (reindex) await this.plugin.index.rebuild();
		};

		new Setting(containerEl).setName("Todos").setHeading();

		new Setting(containerEl)
			.setName("Lists")
			.setDesc("Comma-separated root tags, one per list, e.g. todo, ideas, backlog, work/todo. Each collects its tag and nested tags (#ideas/app). Switch between them at the top of the sidebar.")
			.addText((t) =>
				t.setValue(this.plugin.settings.rootTags.join(", ")).onChange(async (v) => {
					const roots = normaliseRoots(v.split(","));
					this.plugin.settings.rootTags = roots.length ? roots : ["todo"];
					if (!this.plugin.settings.rootTags.includes(this.plugin.settings.activeRoot)) this.plugin.settings.activeRoot = "";
					await save(true);
				}),
			);

		new Setting(containerEl)
			.setName("Due date marker")
			.setDesc("Written before pinned dates, e.g. 📅 2026-12-01 (Tasks-plugin compatible).")
			.addText((t) =>
				t.setValue(this.plugin.settings.dateToken).onChange(async (v) => {
					this.plugin.settings.dateToken = v.trim() || "📅";
					await save(true);
				}),
			);

		new Setting(containerEl)
			.setName("Suggest dates while typing")
			.setDesc("On todo lines, typing \"next tuesday\" offers to turn it into a date. Enter accepts, Esc dismisses.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.suggestDates).onChange(async (v) => {
					this.plugin.settings.suggestDates = v;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName("Unscheduled first")
			.setDesc("Float todos with no date to the top so they get triaged.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.unscheduledFirst).onChange(async (v) => {
					this.plugin.settings.unscheduledFirst = v;
					await save();
					this.plugin.refreshViews();
				}),
			);

		new Setting(containerEl)
			.setName("Colourful categories")
			.setDesc("Give each category its own colour on tag pills, filter chips and Tag view headings.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.colours).onChange(async (v) => {
					this.plugin.settings.colours = v;
					await save();
					this.plugin.refreshViews();
				}),
			);

		new Setting(containerEl)
			.setName("Excluded folders")
			.setDesc("Comma-separated folder paths to skip.")
			.addText((t) =>
				t.setValue(this.plugin.settings.excludeFolders).onChange(async (v) => {
					this.plugin.settings.excludeFolders = v;
					await save(true);
				}),
			);
	}
}
