// Bundles src/core and runs assertions in node. Usage: npm test [vaultPath]
import esbuild from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const out = await esbuild.build({ entryPoints: ["src/core/index.ts"], bundle: true, format: "esm", write: false, platform: "node" });
const mod = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { parseTodos, buildForest, flatten, earliestDue, dateEndingAt, findDates, findRecur, recurEndingAt, nextDue, toggleDoneLine, buildTagTree } = mod;

const ref = new Date(2026, 10, 26); // Thu Nov 26 2026
const opts = { rootTag: "todo", referenceDate: ref, dateToken: "📅" };
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("single bare line", () => {
	const [a] = parseTodos("#todo Call crane center next tuesday", opts);
	assert.equal(a.text, "Call crane center next tuesday");
	assert.equal(a.due.date, "2026-12-01");
	assert.equal(a.subtag, "");
});
t("checkbox with subtag", () => {
	const [a, b] = parseTodos("- [ ] Fix sink #todo/home\n- [x] Done #todo/home", opts);
	assert.equal(a.text, "Fix sink"); assert.equal(a.subtag, "home"); assert.equal(a.done, false);
	assert.equal(b.done, true);
});
t("header with text is a todo; checklist beneath are todos", () => {
	const items = parseTodos("#todo this weekend\n- [ ] Fix pan\n- [x] Clean\n\n- [ ] not mine", opts);
	assert.deepEqual(items.map((i) => [i.text, i.depth]), [["this weekend", 0], ["Fix pan", 1], ["Clean", 1]]);
	assert.equal(items[1].group, "this weekend");
	assert.equal(items[1].due.date, "2026-11-28");
	assert.equal(items[1].dueInherited, true);
});
t("bare header: no title todo; heading + nested", () => {
	const items = parseTodos("#todo\n### Fun\n- [ ] Learn anchors\n- [ ] Site\n\t- [ ] Upload", opts);
	assert.deepEqual(items.map((i) => [i.text, i.depth, i.section]), [["Learn anchors", 0, "Fun"], ["Site", 0, "Fun"], ["Upload", 1, "Fun"]]);
});
t("plain bullets become subtext of the todo above", () => {
	const items = parseTodos("#todo plan party saturday\n- invite people\n- buy cake\n\t- chocolate\n- [ ] book venue\n\t- ask about parking", opts);
	assert.deepEqual(items.map((i) => i.text), ["plan party saturday", "book venue"]);
	assert.deepEqual(items[0].notes, [{ text: "invite people", level: 0 }, { text: "buy cake", level: 0 }, { text: "chocolate", level: 1 }]);
	assert.deepEqual(items[1].notes, [{ text: "ask about parking", level: 0 }]);
	assert.equal(items[1].due.date, "2026-11-28");
});
t("plain bullets under bare header are todos", () => {
	const items = parseTodos("#todo\n- call mom\n\t- re: holidays\n- dentist", opts);
	assert.deepEqual(items.map((i) => i.text), ["call mom", "dentist"]);
	assert.deepEqual(items[0].notes.map((n) => n.text), ["re: holidays"]);
});
t("categories cascade down indentation", () => {
	const src = "#todo things\n\t#todo/category1 Thing\n\t\tThis thing is also category1\n\t\t#todo/category2 this thing is just category2\n\t\t\tnested under cat2\n\tThis thing is uncategorized still";
	const items = parseTodos(src, opts);
	assert.deepEqual(items.map((i) => [i.text, i.subtag, i.depth]), [
		["things", "", 0],
		["Thing", "category1", 1],
		["This thing is also category1", "category1", 2],
		["this thing is just category2", "category2", 2],
		["nested under cat2", "category2", 3],
		["This thing is uncategorized still", "", 1],
	]);
});
t("categories cascade in checklists too", () => {
	const src = "- [ ] Trip #todo/travel\n\t- [ ] Flights\n\t- [ ] Gifts #todo/shopping\n\t\t- [ ] Mom\n\t- [ ] Pack";
	assert.deepEqual(parseTodos(src, opts).map((i) => [i.text, i.subtag]), [["Trip", "travel"], ["Flights", "travel"], ["Gifts", "shopping"], ["Mom", "shopping"], ["Pack", "travel"]]);
});
t("tagged checkbox pulls in its subtasks", () => {
	const items = parseTodos("- [ ] Plan trip #todo/travel friday\n\t- [ ] Book flights\n\t\t- [x] Compare prices\n    wrapped note line\n\t- [ ] Pack 📅 2026-12-10\n- [ ] Unrelated sibling\n\t- [ ] not mine", opts);
	assert.deepEqual(items.map((i) => [i.text, i.depth, i.subtag]), [
		["Plan trip friday", 0, "travel"], ["Book flights", 1, "travel"], ["Compare prices", 2, "travel"], ["Pack", 1, "travel"],
	]);
	assert.deepEqual(items[0].notes.map((n) => n.text), ["wrapped note line"]);
	assert.equal(items[1].group, "Plan trip friday");
	assert.equal(items[1].due.date, "2026-11-27"); assert.equal(items[1].dueInherited, true);
	assert.equal(items[2].done, true);
	assert.equal(items[3].due.date, "2026-12-10"); assert.equal(items[3].dueInherited, false);
});
t("tag text followed by plain lines stays one todo", () => {
	assert.equal(parseTodos("#todo groceries\nmilk\neggs", opts).length, 1);
});
t("explicit token wins", () => {
	const [a] = parseTodos("#todo pay rent tomorrow 📅 2026-12-05", opts);
	assert.equal(a.due.date, "2026-12-05"); assert.equal(a.due.explicit, true);
	assert.equal(a.text, "pay rent tomorrow");
});
t("no spurious time-only dates", () => {
	const [a] = parseTodos("#todo Delay needs to be at least 5 minutes, maybe an hour", opts);
	assert.equal(a.due, null);
});
t("durations are not dates", () => {
	for (const s of ["stay in austin a week", "take a half day off", "6s/4s reps", "for 3 days"]) assert.equal(findDates(s, ref).length, 0, s);
	assert.equal(findDates("in 3 days", ref)[0].date, "2026-11-29");
	assert.equal(findDates("on friday", ref)[0].date, "2026-11-27");
	assert.equal(findDates("12/15", ref)[0].date, "2026-12-15");
});
t("done marker on bare line", () => {
	const [a] = parseTodos("#todo thing ✅ 2026-11-20", opts);
	assert.equal(a.done, true); assert.equal(a.due, null); assert.equal(a.text, "thing");
});
t("code fence ignored, lone tag ignored", () => {
	assert.equal(parseTodos("```\n#todo x\n```\n#todo", opts).length, 0);
});
t("adjacent tag lines are separate items", () => {
	assert.equal(parseTodos("#todo a\n#todo b", opts).length, 2);
});
t("other tags not matched", () => {
	assert.equal(parseTodos("#todolist x\n#todos y", opts).length, 0);
});
t("editor: phrase ending at cursor", () => {
	assert.equal(dateEndingAt("#todo dentist next tuesday", ref).phrase, "next tuesday");
	assert.equal(dateEndingAt("#todo dentist next tuesday at", ref), null);
	assert.equal(dateEndingAt("#todo hang art this weekend", ref).date, "2026-11-28");
});
// ---- recurring (ref = Thu 2026-11-26)
const R = (t) => findRecur(t)?.rule;
t("recurrence rules parse", () => {
	assert.deepEqual(R("every tuesday"), { kind: "weekdays", days: [2], whenDone: false });
	assert.deepEqual(R("every mon, wed and fri"), { kind: "weekdays", days: [1, 3, 5], whenDone: false });
	assert.deepEqual(R("every weekday"), { kind: "weekdays", days: [1, 2, 3, 4, 5], whenDone: false });
	assert.deepEqual(R("every 3 days when done"), { kind: "interval", n: 3, unit: "day", whenDone: true });
	assert.deepEqual(R("every other week"), { kind: "interval", n: 2, unit: "week", whenDone: false });
	assert.deepEqual(R("every month on the 15th"), { kind: "monthday", day: 15, n: 1, whenDone: false });
	assert.deepEqual(R("weekly"), { kind: "interval", n: 1, unit: "week", whenDone: false });
	assert.equal(R("everything is fine"), undefined);
});
t("next due keeps rhythm, skips past today", () => {
	assert.equal(nextDue(R("every week"), "2026-11-26", ref), "2026-12-03");
	assert.equal(nextDue(R("every week"), "2026-11-05", ref), "2026-12-03"); // 3 missed weeks collapse
	assert.equal(nextDue(R("every 3 days when done"), "2026-11-01", ref), "2026-11-29");
	assert.equal(nextDue(R("every tuesday"), "2026-11-24", ref), "2026-12-01");
	assert.equal(nextDue(R("every weekday"), "2026-11-27", ref), "2026-11-30"); // Fri -> Mon
	assert.equal(nextDue(R("every month on the 31st"), "2026-11-30", ref), "2026-12-31");
	assert.equal(nextDue(R("every month"), "2026-01-31", new Date(2026, 1, 1)), "2026-02-28");
	assert.equal(nextDue(R("every day"), null, ref), "2026-11-27");
});
t("recurring todo parses; rule isn't read as a one-off date", () => {
	const [a] = parseTodos("#todo/home water plants 🔁 every tuesday 📅 2026-12-01", opts);
	assert.equal(a.text, "water plants");
	assert.equal(a.recur.text, "every tuesday");
	assert.equal(a.due.date, "2026-12-01");
	const [b] = parseTodos("- [ ] take out trash #todo 🔁 every monday", opts);
	assert.equal(b.due.date, "2026-11-30"); assert.equal(b.due.explicit, false);
});
t("ticking a recurring todo rolls the date in place", () => {
	const line = "- [ ] water plants 🔁 every week #todo/home 📅 2026-11-19";
	const [a] = parseTodos(line, opts);
	assert.equal(toggleDoneLine(line, a, "📅", ref), "- [ ] water plants 🔁 every week #todo/home 📅 2026-12-03");
	const bare = "#todo stretch 🔁 every day";
	const [b] = parseTodos(bare, opts);
	assert.equal(toggleDoneLine(bare, b, "📅", ref), "#todo stretch 🔁 every day 📅 2026-11-27");
});
t("editor: recurrence phrase at cursor", () => {
	assert.equal(recurEndingAt("#todo trash every monday").text, "every monday");
	assert.equal(recurEndingAt("#todo trash every monday and thu").text, "every monday and thu");
	assert.equal(recurEndingAt("#todo trash every monday please"), null);
});
t("multiple roots", () => {
	const o = { ...opts, rootTag: undefined, rootTags: ["todo", "ideas", "work/todo"] };
	const items = parseTodos([
		"- [ ] call mom #todo/home",
		"- an app for plants #ideas/app",
		"- ship report #work/todo friday",
		"- not a list #work/other",
		"#ideas",
		"- [ ] someday sail",
		"\t- [ ] learn knots #todo/skills",
	].join("\n"), o);
	const got = items.map((i) => `${i.root}|${i.subtag}|${i.text}`);
	assert.deepEqual(got, [
		"todo|home|call mom",
		"ideas|app|an app for plants",
		"work/todo||ship report friday",
		"ideas||someday sail",
		"todo|skills|learn knots",
	]);
});

t("normaliseRoots", () => assert.deepEqual(mod.normaliseRoots(["#Todo", " ideas/ ", "", "todo"]), ["todo", "ideas"]));

t("number dates", () => {
	const d = (s, mode) => findDates(s, ref, mode).map((h) => h.date);
	assert.deepEqual(d("dentist 12-05", "mdy"), ["2026-12-05"]);
	assert.deepEqual(d("dentist 1-10", "mdy"), ["2027-01-10"]); // passed this year -> next
	assert.deepEqual(d("dentist 05-12", "dmy"), ["2026-12-05"]);
	assert.deepEqual(d("dentist 05/12/26", "dmy"), ["2026-12-05"]);
	assert.deepEqual(d("dentist 12/05/26", "mdy"), ["2026-12-05"]);
	assert.deepEqual(d("dentist 12-05", "off"), []);
	assert.deepEqual(d("pages 10-12", "off"), []);
	assert.deepEqual(d("due 2026-12-05", "off"), ["2026-12-05"]); // full ISO always counts
	assert.deepEqual(d("v1-2 and 3-2-1 and 02-30", "mdy"), []);
	const [it] = parseTodos("#todo dentist 12-05", { ...opts, numericDates: "mdy" });
	assert.equal(it.due.date, "2026-12-05");
});

t("repeat words", () => {
	const r = (line, o = {}) => parseTodos(line, { ...opts, ...o })[0];
	assert.equal(r("#todo water plants weekly").recur.text, "weekly");
	assert.equal(r("#todo write weekly report").recur, null); // not at the end
	assert.equal(r("#todo recur weekly stretch").recur.text, "weekly"); // keyword: anywhere
	assert.deepEqual(r("#todo gym repeat mondays and thursdays").recur.rule.days, [1, 4]);
	assert.equal(r("#todo standup every weekday #work 📅 2026-11-30").recur.text, "every weekday");
	assert.equal(r("#todo water plants weekly", { plainRecur: false }).recur, null);
	assert.equal(r("#todo recurring daily vitamins", { plainRecur: false }).recur.text, "daily");
	// "every monday" at the end: repeat, and due is the next Monday (not a one-off date)
	const m = r("#todo call mom every monday");
	assert.equal(m.recur.text, "every monday");
	assert.equal(m.due.date, "2026-11-30");
	const e = recurEndingAt("#todo gym recur weekly");
	assert.equal(e.phrase, "recur weekly");
	assert.equal(e.text, "weekly");
	// ticking a keyword repeat rolls the date forward
	const line = "- [ ] gym #todo repeat mondays";
	const [g] = parseTodos(line, opts);
	assert.equal(toggleDoneLine(line, g, "📅", ref), "- [ ] gym #todo repeat mondays 📅 2026-12-07"); // first due Mon Nov 30 done -> next
});

t("checklist export", () => {
	const txt = mod.formatChecklist("**Todos**", [
		{ title: "Today", items: [{ text: "call mom", done: false, dateLabel: "Today", tag: "home", note: "Inbox", notes: [{ text: "re: trip", level: 0 }] }] },
		{ title: "Empty", items: [] },
		{ title: "Done", items: [{ text: "pay rent", done: true, recurring: true, dateLabel: "Dec 1", notes: [] }] },
	]);
	assert.equal(txt, "**Todos**\n\n### Today\n- [ ] call mom · Today · home · [[Inbox]]\n\t- re: trip\n\n### Done\n- [x] pay rent · Dec 1 (repeats)\n");
	assert.ok(!/#todo|📅/.test(txt));
});

t("nested todos know their parent", () => {
	const items = parseTodos("#todo apartment\n\t- [ ] fan\n\t\t- [ ] order part\n\t- [ ] rug", opts);
	const by = Object.fromEntries(items.map((i) => [i.text, i]));
	assert.equal(by["fan"].parent, 0);
	assert.equal(by["order part"].parent, 1);
	assert.equal(by["rug"].parent, 0);
	assert.equal(by["apartment"].parent, undefined);
});
t("own-tagged line at header indent is not a child", () => {
	const items = parseTodos("#todo/home water plants\n- [ ] recycling #todo/home\n- [ ] mop", opts);
	assert.deepEqual(items.map((i) => [i.text, i.parent]), [["water plants", undefined], ["recycling", undefined], ["mop", 0]]);
});
t("numbered steps: later open steps wait on the first open one", () => {
	const src = "#todo/gifts dad's birthday 📅 2026-12-20\n\t1. [x] get a gift\n\t2. [ ] wrap it\n\t3. [ ] mail it 📅 2026-12-15\n\t- [ ] card (unordered)";
	const items = parseTodos(src, opts);
	const by = Object.fromEntries(items.map((i) => [i.text, i]));
	assert.equal(by["get a gift"].waitingOn, undefined);
	assert.equal(by["wrap it"].waitingOn, undefined);
	assert.equal(by["mail it"].waitingOn, 2);
	assert.equal(by["card (unordered)"].waitingOn, undefined);
});
t("tree: children nest, steps under bare header hang off the active step", () => {
	const file = { path: "a.md" };
	const items = parseTodos("#todo\n1. [ ] get gift\n2. [ ] wrap it\n\n#todo trip\n- [ ] pack\n\t- [ ] socks 📅 2026-11-27", opts).map((i) => ({ ...i, file }));
	const roots = buildForest(items, (i) => i.file.path);
	const rows = flatten(roots).map(({ node, depth }) => [node.item.text, depth, node.waiting]);
	assert.deepEqual(rows, [["get gift", 0, false], ["wrap it", 1, true], ["trip", 0, false], ["pack", 1, false], ["socks", 2, false]]);
	assert.equal(earliestDue(roots[1]), "2026-11-27");
});
t("tree: open child of a done parent stands alone; hidden parent frees children", () => {
	const file = { path: "a.md" };
	const items = parseTodos("#todo trip\n- [x] pack\n\t- [ ] socks", opts).map((i) => ({ ...i, file }));
	assert.deepEqual(buildForest(items, (i) => i.file.path).map((r) => r.item.text), ["trip", "socks"]);
	const noPack = items.filter((i) => i.text !== "trip");
	assert.deepEqual(buildForest(noPack, (i) => i.file.path).map((r) => r.item.text), ["pack", "socks"]);
});

t("tag tree: nested counts, case merged", () => {
	const tree = buildTagTree(["#todo", "#Todo/home", "#todo/home", "#ideas", "#todo/work/q1"]);
	assert.deepEqual(tree.map((n) => [n.path, n.count]), [["ideas", 1], ["todo", 4]]);
	const todo = tree[1];
	assert.deepEqual(todo.kids.map((n) => [n.path, n.name, n.count]), [["todo/home", "home", 2], ["todo/work", "work", 1]]);
	assert.equal(todo.kids[1].kids[0].path, "todo/work/q1");
});

console.log(`\n${n} passed`);

const vault = process.argv[2];
if (vault) {
	const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
		e.name.startsWith(".") ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".md") ? [path.join(d, e.name)] : []);
	for (const f of walk(vault)) {
		const base = path.basename(f, ".md");
		const m = /\d{4}-\d{2}-\d{2}/.exec(base);
		const r = m ? new Date(m[0] + "T00:00") : ref;
		for (const it of parseTodos(fs.readFileSync(f, "utf8"), { ...opts, referenceDate: r }))
			console.log(`${it.done ? "x" : " "} ${(it.due?.date ?? "----------")}${it.due && !it.due.explicit ? "~" : " "} #${it.tag.padEnd(14)} ${it.text.slice(0, 70)} {${it.due?.phrase ?? ""}} [${path.relative(vault, f)}:${it.line + 1}]`);
	}
}
