// Turn a flat list of todos into display trees. Obsidian-free.
//
// A todo nests under its parent when the parent is also on screen (and, if
// `together` says so, in the same group). A waiting numbered step whose parent
// isn't on screen hangs under the step it waits on instead. Everything else is
// a root.
import type { TodoItem } from "./todos";

export interface TreeNode<T extends TodoItem> {
	item: T;
	kids: TreeNode<T>[];
	/** This step, or one above it, waits on an earlier step */
	waiting: boolean;
}

export function buildForest<T extends TodoItem>(
	items: T[],
	fileOf: (t: T) => string,
	together: (child: T, parent: T) => boolean = () => true,
): TreeNode<T>[] {
	const key = (file: string, line: number) => `${file}\u0000${line}`;
	const nodes = new Map<string, TreeNode<T>>();
	for (const item of items) nodes.set(key(fileOf(item), item.line), { item, kids: [], waiting: false });

	const roots: TreeNode<T>[] = [];
	for (const item of items) {
		const node = nodes.get(key(fileOf(item), item.line))!;
		const fits = (line: number | undefined) => {
			if (line === undefined) return null;
			const p = nodes.get(key(fileOf(item), line));
			// An open todo doesn't hide under a done one
			if (!p || (p.item.done && !item.done) || !together(item, p.item)) return null;
			return p;
		};
		const p = fits(item.parent) ?? fits(item.waitingOn);
		(p ? p.kids : roots).push(node);
	}
	const mark = (n: TreeNode<T>, waiting: boolean) => {
		n.waiting = waiting || n.item.waitingOn !== undefined;
		n.kids.sort((a, b) => a.item.line - b.item.line);
		for (const k of n.kids) mark(k, n.waiting);
	};
	for (const r of roots) mark(r, false);
	return roots;
}

/** Depth-first, parent before children. */
export function flatten<T extends TodoItem>(roots: TreeNode<T>[]): { node: TreeNode<T>; depth: number; parent?: TreeNode<T> }[] {
	const out: { node: TreeNode<T>; depth: number; parent?: TreeNode<T> }[] = [];
	const walk = (n: TreeNode<T>, d: number, parent?: TreeNode<T>) => {
		out.push({ node: n, depth: d, parent });
		for (const k of n.kids) walk(k, d + 1, n);
	};
	for (const r of roots) walk(r, 0);
	return out;
}

/** Earliest due date among open todos in the tree, for placing it on the date view. */
export function earliestDue<T extends TodoItem>(n: TreeNode<T>): string | null {
	let best = !n.item.done && n.item.due ? n.item.due.date : null;
	for (const k of n.kids) {
		const d = earliestDue(k);
		if (d && (!best || d < best)) best = d;
	}
	return best;
}
