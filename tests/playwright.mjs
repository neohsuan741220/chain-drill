import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

function startPreview() {
  return spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    },
  );
}

async function waitForServer(url, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await delay(200);
  }
  throw new Error(`Server did not start at ${url}`);
}

async function assertMinFont(page, name) {
  const tooSmall = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll("#hud *")];
    return nodes
      .filter((el) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return false;
        const text = (el.textContent || "").trim();
        if (!text) return false;
        return parseFloat(style.fontSize) < 11;
      })
      .map((el) => `${el.id || el.className}:${getComputedStyle(el).fontSize}`);
  });
  if (tooSmall.length) {
    throw new Error(`${name}: text smaller than 11px: ${tooSmall.join(", ")}`);
  }
}

async function checkViewport(browser, name, viewport, isMobile, waitForSummary) {
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: isMobile ? 2 : 1,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto(`${BASE}/?seed=2048`, { waitUntil: "networkidle" });
  await page.waitForSelector("canvas", { timeout: 10000 });
  await delay(400);
  await assertMinFont(page, name);

  mkdirSync("test-results", { recursive: true });
  await page.screenshot({ path: `test-results/${name}-aim.png`, fullPage: true });

  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error(`${name}: canvas missing`);

  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.52;
  const rim = Math.min(box.width, box.height) * 0.28;
  await page.mouse.move(cx + rim, cy);
  await page.mouse.down();
  await page.mouse.up();

  await delay(1800);
  const minerals = await page.locator("#stat-minerals").textContent();
  await page.screenshot({ path: `test-results/${name}.png`, fullPage: true });

  if (waitForSummary) {
    await page.waitForSelector("#summary:not([hidden])", { timeout: 75000 });
    await page.screenshot({ path: `test-results/${name}-summary.png`, fullPage: true });
    await page.locator("#btn-again").click();
    await delay(200);
    const summaryHidden = await page.locator("#summary").isHidden();
    if (!summaryHidden) throw new Error(`${name}: Drop Again did not return to aiming`);
  }

  await context.close();
  if (errors.length) {
    throw new Error(`${name} console errors:\n${errors.join("\n")}`);
  }
  return { name, minerals, shot: `test-results/${name}.png` };
}

const preview = startPreview();
let failed = false;
try {
  await waitForServer(BASE);
  const browser = await chromium.launch({ headless: true });
  const results = [];
  results.push(
    await checkViewport(browser, "desktop-1280x720", { width: 1280, height: 720 }, false, true),
  );
  results.push(
    await checkViewport(browser, "iframe-800x450", { width: 800, height: 450 }, false, false),
  );
  results.push(
    await checkViewport(browser, "mobile-390x844", { width: 390, height: 844 }, true, false),
  );
  await browser.close();
  console.log(JSON.stringify(results, null, 2));
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  preview.kill("SIGTERM");
}
process.exit(failed ? 1 : 0);
