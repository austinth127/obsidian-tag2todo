// Minimal stand-in for the "obsidian" module so src/view.ts and src/suggest.ts run in a plain browser.
import momentLib from "moment";
export const moment = momentLib;

type ElOpts = { text?: string; cls?: string; attr?: Record<string, string>; type?: string; href?: string; placeholder?: string; value?: string };
declare global {
	interface HTMLElement {
		createEl<K extends keyof HTMLElementTagNameMap>(tag: K, o?: ElOpts): HTMLElementTagNameMap[K];
		createDiv(o?: ElOpts): HTMLDivElement;
		createSpan(o?: ElOpts): HTMLSpanElement;
		empty(): void;
		addClass(c: string): void;
		toggleClass(c: string, on: boolean): void;
		setCssProps(props: Record<string, string>): void;
		setAttr(k: string, v: string): void;
		setText(t: string): void;
	}
}
const P = HTMLElement.prototype as any;
P.createEl = function (tag: string, o: ElOpts = {}) {
	const el = document.createElement(tag);
	if (o.cls) el.className = o.cls.trim();
	if (o.text !== undefined) el.textContent = o.text;
	if (o.type) (el as HTMLInputElement).type = o.type;
	if (o.href !== undefined) el.setAttribute("href", o.href);
	if (o.placeholder !== undefined) el.setAttribute("placeholder", o.placeholder);
	if (o.value !== undefined) (el as HTMLInputElement).value = o.value;
	for (const [k, v] of Object.entries(o.attr ?? {})) el.setAttribute(k, v);
	this.appendChild(el);
	return el;
};
P.createDiv = function (o?: ElOpts) { return this.createEl("div", o); };
P.createSpan = function (o?: ElOpts) { return this.createEl("span", o); };
P.empty = function () { this.replaceChildren(); };
P.addClass = function (c: string) { this.classList.add(c); };
P.toggleClass = function (c: string, on: boolean) { this.classList.toggle(c, on); };
P.setCssProps = function (props: Record<string, string>) { for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v); };
P.setText = function (t: string) { this.textContent = t; };
P.setAttr = function (k: string, v: string) { this.setAttribute(k, v); };

const ICONS: Record<string, string> = {
	copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
	"list-checks": '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
	eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
	"eye-off": '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
	"chevron-right": '<path d="m9 18 6-6-6-6"/>',
	"chevron-down": '<path d="m6 9 6 6 6-6"/>',
	tags: '<path d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19"/><path d="M9.586 5.586A2 2 0 0 0 8.172 5H3a1 1 0 0 0-1 1v5.172a2 2 0 0 0 .586 1.414L8.29 18.29a2.426 2.426 0 0 0 3.42 0l3.58-3.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="6.5" cy="9.5" r=".5" fill="currentColor"/>',
	"more-horizontal": '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
	calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
	tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
	"file-text": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
	"check-check": '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
	settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
	check: '<path d="M20 6 9 17l-5-5"/>',
	"arrow-left": '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
	x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
	repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
	pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
};
export function setIcon(el: HTMLElement, name: string): void {
	el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ""}</svg>`;
}

export class Events {
	on(): unknown { return null; }
	trigger(): void {}
}
export class WorkspaceLeaf {}
export class ItemView {
	contentEl: HTMLElement;
	constructor(public leaf: unknown) { this.contentEl = document.createElement("div"); }
	registerEvent(): void {}
}
export class EditorSuggest<T> {
	context: any = null;
	constructor(public app: unknown) {}
}
export class TFile {}
export const getAllTags = (c: { tags?: { tag: string }[] }) => (c.tags ?? []).map((t) => t.tag);
export const parseFrontMatterTags = () => null;
export class PluginSettingTab {}

/** Minimal Obsidian Menu: a popover with icon, title, check mark and separators. */
class DemoMenuItem {
	title = ""; icon = ""; checked = false; cb: () => void = () => {};
	setTitle(t: string) { this.title = t; return this; }
	setIcon(i: string) { this.icon = i; return this; }
	setChecked(c: boolean) { this.checked = c; return this; }
	onClick(cb: () => void) { this.cb = cb; return this; }
}
export class Menu {
	private entries: (DemoMenuItem | null)[] = [];
	addItem(fn: (i: DemoMenuItem) => void) { const i = new DemoMenuItem(); fn(i); this.entries.push(i); return this; }
	addSeparator() { this.entries.push(null); return this; }
	showAtMouseEvent(e: MouseEvent) {
		document.querySelector(".demo-menu")?.remove();
		const el = document.createElement("div");
		el.className = "demo-menu";
		el.style.cssText = "position:fixed;z-index:9999;min-width:190px;padding:4px;border-radius:8px;background:var(--background-secondary,#2a2a2a);border:1px solid var(--background-modifier-border,#444);box-shadow:0 6px 24px rgba(0,0,0,.35);font-size:13px";
		for (const it of this.entries) {
			if (!it) { const hr = document.createElement("div"); hr.style.cssText = "height:1px;margin:4px 6px;background:var(--background-modifier-border,#444)"; el.appendChild(hr); continue; }
			const row = document.createElement("div");
			row.style.cssText = "display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:5px;cursor:pointer;color:var(--text-normal)";
			row.onmouseenter = () => (row.style.background = "var(--background-modifier-hover,#333)");
			row.onmouseleave = () => (row.style.background = "");
			const ic = document.createElement("span"); ic.style.cssText = "display:flex;color:var(--text-muted)"; setIcon(ic, it.icon);
			const t = document.createElement("span"); t.style.flex = "1"; t.textContent = it.title;
			const ck = document.createElement("span"); ck.style.cssText = "display:flex;color:var(--text-accent)"; if (it.checked) setIcon(ck, "check");
			row.append(ic, t, ck);
			row.onclick = () => { el.remove(); it.cb(); };
			el.appendChild(row);
		}
		document.body.appendChild(el);
		const r = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
		const x = Math.min((r ? r.right : e.clientX) - el.offsetWidth, innerWidth - el.offsetWidth - 8);
		el.style.left = Math.max(8, x) + "px";
		el.style.top = (r ? r.bottom + 4 : e.clientY) + "px";
		setTimeout(() => document.addEventListener("click", function off(ev) { if (!el.contains(ev.target as Node)) { el.remove(); document.removeEventListener("click", off); } }), 0);
	}
}
export class Setting {}

export class Notice {
	constructor(message: string) {
		const el = document.createElement("div");
		el.className = "demo-notice";
		el.textContent = message;
		el.style.cssText = "position:fixed;top:16px;left:50%;transform:translateX(-50%);background:var(--background-secondary,#333);color:var(--text-normal,#fff);border:1px solid var(--background-modifier-border,#555);padding:8px 14px;border-radius:8px;z-index:9999;font-size:14px;box-shadow:0 4px 16px rgba(0,0,0,.25)";
		document.body.appendChild(el);
		setTimeout(() => el.remove(), 2500);
	}
}
