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

// One combined pattern; alternatives are tried in order.
const RECUR = new RegExp(
	"\\b(?:" +
		[
			// every month on the 15th / every 2 months on the 1st
			`every\\s+(?:(${N_WORD})\\s+)?months?\\s+on\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)?`,
			// every mon, wed and fri
			`every\\s+(${DAY_WORD}(?:\\s*(?:,|and|&)\\s*(?:and\\s+)?${DAY_WORD})*)`,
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

function fromMatch(m: RegExpExecArray): RecurHit {
	const whenDone = /when\s+done/i.test(m[8] ?? "");
	const phrase = m[0];
	let rule: Rule;
	if (m[2]) rule = { kind: "monthday", day: Math.min(31, Number(m[2])), n: num(m[1]), whenDone };
	else if (m[3]) {
		const days = [...new Set(m[3].split(/\s*(?:,|and|&)\s*/i).map(dayOf).filter((d): d is number => d !== null))].sort();
		rule = { kind: "weekdays", days, whenDone };
	} else if (m[4]) rule = { kind: "weekdays", days: m[4].toLowerCase() === "weekday" ? [1, 2, 3, 4, 5] : [0, 6], whenDone };
	else if (m[6]) rule = { kind: "interval", n: num(m[5]), unit: m[6].toLowerCase() as Unit, whenDone };
	else rule = { kind: "interval", n: 1, unit: UNIT_OF[m[7]!.toLowerCase()]!, whenDone };
	return { rule, text: phrase.trim().replace(/\s+/g, " ").toLowerCase(), phrase, index: m.index };
}

/** First recurrence phrase anywhere in text. */
export function findRecur(text: string): RecurHit | null {
	RECUR.lastIndex = 0;
	const m = RECUR.exec(text);
	return m ? fromMatch(m) : null;
}

/** For the editor: a recurrence phrase ending exactly at the end of `before`. */
export function recurEndingAt(before: string): RecurHit | null {
	RECUR.lastIndex = 0;
	let last: RecurHit | null = null;
	for (let m = RECUR.exec(before); m; m = RECUR.exec(before)) {
		if (m.index + m[0].length === before.length) last = fromMatch(m);
	}
	return last;
}

/** "🔁 every tuesday" inside a line. Rule text runs to the next marker, tag or end. */
export function readRecurToken(line: string): (RecurHit & { tokenIndex: number; tokenLength: number }) | null {
	const at = line.indexOf(RECUR_MARK);
	if (at < 0) return null;
	const rest = line.slice(at + RECUR_MARK.length);
	const end = rest.search(/📅|✅|⏳|🛫|➕|(?:^|\s)#\S/u);
	const body = end < 0 ? rest : rest.slice(0, end);
	const hit = findRecur(body);
	if (!hit) return null;
	return { ...hit, tokenIndex: at, tokenLength: RECUR_MARK.length + body.trimEnd().length };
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
