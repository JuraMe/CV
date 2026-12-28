// Сборка резюме: src/cv.html + шрифты → самодостаточный HTML, PDF и превью страниц.
//
//   npm run build                      публичная версия, без телефона
//   CV_PHONE="+7 …" npm run build      личная версия с телефоном → private/ (в git не попадает)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAME = "Mirokhin_Yuri_CV";
const EMAIL = "m@jura.me";
const phone = (process.env.CV_PHONE ?? "").trim();
const outDir = phone ? path.join(ROOT, "private") : ROOT;

const escapeHtml = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function fontFace(family, weight, file, range) {
  const data = (await readFile(path.join(ROOT, "src/fonts", file))).toString("base64");
  const mime = file.endsWith(".woff2") ? "font/woff2" : "font/ttf";
  const unicode = range ? `unicode-range:${range};` : "";
  return `@font-face{font-family:'${family}';font-weight:${weight};${unicode}src:url(data:${mime};base64,${data})}`;
}

const MANROPE = { Medium: 500, SemiBold: 600, Bold: 700, ExtraBold: 800 };
const MONO_RANGES = {
  latin: "U+0000-00FF,U+2000-206F,U+2212",
  cyrillic: "U+0400-045F,U+0490-0491,U+2116",
};

const fonts = await Promise.all([
  ...Object.entries(MANROPE).map(([name, w]) => fontFace("Manrope", w, `Manrope-${name}.ttf`)),
  ...[500, 600, 700].flatMap((w) =>
    Object.entries(MONO_RANGES).map(([subset, range]) =>
      fontFace("JetBrains Mono", w, `jetbrains-mono-${subset}-${w}-normal.woff2`, range),
    ),
  ),
]);

function replaceOnce(text, marker, value) {
  if (text.split(marker).length !== 2) throw new Error(`В src/cv.html ожидается одна метка: ${marker}`);
  return text.replace(marker, () => value);
}

let html = await readFile(path.join(ROOT, "src/cv.html"), "utf8");
html = replaceOnce(html, "/* FONTS: подставляет scripts/build.mjs */", fonts.join("\n"));
html = replaceOnce(html, "<!--PHONE-->", phone ? `<span class="m">${escapeHtml(phone)}</span><s>·</s>` : "");

await mkdir(outDir, { recursive: true });
const htmlPath = path.join(outDir, `${NAME}.html`);
const pdfPath = path.join(outDir, `${NAME}.pdf`);
await writeFile(htmlPath, html);

const contacts = [EMAIL, phone].filter(Boolean).map(escapeHtml).join(" · ");
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(htmlPath).href);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: pdfPath,
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: "<i></i>",
    footerTemplate: `<div style="width:100%;margin:0 15mm;display:flex;justify-content:space-between;font:500 7px Manrope,sans-serif;color:#a9a89f"><span>Мирохин Юрий · резюме</span><span>${contacts} · <span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`,
  });
} finally {
  await browser.close();
}
console.log(`Готово: ${path.relative(ROOT, htmlPath)}, ${path.relative(ROOT, pdfPath)}`);
