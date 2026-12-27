#!/usr/bin/env node
/**
 * Frontend build pipeline.
 *
 * Manbalar (frontend/src) → bitta o'zi yetarli, CSP-xavfsiz static/index.html.
 * - CSS: src/styles/*.css (tartib: fayl nomi bo'yicha)
 * - Legacy yadro: src/legacy/*.js (tartib: fayl nomi bo'yicha, klassik skript sifatida)
 * - Yangi modullar: src/modules/*.ts (TypeScript → JS, so'ngra shu tartibda qo'shiladi)
 *
 * Natija bitta HTML fayl bo'lgani uchun tashqi CDN/asset so'rovlari yo'q va
 * mavjud qat'iy CSP (`script-src 'self' 'unsafe-inline'`) bilan to'liq mos.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC = path.join(HERE, "src");
const TEMPLATE = path.join(HERE, "index.template.html");
const OUTPUT = path.join(ROOT, "static", "index.html");

const args = new Set(process.argv.slice(2));

function sortedFiles(dir, ext) {
  const abs = path.join(SRC, dir);
  return fs
    .readdirSync(abs)
    .filter((f) => f.endsWith(ext))
    .sort((a, b) => a.localeCompare(b, "en"))
    .map((f) => ({ name: `${dir}/${f}`, file: path.join(abs, f) }));
}

function read(p) {
  return fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
}

function transpileModule(src, fileName) {
  const out = ts.transpileModule(src, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.None,
      removeComments: false,
      alwaysStrict: false,
      useDefineForClassFields: false,
      sourceMap: false,
      inlineSourceMap: false,
    },
  });
  const errors = (out.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) {
    const msgs = errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("; ");
    throw new Error(`TypeScript transpile xatosi (${fileName}): ${msgs}`);
  }
  // transpileModule ba'zan oxirida ortiqcha bo'sh qator qoldiradi — bir xil formatga keltiramiz.
  return out.outputText.replace(/\n+$/, "\n");
}

function buildHtml() {
  const template = read(TEMPLATE);
  if (!template.includes("/*__STYLES__*/") || !template.includes("/*__SCRIPT__*/")) {
    throw new Error("index.template.html da /*__STYLES__*/ yoki /*__SCRIPT__*/ belgisi yo'q");
  }

  const cssFiles = sortedFiles("styles", ".css");
  const legacyFiles = sortedFiles("legacy", ".js");
  const moduleFiles = sortedFiles("modules", ".ts");

  const css = cssFiles.map((f) => read(f.file).replace(/\n+$/, "\n")).join("\n");
  const legacyJs = legacyFiles.map((f) => read(f.file).replace(/\n+$/, "\n")).join("\n");
  const modulesJs = moduleFiles.map((f) => transpileModule(read(f.file), f.name)).join("\n");
  const js = legacyJs + "\n" + modulesJs;

  let html = template.replace("/*__STYLES__*/\n", () => css + "\n");
  html = html.replace("/*__SCRIPT__*/\n", () => js);
  return { html, stats: { cssFiles: cssFiles.length, legacyFiles: legacyFiles.length, moduleFiles: moduleFiles.length, cssBytes: Buffer.byteLength(css), jsBytes: Buffer.byteLength(js) } };
}

function writeOutput({ html, stats }) {
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const tmp = OUTPUT + ".tmp";
  fs.writeFileSync(tmp, html, "utf8");
  fs.renameSync(tmp, OUTPUT);
  const lines = html.split("\n").length - 1;
  console.log(
    `[frontend] static/index.html yig'ildi: ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB, ${lines} qator ` +
      `(CSS ${stats.cssFiles} fayl, legacy ${stats.legacyFiles} fayl, TS ${stats.moduleFiles} modul)`
  );
}

function snapshotMtimes() {
  const files = [TEMPLATE];
  for (const [dir, ext] of [["styles", ".css"], ["legacy", ".js"], ["modules", ".ts"]]) {
    for (const f of sortedFiles(dir, ext)) files.push(f.file);
  }
  return files.map((f) => `${f}:${fs.statSync(f).mtimeMs}`).join("|");
}

function main() {
  if (args.has("--check")) {
    const built = buildHtml();
    const current = fs.existsSync(OUTPUT) ? read(OUTPUT) : "";
    if (built.html === current) {
      console.log("[frontend] static/index.html manbalar bilan bir xil ✓");
      return;
    }
    console.error("[frontend] static/index.html eskirgan — `npm run build` ni ishga tushiring");
    process.exitCode = 1;
    return;
  }

  if (args.has("--watch")) {
    let last = "";
    const tick = () => {
      const snap = snapshotMtimes();
      if (snap === last) return;
      last = snap;
      try {
        writeOutput(buildHtml());
      } catch (e) {
        console.error("[frontend] build xatosi:", e.message);
      }
    };
    tick();
    setInterval(tick, 800);
    console.log("[frontend] watch rejimi — Ctrl+C bilan to'xtating");
    return;
  }

  writeOutput(buildHtml());
}

main();
