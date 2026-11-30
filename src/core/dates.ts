// Natural-language date handling. Obsidian-free so it can be unit tested in node.
import * as chrono from "chrono-node";

export interface DateHit {
	/** Local date, YYYY-MM-DD */
	date: string;
	/** Exact source text that produced the date */
	phrase: string;
	/** Offset of phrase within the searched text */
	index: number;
	/** true when written as an explicit token (📅 2026-12-01), false when inferred from prose */
	explicit: boolean;
}

const ISO = /(\d{4})-(\d{2})-(\d{2})/;

export function toISO(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

export function fromISO(s: string): Date {
	const m = ISO.exec(s);
	if (!m) return new Date(NaN);
	return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches the explicit due-date token, e.g. "📅 2026-12-01". */
export function tokenRegex(token: string): RegExp {
	return new RegExp(`${escapeRe(token)}\\s*(\\d{4}-\\d{2}-\\d{2})`);
}

// "this weekend" / "next weekend" / "weekend" — chrono does not handle these.
const WEEKEND = /\b(?:(this|next)\s+)?weekend\b/i;

function weekendDate(which: string | undefined, ref: Date): Date {
	const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
	const dow = d.getDay(); // 0 Sun .. 6 Sat
	let add = dow === 6 ? 0 : dow === 0 ? -1 : 6 - dow; // Saturday of this weekend
	if (which && which.toLowerCase() === "next") add += 7;
	d.setDate(d.getDate() + add);
	return d;
}

const parser = chrono.casual.clone();
const TIME_ONLY = /\b(sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours)\b/i;
const DURATION =
	/^(?:for\s+|within\s+)?(?:a|an|half(?:\s+a)?|a\s+half|few|a\s+few|couple(?:\s+of)?|a\s+couple(?:\s+of)?|\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)?\s*(?:s|m|h|d|w|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|wks?|months?|years?|yrs?)$/i;
const DAYISH =
	/\b(day|days|week|weeks|month|months|year|years|today|tomorrow|tmrw|tonight|mon|tue|wed|thu|fri|sat|sun)\w*\b|\d{1,2}[/-]\d{1,2}/i;

/**
 * Find every natural-language date in `text`. Only results that pin down a
 * day are kept — bare times ("5 minutes", "an hour") are ignored so prose
 * doesn't get spurious due dates.
 */
export function findDates(text: string, ref: Date): DateHit[] {
	const hits: DateHit[] = [];
	for (const r of parser.parse(text, ref, { forwardDate: true })) {
		const s = r.start;
		const pinsDay =
			s.isCertain("day") || s.isCertain("weekday") || s.isCertain("month");
		if (!pinsDay) continue;
		// chrono treats "5 minutes" / "an hour" as now+duration; not a due date
		if (TIME_ONLY.test(r.text) && !DAYISH.test(r.text)) continue;
		if (/^(now|right now)$/i.test(r.text.trim())) continue;
		// Bare durations ("a week", "half day", "3 days") aren't dates; "in 3 days" is.
		if (DURATION.test(r.text.trim())) continue;
		hits.push({ date: toISO(r.date()), phrase: r.text, index: r.index, explicit: false });
	}
	const w = WEEKEND.exec(text);
	if (w && !hits.some((h) => w.index >= h.index && w.index < h.index + h.phrase.length)) {
		hits.push({ date: toISO(weekendDate(w[1], ref)), phrase: w[0], index: w.index, explicit: false });
	}
	return hits.sort((a, b) => a.index - b.index);
}

/** Resolve an item's date: explicit token wins, else first inferred phrase. */
export function extractDate(text: string, ref: Date, token: string): DateHit | null {
	const t = tokenRegex(token).exec(text);
	if (t && t[1]) return { date: t[1], phrase: t[0], index: t.index, explicit: true };
	// Ignore other emoji-date tokens (✅ done dates etc.) when inferring
	const scrubbed = text.replace(/[✅➕⏳🛫]\s*\d{4}-\d{2}-\d{2}/gu, (m) => " ".repeat(m.length));
	const hits = findDates(scrubbed, ref);
	return hits[0] ?? null;
}

/**
 * For the editor: is there a date phrase ending exactly at the end of `before`
 * (i.e. the user just finished typing it)?
 */
export function dateEndingAt(before: string, ref: Date): DateHit | null {
	const hits = findDates(before, ref);
	for (let i = hits.length - 1; i >= 0; i--) {
		const h = hits[i]!;
		if (h.index + h.phrase.length === before.length) return h;
	}
	return null;
}

export function formatToken(token: string, date: string): string {
	return `${token} ${date}`;
}

/** Reference date for a note: YYYY-MM-DD in filename (daily notes), else fallback. */
export function noteReferenceDate(basename: string, fallback: Date): Date {
	const m = ISO.exec(basename);
	if (m) {
		const d = fromISO(m[0]);
		if (!isNaN(d.getTime())) return d;
	}
	return fallback;
}
