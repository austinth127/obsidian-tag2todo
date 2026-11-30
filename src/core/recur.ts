// Recurring todos: "🔁 every tuesday 📅 2026-12-01". Obsidian-free.
//
// Ticking a recurring todo rolls its 📅 forward in place (no new lines).
// Skipped occurrences don't pile up: the next date is always after today.

import { fromISO, toISO } from "./dates";

export type Unit = "day" | "week" | "month" | "year";

export type Rule =
	| { kind: "interval"; n: number; unit: Unit; whenDone: boolean }
	| { kind: "weekdays"; days: number[]; whenDone: boolean }
	| { kind: "monthday"; day: number; n: number; whenDone: boolean };

export interface RecurHit {
	rule: Rule;
	/** Normalised rule text, e.g. "every tuesday" */
	text: string;
	phrase: string;
	index: number;
	/** Written with "recur" / "repeat", so it counts anywhere on the line */
	keyword: boolean;
}

export const RECUR_MARK = "🔁";

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, other: 2 };
const DAYS: [RegExp, number][] = [
	[/^sun(day)?s?$/, 0],
	[/^mon(day)?s?$/, 1],
	[/^tue(s|sday)?s?$/, 2],
	[/^wed(nesday)?s?$/, 3],
	[/^thu(r|rs|rsday)?s?$/, 4],
	[/^fri(day)?s?$/, 5],
	[/^sat(urday)?s?$/, 6],
];
const DAY_WORD = "(?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|rsday|urday)?s?";
const N_WORD = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|other)";
const WHEN_DONE = "(?:\\s+when\\s+done)?";
const KW = "(?:recur|recurs|recurring|repeat|repeats|repeating)";
const DAY_LIST = `${DAY_WORD}(?:\\s*(?:,|and|&)\\s*(?:and\\s+)?${DAY_WORD})*`;

// One combined pattern; alternatives are tried in order.
// Optional "recur"/"repeat" keyword, then one rule. Groups: 1 keyword, 2–8 rule parts, 9 "when done".
const RECUR = new RegExp(
	`\\b(?:(${KW})\\s+(?:on\\s+)?)?(?:` +
		[
			// every month on the 15th / every 2 months on the 1st
			`every\\s+(?:(${N_WORD})\\s+)?months?\\s+on\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)?`,
			// every mon, wed and fri
			`every\\s+(${DAY_LIST})`,
			// every weekday / every weekend
			`every\\s+(weekday|weekend)s?`,
			// every 3 days / every other week / every day
			`every\\s+(?:(${N_WORD})\\s+)?(day|week|month|year)s?`,
			// daily / weekly / monthly / yearly
			`(daily|weekly|monthly|yearly|annually)`,
		].join("|") +
		`)(${WHEN_DONE})(?![\\w])`,
	"gi",
);

// "repeat mondays", "recur on tue and thu": keyword + weekdays, no "every". Groups: 1 keyword, 2 days, 3 "when done".
const KW_DAYS = new RegExp(`\\b(${KW})\\s+(?:on\\s+)?(${DAY_LIST})(${WHEN_DONE})(?![\\w])`, "gi");

function num(s: string | undefined): number {
	if (!s) return 1;
	const n = Number(s);
	return Number.isFinite(n) && n > 0 ? n : NUM[s.toLowerCase()] ?? 1;
}

function dayOf(word: string): number | null {
	const w = word.toLowerCase();
	for (const [re, d] of DAYS) if (re.test(w)) return d;
	return null;
}

const UNIT_OF: Record<string, Unit> = { daily: "day", weekly: "week", monthly: "month", yearly: "year", annually: "year" };

function days(list: string): number[] {
	return [...new Set(list.split(/\s*(?:,|and|&)\s*/i).map(dayOf).filter((d): d is number => d !== null))].sort();
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

function fromMatch(m: RegExpExecArray): RecurHit {
	const whenDone = /when\s+done/i.test(m[9] ?? "");
	const phrase = m[0];
	let rule: Rule;
	if (m[3]) rule = { kind: "monthday", day: Math.min(31, Number(m[3])), n: num(m[2]), whenDone };
	else if (m[4]) rule = { kind: "weekdays", days: days(m[4]), whenDone };
	else if (m[5]) rule = { kind: "weekdays", days: m[5].toLowerCase() === "weekday" ? [1, 2, 3, 4, 5] : [0, 6], whenDone };
	else if (m[7]) rule = { kind: "interval", n: num(m[6]), unit: m[7].toLowerCase() as Unit, whenDone };
	else rule = { kind: "interval", n: 1, unit: UNIT_OF[m[8]!.toLowerCase()]!, whenDone };
	// Rule text without the keyword: "recur weekly" -> "weekly"
	const ruleText = m[1] ? phrase.slice(m[1].length).replace(/^\s+(?:on\s+)?/i, "") : phrase;
	return { rule, text: norm(ruleText), phrase, index: m.index, keyword: !!m[1] };
}

function fromKwDays(m: RegExpExecArray): RecurHit {
	const whenDone = /when\s+done/i.test(m[3] ?? "");
	return { rule: { kind: "weekdays", days: days(m[2]!), whenDone }, text: norm(`every ${m[2]}${m[3] ?? ""}`), phrase: m[0], index: m.index, keyword: true };
}

/** Every recurrence phrase in text, in order, without overlaps. */
function findAll(text: string): RecurHit[] {
	const hits: RecurHit[] = [];
	RECUR.lastIndex = 0;
	for (let m = RECUR.exec(text); m; m = RECUR.exec(text)) hits.push(fromMatch(m));
	KW_DAYS.lastIndex = 0;
	for (let m = KW_DAYS.exec(text); m; m = KW_DAYS.exec(text)) hits.push(fromKwDays(m));
	hits.sort((a, b) => a.index - b.index || b.phrase.length - a.phrase.length);
	const out: RecurHit[] = [];
	for (const h of hits) {
		const last = out[out.length - 1];
		if (!last || h.index >= last.index + last.phrase.length) out.push(h);
	}
	return out;
}

/** First recurrence phrase anywhere in text. */
export function findRecur(text: string): RecurHit | null {
	return findAll(text)[0] ?? null;
}

/** For the editor: a recurrence phrase ending exactly at the end of `before`. */
export function recurEndingAt(before: string): RecurHit | null {
	const hits = findAll(before).filter((h) => h.index + h.phrase.length === before.length);
	return hits[hits.length - 1] ?? null;
}

/** "🔁 every tuesday" inside a line. Rule text runs to the next marker, tag or end. */
export function readRecurToken(line: string): RecurInLine | null {
	const at = line.indexOf(RECUR_MARK);
	if (at < 0) return null;
	const rest = line.slice(at + RECUR_MARK.length);
	const end = rest.search(/📅|✅|⏳|🛫|➕|(?:^|\s)#\S/u);
	const body = end < 0 ? rest : rest.slice(0, end);
	const hit = findRecur(body);
	if (!hit) return null;
	return { ...hit, tokenIndex: at, tokenLength: RECUR_MARK.length + body.trimEnd().length };
}

export type RecurInLine = RecurHit & { tokenIndex: number; tokenLength: number };

/**
 * The repeat rule on a todo line, in order of trust:
 * 1. "🔁 every tuesday" token
 * 2. "recur weekly" / "repeat mondays" anywhere
 * 3. with `plain`, a bare rule ending the line: "water plants weekly", "standup every weekday"
 */
export function readRecur(line: string, plain = true): RecurInLine | null {
	const token = readRecurToken(line);
	if (token) return token;
	const hits = findAll(line);
	const kw = hits.find((h) => h.keyword);
	if (kw) return { ...kw, tokenIndex: kw.index, tokenLength: kw.phrase.length };
	if (!plain) return null;
	// End of the todo's own words: ignore trailing tags and date markers
	const end = line.replace(/(?:\s+(?:#[^\s#]+|[📅✅⏳🛫➕]\s*\d{4}-\d{2}-\d{2}))+\s*$/u, "").trimEnd().length;
	const tail = hits.find((h) => h.index + h.phrase.length === end);
	return tail ? { ...tail, tokenIndex: tail.index, tokenLength: tail.phrase.length } : null;
}

function addDays(d: Date, n: number): Date {
	const r = new Date(d);
	r.setDate(r.getDate() + n);
	return r;
}

function addMonths(d: Date, n: number, day = d.getDate()): Date {
	const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
	const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
	r.setDate(Math.min(day, last));
	return r;
}

/** First occurrence strictly after `after`. */
function stepAfter(rule: Rule, after: Date, anchorDay: number): Date {
	switch (rule.kind) {
		case "interval":
			if (rule.unit === "day") return addDays(after, rule.n);
			if (rule.unit === "week") return addDays(after, 7 * rule.n);
			if (rule.unit === "month") return addMonths(after, rule.n, anchorDay);
			return addMonths(after, 12 * rule.n, anchorDay);
		case "weekdays": {
			for (let i = 1; i <= 7; i++) {
				const d = addDays(after, i);
				if (rule.days.includes(d.getDay())) return d;
			}
			return addDays(after, 7);
		}
		case "monthday": {
			const thisMonth = addMonths(after, 0, rule.day);
			return thisMonth > after ? thisMonth : addMonths(after, rule.n, rule.day);
		}
	}
}

/**
 * Next due date when the todo is ticked today.
 * Fixed schedules keep their rhythm from the old due date; "when done" counts from today.
 * Either way the result is after today, so skipped occurrences collapse into one.
 */
export function nextDue(rule: Rule, due: string | null, today: Date): string {
	const t = fromISO(toISO(today));
	let base = !rule.whenDone && due ? fromISO(due) : t;
	const anchor = base.getDate();
	let next = stepAfter(rule, base, anchor);
	for (let guard = 0; next <= t && guard < 5000; guard++) {
		base = next;
		next = stepAfter(rule, base, anchor);
	}
	return toISO(next);
}

/** First occurrence on or after `from` — used when a recurring todo has no 📅 yet. */
export function firstDue(rule: Rule, from: Date): string {
	const f = fromISO(toISO(from));
	if (rule.kind === "weekdays" && rule.days.includes(f.getDay())) return toISO(f);
	if (rule.kind === "monthday" && f.getDate() === rule.day) return toISO(f);
	if (rule.kind === "interval") return toISO(f);
	return toISO(stepAfter(rule, addDays(f, -1), rule.kind === "monthday" ? rule.day : f.getDate()));
}
