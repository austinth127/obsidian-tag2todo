// Todo extraction. Obsidian-free.
//
// A tagged line starts a todo tree. Lines below it (until a blank line; for a
// tagged list item, only lines indented deeper) are read by indentation:
//
//   #todo things                    -> todo "things" (root tag)
//   	#todo/cat1 Thing               -> todo, cat1 (own tag replaces inherited one)
//   		Also cat1                    -> todo, cat1 (inherits from nearest todo above it)
//   		#todo/cat2 Just cat2         -> todo, cat2
//   	Uncategorized still            -> todo, root tag (back under "things")
//
//   - [ ] / unmarked lines          -> todos
//   - plain bullets                 -> notes (subtext) on the nearest todo above them;
//                                      under a bare "#todo" with no todo above, a plain
//                                      bullet becomes a todo itself
//   ### headings                    -> section label
//
// "#todo text" followed by unindented plain lines (no bullets) stays a single todo.
// Children inherit tag and date from their nearest todo ancestor unless they set their own.
// Done = checked box "[x]" or a "✅ YYYY-MM-DD" marker (used for non-checkbox lines).
//
// Todos nested under another todo record it as their parent. Numbered checkbox
// siblings ("1. [ ]", "2. [ ]") are steps in order: only the first open one is
// active, later open ones wait on it.

import { extractDate, DateHit, NumericDates } from "./dates";
import { firstDue, readRecur, RecurHit } from "./recur";

export interface TodoItem {
	/** 0-based line in the file */
	line: number;
	/** Raw line, used to verify before writing back */
	raw: string;
	/** Display text, with tag / checkbox / date token stripped */
	text: string;
	/** Full tag, e.g. "todo/home" */
	tag: string;
	/** Which root (list) the tag belongs to, e.g. "todo", "ideas", "work/todo" */
	root: string;
	/** Subtag path after the root, "" for the bare root tag */
	subtag: string;
	done: boolean;
	checkbox: boolean;
	/** Nesting depth relative to its block (0 = top) */
	depth: number;
	/** Header label for block children, e.g. "this weekend" */
	group?: string;
	/** Nearest markdown heading inside the block, e.g. "Fun" */
	section?: string;
	due: DateHit | null;
	/** True when due came from an ancestor rather than the line itself */
	dueInherited: boolean;
	/** Plain bullets beneath this todo, shown as subtext. level 0 = directly under it */
	notes: { text: string; level: number }[];
	/** "🔁 every …" rule, if this todo repeats */
	recur: RecurHit | null;
	/** Line of the todo this one is nested under */
	parent?: number;
	/** Numbered step: line of the earlier open step it waits on */
	waitingOn?: number;
}

export interface ParseOptions {
	/** Root tags (lists), e.g. ["todo", "ideas", "work/todo"]. */
	rootTags?: string[];
	/** Single root tag; kept for older callers. */
	rootTag?: string;
	referenceDate: Date;
	dateToken: string;
	/** How number-only dates (12-05) are read; default month first */
	numericDates?: NumericDates;
	/** Treat a trailing "weekly" / "every monday" as a repeat rule without 🔁 */
	plainRecur?: boolean;
}

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(?:\[(.)\]\s+)?/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;
const FENCE = /^\s*(```|~~~)/;

function tagRegex(roots: string[]): RegExp {
	// Longest first, so "work/todo" wins over "work" if both are lists
	const r = [...roots]
		.sort((a, b) => b.length - a.length)
		.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
		.join("|");
	return new RegExp(`(^|[\\s(])#((?:${r})(?:/[\\p{L}\\p{N}_\\-/]+)?)(?=$|[\\s.,;:!?)])`, "giu");
}

/** Normalise a user-entered list of roots: "#todo, Ideas/" -> ["todo", "ideas"] */
export function normaliseRoots(roots: string[]): string[] {
	const out = roots.map((r) => r.trim().replace(/^#/, "").replace(/\/+$/, "").toLowerCase()).filter(Boolean);
	return [...new Set(out)];
}

function indentOf(s: string): number {
	const m = /^[\t ]*/.exec(s)![0];
	return m.replace(/\t/g, "    ").length;
}

function cleanText(s: string, token: string): string {
	return s
		.replace(new RegExp(`${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\d{4}-\\d{2}-\\d{2}`, "gu"), "")
		.replace(/✅\s*\d{4}-\d{2}-\d{2}/gu, "")
		.replace(/🔁[^📅✅#]*/gu, "")
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
		.replace(/\[\[([^\]]+)\]\]/g, "$1")
		.replace(/\*\*|__/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

interface LineInfo {
	listIndent: number | null;
	box: string | null;
	/** "1." / "2)" marker */
	ordered: boolean;
	body: string; // line with list marker removed
}

function lineInfo(line: string): LineInfo {
	const m = LIST.exec(line);
	if (!m) return { listIndent: null, box: null, ordered: false, body: line.trim() };
	return { listIndent: indentOf(m[1] ?? ""), box: m[3] ?? null, ordered: /\d/.test(m[2]!), body: line.slice(m[0].length).trim() };
}

export function parseTodos(source: string, opts: ParseOptions): TodoItem[] {
	const lines = source.split(/\r?\n/);
	const items: TodoItem[] = [];
	const roots = normaliseRoots(opts.rootTags ?? (opts.rootTag ? [opts.rootTag] : ["todo"]));
	const byLength = [...roots].sort((a, b) => b.length - a.length);

	// Mask frontmatter + code fences
	const masked = new Array<boolean>(lines.length).fill(false);
	let i0 = 0;
	if (lines[0]?.trim() === "---") {
		masked[0] = true;
		for (i0 = 1; i0 < lines.length; i0++) {
			masked[i0] = true;
			if (lines[i0]!.trim() === "---") break;
		}
	}
	let inFence = false;
	for (let i = 0; i < lines.length; i++) {
		if (FENCE.test(lines[i]!)) {
			inFence = !inFence;
			masked[i] = true;
		} else if (inFence) masked[i] = true;
	}

	const findTag = (line: string): { tag: string; stripped: string } | null => {
		const re = tagRegex(roots);
		let tag: string | null = null;
		const stripped = line.replace(re, (_m, pre: string, t: string) => {
			if (!tag) tag = t;
			return pre;
		});
		return tag ? { tag, stripped } : null;
	};

	const rootOf = (tag: string) => {
		const l = tag.toLowerCase();
		return byLength.find((r) => l === r || l.startsWith(r + "/")) ?? roots[0]!;
	};
	const subtagOf = (tag: string) => tag.slice(rootOf(tag).length).replace(/^\//, "").toLowerCase();

	const makeItem = (
		line: number,
		tag: string,
		info: LineInfo,
		text: string,
		extra: Partial<TodoItem>,
	): TodoItem => {
		const raw = lines[line]!;
		const done = (info.box !== null && info.box !== " ") || /✅\s*\d{4}-\d{2}-\d{2}/u.test(raw);
		const recur = readRecur(text, opts.plainRecur ?? true);
		// Don't let "every tuesday" inside the rule read as a one-off date
		const dateText = recur ? text.slice(0, recur.tokenIndex) + " ".repeat(recur.tokenLength) + text.slice(recur.tokenIndex + recur.tokenLength) : text;
		let due = extractDate(dateText, opts.referenceDate, opts.dateToken, opts.numericDates);
		if (!due && recur) due = { date: firstDue(recur.rule, opts.referenceDate), phrase: "", index: -1, explicit: false };
		return {
			line,
			raw,
			text: cleanText(text, opts.dateToken),
			tag,
			root: rootOf(tag),
			subtag: subtagOf(tag),
			done,
			checkbox: info.box !== null,
			depth: 0,
			due,
			dueInherited: false,
			notes: [],
			recur,
			...extra,
		};
	};

	const claimed = new Set<number>();

	for (let i = 0; i < lines.length; i++) {
		if (masked[i] || claimed.has(i)) continue;
		const line = lines[i]!;
		const hit = findTag(line);
		if (!hit) continue;

		const info = lineInfo(line);
		const strippedInfo = lineInfo(hit.stripped);
		const ownText = strippedInfo.body.replace(HEADING, "$1").trim();
		const lineIndent = indentOf(line);
		const isList = info.listIndent !== null;

		const next = lines[i + 1];
		const nextOpen = next !== undefined && next.trim() !== "" && !masked[i + 1];
		const nextIsList = nextOpen && LIST.test(next!);
		const nextDeeper = nextOpen && indentOf(next!) > lineIndent;
		// Does this tagged line own the lines below it?
		const hasChildren = isList ? nextDeeper : nextOpen && (ownText === "" || nextIsList || nextDeeper);

		if (ownText === "" && !hasChildren) continue; // lone tag
		const rootItem = ownText ? makeItem(i, hit.tag, info, ownText, {}) : null;
		if (rootItem) items.push(rootItem);
		if (!hasChildren) continue;

		interface Node { indent: number; item: TodoItem | null; tag: string; due: DateHit | null; depth: number }
		const base: Node = { indent: isList ? lineIndent : -1, item: rootItem, tag: hit.tag, due: rootItem?.due ?? null, depth: rootItem ? 1 : 0 };
		const stack: Node[] = [base];
		let section: string | undefined;
		const noteIndent = new Map<TodoItem, number>();
		const steps = new Map<Node, TodoItem[]>();

		for (let j = i + 1; j < lines.length; j++) {
			const cl = lines[j]!;
			if (cl.trim() === "" || masked[j]) break;
			const indent = indentOf(cl);
			if (isList && indent <= lineIndent) break;
			claimed.add(j);

			const h = HEADING.exec(cl);
			if (h) {
				section = h[1]!.trim();
				continue;
			}
			const childTag = findTag(cl);
			const ci = lineInfo(childTag ? childTag.stripped : cl);
			if (ci.body === "" || /^[-*_]{3,}$/.test(ci.body)) continue;

			while (stack.length > 1 && stack[stack.length - 1]!.indent >= indent) stack.pop();
			const parent = stack[stack.length - 1]!;

			const plainBullet = ci.listIndent !== null && ci.box === null && !childTag;
			// Unmarked text under a tagged list item is wrapped continuation, not a new todo
			const continuation = isList && ci.listIndent === null && !childTag;
			if ((plainBullet || continuation) && parent.item) {
				const first = noteIndent.get(parent.item) ?? indent;
				noteIndent.set(parent.item, first);
				parent.item.notes.push({ text: cleanText(ci.body, opts.dateToken), level: Math.max(0, Math.round((indent - first) / 4)) });
				continue;
			}

			const tag = childTag?.tag ?? parent.tag;
			const li = lineInfo(cl);
			// A line with its own tag, not indented under the header, is its own todo
			const own = !!childTag && parent === base && !isList && indent <= lineIndent;
			const item = makeItem(j, tag, li, ci.body, {
				depth: parent.depth,
				group: own ? undefined : parent.item?.text,
				section,
				parent: own ? undefined : parent.item?.line,
			});
			if (li.ordered && li.box !== null) {
				if (!steps.has(parent)) steps.set(parent, []);
				steps.get(parent)!.push(item);
			}
			if (!item.due && parent.due) {
				item.due = parent.due;
				item.dueInherited = true;
			}
			items.push(item);
			stack.push({ indent, item, tag, due: item.due, depth: parent.depth + 1 });
		}
		for (const seq of steps.values()) {
			const active = seq.find((s) => !s.done);
			if (!active) continue;
			for (const s of seq) if (s.line > active.line && !s.done) s.waitingOn = active.line;
		}
	}
	return items;
}
