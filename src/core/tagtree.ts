// Vault tags as a tree with counts, like the core Tags pane. Obsidian-free.

export interface TagNode {
	/** Full path, lowercase, no "#": "work/todo" */
	path: string;
	/** Last segment as first written: "Todo" */
	name: string;
	/** Uses of this tag and everything nested under it */
	count: number;
	kids: TagNode[];
}

/** One entry per tag use, e.g. ["#todo", "#Work/todo", "#todo"]. */
export function buildTagTree(uses: string[]): TagNode[] {
	const nodes = new Map<string, TagNode>();
	const top: TagNode[] = [];
	for (const raw of uses) {
		const parts = raw.replace(/^#/, "").split("/").filter(Boolean);
		let path = "";
		let parent: TagNode | null = null;
		for (const part of parts) {
			path = path ? `${path}/${part.toLowerCase()}` : part.toLowerCase();
			let n = nodes.get(path);
			if (!n) {
				n = { path, name: part, count: 0, kids: [] };
				nodes.set(path, n);
				(parent ? parent.kids : top).push(n);
			}
			n.count++;
			parent = n;
		}
	}
	const sort = (list: TagNode[]) => {
		list.sort((a, b) => a.path.localeCompare(b.path));
		for (const n of list) sort(n.kids);
	};
	sort(top);
	return top;
}
