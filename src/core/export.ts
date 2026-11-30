// Copy the sidebar list as a markdown checklist. Obsidian-free.
//
// The output deliberately contains no #todo tag and no 📅 token, so pasting it
// into a note doesn't create duplicate todos in the sidebar.

export interface ExportItem {
	text: string;
	done: boolean;
	/** Human date, e.g. "Tue Dec 1" */
	dateLabel?: string;
	recurring?: boolean;
	tag?: string;
	group?: string;
	note?: string;
	depth?: number;
	notes: { text: string; level: number }[];
}

export interface ExportSection {
	title: string;
	items: ExportItem[];
}

export function formatChecklist(title: string, sections: ExportSection[]): string {
	const out: string[] = [title];
	for (const sec of sections) {
		if (!sec.items.length) continue;
		out.push("", `### ${sec.title}`);
		for (const it of sec.items) {
			const indent = "\t".repeat(it.depth ?? 0);
			const meta = [
				it.dateLabel && (it.recurring ? `${it.dateLabel} (repeats)` : it.dateLabel),
				it.tag,
				it.group && `in: ${it.group}`,
				it.note && `[[${it.note}]]`,
			].filter(Boolean);
			out.push(`${indent}- [${it.done ? "x" : " "}] ${it.text}${meta.length ? " · " + meta.join(" · ") : ""}`);
			for (const n of it.notes) out.push(`${indent}${"\t".repeat(n.level + 1)}- ${n.text}`);
		}
	}
	return out.join("\n") + "\n";
}
