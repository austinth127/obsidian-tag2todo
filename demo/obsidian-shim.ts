// Minimal stand-in for the "obsidian" module so src/view.ts and src/suggest.ts run in a plain browser.
import momentLib from "moment";
export const moment = momentLib;

type ElOpts = { text?: string; cls?: string; attr?: Record<string, string>; type?: string };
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
	}
}
const P = HTMLElement.prototype as any;
P.createEl = function (tag: string, o: ElOpts = {}) {
	const el = document.createElement(tag);
	if (o.cls) el.className = o.cls.trim();
	if (o.text !== undefined) el.textContent = o.text;
	if (o.type) (el as HTMLInputElement).type = o.type;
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
P.setAttr = function (k: string, v: string) { this.setAttribute(k, v); };

const ICONS: Record<string, string> = {
	copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
	"list-checks": '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
	eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
	"eye-off": '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
	"chevron-right": '<path d="m9 18 6-6-6-6"/>',
	"chevron-down": '<path d="m6 9 6 6 6-6"/>',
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
export const getAllTags = () => [];
export class PluginSettingTab {}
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
