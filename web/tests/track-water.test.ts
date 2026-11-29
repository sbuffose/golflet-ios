/** TEST-ONLY. Water relief on the map, plus the wedge loft and the putter silhouette. */
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const CHROME = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome"].find(p => existsSync(p));
const ROOT = new URL("../public/", import.meta.url);
const MIME: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png",
};
const hole = { hole: 1, par: 4, yards: 320, tee: { lat: -34.61, lng: -58.41 }, green: { center: { lat: -34.608, lng: -58.408 } } };
const bag = [
  { club: "Driver", carry: 230 },
  { club: "Gap wedge", carry: 125 },
  { club: "Putter" },
];
const gear = {
  clubs: [
    { code: "Dr", label: "Driver" },
    { code: "GW", label: "Gap wedge", brand: "Titleist", model: "Vokey SM10", loft: 50, finish: "negro" },
    { code: "Pt", label: "Putter", brand: "Scotty Cameron", model: "Phantom" },
  ],
};

test("agua, drop, perdida, loft del wedge y putter sin foto", { timeout: 180_000, skip: CHROME ? false : "chrome is not installed" }, async () => {
  const shots: Record<string, unknown>[] = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (!(req.headers.host || "").startsWith("127.0.0.1")) { res.writeHead(500); res.end("refused"); return; }
    const json = (body: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname.startsWith("/api/")) {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      if (url.pathname === "/api/data") return json({ user: { name: "TEST-ONLY", pending_first_sync: false }, player: { name: "TEST-ONLY" }, hi_history: [], clubs: [], courses: [], rounds: [], bag });
      if (url.pathname === "/api/bag") return json(bag);
      if (url.pathname === "/api/my-clubs/items") return json(gear);
      if (url.pathname === "/api/gps/courses/fx-cancha-pen") return json({ course: { club_code: "fx", course: "Cancha Pen", holes: [hole] } });
      if (url.pathname === "/api/course-maps/fx/Cancha%20Pen" || url.pathname === "/api/course-maps/fx/Cancha Pen") return json({ holes: [{ hole: 1 }] });
      if (url.pathname === "/api/reconstructions" && req.method === "GET") {
        return json({ rounds: [], reconstructions: [{ id: "live-water", current_hole: 1, club_code: "fx", vm_course: "Cancha Pen", course: "Cancha Pen", round_id: null }] });
      }
      if (url.pathname.endsWith("/shots") && req.method === "POST") {
        const posted = JSON.parse(raw || "{}") as Record<string, unknown>;
        shots.push({ id: `s${shots.length + 1}`, hole: posted.hole, ...posted });
        return json({ shots });
      }
      if (url.pathname.endsWith("/shots") && req.method === "DELETE") {
        const id = url.searchParams.get("shot");
        const at = shots.findIndex(s => s.id === id);
        if (at >= 0) shots.splice(at, 1);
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
    return !!map && map.getAttribute("data-map") === "ready" && map.getAttribute("data-drawn") === "1" && map.getAttribute("data-moving") === "0" && !!hit && !hit.disabled;
  }, { timeout: 25000 });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
    await page.setRequestInterception(true);
    page.on("request", req => {
      const host = new URL(req.url()).hostname;
      if (host !== "127.0.0.1" && host !== "localhost" && host !== "server.arcgisonline.com") req.abort();
      else req.continue();
    });
    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-water?hole=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#play-hit");
    await ready(page);
    await page.click("#play-club-tile");
    await page.waitForSelector("#play-club-list button");
    const cards = await page.$$eval("#play-club-list button", nodes => nodes.map(node => ({
      label: node.getAttribute("aria-label") || "",
      text: node.textContent || "",
      src: node.querySelector("img")?.getAttribute("src") || "",
    })));
    const gap = cards.find(c => c.label === "Gap wedge");
    assert.ok(gap, JSON.stringify(cards));
    assert.match(gap.text, /50°/);
    assert.match(gap.text, /Gap/);
    assert.match(gap.text, /125 yd/);
    assert.equal(gap.src, "/clubs/models/titleist-vokey-sm10-negro.jpg");
    const putter = cards.find(c => c.label === "Putter");
    assert.equal(putter?.src, "/clubs/silhouettes/putter.svg");
    await page.click("#play-club-close");

    await page.click("#play-penalty");
    await page.waitForSelector("#play-water");
    await page.click("#play-water");
    await page.waitForSelector("#play-water-side");
    const rail = await page.$eval(".tk-shots-rail", el => el.textContent || "");
    assert.match(rail, /Driver · al agua/);
    assert.match(rail, /Penalidad/);
    assert.equal(/Perdida/.test(rail), false);
    assert.equal(shots.filter(s => s.result === "penalty").length, 1);
    assert.equal(shots.filter(s => s.result === "water").length, 1);
    await page.click("#play-water-side");
    await page.waitForSelector("#play-hit");
    const mark = await page.$eval("#play-reticle b", el => el.textContent || "");
    assert.equal(mark, "X");
    await page.click("#play-hit");
    await page.waitForFunction(() => !!document.querySelector(".tk-drop-x") && !!document.querySelector("#play-hit"));
    assert.equal(shots.filter(s => s.result === "penalty").length, 1);
    await page.click("#play-undo");
    await page.waitForSelector("#play-water-replay");
    await page.click("#play-undo");
    await page.waitForFunction(() => !document.querySelector("#play-shot-1"));
    assert.equal(shots.length, 0);

    await page.click("#play-penalty");
    await page.waitForSelector("#play-water");
    await page.click("#play-water");
    await page.waitForSelector("#play-water-back");
    await page.click("#play-water-back");
    await page.waitForSelector("#play-hit");
    await page.click("#play-hit");
    await page.waitForSelector(".tk-drop-x");
    assert.equal(shots.filter(s => s.result === "penalty").length, 1);
    await page.click("#play-undo");
    await page.waitForSelector("#play-water-replay");
    await page.click("#play-water-replay");
    await page.waitForSelector("#play-hit");
    assert.equal(shots.length, 2);
    assert.equal(documentPresence(shots), 2);
    await page.click("#play-undo");
    await page.waitForFunction(() => !document.querySelector("#play-shot-1"));
    assert.equal(shots.length, 0);

    await page.click("#play-penalty");
    await page.waitForSelector("#play-lost");
    await page.click("#play-lost");
    await page.waitForFunction(() => /Perdida/.test(document.querySelector(".tk-shots-rail")?.textContent || ""));
    const lostRail = await page.$eval(".tk-shots-rail", el => el.textContent || "");
    assert.match(lostRail, /Perdida/);
    assert.match(lostRail, /Penalidad/);
    assert.equal(/al agua/.test(lostRail), false);
    assert.equal(shots.filter(s => s.result === "lost").length, 1);
    assert.equal(shots.filter(s => s.result === "penalty").length, 1);
    assert.equal(await page.$("#play-water-side"), null);
  } finally {
    await browser.close();
    server.close();
  }
});

function documentPresence(shots: unknown[]) {
  return shots.length;
}
