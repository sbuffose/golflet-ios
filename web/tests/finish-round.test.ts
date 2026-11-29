/** Terminar vuelta: missing holes, the official card, and a clean recap. Fixtures only. */
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { cardScores, finishReview, roundIsNine, trackedStrokes } from "../lib/play-rules";

const CHROME = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome"].find(p => existsSync(p));
const ROOT = new URL("../public/", import.meta.url);
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };

const shot = (hole: number, extra?: { penalty_strokes?: number; result?: string }) => ({
  id: `s-${hole}-${extra?.result || "hit"}`,
  hole,
  result: extra?.result || "holed",
  penalty_strokes: extra?.penalty_strokes || 0,
  club: "7i",
  lat: -34.6,
  lng: -58.4,
  end_lat: -34.599,
  end_lng: -58.4,
});

const holesOf = (n: number, score: number | null) => Array.from({ length: n }, (_, i) => [i + 1, 4, score]);

test("faltan hoyos se listan y una de 9 no pide el 10", () => {
  const shots = [1, 2, 4, 5, 6, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18].map(n => shot(n));
  const review = finishReview({ hole: 18, nine: false, shots, card: cardScores(holesOf(18, 4)) });
  assert.equal(review.atEnd, true);
  assert.deepEqual(review.missing, [3, 7, 12]);
  assert.equal(review.missingLine, "Faltan los hoyos 3, 7 y 12");
  assert.equal(review.ready, false);
  const nine = finishReview({ hole: 9, nine: true, shots: [1, 2, 4, 5, 6, 8, 9].map(n => shot(n)), card: cardScores(holesOf(9, 4)) });
  assert.equal(nine.last, 9);
  assert.deepEqual(nine.missing, [3, 7]);
  assert.equal(nine.missingLine, "Faltan los hoyos 3 y 7");
  assert.equal(finishReview({ hole: 9, nine: false, shots, card: null }).atEnd, false);
});

test("el score del hoyo sale de los golpes y A buena cuenta uno", () => {
  const buena = shot(5);
  buena.intent = "recovery";
  const shots = [
    shot(5),
    buena,
    shot(5, { penalty_strokes: 2, result: "penalty" }),
    { ...shot(5), result: "drop", drop: true },
  ];
  const totals = trackedStrokes(shots);
  assert.deepEqual(totals, [{ hole: 5, strokes: 4 }]);
  const card = cardScores(holesOf(18, 4));
  const review = finishReview({
    hole: 18, nine: false, shots, card,
    entered: [{ hole: 5, strokes: 6 }],
  });
  assert.deepEqual(review.scoreDiffs, [{ hole: 5, entered: 6, tracked: 4 }]);
  assert.deepEqual(review.scoreLines, ["Hoyo 5: el score dice 6, el track tiene 4"]);
  assert.equal(review.ready, false);
  const same = finishReview({ hole: 18, nine: false, shots: Array.from({ length: 18 }, (_, i) => shot(i + 1)), card: cardScores(holesOf(18, 1)), entered: Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, strokes: 1 })) });
  assert.deepEqual(same.scoreDiffs, []);
  assert.equal(same.ready, true);
});

test("la tarjeta se compara y no se inventa un score", () => {
  const shots = Array.from({ length: 18 }, (_, i) => shot(i + 1));
  shots.push(shot(5, { penalty_strokes: 2, result: "penalty" }));
  const card = cardScores(holesOf(18, 1));
  assert.ok(card);
  card[4].strokes = 6;
  const review = finishReview({ hole: 18, nine: false, shots, card });
  assert.equal(review.missingLine, "");
  assert.deepEqual(review.diffs, [{ hole: 5, golflet: 3, tarjeta: 6 }]);
  assert.deepEqual(review.diffLines, ["Hoyo 5: Golflet 3, tarjeta 6"]);
  assert.equal(review.card, "diff");
  assert.equal(review.ready, false);
  const even = cardScores(holesOf(18, 1));
  assert.equal(finishReview({ hole: 18, nine: false, shots: Array.from({ length: 18 }, (_, i) => shot(i + 1)), card: even }).ready, true);
  assert.equal(finishReview({ hole: 18, nine: false, shots, card: null }).card, "none");
  assert.equal(finishReview({ hole: 18, nine: false, shots, card: cardScores(holesOf(18, null)) }).card, "blank");
  assert.equal(roundIsNine(true, cardScores(holesOf(18, 4))), true);
  assert.equal(roundIsNine(false, cardScores(holesOf(9, 4))), false);
  assert.equal(roundIsNine(null, cardScores(holesOf(9, 4))), true);
  assert.deepEqual(trackedStrokes([{ hole: 2, penalty_strokes: 0 }, { hole: 2, penalty_strokes: null }]).map(r => r.strokes), [2]);
});

test("el último hoyo termina la vuelta con la tarjeta de la fixture", { timeout: 90_000, skip: CHROME ? false : "chrome is not installed" }, async () => {
  const calls: { method: string; path: string }[] = [];
  let round: { holes: unknown; data: { is_9_holes: boolean } } = { holes: holesOf(18, 4), data: { is_9_holes: false } };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    calls.push({ method: req.method || "GET", path: url.pathname });
    const json = (body: unknown) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname === "/finish.html") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><link rel="stylesheet" href="/style.css"><div id="host"></div><script src="/play-rules.js"></script><script src="/track.js"></script>`);
      return;
    }
    if (url.pathname === "/api/rounds/fixture") return json({ round });
    if (url.pathname.startsWith("/api/")) return json({});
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
  const page = await browser.newPage();
  const holes = Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, yards: 412, tee: { lat: -34.6, lng: -58.4 }, green: { center: { lat: -34.596, lng: -58.4 } } }));
  const open = async (shots: ReturnType<typeof shot>[]) => {
    const opt = JSON.stringify({
      retro: true,
      id: "live-fixture",
      roundId: "fixture",
      back: "#/rondas",
      live: { course: "Azul", current_hole: 18, date: "2026-11-02" },
      shots,
      holes,
      course: { holes, course: "Azul" },
      bag: [{ code: "7i" }],
    });
    await page.evaluate(`(() => {
      const opt = ${opt};
      window.GolfletTrack.mount(document.querySelector("#host"), Object.assign(opt, {
        api: (url, o) => fetch(url, { method: (o && o.method) || "GET", body: o && o.body ? o.body : undefined }).then(r => r.json()),
        esc: s => String(s == null ? "" : s),
        toast: () => {},
        cid: () => "c"
      }));
    })()`);
  };
  try {
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.setRequestInterception(true);
    page.on("request", req => {
      const host = new URL(req.url()).hostname;
      if (host !== "127.0.0.1" && host !== "localhost") req.abort();
      else req.continue();
    });
    await page.goto(`http://127.0.0.1:${port}/finish.html`, { waitUntil: "domcontentloaded" });
    const missing = [1, 2, 4, 5, 6, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18].map(n => shot(n));
    await open(missing);
    await page.waitForSelector("#play-next");
    assert.equal(await page.$eval("#play-next", el => el.textContent), "Terminar vuelta");
    assert.equal(await page.$eval("#tknext", el => (el as HTMLButtonElement).disabled), true);
    await page.click("#play-next");
    await page.waitForSelector("#play-end-miss");
    assert.equal(await page.$eval("#play-end-miss", el => el.textContent), "Faltan los hoyos 3, 7 y 12");
    await page.click('[data-end-hole="7"]');
    await page.waitForFunction('document.querySelector(".tk-hn b") && document.querySelector(".tk-hn b").textContent === "Hoyo 7"');
    round = { holes: holesOf(18, 1), data: { is_9_holes: false } };
    const matched = Array.from({ length: 18 }, (_, i) => shot(i + 1));
    await open(matched);
    await page.waitForSelector("#play-next");
    await page.click("#play-next");
    await page.waitForFunction('location.hash === "#/ronda/fixture"');
    round = { holes: holesOf(18, 1).map(row => row[0] === 5 ? [5, 4, 6] : row), data: { is_9_holes: false } };
    await page.evaluate('location.hash = ""');
    await open(matched);
    await page.waitForSelector("#play-next");
    await page.click("#play-next");
    await page.waitForSelector("#play-end-diff");
    const diff = await page.$eval('[data-end-hole="5"]', el => el.textContent);
    assert.equal(diff, "Hoyo 5: Golflet 1, tarjeta 6");
    round = { holes: [], data: { is_9_holes: false } };
    await open(matched);
    await page.waitForSelector("#play-next");
    await page.click("#play-next");
    await page.waitForSelector("#play-end-nocard");
    assert.equal(await page.$eval("#play-end-nocard", el => el.textContent), "No hay tarjeta del club para esta vuelta.");
    assert.equal(calls.some(c => c.method !== "GET"), false);
    assert.equal(calls.some(c => c.path.startsWith("/api/rounds/fixture") && c.method !== "GET"), false);
  } finally {
    await browser.close();
    await new Promise<void>(r => server.close(() => r()));
  }
});
