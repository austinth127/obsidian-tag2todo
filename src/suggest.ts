// While typing on a todo line, offer to turn "next tuesday" into "📅 2026-12-01".
import {
	Editor,
	EditorPosition,
	EditorSuggest,
	EditorSuggestContext,
	EditorSuggestTriggerInfo,
	moment,
} from "obsidian";
import { dateEndingAt, firstDue, formatToken, RECUR_MARK, recurEndingAt } from "./core";
import type Tag2TodoPlugin from "./main";

interface DateSuggestion {
	date: string;
	phrase: string;
	keepPhrase: boolean;
	/** Normalised rule ("every tuesday") when this suggestion makes the todo repeat */
	recur?: string;
}

/** Is this line a todo, or inside a block under a "#todo" header? */
export function inTodoContext(editor: Editor, line: number, rootTags: string[]): boolean {
	const alt = rootTags.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
	const re = new RegExp(`(^|[\\s(])#(?:${alt})(/|\\s|$)`, "i");
	for (let l = line; l >= 0 && l > line - 200; l--) {
		const text = editor.getLine(l);
		if (l !== line && text.trim() === "") return false;
		if (re.test(text)) return true;
	}
	return false;
}

export class DateSuggest extends EditorSuggest<DateSuggestion> {
	constructor(private plugin: Tag2TodoPlugin) {
		super(plugin.app);
	}

	onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
		const s = this.plugin.settings;
		if (!s.suggestDates) return null;
		const before = editor.getLine(cursor.line).slice(0, cursor.ch);
		if (before.trim().length < 3) return null;
		// "every tuesday" wins over the plain date inside it
		const rec = recurEndingAt(before);
		const phrase = rec && !before.slice(0, rec.index).trimEnd().endsWith(RECUR_MARK) ? rec.phrase : null;
		const hit = phrase ? null : dateEndingAt(before, new Date(), s.numericDates);
		const found = phrase ?? hit?.phrase;
		if (!found || found.trim().length < 3) return null;
		// Already a pinned token? don't re-offer
		const lead = before.slice(0, before.length - found.length);
		if (lead.trimEnd().endsWith(s.dateToken) || lead.trimEnd().endsWith(RECUR_MARK)) return null;
		if (!inTodoContext(editor, cursor.line, s.rootTags)) return null;
		return {
			start: { line: cursor.line, ch: cursor.ch - found.length },
			end: cursor,
			query: found,
		};
	}

	getSuggestions(ctx: EditorSuggestContext): DateSuggestion[] {
		const rec = recurEndingAt(ctx.query);
		if (rec && rec.index === 0) {
			const out: DateSuggestion[] = [
				{ date: firstDue(rec.rule, new Date()), phrase: rec.phrase, keepPhrase: false, recur: rec.text },
			];
			const once = dateEndingAt(ctx.query, new Date());
			if (once) out.push({ date: once.date, phrase: rec.phrase, keepPhrase: true });
			return out;
		}
		const hit = dateEndingAt(ctx.query, new Date());
		if (!hit) return [];
		return [
			{ date: hit.date, phrase: hit.phrase, keepPhrase: false },
			{ date: hit.date, phrase: hit.phrase, keepPhrase: true },
		];
	}

	private textFor(s: DateSuggestion): string {
		const tok = formatToken(this.plugin.settings.dateToken, s.date);
		if (s.recur) return `${RECUR_MARK} ${s.recur} ${tok}`;
		return s.keepPhrase ? `${s.phrase} ${tok}` : tok;
	}

	renderSuggestion(s: DateSuggestion, el: HTMLElement): void {
		el.addClass("tag2todo-suggest");
		el.createDiv({ cls: "tag2todo-suggest-main", text: this.textFor(s) });
		const when = moment(s.date).format("dddd, MMM D");
		const how = s.recur ? `repeats; first ${when}` : s.keepPhrase ? `${when} · keep wording, one time` : `${when} · replace "${s.phrase}"`;
		el.createDiv({ cls: "tag2todo-suggest-sub", text: how });
	}

	selectSuggestion(s: DateSuggestion): void {
		const ctx = this.context;
		if (!ctx) return;
		ctx.editor.replaceRange(this.textFor(s), ctx.start, ctx.end);
	}
}
