// Renders the install icons from the logo (web/src/logo.svg) into web/public.
// Rerun after changing it: node web/scripts/icons.mjs
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { chromium } from "@playwright/test";

const logo = await readFile(
  new URL("../src/logo.svg", import.meta.url),
  "utf8",
);
// Android may crop a maskable icon to its central 80% circle: shrink the tank,
// not its background.
const maskable = logo.replace(
  '<g id="tank">',
  '<g id="tank" transform="translate(256 256) scale(0.82) translate(-256 -256)">',
);
if (maskable === logo) throw new Error('logo.svg has no <g id="tank">');

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, svg] of [
  ["icon-192.png", 192, logo],
  ["icon-512.png", 512, logo],
  ["icon-maskable-512.png", 512, maskable],
  ["apple-touch-icon.png", 180, logo],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block}</style>${svg}`,
  );
  await page.screenshot({
    path: fileURLToPath(new URL(`../public/${name}`, import.meta.url)),
  });
}
await browser.close();
