/**
 * Captures mobile screenshots (390px wide) with headless Chrome via
 * playwright-core. Usage:
 *   npm run build && npm run preview -- --port 4173
 *   node scripts/capture.mjs
 *
 * Override with BASE_URL, CHROME_PATH and SHOTS (comma-separated "name:path:theme").
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, "..", "..", "docs", "screens");
const baseUrl = (process.env.BASE_URL ?? "http://localhost:4173").replace(/\/$/, "");
const executablePath =
  process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const defaultShots = [
  { name: "styleguide-light", route: "/styleguide", theme: "light" },
  { name: "styleguide-dark", route: "/styleguide", theme: "dark" },
  { name: "styleguide-confirm-light", route: "/styleguide?sheet=1", theme: "light" },
  { name: "styleguide-confirm-dark", route: "/styleguide?sheet=1", theme: "dark" },
  { name: "home-light", route: "/", theme: "light" },
  { name: "discover-light", route: "/discover", theme: "light" },
];

const shots = process.env.SHOTS
  ? process.env.SHOTS.split(",").map((entry) => {
      const [name, route, theme] = entry.split(":");
      return { name, route, theme: theme ?? "light" };
    })
  : defaultShots;

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: shot.theme,
  });
  await context.addInitScript((theme) => {
    try {
      localStorage.setItem("cb-theme", theme);
    } catch {
      /* ignore */
    }
  }, shot.theme);
  const page = await context.newPage();
  await page.goto(`${baseUrl}${shot.route}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(() => Array.from(document.images).every((img) => img.complete))
    .catch(() => undefined);
  await page.waitForTimeout(250);
  const file = path.join(outDir, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: document.documentElement.scrollHeight,
    theme: document.documentElement.dataset.theme ?? "system",
  }));
  console.log(`saved ${path.relative(process.cwd(), file)} (${size.width}x${size.height}, theme=${size.theme})`);
  await context.close();
}

await browser.close();
