#!/usr/bin/env node
// Signs in as serve.py's user, opens pages in Chromium at phone and desktop width
// and reports what a user would hit: HTTP errors, script errors, sideways scroll,
// "NaN" or "undefined" printed as a figure.
//
//   node .claude/skills/verify/browse.mjs <base-url> <out-dir> [--dark] [--signed-out] <path> [path ...]
//
// A path that should not answer 200 says so: /no-existe=404
// Writes one full-page screenshot per page and width to <out-dir>. Look at them.
// Exit 1 if anything was reported.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const args = process.argv.slice(2);
const dark = args.includes("--dark");
const signedOut = args.includes("--signed-out");
const [base, out, ...paths] = args.filter((a) => !a.startsWith("--"));
if (!base || !out || !paths.length) {
  console.error("Usage: browse.mjs <base-url> <out-dir> [--dark] [--signed-out] <path> [path ...]");
  process.exit(2);
}
// require, not import: it also finds a global Playwright through NODE_PATH.
const { chromium } = createRequire(import.meta.url)("playwright");
mkdirSync(out, { recursive: true });
const origin = new URL(base).origin;
const browser = await chromium.launch();
let bad = 0;

// One sign-in for all pages: the login route allows 5 a minute.
let storageState;
if (!signedOut) {
  const login = await browser.newPage();
  await login.goto(new URL("/login", base).href, { waitUntil: "networkidle", timeout: 60000 });
  await login.fill('input[type="email"]', "verify@example.com");
  await login.fill('input[type="password"]', "verify-local");
  await login.click('button[type="submit"]');
  await login.waitForURL("**/dashboard", { timeout: 60000 });
  storageState = await login.context().storageState();
  await login.close();
}

// Runs in the page.
function inspect() {
  const found = [];
  const limit = document.documentElement.clientWidth;
  const over = document.documentElement.scrollWidth - limit;
  if (over > 0) {
    const culprits = [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > limit + 0.5)
      .slice(0, 5)
      .map((el) => [el.tagName.toLowerCase() + (el.id && `#${el.id}`), ...el.classList].join("."));
    found.push(`the page scrolls sideways by ${over}px: ${culprits.join(", ")}`);
  }
  const junk = document.body.innerText.match(/.*(\bNaN\b|\bundefined\b|\bInfinity\b|Invalid Date|\[object Object\]).*/);
  if (junk) found.push(`the page prints: ${junk[0].slice(0, 120)}`);
  return found;
}

async function check([name, width, height], arg) {
  const [path, expected = "200"] = arg.split("=");
  const context = await browser.newContext({
    viewport: { width, height }, storageState, colorScheme: dark ? "dark" : "light",
  });
  const page = await context.newPage();
  const problems = new Set();
  // Nothing leaves this machine.
  await page.route((url) => url.origin !== origin && url.protocol.startsWith("http"), (route) => route.abort());
  page.on("pageerror", (e) => problems.add(`script error: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.request().isNavigationRequest()) problems.add(`HTTP ${r.status()} ${r.url()}`);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) problems.add(`console: ${m.text()}`);
  });
  const slug = path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home";
  const file = join(out, `${name}${dark ? "-dark" : ""}-${slug}.png`);
  try {
    const response = await page.goto(new URL(path, base).href, { waitUntil: "load", timeout: 60000 });
    if (String(response.status()) !== expected) problems.add(`HTTP ${response.status()}, expected ${expected}`);
    // Figures arrive after load; a page that polls never goes idle, so do not insist.
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    // Charts draw themselves for 1.5 s; sooner, the screenshot shows half a pie.
    await page.waitForTimeout(2500);
    await page.screenshot({ path: file, fullPage: true });
    // 320 is the narrowest phone; 768 and 1024 are where the layout switches.
    for (const w of name === "phone" ? [width, 320] : [width, 768, 1024]) {
      await page.setViewportSize({ width: w, height });
      await page.waitForTimeout(200);
      for (const problem of await page.evaluate(inspect)) problems.add(`at ${w}px ${problem}`);
    }
  } catch (e) {
    problems.add(e.message.split("\n")[0]);
  }
  await context.close();
  console.log([`${problems.size ? "FAIL" : "OK  "}  ${name} ${path}  ${file}`, ...[...problems].map((p) => `      ${p}`)].join("\n"));
  bad += problems.size;
}

const jobs = [["phone", 375, 812], ["desktop", 1280, 900]].flatMap((size) => paths.map((path) => [size, path]));
// Two at a time: `next dev` compiles each page on its first visit.
await Promise.all(Array.from({ length: 2 }, async () => {
  while (jobs.length) await check(...jobs.shift());
}));
await browser.close();
process.exit(bad ? 1 : 0);
