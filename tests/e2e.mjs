// End-to-end check in a real browser: clicks through the golden path and saves the README screenshots.
//   npm run build && npm run e2e        (uses Chrome at CHROME_PATH or /usr/bin/google-chrome)
// Fails (exit 1) if any expected number is missing or the page logs an error.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const PORT = 4179;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore", shell: process.platform === "win32" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync("docs/screenshots", { recursive: true });

const checks = [];
const check = (name, ok, got) => {
  checks.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  (got: ${got})`}`);
};

let browser;
try {
  await sleep(2500);
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: true });
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: "networkidle0" });
  const text = (sel) => p.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim());
  const settle = () => sleep(900); // let the count-up animation finish before reading numbers
  const click = async (label) => { (await p.$$(`xpath/.//button[normalize-space()='${label}']`))[0].click(); await settle(); };
  await settle();

  // 1. Arm sample with the two board figures from the story
  let v = await text(".verdict");
  check("arm sample legal range 37–48%", v.includes("37–48%"), v);
  let r = await text("#result");
  check("60% flagged above the range", r.includes("60% is outside what these findings give"), r.slice(0, 120));
  check("32% explained by onset recorded as congenital", r.includes("Onset: acquired → congenital"), "");
  check("questions for the board are listed", r.includes("Questions to ask the board"), "");
  await p.screenshot({ path: "docs/screenshots/01-arm-range.png" });
  const ex = await p.$(".explain");
  await ex.scrollIntoView();
  await p.screenshot({ path: "docs/screenshots/02-explain-figure.png" });

  // 2. Untick dominant arm: the +10 goes, range drops by 10
  await p.$eval("input[data-k='dominant']", (e) => e.click());
  await settle();
  v = await text(".verdict");
  check("non-dominant arm drops to 27–38%", v.includes("27–38%"), v);

  // 3. Leg sample: the gap in the rules
  await click("Knee and ankle");
  v = await text(".verdict");
  check("leg sample legal range 30–50%", v.includes("30–50%"), v);
  r = await text("#result");
  check("leg shows the mobility/stability gap", r.includes("never say how to merge"), "");
  // body map: knee is graded moderate in the sample; tapping it opens and focuses the knee field
  const kneeLv = await p.$eval("[data-joint='knee']", (e) => e.dataset.lv);
  check("body map colours the knee as moderate", kneeLv === "2", kneeLv);
  await p.$eval("[data-sec='rom']", (e) => (e.open = false));
  await p.$eval("[data-joint='knee'] .bm-dot", (e) => e.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await sleep(600);
  const focused = await p.evaluate(() => document.activeElement?.getAttribute("data-k"));
  check("tapping the knee opens its field", focused === "rom.knee", focused);
  await (await p.$(".bodymap")).scrollIntoView();
  await p.evaluate(() => window.scrollBy(0, -90));
  await p.screenshot({ path: "docs/screenshots/06-body-map.png" });
  await (await p.$(".note.warn")).scrollIntoView();
  await p.screenshot({ path: "docs/screenshots/03-leg-gap.png" });

  // 4. Multiple disabilities
  await click("Two conditions");
  check("40% + 30% = 58%", (await text(".verdict")).includes("58%"), await text(".verdict"));

  // 4b. Compare two reports of the same arm: the gap is split across the findings that changed
  await click("Two boards, same arm");
  v = await text(".verdict");
  check("compare: 58% → 28%", v.includes("58%") && v.includes("28%"), v);
  r = await text("#result");
  check("compare: onset is the biggest cause (−10)", r.includes("biggest single cause is onset (−10 points)"), r.slice(0, 200));
  await (await p.$(".shares")).scrollIntoView();
  await p.screenshot({ path: "docs/screenshots/05-compare.png" });

  // 4c. Share link: reopening the URL restores the same comparison
  const url = p.url();
  check("share link holds the findings in the # part", /#s=[A-Za-z0-9_-]+$/.test(url), url.slice(0, 80));
  const p2 = await browser.newPage();
  p2.on("pageerror", (e) => errors.push(e.message));
  await p2.goto(url, { waitUntil: "networkidle0" });
  await sleep(900);
  const v2 = await p2.$eval(".verdict", (e) => e.textContent.replace(/\s+/g, " ").trim());
  check("share link reopens the same result", v2 === v, v2);
  await p2.close();

  // 5. Not covered says so
  await click("Vision, hearing, other");
  check("vision/hearing not guessed", (await text("#result")).includes("We won't guess"), "");

  // 6. Phone width: no sideways scroll
  await click("Arm, dominant side");
  await p.setViewport({ width: 390, height: 844, isMobile: true });
  await sleep(400);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("no sideways scroll at 390px wide", overflow <= 1, `${overflow}px`);
  await p.screenshot({ path: "docs/screenshots/04-phone.png" });

  check("no console errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("e2e run completed", false, e.message);
} finally {
  await browser?.close();
  server.kill();
}
const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
