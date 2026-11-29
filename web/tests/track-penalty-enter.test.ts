/** TEST-ONLY. After a penalty the chosen club must ENTER, and map labels stay numbered. */
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const CHROME = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome"].find(p => existsSync(p));
const ROOT = new URL("../public/", import.meta.url);
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const puttRing = [
  { lat: -34.5995, lng: -58.3995 },
  { lat: -34.5995, lng: -58.4005 },
  { lat: -34.6005, lng: -58.4005 },
  { lat: -34.6005, lng: -58.3995 },
];
const approachRing = [
  { lat: -34.60015, lng: -58.40015 },
  { lat: -34.60015, lng: -58.39985 },
  { lat: -34.59985, lng: -58.39985 },
  { lat: -34.59985, lng: -58.40015 },
];
const holes = [
  { hole: 1, par: 4, yards: 150, tee: { lat: -34.6, lng: -58.4 }, green: { center: { lat: -34.601, lng: -58.401 } } },
  { hole: 2, par: 3, yards: 125, tee: { lat: -34.61, lng: -58.41 }, green: { center: { lat: -34.608, lng: -58.408 } } },
  { hole: 3, par: 4, yards: 380, tee: { lat: -34.6035, lng: -58.4035 }, green: { center: { lat: -34.6, lng: -58.4 } } },
];

test("penalidad, palo y ENTER; los marcadores no dicen undefined", { timeout: 180_000, skip: CHROME ? false : "chrome is not installed" }, async () => {
  const posts: Record<string, unknown>[] = [];
  const shots: Record<string, unknown>[] = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (!(req.headers.host || "").startsWith("127.0.0.1")) { res.writeHead(500); res.end("refused"); return; }
    const json = (body: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname.startsWith("/api/")) {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const bag = [
        { club: "Driver", carry: 230, total: 245 },
        { club: "7i", carry: 155, total: 160 },
        { club: "SW", carry: 80, total: 85 },
        { club: "LW", carry: 85, total: 90 },
      ];
      if (url.pathname === "/api/data") return json({ user: { name: "TEST-ONLY", pending_first_sync: false }, player: { name: "TEST-ONLY" }, hi_history: [], clubs: [], courses: [], rounds: [], bag });
      if (url.pathname === "/api/bag") return json(bag);
      if (url.pathname === "/api/gps/courses/fx-cancha-pen") return json({ course: { club_code: "fx", course: "Cancha Pen", holes } });
      if (url.pathname === "/api/course-maps/fx/Cancha%20Pen" || url.pathname === "/api/course-maps/fx/Cancha Pen") {
        return json({ holes: [
          { hole: 1, green: { polygon: puttRing, source: "course_map" } },
          { hole: 3, green: { polygon: approachRing, source: "course_map" } },
        ] });
      }
      if (url.pathname === "/api/reconstructions" && req.method === "GET") {
        return json({ rounds: [], reconstructions: [{ id: "live-pen-enter", current_hole: 1, club_code: "fx", vm_course: "Cancha Pen", course: "Cancha Pen", round_id: null }] });
      }
      if (url.pathname.endsWith("/shots") && req.method === "POST") {
        const posted = JSON.parse(raw || "{}") as Record<string, unknown>;
        posts.push(posted);
        shots.push({ id: `s${shots.length + 1}`, ...posted });
        return json({ shots });
      }
      if (url.pathname.endsWith("/shots")) return json({ shots });
      return json({});
    }
    const file = url.pathname === "/" ? "/index.html" : url.pathname;
    try {
      const buf = await readFile(new URL(file.slice(1), ROOT));
      res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
      res.end(buf);
    } catch { res.writeHead(404); res.end("missing"); }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  const ready = (page: { waitForFunction: (fn: () => boolean, opts?: { timeout?: number }) => Promise<unknown> }) => page.waitForFunction(() => {
    const map = document.querySelector("#tkmap");
    const hit = document.querySelector("#play-hit") as HTMLButtonElement | null;
    const set = document.querySelector("#play-set") as HTMLButtonElement | null;
    if (!map || map.getAttribute("data-map") !== "ready" || map.getAttribute("data-drawn") !== "1" || map.getAttribute("data-moving") !== "0") return false;
    if (hit && hit.disabled) return false;
    if (set && set.disabled) return false;
    return true;
  }, { timeout: 25000 });
  const pan = async (page: { mouse: { move: (x: number, y: number, opts?: { steps?: number }) => Promise<void>; down: () => Promise<void>; up: () => Promise<void> } }, dx: number, dy: number) => {
    await page.mouse.move(200, 360);
    await page.mouse.down();
    await page.mouse.move(200 + dx, 360 + dy, { steps: 6 });
    await page.mouse.up();
  };
  const labels = (page: { $eval: (sel: string, fn: (el: Element) => string) => Promise<string> }) => page.$eval(".tk-svg", el => el.textContent || "");
  const noBlank = async (page: { $eval: (sel: string, fn: (el: Element) => string) => Promise<string> }) => {
    const text = await labels(page);
    assert.equal(/\bundefined\b|\bNaN\b|\bnull\b/.test(text), false, text);
  };
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
    await page.setRequestInterception(true);
    page.on("request", req => {
      const host = new URL(req.url()).hostname;
      if (host !== "127.0.0.1" && host !== "localhost" && host !== "server.arcgisonline.com") req.abort();
      else req.continue();
    });
    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-pen-enter?hole=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#play-hit");
    await page.waitForFunction(() => document.querySelector("#tkmap")?.getAttribute("data-cmap") === "1" && document.querySelector("#tkmap")?.getAttribute("data-lie") === "green");
    await page.waitForFunction(() => document.querySelector("#tkmap")?.getAttribute("data-putting") === "1");
    await ready(page);
    await page.click("#play-hit");
    await page.waitForSelector(".tk-shot-n");
    await noBlank(page);
    assert.equal((posts.at(-1) as { club: string }).club, "Pt");

    shots.length = 0;
    posts.length = 0;
    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-pen-enter?hole=3`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#play-hit");
    await page.waitForFunction(() => document.querySelector("#tkmap")?.getAttribute("data-cmap") === "1");
    await ready(page);
    for (let i = 0; i < 8 && (await page.$eval("#tkmap", el => el.getAttribute("data-cursor-lie") || "")) === "green"; i++) {
      await pan(page, 70, 40);
      await ready(page);
    }
    const off = await page.$eval("#tkmap", el => ({
      ball: el.getAttribute("data-lie") || "",
      cursor: el.getAttribute("data-cursor-lie") || "",
    }));
    assert.notEqual(off.ball, "green");
    assert.notEqual(off.cursor, "green");
    await page.click("#play-hit");
    await page.waitForSelector(".tk-shot-n");
    await noBlank(page);
    assert.notEqual((posts.at(-1) as { club: string }).club, "Pt");

    shots.length = 0;
    posts.length = 0;
    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-pen-enter?hole=2`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#play-hit");
    await ready(page);
    assert.equal(await page.$eval("#play-club", el => (el as HTMLSelectElement).value), "");
    await page.click("#play-penalty");
    await page.click("#play-pen-stroke");
    await page.waitForFunction(() => document.querySelector("#play-reticle")?.getAttribute("data-cursor") === "penalty");
    await pan(page, -30, 24);
    await ready(page);
    await page.click("#play-hit");
    await page.waitForSelector("#play-drop");
    assert.equal((posts.at(-1) as { result: string }).result, "penalty");
    await page.click("#play-drop");
    await page.waitForFunction(() => document.querySelector("#play-reticle")?.getAttribute("data-cursor") === "drop");
    await pan(page, 36, -18);
    await ready(page);
    await page.click("#play-set");
    await page.waitForFunction(() => document.querySelector("#tkmap")?.getAttribute("data-phase") === "tracking");
    await ready(page);
    const beforeSuggest = posts.length;
    const tile = await page.$eval("#play-club-tile b", el => (el.textContent || "").trim());
    assert.notEqual(tile, "Palo");
    assert.equal((await page.evaluate(() => document.body.innerText)).includes("Elegí un palo"), false);
    await page.click("#play-hit");
    await page.waitForFunction(() => document.querySelectorAll(".tk-shot-n").length >= 1, { timeout: 15000 });
    assert.ok(posts.length > beforeSuggest);
    assert.equal((posts.at(-1) as { result: string | null }).result, null);
    assert.notEqual((posts.at(-1) as { club: string | null }).club, null);
    assert.equal((await page.evaluate(() => document.body.innerText)).includes("Elegí un palo"), false);
    await noBlank(page);

    shots.length = 0;
    posts.length = 0;
    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-pen-enter?hole=2`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#play-hit");
    await ready(page);
    await page.click("#play-penalty");
    await page.click("#play-pen-stroke");
    await ready(page);
    await page.click("#play-hit");
    await page.waitForSelector("#play-drop");
    await page.click("#play-drop");
    await pan(page, 20, -12);
    await ready(page);
    await page.click("#play-set");
    await page.waitForFunction(() => document.querySelector("#tkmap")?.getAttribute("data-phase") === "tracking");
    await ready(page);
    await page.select("#play-club", "LW");
    assert.equal(await page.$eval("#play-club", el => (el as HTMLSelectElement).value), "LW");
    assert.equal((await page.evaluate(() => document.body.innerText)).includes("Elegí un palo"), false);
    const beforeClub = posts.length;
    await ready(page);
    await page.click("#play-hit");
    await page.waitForFunction(() => document.querySelectorAll(".tk-shot-n").length >= 1, { timeout: 15000 });
    assert.equal(posts.length, beforeClub + 1);
    assert.equal((posts.at(-1) as { club: string }).club, "LW");
    assert.equal((posts.at(-1) as { penalty_strokes: number }).penalty_strokes, 0);
    assert.equal((await page.evaluate(() => document.body.innerText)).includes("Elegí un palo"), false);
    await noBlank(page);
    const numbers = await page.$$eval(".tk-shot-n, .tk-aim-n", nodes => nodes.map(node => (node.textContent || "").trim()));
    assert.ok(numbers.length >= 1);
    assert.equal(numbers.some(n => !n || n === "undefined" || n === "NaN" || n === "null"), false, numbers.join(","));
  } finally {
    await browser.close();
    server.close();
  }
});
