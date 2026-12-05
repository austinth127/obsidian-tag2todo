import { parseTodos, noteReferenceDate, toggleDoneLine, pinDateLine } from "../src/core";
import { TodoView } from "../src/view";
import { Notice } from "obsidian";
import { DateSuggest } from "../src/suggest";
import { DEFAULT_SETTINGS } from "../src/settings";
import type { IndexedTodo } from "../src/todoIndex";

// Sample notes, dated relative to today so the buckets always look realistic.
const iso = (offset: number) => {
	const d = new Date(); d.setDate(d.getDate() + offset);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
interface Note { path: string; basename: string; extension: string; stat: { mtime: number; ctime: number }; text: string }
const mk = (path: string, text: string, age: number): Note => ({
	path, basename: path.replace(/^.*\//, "").replace(/\.md$/, ""), extension: "md",
	stat: { mtime: Date.now() - age * 3600e3, ctime: Date.now() - age * 86400e3 }, text,
});
const notes: Note[] = [
	mk("Journal/" + iso(-1) + ".md", [
		"Long day. Finally unpacked the last box.",
		"",
		"#todo this weekend",
		"- [ ] Hang art in the hallway",
		"- [ ] Fix the wobbly pan handle",
		"- [x] Return trash cans",
		"",
		"#todo/home call landlord about the sink tomorrow",
		"",
		"Ask about the sleep stuff from last week #therapy/question",
		"Finished chapter 4 #reading",
	].join("\n"), 2),
	mk("Journal/" + iso(-3) + ".md", [
		"How do I say no without the guilt? #therapy/question",
		"Felt calmer after the walk #therapy/win",
		"#reading the overstory, 40 pages",
	].join("\n"), 30),
	mk("Journal/" + iso(-6) + ".md", [
		"#todo/home deep clean the fridge monday",
		"#todo/obsidian try the nested list plugin",
		"",
		"- [ ] Plan holiday trip #todo/travel next friday",
		"\t- [ ] Book flights",
		"\t\t- [x] Compare prices",
		"\t- [ ] Ask about pet sitting",
	].join("\n"), 30),
	mk("Journal/" + iso(0) + ".md", [
		"#todo/errands pick up prescription friday",
		"#todo book a haircut 📅 " + iso(9),
		"#todo email Sam the slides next tuesday",
		"#todo figure out what to get Sam for their birthday",
		"#todo/home water the plants 🔁 every week 📅 " + iso(-2),
		"- [ ] take out recycling #todo/home 🔁 every monday",
		"",
		"#todo/gifts dad's birthday present 📅 " + iso(20),
		"\t1. [ ] get a gift",
		"\t2. [ ] wrap it",
		"\t3. [ ] mail it 📅 " + iso(12),
	].join("\n"), 1),
	mk("Projects.md", [
		"#todo plan Sam's birthday dinner saturday",
		"- they like Thai food",
		"- keep it under 8 people",
		"",
		"#todo apartment stuff",
		"\t#todo/home fix the bathroom fan",
		"\t\t- [ ] order replacement part",
		"\t\t#todo/errands return old part to store",
		"\t\t\t- [ ] find receipt",
		"\t- [ ] measure the hallway for a rug",
	].join("\n"), 5),
	mk("Want to Do.md", [
		"#todo",
		"### Fun",
		"- [ ] Learn to bake sourdough",
		"- [ ] Hangboard routine",
		"\t- [ ] Open vs. half crimp",
		"- [ ] Add everyone's birthday to my calendar",
	].join("\n"), 200),
	mk("Ideas.md", [
		"#ideas/app a plant-watering reminder that reads my notes",
		"#ideas/app shared grocery list for the house",
		"#ideas/writing short story about a lighthouse keeper",
		"#ideas try a weekly no-phone evening",
	].join("\n"), 12),
	mk("Work/" + iso(0) + " standup.md", [
		"- [ ] send Q4 numbers to Dana #work/todo friday",
		"- [ ] review onboarding doc #work/todo/hiring",
		"- [ ] book room for offsite #work/todo next wednesday",
	].join("\n"), 3),
];
const inbox = mk("Inbox.md", "", 0);

const settings = { ...DEFAULT_SETTINGS, rootTags: ["todo", "ideas", "work/todo"], unscheduledFirst: true, groupBy: (location.hash === "#by-tag" ? "tag" : "date") as "tag" | "date" };
if (location.hash === "#tags-open") { settings.activeRoot = "todo"; settings.tagsOpen = true; settings.tagFilters = ["todo/home", "todo/errands"]; }
if (location.hash === "#tags-many") settings.tagFilters = ["todo/home", "todo/errands", "todo/travel", "todo/obsidian", "todo"];
if (location.hash === "#by-tag-todo") { settings.groupBy = "tag"; settings.activeRoot = "todo"; }
let items: IndexedTodo[] = [];
function reindex() {
	items = [];
	for (const n of [...notes, inbox]) {
		for (const it of parseTodos(n.text, { rootTags: settings.rootTags, dateToken: settings.dateToken, referenceDate: noteReferenceDate(n.basename, new Date(n.stat.ctime)) }))
			items.push({ ...it, file: n as any });
	}
}
function editLine(item: IndexedTodo, fn: (l: string) => string) {
	const n = item.file as unknown as Note;
	const lines = n.text.split("\n");
	lines[item.line] = fn(lines[item.line]!);
	n.text = lines.join("\n");
	n.stat.mtime = Date.now();
	refresh();
	showNote(n, item.line, true);
}

const plugin: any = {
	settings,
	index: { all: () => items, on: () => null },
	saveSettings: async () => {},
	refreshViews: () => view.render(),
	openAt: async (n: Note, line: number) => { showNote(n, line, false); setTab("note"); },
	openSearch: () => { new (Notice as any)("In Obsidian this opens Search with tag:#…"); return true; },
	openSettings: () => new (Notice as any)("In Obsidian this opens Tag2Todo's settings"),
	setLists: async (roots: string[]) => {
		settings.rootTags = roots;
		if (!roots.includes(settings.activeRoot)) settings.activeRoot = "";
		refresh();
	},
	toggleDone: async (i: IndexedTodo) => editLine(i, (l) => toggleDoneLine(l, i, settings.dateToken)),
	pinDate: async (i: IndexedTodo) => editLine(i, (l) => pinDateLine(l, i, settings.dateToken)),
	reveal: async (i: IndexedTodo) => { showNote(i.file as any, i.line, false); setTab("note"); },
	app: {},
};

const view = new TodoView({} as any, plugin);
(view as any).app = {
	vault: {
		getMarkdownFiles: () => (inbox.text ? [...notes, inbox] : notes),
		cachedRead: async (n: Note) => n.text,
	},
	metadataCache: {
		getFileCache: (n: Note) => ({
			tags: n.text.split("\n").flatMap((l, line) => (l.match(/#[\w/-]+/g) ?? []).map((tag) => ({ tag, position: { start: { line } } }))),
		}),
	},
};
if (location.hash.startsWith("#picker")) { (view as any).pickerOpen = true; if (location.hash === "#picker-peek") (view as any).previewTag = "therapy"; view.render(); }
document.getElementById("sidebar")!.appendChild(view.contentEl);
// Demo: show what the copy button puts on the clipboard (clipboard is often blocked in embeds)
{
	const orig = navigator.clipboard?.writeText?.bind(navigator.clipboard);
	const show = (text: string) => {
		let pre = document.getElementById("copied") as HTMLPreElement | null;
		if (!pre) {
			pre = document.createElement("pre");
			pre.id = "copied";
			pre.style.cssText = "white-space:pre-wrap;font-size:12px;margin:12px 0 0;padding:10px;border:1px dashed var(--background-modifier-border);border-radius:8px;color:var(--text-muted)";
			document.getElementById("sidebar")!.appendChild(pre);
		}
		pre.textContent = "Copied:\n\n" + text;
	};
	try {
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => { show(t); try { await orig?.(t); } catch { /* blocked */ } } } });
	} catch { /* read-only */ }
	if (location.hash === "#copy") setTimeout(() => show(view.checklistText().text), 0);
}
function refresh() { reindex(); view.render(); renderNoteList(); }

// ---- Note pane: a read-only editor look-alike
const noteSel = document.getElementById("note-select") as HTMLSelectElement;
const noteBody = document.getElementById("note-body")!;
let current: Note = notes[0]!;
function renderNoteList() {
	const all = inbox.text ? [...notes, inbox] : notes;
	noteSel.innerHTML = "";
	for (const n of all) {
		const o = document.createElement("option");
		o.value = n.path; o.textContent = n.basename; o.selected = n === current;
		noteSel.appendChild(o);
	}
}
noteSel.onchange = () => showNote([...notes, inbox].find((n) => n.path === noteSel.value)!, -1, false);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function decorate(line: string): string {
	let h = esc(line).replace(/\t/g, '<span class="tab"></span>');
	h = h.replace(/^(\s*(?:<span class="tab"><\/span>)*)- \[( |x)\] /, (_m, pre, x) => `${pre}<span class="cb${x === "x" ? " on" : ""}"></span>`);
	h = h.replace(/^- /, '<span class="bullet">•</span>');
	h = h.replace(/^(#{1,6}) (.*)$/, '<span class="hd">$2</span>');
	h = h.replace(/(^|\s)(#[\w/-]+)/g, '$1<span class="tag">$2</span>');
	h = h.replace(/(📅|✅) (\d{4}-\d{2}-\d{2})/gu, '<span class="tok">$1 $2</span>');
	return h || "&nbsp;";
}
function showNote(n: Note, line: number, flash: boolean) {
	current = n; renderNoteList();
	noteBody.innerHTML = n.text.split("\n").map((l, i) => `<div class="ln${i === line ? (flash ? " flash" : " hit") : ""}${/^- \[x\]/.test(l.trim()) ? " done" : ""}">${decorate(l)}</div>`).join("");
	noteBody.querySelector(".hit, .flash")?.scrollIntoView({ block: "nearest" });
}

// ---- Typing pane: the real DateSuggest, fed by a one-line fake editor
const input = document.getElementById("type-input") as HTMLInputElement;
const pop = document.getElementById("suggest")!;
const suggest = new DateSuggest(plugin);
const fakeEditor: any = {
	getLine: () => input.value,
	replaceRange(text: string, from: { ch: number }, to: { ch: number }) {
		input.value = input.value.slice(0, from.ch) + text + input.value.slice(to.ch);
		const c = from.ch + text.length;
		input.setSelectionRange(c, c);
	},
};
let sel = 0;
let sugs: any[] = [];
function updateSuggest() {
	const cursor = { line: 0, ch: input.selectionStart ?? input.value.length };
	const trig = suggest.onTrigger(cursor as any, fakeEditor);
	pop.innerHTML = "";
	if (!trig) { pop.hidden = true; sugs = []; return; }
	suggest.context = { ...trig, editor: fakeEditor };
	sugs = suggest.getSuggestions(suggest.context);
	sel = Math.min(sel, sugs.length - 1);
	sugs.forEach((s, i) => {
		const el = document.createElement("div");
		el.className = "suggestion-item" + (i === sel ? " is-selected" : "");
		suggest.renderSuggestion(s, el);
		el.onmousedown = (e) => { e.preventDefault(); pick(i); };
		pop.appendChild(el);
	});
	pop.hidden = !sugs.length;
}
function pick(i: number) {
	suggest.selectSuggestion(sugs[i]);
	sel = 0; updateSuggest(); input.focus();
}
input.addEventListener("input", () => { sel = 0; updateSuggest(); });
input.addEventListener("keyup", (e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) updateSuggest(); });
input.addEventListener("keydown", (e) => {
	if (pop.hidden) { if (e.key === "Enter") { e.preventDefault(); addToInbox(); } return; }
	if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % sugs.length; updateSuggest(); }
	else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + sugs.length) % sugs.length; updateSuggest(); }
	else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(sel); }
	else if (e.key === "Escape") { pop.hidden = true; }
});
document.querySelectorAll<HTMLButtonElement>("[data-try]").forEach((b) => {
	b.onclick = () => { input.value = b.dataset.try!; input.focus(); input.setSelectionRange(input.value.length, input.value.length); sel = 0; updateSuggest(); };
});
// #try=<n>: press the nth "Try" chip on load (for screenshots)
{
	const m = /^#try=(\d+)$/.exec(location.hash);
	const chips = document.querySelectorAll<HTMLButtonElement>("[data-try]");
	if (m) setTimeout(() => chips[Number(m[1])]?.click(), 0);
}
function addToInbox() {
	const v = input.value.trim();
	if (!v) return;
	const line = /#todo\b/i.test(v) ? v : `#todo ${v}`;
	inbox.text = inbox.text ? inbox.text + "\n" + line : line;
	inbox.stat.mtime = Date.now();
	input.value = "#todo ";
	updateSuggest(); refresh();
	const msg = document.getElementById("added")!;
	msg.hidden = false; setTimeout(() => (msg.hidden = true), 2500);
}
document.getElementById("add-btn")!.onclick = addToInbox;

// ---- Tabs (phone); on wide screens all panes show side by side
function setTab(t: string) {
	document.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
	document.querySelectorAll<HTMLElement>(".pane").forEach((p) => p.classList.toggle("is-shown", p.id === "pane-" + t));
}
document.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => (b.onclick = () => setTab(b.dataset.tab!)));

refresh();
showNote(notes[0]!, -1, false);
const fromHash = () => { const h = location.hash.slice(1); setTab(["note", "type"].includes(h) || h.startsWith("try=") ? (h.startsWith("try=") ? "type" : h) : "sidebar"); };
window.addEventListener("hashchange", fromHash);
fromHash();
input.setSelectionRange(input.value.length, input.value.length);
updateSuggest();
