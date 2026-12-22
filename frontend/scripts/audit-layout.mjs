import { chromium } from "playwright-core";

const baseUrl = "http://localhost:4173";
const executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const authRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ campus_id: 1, email: "aarav@dronacharya.edu.example" }),
});
const auth = await authRes.json();

const routes = [
  "/",
  "/onboarding",
  "/home",
  "/discover",
  "/providers/1",
  "/mess/plan",
  "/mess",
  "/drops",
  "/drops/new",
  "/drops/1",
  "/drops/2",
  "/drops/3",
  "/drops/4",
  "/reviews/new",
  "/fitfuel",
  "/ops",
  "/more",
  "/styleguide",
  "/cart",
  "/orders",
];
const viewports = [
  { width: 320, height: 740, name: "320" },
  { width: 390, height: 844, name: "390" },
  { width: 414, height: 896, name: "414" },
  { width: 700, height: 900, name: "700" },
  { width: 768, height: 1024, name: "768" },
  { width: 1024, height: 768, name: "1024" },
  { width: 1280, height: 900, name: "1280" },
  { width: 1440, height: 900, name: "1440" },
  { width: 1536, height: 864, name: "1536" },
  { width: 1920, height: 1080, name: "1920" },
];
const states = [
  { name: "guest", auth: null },
  { name: "signed-in", auth },
];

const browser = await chromium.launch({ executablePath, headless: true });
let issues = 0;
let checks = 0;
for (const vp of viewports) {
  for (const state of states) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      colorScheme: "light",
    });
    await context.addInitScript(
      ({ auth }) => {
        try {
          localStorage.setItem("cb-theme", "light");
          if (auth?.token) {
            localStorage.setItem("cb_token", auth.token);
            localStorage.setItem("cb_student", JSON.stringify(auth.student));
          }
        } catch {}
      },
      { auth: state.auth },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    for (const route of routes) {
      const errors = [];
      const onConsole = (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      };
      page.on("console", onConsole);
      await page.goto(`${baseUrl}${route}?audit=${vp.name}-${state.name}`, {
        waitUntil: "networkidle",
      });
      await page.waitForTimeout(150);
      const result = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const overflow = document.documentElement.scrollWidth - vw;
        const mainRect = document.querySelector("main")?.getBoundingClientRect();
        const frameGap = mainRect
          ? Math.max(Math.round(mainRect.left), Math.round(vw - mainRect.right))
          : 0;
        const offenders = [];
        if (overflow > 0) {
          for (const el of document.querySelectorAll("body *")) {
            const style = getComputedStyle(el);
            if (style.position === "fixed" || style.visibility === "hidden" || style.display === "none") continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.right > vw + 1 || rect.left < -1) {
              offenders.push({
                tag: el.tagName.toLowerCase(),
                cls: (el.className?.toString?.() ?? "").slice(0, 60),
                left: Math.round(rect.left),
                right: Math.round(rect.right),
              });
            }
          }
        }
        return {
          vw,
          overflow,
          frameGap,
          offenders: offenders.slice(0, 5),
          title: document.querySelector("h1")?.innerText?.slice(0, 40),
        };
      });
      checks += 1;
      if (result.overflow > 0 || result.frameGap > 1 || errors.length > 0) {
        issues += 1;
        console.log(
          `${vp.name} ${state.name} ${route} h1=${JSON.stringify(result.title)} overflow=${result.overflow} frameGap=${result.frameGap} offenders=${JSON.stringify(result.offenders)} errors=${JSON.stringify(errors.slice(0, 2))}`,
        );
      }
      page.off("console", onConsole);
    }
    await context.close();
  }
}
await browser.close();
console.log(`audit done: ${checks} checks, ${issues} issues`);
if (issues > 0) process.exitCode = 1;
