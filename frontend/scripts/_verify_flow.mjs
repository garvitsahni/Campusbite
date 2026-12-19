import { chromium } from "playwright-core";

const baseUrl = "http://localhost:4173";
const executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const email = "tester.flow@dit.edu.example";

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
page.setDefaultTimeout(15000);

const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
};

// Fresh visit to / redirects to onboarding.
await page.goto(baseUrl + "/", { waitUntil: "networkidle" });
check("root redirects signed-out visitor to /onboarding", page.url().endsWith("/onboarding"), page.url());
check("onboarding step 1 heading", await page.getByRole("heading", { name: "Which campus is home?" }).isVisible());

// Step 1: campus 2.
await page.getByRole("button", { name: /Demo Institute of Technology/ }).click();
await page.getByRole("button", { name: /Continue to email/i }).click();

// Step 2: a campus email that does not exist yet -> profile form.
await page.getByLabel("College email").fill(email);
await page.getByRole("button", { name: /Verify email/i }).click();
await page.getByLabel("Full name").waitFor();
check("unregistered campus email reaches profile step", true);

// Step 3: create the profile.
await page.getByLabel("Full name").fill("Tester Flow");
await page.getByRole("button", { name: "Egg", exact: true }).click();
await page.getByLabel(/Monthly food budget/).fill("4000");
await page.getByLabel(/Daily protein goal/).fill("60");
await page.getByRole("button", { name: /Create profile/i }).click();
await page.waitForURL((url) => new URL(url).pathname === "/", { timeout: 15000 });
await page.getByRole("heading", { name: "Kitchens on your campus" }).waitFor();

const homeText = await page.locator("main").innerText();
check("lands on Home after onboarding", new URL(page.url()).pathname === "/");
check("Home shows the student's campus", homeText.includes("Demo Institute of Technology"));
check("Home greets the new student", homeText.includes("Hi, Tester"));
check("Home shows saved diet", homeText.includes("Egg"));
check("Home recommendations use campus 2 kitchens", /Maa Ka Tiffin Co\.|Annapurna Mess|Deccan Dabba|Pune Platter/.test(homeText));
check("Home does not show campus-1-only kitchen", !homeText.includes("ProteinPot Kitchen"));
const token = await page.evaluate(() => localStorage.getItem("cb_token"));
const storedStudent = await page.evaluate(() => JSON.parse(localStorage.getItem("cb_student") ?? "null"));
check("session token stored", typeof token === "string" && token.length > 20);
check("student snapshot stored", storedStudent?.campus_id === 2 && storedStudent?.diet === "egg");

// Discover is campus-scoped: campus 2 has 4 kitchens.
await page.goto(baseUrl + "/discover", { waitUntil: "networkidle" });
await page.getByText(/Kitchens and tiffins serving Demo Institute of Technology/).waitFor();
const discoverText = await page.locator("main").innerText();
check("Discover scoped to campus 2", discoverText.includes("Demo Institute of Technology"));
check("Discover lists 4 campus-2 kitchens", discoverText.includes("4 kitchens on your campus"), discoverText.split("\n").find((l) => l.includes("kitchens on your campus")) ?? "");
check("Discover lists Deccan Dabba Co.", discoverText.includes("Deccan Dabba Co."));
check("Discover excludes campus-1-only kitchen", !discoverText.includes("ProteinPot Kitchen"));
await page.goto(baseUrl + "/discover", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Veg", exact: true }).click();
await page.getByLabel(/Max price/).fill("80");
await page.getByLabel(/Min protein/).fill("25");
await page.getByText(/kitchens? match your filters/i).waitFor();
await page.getByText("Updating…").waitFor({ state: "detached" }).catch(() => undefined);
await page.waitForTimeout(300);
const filteredText = await page.locator("main").innerText();
const filteredCount = Number((filteredText.match(/(\d+) kitchens? match your filters/) ?? [])[1]);
check("filters reduce the campus-2 result set", filteredCount > 0 && filteredCount <= 4, `count=${filteredCount}`);

await browser.close();
const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length > 0) process.exit(1);
