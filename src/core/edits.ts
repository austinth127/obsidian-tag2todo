// Pure line rewrites used when the user acts on a todo. Obsidian-free.
import { formatToken, toISO, tokenRegex } from "./dates";
import { nextDue } from "./recur";
import type { TodoItem } from "./todos";

/** Check/uncheck: flips a checkbox, or adds/removes "✅ YYYY-MM-DD" on plain lines. */
export function toggleDoneLine(line: string, item: TodoItem, token: string, today = new Date()): string {
	if (item.recur && !item.done) return advanceRecurLine(line, item, token, today);
	if (item.checkbox) return line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[.\]/, item.done ? "$1[ ]" : "$1[x]");
	return item.done ? line.replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/u, "") : `${line.trimEnd()} ✅ ${toISO(today)}`;
}

/** Replace the inferred phrase ("next tuesday") with an explicit token. */
export function pinDateLine(line: string, item: TodoItem, token: string): string {
	const due = item.due;
	if (!due) return line;
	const tok = formatToken(token, due.date);
	const at = due.phrase ? line.indexOf(due.phrase) : -1;
	return at >= 0 ? line.slice(0, at) + tok + line.slice(at + due.phrase.length) : `${line.trimEnd()} ${tok}`;
}

/** Recurring todo ticked: roll 📅 forward in place. Line otherwise unchanged. */
export function advanceRecurLine(line: string, item: TodoItem, token: string, today = new Date()): string {
	if (!item.recur) return line;
	// Inherited dates belong to the parent; this line's own schedule starts fresh
	const current = item.due && !item.dueInherited ? item.due.date : null;
	const next = formatToken(token, nextDue(item.recur.rule, current, today));
	const re = tokenRegex(token);
	return re.test(line) ? line.replace(re, next) : `${line.trimEnd()} ${next}`;
}
