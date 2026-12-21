/**
 * Captures screenshots at 390px (mobile) and 1280px (desktop) with headless
 * Chrome via playwright-core. Usage:
 *   npm run build && npm run preview -- --port 4173
 *   node scripts/capture.mjs
 *
 * Requires the backend on http://localhost:8000 for the live API data and the
 * seeded demo student session. Override with BASE_URL, CHROME_PATH and SHOTS
 * (comma-separated "name:route:theme[:width]"). Screenshots go to docs/screens/.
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

const DEMO_EMAIL = "aarav@dronacharya.edu.example";
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

const defaultShots = [
  // Onboarding (no session)
  { name: "onboarding-step1-390-light", route: "/onboarding", ...MOBILE, theme: "light" },
  { name: "onboarding-step1-1280-light", route: "/onboarding", ...DESKTOP, theme: "light" },
  { name: "onboarding-rejected-390-light", route: "/onboarding", ...MOBILE, theme: "light", action: "onboarding-rejected" },
  { name: "onboarding-profile-390-light", route: "/onboarding", ...MOBILE, theme: "light", action: "onboarding-profile" },
  { name: "onboarding-ready-390-light", route: "/onboarding", ...MOBILE, theme: "light", action: "onboarding-existing" },
  // Home (seeded demo student session)
  { name: "home-390-light", route: "/", ...MOBILE, theme: "light", auth: true },
  { name: "home-390-dark", route: "/", ...MOBILE, theme: "dark", auth: true },
  { name: "home-1280-light", route: "/", ...DESKTOP, theme: "light", auth: true },
  { name: "home-error-390-light", route: "/", ...MOBILE, theme: "light", auth: true, offline: true },
  // Discover
  { name: "discover-390-light", route: "/discover", ...MOBILE, theme: "light", auth: true },
  { name: "discover-1280-light", route: "/discover", ...DESKTOP, theme: "light", auth: true },
  { name: "discover-campus2-390-light", route: "/discover", ...MOBILE, theme: "light", auth: { campusId: 2, email: "meera@dit.edu.example" } },
  { name: "discover-filters-390-light", route: "/discover", ...MOBILE, theme: "light", auth: true, action: "discover-filters" },
  { name: "discover-empty-390-light", route: "/discover", ...MOBILE, theme: "light", auth: true, action: "discover-empty" },
  { name: "discover-error-390-light", route: "/discover", ...MOBILE, theme: "light", auth: true, offline: true },
  // Provider detail
  { name: "provider-390-light", route: "/providers/3", ...MOBILE, theme: "light", auth: true },
  { name: "provider-new-390-light", route: "/providers/8", ...MOBILE, theme: "light", auth: true },
  { name: "provider-1280-light", route: "/providers/3", ...DESKTOP, theme: "light", auth: true },
  // Virtual Mess — plan builder (read-only: live quote and confirm sheet)
  { name: "plan-builder-390-light", route: "/mess/plan", ...MOBILE, theme: "light", auth: true },
  { name: "plan-builder-quote-390-light", route: "/mess/plan", ...MOBILE, theme: "light", auth: true, action: "plan-configure" },
  { name: "plan-builder-quote-390-dark", route: "/mess/plan", ...MOBILE, theme: "dark", auth: true, action: "plan-configure" },
  { name: "plan-builder-quote-1280-light", route: "/mess/plan", ...DESKTOP, theme: "light", auth: true, action: "plan-configure" },
  { name: "plan-builder-confirm-390-light", route: "/mess/plan", ...MOBILE, theme: "light", auth: true, action: "plan-confirm", viewportOnly: true },
  // Virtual Mess — My Mess (read-only: skip/pause previews do not mutate)
  { name: "mess-390-light", route: "/mess", ...MOBILE, theme: "light", auth: true },
  { name: "mess-390-dark", route: "/mess", ...MOBILE, theme: "dark", auth: true },
  { name: "mess-1280-light", route: "/mess", ...DESKTOP, theme: "light", auth: true },
  { name: "mess-skip-credit-390-light", route: "/mess", ...MOBILE, theme: "light", auth: true, action: "mess-skip-credit", viewportOnly: true },
  { name: "mess-pause-390-light", route: "/mess", ...MOBILE, theme: "light", auth: true, action: "mess-pause", viewportOnly: true },
  { name: "mess-error-390-light", route: "/mess", ...MOBILE, theme: "light", auth: true, offline: true },
  // Campus Drops (read-only: preview endpoint only, no join mutation)
  { name: "drops-390-light", route: "/drops", ...MOBILE, theme: "light", auth: true },
  { name: "drops-390-dark", route: "/drops", ...MOBILE, theme: "dark", auth: true },
  { name: "drops-1280-light", route: "/drops", ...DESKTOP, theme: "light", auth: true },
  { name: "drops-error-390-light", route: "/drops", ...MOBILE, theme: "light", auth: true, offline: true },
  { name: "drops-drop-b-before-390-light", route: "/drops/2", ...MOBILE, theme: "light", auth: true },
  { name: "drops-drop-b-before-1280-light", route: "/drops/2", ...DESKTOP, theme: "light", auth: true },
  { name: "drops-drop-b-join-confirm-390-light", route: "/drops/2", ...MOBILE, theme: "light", auth: true, action: "drop-join-confirm", viewportOnly: true },
  { name: "drops-drop-b-join-confirm-1280-light", route: "/drops/2", ...DESKTOP, theme: "light", auth: true, action: "drop-join-confirm", viewportOnly: true },
  { name: "drops-closed-390-light", route: "/drops/3", ...MOBILE, theme: "light", auth: true },
  { name: "drops-pass-390-light", route: "/drops/1", ...MOBILE, theme: "light", auth: true },
  { name: "drops-pass-1280-light", route: "/drops/1", ...DESKTOP, theme: "light", auth: true },
  // Ops dashboard, moderation queue and drop lifecycle controls (confirm sheet is opened, not confirmed)
  { name: "ops-390-light", route: "/ops", ...MOBILE, theme: "light", auth: true },
  { name: "ops-1280-light", route: "/ops", ...DESKTOP, theme: "light", auth: true },
  { name: "ops-1280-dark", route: "/ops", ...DESKTOP, theme: "dark", auth: true },
  { name: "ops-advance-confirm-390-light", route: "/ops", ...MOBILE, theme: "light", auth: true, action: "ops-advance-confirm", viewportOnly: true },
  // Food Pulse review composer (read-only: form states only, no review mutation)
  { name: "reviews-composer-signedout-390-light", route: "/reviews/new", ...MOBILE, theme: "light" },
  { name: "reviews-composer-390-light", route: "/reviews/new", ...MOBILE, theme: "light", auth: true },
  { name: "reviews-composer-390-dark", route: "/reviews/new", ...MOBILE, theme: "dark", auth: true },
  { name: "reviews-composer-1280-light", route: "/reviews/new", ...DESKTOP, theme: "light", auth: true },
  { name: "reviews-composer-filled-390-light", route: "/reviews/new", ...MOBILE, theme: "light", auth: true, action: "review-fill-form" },
  { name: "reviews-composer-ineligible-390-light", route: "/reviews/new", ...MOBILE, theme: "light", auth: true, action: "review-select-ineligible" },
  { name: "reviews-composer-error-390-light", route: "/reviews/new", ...MOBILE, theme: "light", auth: true, offline: true },
  // FitFuel (read-only: filters, quick picks and toggle only, no mutations)
  { name: "fitfuel-signedout-390-light", route: "/fitfuel", ...MOBILE, theme: "light" },
  { name: "fitfuel-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true },
  { name: "fitfuel-390-dark", route: "/fitfuel", ...MOBILE, theme: "dark", auth: true },
  { name: "fitfuel-1280-light", route: "/fitfuel", ...DESKTOP, theme: "light", auth: true },
  { name: "fitfuel-quick-under100-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-quick-under100" },
  { name: "fitfuel-exclude-estimates-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-exclude-estimates" },
  { name: "fitfuel-filters-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-filters" },
  { name: "fitfuel-null-ratio-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-null-ratio" },
  { name: "fitfuel-empty-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-empty" },
  { name: "fitfuel-error-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, offline: true },
  // Phase 6 AI layer (read-only; no GEMINI_API_KEY -> rule-based mode)
  { name: "provider-ai-summary-390-light", route: "/providers/3", ...MOBILE, theme: "light", auth: true, action: "ai-summary", viewportOnly: true },
  { name: "provider-ai-summary-1280-light", route: "/providers/3", ...DESKTOP, theme: "light", auth: true, action: "ai-summary", viewportOnly: true },
  { name: "home-ai-explain-390-light", route: "/", ...MOBILE, theme: "light", auth: true, action: "ai-explain", viewportOnly: true },
  { name: "home-ai-explain-1280-light", route: "/", ...DESKTOP, theme: "light", auth: true, action: "ai-explain", viewportOnly: true },
  { name: "fitfuel-nl-search-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-nl-search" },
  { name: "fitfuel-nl-search-1280-light", route: "/fitfuel", ...DESKTOP, theme: "light", auth: true, action: "fitfuel-nl-search" },
  { name: "fitfuel-nl-empty-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-nl-empty" },
  { name: "fitfuel-nl-error-390-light", route: "/fitfuel", ...MOBILE, theme: "light", auth: true, action: "fitfuel-nl-error" },
  // More page: profile preferences editor
  { name: "more-390-light", route: "/more", ...MOBILE, theme: "light", auth: true },
  { name: "more-390-dark", route: "/more", ...MOBILE, theme: "dark", auth: true },
  { name: "more-edit-390-light", route: "/more", ...MOBILE, theme: "light", auth: true, action: "more-edit-preferences" },
  { name: "more-edit-1280-light", route: "/more", ...DESKTOP, theme: "light", auth: true, action: "more-edit-preferences" },
  // Food Pulse composer opened from a provider page
  { name: "reviews-composer-provider-390-light", route: "/reviews/new?provider=3", ...MOBILE, theme: "light", auth: true },
  // Phase 9: single-meal cart and simulated orders
  { name: "provider-add-cart-390-light", route: "/providers/1", ...MOBILE, theme: "light", auth: true, action: "provider-add-cart" },
  { name: "cart-empty-390-light", route: "/cart", ...MOBILE, theme: "light", auth: true },
  { name: "cart-390-light", route: "/cart", ...MOBILE, theme: "light", auth: true, action: "cart-demo" },
  { name: "cart-390-dark", route: "/cart", ...MOBILE, theme: "dark", auth: true, action: "cart-demo" },
  { name: "cart-1280-light", route: "/cart", ...DESKTOP, theme: "light", auth: true, action: "cart-demo" },
  { name: "orders-390-light", route: "/orders", ...MOBILE, theme: "light", auth: true },
  { name: "orders-390-dark", route: "/orders", ...MOBILE, theme: "dark", auth: true },
  { name: "orders-1280-light", route: "/orders", ...DESKTOP, theme: "light", auth: true },
  // Existing styleguide regression shots
  { name: "styleguide-light", route: "/styleguide", ...MOBILE, theme: "light" },
  { name: "styleguide-dark", route: "/styleguide", ...MOBILE, theme: "dark" },
  { name: "styleguide-confirm-light", route: "/styleguide?sheet=1", ...MOBILE, theme: "light" },
  { name: "styleguide-confirm-dark", route: "/styleguide?sheet=1", ...MOBILE, theme: "dark" },
];

const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const shots = (
  process.env.SHOTS
    ? process.env.SHOTS.split(",").map((entry) => {
        const [name, route, theme, width] = entry.split(":");
        return {
          name,
          route,
          theme: theme ?? "light",
          ...(Number(width) === 1280 ? DESKTOP : MOBILE),
        };
      })
    : defaultShots
).filter((shot) => !only || only.has(shot.name));

/** Fetch a real session token for a seeded student through the preview proxy. */
async function fetchSession(campusId, email) {
  const response = await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ campus_id: campusId, email }),
  });
  if (!response.ok) {
    throw new Error(`Login failed for ${email} (${response.status}). Is the backend running on :8000?`);
  }
  const body = await response.json();
  if (!body.token || !body.student) {
    throw new Error(`Login for ${email} did not return a token/student — is the database seeded?`);
  }
  return { token: body.token, student: body.student };
}

const actions = {
  async "onboarding-rejected"(page) {
    await page.getByRole("button", { name: /Dronacharya College of Engineering/ }).click();
    await page.getByRole("button", { name: /Continue to email/i }).click();
    await page.getByLabel("College email").fill("aarav@gmail.com");
    await page.getByRole("button", { name: /Verify email/i }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: /Campus-verified students only/i })
      .waitFor();
  },
  async "onboarding-profile"(page) {
    await page.getByRole("button", { name: /Dronacharya College of Engineering/ }).click();
    await page.getByRole("button", { name: /Continue to email/i }).click();
    await page.getByLabel("College email").fill("riya@dronacharya.edu.example");
    await page.getByRole("button", { name: /Verify email/i }).click();
    await page.getByLabel("Full name").waitFor();
    await page.getByLabel("Full name").fill("Riya Verma");
    await page.getByRole("button", { name: "Veg", exact: true }).click();
    await page.getByLabel(/Monthly food budget/).fill("4500");
    await page.getByLabel(/Daily protein goal/).fill("90");
  },
  async "onboarding-existing"(page) {
    await page.getByRole("button", { name: /Dronacharya College of Engineering/ }).click();
    await page.getByRole("button", { name: /Continue to email/i }).click();
    await page.getByLabel("College email").fill(DEMO_EMAIL);
    await page.getByRole("button", { name: /Verify email/i }).click();
    await page.getByRole("button", { name: /Enter CampusBite/i }).waitFor();
  },
  async "more-edit-preferences"(page) {
    await page.getByRole("button", { name: "Edit preferences", exact: true }).click();
    await page.getByRole("button", { name: "Save preferences", exact: true }).waitFor();
  },
  async "discover-filters"(page) {
    await page.getByRole("button", { name: "Veg", exact: true }).click();
    await page.getByLabel(/Max price/).fill("80");
    await page.getByLabel(/Min protein/).fill("30");
    await page.getByText(/kitchens? match your filters/i).waitFor();
    await page.getByText("Updating…").waitFor({ state: "detached" }).catch(() => undefined);
    await page.waitForTimeout(450);
  },
  async "discover-empty"(page) {
    await page.getByLabel(/Min protein/).fill("60");
    await page.getByText("No kitchens match these filters").waitFor();
    await page.waitForTimeout(450);
  },
  async "plan-configure"(page) {
    await page.getByRole("button", { name: "Add lunch" }).click();
    await page.getByLabel("Kitchen for lunch").selectOption({ label: "Maa Ka Tiffin Co." });
    await page.getByRole("radio", { name: /Dal Tadka Thali/ }).check();
    await page.getByRole("button", { name: "Add dinner" }).click();
    await page.getByLabel("Kitchen for dinner").selectOption({ label: "Maa Ka Tiffin Co." });
    await page.getByRole("radio", { name: /Mix Veg Roti Combo/ }).check();
    await page.getByText("Net total").waitFor();
    await page
      .getByText("Updating quote…")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await page.waitForTimeout(300);
  },
  async "plan-confirm"(page) {
    await actions["plan-configure"](page);
    await page.getByRole("button", { name: /Start 4-week plan/ }).click();
    await page.getByRole("alertdialog").waitFor();
  },
  async "mess-skip-credit"(page) {
    await page.getByRole("button", { name: /^Skip lunch:/ }).click();
    await page.getByRole("alertdialog").waitFor();
  },
  async "mess-pause"(page) {
    await page.getByRole("button", { name: /^Pause plan starting/ }).click();
    await page.getByLabel("Days").fill("2");
    await page.getByRole("button", { name: "Review pause" }).click();
    await page.getByRole("alertdialog").waitFor();
  },
  async "drop-join-confirm"(page) {
    await page.getByRole("button", { name: /^Add one / }).first().click();
    await page.getByRole("button", { name: "Review join" }).click();
    await page.getByRole("alertdialog").waitFor();
  },
  async "ops-advance-confirm"(page) {
    await page.getByRole("button", { name: /^Advance to / }).first().click();
    await page.getByRole("alertdialog").waitFor();
  },
  async "review-fill-form"(page) {
    await page
      .getByRole("radiogroup", { name: "Taste" })
      .getByRole("radio", { name: /^5 out of 5/ })
      .click();
    await page
      .getByRole("radiogroup", { name: "Portion" })
      .getByRole("radio", { name: /^4 out of 5/ })
      .click();
    await page
      .getByRole("radiogroup", { name: "Value" })
      .getByRole("radio", { name: /^5 out of 5/ })
      .click();
    await page.getByLabel(/Notes/).fill("Fresh, hot and filling.");
  },
  async "review-select-ineligible"(page) {
    await page
      .getByRole("radio", { name: /Outside 72-hour window/ })
      .first()
      .check();
    await page.waitForTimeout(200);
  },
  async "provider-add-cart"(page) {
    await page.getByRole("button", { name: "Add to cart", exact: true }).first().click();
    await page.getByRole("link", { name: "View cart" }).waitFor();
  },
  async "cart-demo"(page) {
    await page.evaluate(async () => {
      const [meals, provider] = await Promise.all([
        fetch("/api/meals?provider_id=1").then((response) => response.json()),
        fetch("/api/providers/1").then((response) => response.json()),
      ]);
      localStorage.setItem(
        "cb_cart",
        JSON.stringify({
          providerId: provider.id,
          providerName: provider.name,
          items: meals.slice(0, 2).map((meal, index) => ({
            mealId: meal.id,
            name: meal.name,
            slot: meal.slot,
            pricePaise: meal.price_paise,
            imageUrl: meal.image_url,
            qty: index === 0 ? 2 : 1,
          })),
        }),
      );
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Place simulated order/ }).waitFor();
  },
  async "fitfuel-quick-under100"(page) {
    await page.getByRole("button", { name: "Best protein under ₹100", exact: true }).click();
    await page.getByText(/\d+ meals? match your filters/).waitFor();
    await page
      .getByText("Updating…")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await page.waitForTimeout(450);
  },
  async "fitfuel-exclude-estimates"(page) {
    await page.getByRole("switch", { name: /Exclude estimates/ }).click();
    await page.getByText(/\d+ meals? match your filters/).waitFor();
    await page
      .getByText("Updating…")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await page.waitForTimeout(450);
  },
  async "fitfuel-filters"(page) {
    await page.getByLabel(/Max price/).fill("150");
    await page.getByLabel(/Min protein/).fill("20");
    await page.getByLabel(/Max calories/).fill("650");
    await page.getByText("26 meals match your filters").waitFor();
    await page
      .getByText("Updating…")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await page.waitForTimeout(450);
  },
  async "fitfuel-null-ratio"(page) {
    await page.getByLabel(/Max calories/).fill("200");
    await page.getByText(/8 meals match your filters/).waitFor();
    await page
      .getByText("Updating…")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await page.waitForTimeout(450);
  },
  async "fitfuel-empty"(page) {
    await page.getByLabel(/Min protein/).fill("60");
    await page.getByText("No meals match these filters").waitFor();
    await page.waitForTimeout(450);
  },
  async "ai-summary"(page) {
    await page.getByText("Rule-based", { exact: true }).waitFor();
    await page
      .locator('[aria-labelledby="ai-summary-heading"]')
      .evaluate((element) => element.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(250);
  },
  async "ai-explain"(page) {
    await page.getByRole("button", { name: "Why this meal?" }).click();
    await page.getByText("Rule-based", { exact: true }).waitFor();
    await page
      .getByText("Why this meal?", { exact: true })
      .evaluate((element) => element.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(250);
  },
  async "fitfuel-nl-search"(page) {
    await page.getByLabel("Natural-language search").fill("high protein veg under 120");
    await page.getByRole("button", { name: "Search meals" }).click();
    await page.getByRole("group", { name: "Parsed filters" }).waitFor();
    await page.getByText("Rule-based", { exact: true }).waitFor();
    await page.getByText("At least 25 g protein", { exact: true }).waitFor();
    await page.waitForTimeout(450);
  },
  async "fitfuel-nl-empty"(page) {
    await page.getByLabel("Natural-language search").fill("veg under 10");
    await page.getByRole("button", { name: "Search meals" }).click();
    await page.getByText("No meals match this search").waitFor();
    await page.getByText("Rule-based", { exact: true }).waitFor();
    await page.waitForTimeout(300);
  },
  async "fitfuel-nl-error"(page) {
    await page.route("**/api/ai/search", (route) => route.abort());
    await page.getByLabel("Natural-language search").fill("high protein veg under 120");
    await page.getByRole("button", { name: "Search meals" }).click();
    await page.getByRole("alert").waitFor();
    await page.waitForTimeout(300);
  },
};

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });

const sessionCache = new Map();
async function ensureSession(auth) {
  const { campusId, email } =
    auth === true ? { campusId: 1, email: DEMO_EMAIL } : auth;
  const key = `${campusId}:${email}`;
  if (!sessionCache.has(key)) sessionCache.set(key, await fetchSession(campusId, email));
  return sessionCache.get(key);
}

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 1,
    colorScheme: shot.theme,
  });

  const session = shot.auth ? await ensureSession(shot.auth) : null;
  await context.addInitScript(
    ({ theme, session }) => {
      try {
        localStorage.setItem("cb-theme", theme);
        if (session) {
          localStorage.setItem("cb_token", session.token);
          localStorage.setItem("cb_student", JSON.stringify(session.student));
        }
      } catch {
        /* ignore */
      }
    },
    { theme: shot.theme, session },
  );

  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  if (shot.offline) {
    await page.route("**/api/**", (route) => route.abort());
  }

  await page.goto(`${baseUrl}${shot.route}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);

  if (shot.action) {
    const run = actions[shot.action];
    if (!run) throw new Error(`Unknown capture action: ${shot.action}`);
    await run(page);
    await page.waitForLoadState("networkidle").catch(() => undefined);
  }
  if (shot.offline) {
    await page.getByText(/Couldn't load/i).first().waitFor();
  }

  await page
    .waitForFunction(() => Array.from(document.images).every((img) => img.complete))
    .catch(() => undefined);
  await page.waitForTimeout(300);

  // Full-page screenshots draw fixed/sticky elements at the current scroll offset.
  // Return to the top first, then pin the mobile tab bar to the document bottom
  // so it never sits on top of content mid-page; in the live app it stays fixed.
  if (!shot.viewportOnly) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
  }
  await page.addStyleTag({
    content:
      'html { position: relative; } nav[aria-label="Bottom navigation"] { position: absolute !important; }',
  });

  const file = path.join(outDir, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: !shot.viewportOnly });
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    theme: document.documentElement.dataset.theme ?? "system",
  }));
  const overflow = size.scrollWidth - size.width;
  console.log(
    `saved ${path.relative(process.cwd(), file)} (${size.width}x${size.height}, theme=${size.theme}, overflow=${overflow})`,
  );
  if (overflow > 0) {
    console.error(`HORIZONTAL OVERFLOW on ${shot.name}: scrollWidth ${size.scrollWidth} > ${size.width}`);
    process.exitCode = 1;
  }
  await context.close();
}

await browser.close();
