/** Fixture-only checks for the v167 track bugs. No production round is touched. */
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const CHROME = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome"].find(p => existsSync(p));
const ROOT = new URL("../public/", import.meta.url);
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const ART = "/opt/cursor/artifacts";

test("el track no corre la mira cuando la pelota está en el hoyo", () => {
  const src = readFileSync(new URL("../public/track.js", import.meta.url), "utf8");
  assert.equal(src.includes("zoomed.cx -="), false);
  assert.equal(src.includes("44 / (n * 256)"), false);
  assert.match(src, /closePutt\(\)/);
  assert.match(src, /onLastHole\(\)/);
  assert.match(src, /windClock/);
});

test("putt corto, hoyo 18 y viento sin el id del proveedor", { timeout: 180_000, skip: CHROME ? false : "chrome is not installed" }, async () => {
  const posts: Record<string, unknown>[] = [];
  const CUP = { lat: -34.55, lng: -58.48 };
  const deg = (m: number) => m / (6371008.8 * Math.PI / 180);
  const BALL = { lat: CUP.lat - deg(0.08), lng: CUP.lng };
  const TEE = { lat: CUP.lat - deg(140), lng: CUP.lng };
  const ring = [
    { lat: CUP.lat + 0.00025, lng: CUP.lng - 0.00025 },
    { lat: CUP.lat + 0.00025, lng: CUP.lng + 0.00025 },
    { lat: CUP.lat - 0.00025, lng: CUP.lng + 0.00025 },
    { lat: CUP.lat - 0.00025, lng: CUP.lng - 0.00025 },
  ];
  const hole = (n: number) => ({
    hole: n, number: n, par: 4, yards: 410,
    tee: { lat: TEE.lat + n * 1e-6, lng: TEE.lng },
    green: { center: { lat: CUP.lat + n * 1e-6, lng: CUP.lng } },
  });
  const holes = Array.from({ length: 18 }, (_, i) => hole(i + 1));
  holes[17] = { hole: 18, number: 18, par: 4, yards: 410, tee: TEE, green: { center: CUP } };
  const approach = {
    id: "approach", hole: 18, club: "7i", result: null, penalty_strokes: 0, lie: null,
    lat: TEE.lat, lng: TEE.lng, end_lat: BALL.lat, end_lng: BALL.lng, distance_m: 140,
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const json = (body: unknown) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname === "/fixture.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><link rel="stylesheet" href="/style.css"><div id="host"></div><script src="/play-rules.js"></script><script src="/track.js"></script>`);
      return;
    }
    if (url.pathname.startsWith("/api/course-maps/")) return json({ holes: [{ hole: 18, green: { polygon: ring, source: "openstreetmap", confidence: "openstreetmap" } }] });
    if (url.pathname === "/api/rounds/r-azul/weather") {
      return json({
        source: "open-meteo-archive",
        weather: {
          wind_kmh: 12, gust_kmh: 36, temp_c: 24, condition: "despejado",
          kind: "open-meteo-archive", hhmm: "open-meteo-forecast", source: "open-meteo-forecast",
          wind_from_deg: 270,
        },
      });
    }
    if (url.pathname === "/api/weather/now") return json({ kmh: 12, from_deg: 270, gust_kmh: 36, temp_c: 24, hhmm: "open-meteo-archive", source: "open-meteo-forecast", stale: false });
    if (url.pathname === "/api/rounds/r-azul") return json({ round: { is_9_holes: true, holes: holes.slice(0, 9).map(h => ({ hole: h.hole, strokes: 4 })) } });
    if (url.pathname.startsWith("/api/")) return json({});
    const file = url.pathname === "/" ? "/index.html" : url.pathname;
    try {
      const buf = await readFile(new URL(file.slice(1), ROOT));
      res.writeHead(200, { "content-type": `${MIME[extname(file)] || "application/octet-stream"}; charset=utf-8` });
      res.end(buf);
    } catch { res.writeHead(404); res.end("missing"); }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  const page = await browser.newPage();
  mkdirSync(ART, { recursive: true });
  const hav = `(a, b) => { const R = 6371000, t = (x) => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLo = t(b.lng - a.lng); const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }`;
  const mount = async (opt: unknown) => {
    const raw = JSON.stringify(opt);
    await page.evaluate(`(() => {
      const opt = ${raw};
      const posts = [];
      window.__posts = posts;
      window.GolfletTrack.mount(document.querySelector("#host"), Object.assign(opt, {
        api: (url, o) => fetch(url, { method: (o && o.method) || "GET" }).then(r => r.json()),
        esc: s => String(s == null ? "" : s),
        toast: () => {},
        cid: () => "c",
        onSave: (shot) => {
          posts.push(shot);
          const prev = opt.shots || [];
          const row = { id: "new-" + posts.length, hole: shot.hole, club: shot.club, result: shot.result, lie: shot.lie, lat: shot.from && shot.from.lat, lng: shot.from && shot.from.lng, end_lat: shot.land && shot.land.lat, end_lng: shot.land && shot.land.lng, distance_m: shot.distance_m, penalty_strokes: shot.penalty ? 1 : 0 };
          const next = prev.concat([row]);
          opt.shots = next;
          return next;
        }
      }));
    })()`);
  };
  try {
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.setRequestInterception(true);
    page.on("request", req => {
      const host = new URL(req.url()).hostname;
      if (host === "127.0.0.1" || host === "localhost" || host === "server.arcgisonline.com") req.continue();
      else req.abort();
    });
    await page.goto(`http://127.0.0.1:${port}/fixture.html`, { waitUntil: "domcontentloaded" });
    await mount({
      retro: true, id: "live-putt", roundId: "",
      live: { course: "Azul", club_code: "118", current_hole: 18, date: "2020-06-01" },
      shots: [approach],
      holes, course: { club_code: "118", course: "Azul", holes },
      bag: [{ id: "Pt", code: "Pt", label: "Putter" }, { id: "7i", code: "7i", label: "Hierro 7" }],
    });
    await page.waitForFunction(() => (document.querySelector("#tkro")?.textContent || "").includes("En el hoyo") && document.querySelector("#tkmap")?.getAttribute("data-putting") === "1", { timeout: 15000 });
    const aimed = await page.evaluate(`(() => {
      const hav = ${hav};
      const map = document.querySelector("#tkmap");
      const cursor = { lat: Number(map.getAttribute("data-cursor-lat")), lng: Number(map.getAttribute("data-cursor-lng")) };
      const flag = { lat: Number(map.getAttribute("data-flag-lat")), lng: Number(map.getAttribute("data-flag-lng")) };
      return { text: document.querySelector("#tkro").textContent, meters: hav(cursor, flag), html: document.querySelector("#play-wx") ? document.querySelector("#play-wx").outerHTML : "", embocar: !!document.querySelector("#play-hole-out") };
    })()`) as { text: string; meters: number; html: string; embocar: boolean };
    assert.match(aimed.text, /En el hoyo/);
    assert.equal(/23 ft|ft al hoyo/.test(aimed.text), false);
    assert.ok(aimed.meters < 1.5, `la mira quedó a ${aimed.meters.toFixed(1)} m del hoyo`);
    assert.equal(aimed.embocar, true);
    await page.screenshot({ path: join(ART, "web-375-putt-en-el-hoyo.png") });
    await page.waitForFunction(() => {
      const b = document.querySelector("#play-hit") as HTMLButtonElement | null;
      const map = document.querySelector("#tkmap");
      return !!b && !b.disabled && map?.getAttribute("data-map") === "ready" && map?.getAttribute("data-moving") === "0";
    }, { timeout: 40000 });
    await page.$eval("#play-hit", el => (el as HTMLButtonElement).click());
    await page.waitForFunction("window.__posts && window.__posts.length === 1");
    const entered = await page.evaluate("window.__posts[0]") as { result: string; land: { lat: number; lng: number } };
    assert.equal(entered.result, "holed");
    const landed = await page.evaluate(`(() => { const hav = ${hav}; const land = window.__posts[0].land; return hav(land, { lat: ${CUP.lat}, lng: ${CUP.lng} }); })()`) as number;
    assert.ok(landed < 0.2, `ENTER dejó la pelota a ${landed.toFixed(2)} m del hoyo`);
    assert.equal(await page.evaluate("window.__posts.length"), 1);

    await mount({
      retro: true, id: "live-embocar", roundId: "",
      live: { course: "Azul", club_code: "118", current_hole: 18, date: "2020-06-01" },
      shots: [approach],
      holes, course: { club_code: "118", course: "Azul", holes },
      bag: [{ id: "Pt", code: "Pt", label: "Putter" }],
    });
    await page.evaluate(`(() => {
      const tap = () => {
        const b = document.querySelector('#play-hole-out');
        const map = document.querySelector('#tkmap');
        if (!b || b.disabled || !map || map.getAttribute('data-map') !== 'ready' || map.getAttribute('data-moving') !== '0') return;
        b.click();
        window.__emb = { posts: (window.__posts || []).map(p => p.result), putt: window.__putt || null };
      };
      tap();
      if (!window.__emb) new MutationObserver(tap).observe(document.querySelector('#host'), { childList: true, subtree: true, attributes: true });
    })()`);
    await page.waitForFunction("window.__emb && window.__emb.posts && window.__emb.posts[0] === 'holed'", { timeout: 20000 });
    assert.equal(await page.evaluate("window.__posts.length"), 1);

    const holed = { ...approach, id: "in", result: "holed", end_lat: CUP.lat, end_lng: CUP.lng };
    await mount({
      retro: true, id: "live-18", roundId: "r-azul", nine: true,
      live: { course: "Azul", club_code: "118", current_hole: 18, date: "2020-06-01" },
      shots: [holed],
      holes, course: { club_code: "118", course: "Azul", holes },
      bag: [{ id: "Pt", code: "Pt", label: "Putter" }],
    });
    await page.waitForSelector("#play-next");
    const lastLabel = await page.evaluate("(() => new Promise(resolve => setTimeout(() => resolve((document.querySelector('#play-next') || {}).textContent || ''), 500)))()") as string;
    assert.equal(lastLabel.trim(), "Terminar vuelta");
    assert.equal(await page.$eval(".tk-hn b", el => (el.textContent || "").trim()), "Hoyo 18");
    await page.screenshot({ path: join(ART, "web-375-azul-18-terminar.png") });
    await page.waitForFunction(() => (document.querySelector("#play-wx")?.textContent || "").includes("12 km/h"), { timeout: 15000 });
    const badge = await page.$eval("#play-wx", el => el.outerHTML);
    assert.equal(/open-meteo-archive|open-meteo-forecast/i.test(badge), false);
    assert.match(badge, /12 km\/h/);
    assert.match(badge, /ráfagas 36 km\/h/);
    assert.match(badge, /24°C/);
    await page.screenshot({ path: join(ART, "web-375-viento-sin-fuente.png") });
    await page.$eval("#play-next", el => (el as HTMLButtonElement).click());
    await page.waitForFunction(() => /Faltan los hoyos|tarjeta|Terminar igual/.test(document.body.textContent || ""));
    const mid = { ...holed, hole: 9 };
    await mount({
      retro: true, id: "live-9", roundId: "",
      live: { course: "Azul", club_code: "118", current_hole: 9, date: "2020-06-01" },
      shots: [mid], holes, course: { club_code: "118", course: "Azul", holes },
      bag: [{ id: "Pt", code: "Pt", label: "Putter" }],
    });
    await page.waitForSelector("#play-next");
    assert.equal(await page.$eval("#play-next", el => (el.textContent || "").trim()), "Siguiente hoyo");
  } finally {
    await browser.close();
    await new Promise<void>(r => server.close(() => r()));
  }
});
