// Builds demo/dist/index.html: the real view + suggest code, with an "obsidian" shim, inlined into one page.
import esbuild from "esbuild";
import fs from "node:fs";
const r = await esbuild.build({
	entryPoints: ["demo/demo.ts"], bundle: true, format: "iife", write: false, minify: true, target: "es2019",
	alias: { obsidian: "./demo/obsidian-shim.ts" },
	plugins: [{ name: "moment-no-locales", setup(b) { b.onResolve({ filter: /^\.\/locale$/ }, () => ({ path: "x", namespace: "empty" })); b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" })); } }],
});
const html = fs.readFileSync("demo/template.html", "utf8")
	.replace("/*PLUGIN_CSS*/", () => fs.readFileSync("styles.css", "utf8"))
	.replace("/*DEMO_JS*/", () => r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"));
fs.mkdirSync("demo/dist", { recursive: true });
fs.writeFileSync("demo/dist/index.html", html);
console.log("demo/dist/index.html", (html.length / 1024).toFixed(0) + "KB");
