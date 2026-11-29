/** 375px: today's track shows the wind chip, and a miss shows a dash with retry. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import test from "node:test";
import { holeSpan, windArrow, windFace } from "../lib/play-rules";

const CHROME = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome"].find(p => existsSync(p));
const ROOT = new URL("../public/", import.meta.url);
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const YD = 0.9144;
const hav = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371000, t = (x: number) => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLo = t(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const GREEN = { lat: -34.48306, lng: -58.52882 };
const TEE = { lat: GREEN.lat - (414 * YD) / ((6371000 * Math.PI) / 180), lng: GREEN.lng };
const GREEN_EAST = { lat: -34.4812, lng: -58.522 };
const TEE_EAST = { lat: GREEN_EAST.lat, lng: GREEN_EAST.lng - (520 * YD) / (6371000 * Math.cos(GREEN_EAST.lat * Math.PI / 180) * Math.PI / 180) };
const hole = { hole: 3, par: 4, hcp: 16, yards: { NEGRO: 414, AZUL: 409, BLANCO: 399, AMARILLO: 389 }, tee: TEE, green: { center: GREEN }, line: [TEE, GREEN], tees: [{ center: TEE }] };
const holeEast = { hole: 4, par: 5, hcp: 4, yards: { NEGRO: 520 }, tee: TEE_EAST, green: { center: GREEN_EAST }, line: [TEE_EAST, GREEN_EAST], tees: [{ center: TEE_EAST }] };
const course = { club_code: "118", course: "Azul", course_id: "118-azul", holes: [hole, holeEast] };

test("el track de hoy muestra el viento y, si no hay datos, un guion", { timeout: 90_000, skip: CHROME ? false : "chrome is not installed" }, async () => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (!(req.headers.host || "").startsWith("127.0.0.1")) { res.writeHead(500); res.end("refused"); return; }
    const json = (body: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname.startsWith("/api/")) {
      for await (const chunk of req) void chunk;
      if (url.pathname === "/api/data") return json({ user: { name: "TEST-ONLY", pending_first_sync: false }, player: { name: "TEST-ONLY" }, hi_history: [], clubs: [], courses: [], rounds: [] });
      if (url.pathname === "/api/gps/courses/118-azul") return json({ course });
      if (url.pathname === "/api/course-maps/118/Azul") return json(course);
      if (url.pathname === "/api/reconstructions" && req.method === "GET") return json({ rounds: [], reconstructions: [
        { id: "live-hoy", date: today, current_hole: 3, club_code: "118", vm_course: "Azul", course: "Azul", round_id: "r-hoy" },
        { id: "live-vacio", date: today, current_hole: 3, club_code: "118", vm_course: "Azul", course: "Azul", round_id: null },
        { id: "live-archivo", date: "2020-06-01", current_hole: 3, club_code: "118", vm_course: "Azul", course: "Azul", round_id: "r-archivo" },
        { id: "live-rumbo", date: "2020-06-01", current_hole: 3, club_code: "118", vm_course: "Azul", course: "Azul", round_id: "r-rumbo" },
      ] });
      if (url.pathname === "/api/rounds/r-archivo/weather") return json({ source: "open-meteo-archive", weather: { wind_kmh: 12, gust_kmh: 36, temp_c: 24, condition: "despejado", kind: "observed" } });
      if (url.pathname === "/api/rounds/r-rumbo/weather") return json({ source: "open-meteo-archive", weather: { wind_kmh: 12, gust_kmh: 36, temp_c: 24, condition: "despejado", kind: "observed", wind_from_deg: 180 } });
      if (url.pathname.endsWith("/shots")) return json({ shots: [] });
      if (url.pathname === "/api/weather/now") {
        if (url.searchParams.get("retry") === "1") return json({ kmh: 12.3, from_deg: 241, gust_kmh: 31.3, temp_c: 25.6, precip_mm: 0, source: "Open-Meteo", at: `${today}T18:15`, hhmm: "18:15", stale: false });
        return json({ error: "Open-Meteo y MET Norway no devolvieron viento." }, 502);
      }
      return json({});
    }
    const file = url.pathname === "/" ? "/index.html" : url.pathname;
    try { const buf = await readFile(new URL(file.slice(1), ROOT)); res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(buf); }
    catch { res.writeHead(404); res.end("missing"); }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  const art = "/opt/cursor/artifacts";
  mkdirSync(art, { recursive: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 375, height: 812, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-vacio?hole=3`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => (document.querySelector("#play-wx")?.textContent || "").trim() === "–", { timeout: 20000 });
    await page.click("#play-wx");
    await page.waitForSelector("#play-wx-retry");
    const why = await page.$eval("#play-wx-why", el => el.textContent || "");
    assert.match(why, /Open-Meteo y MET Norway/);
    assert.match(why, /Reintentar/);
    assert.equal((await page.$eval(".tk-hn", el => el.textContent || "")).includes("414"), true);
    await page.screenshot({ path: join(art, "web-375-clima-sin-datos.png") });
    await page.click("#play-wx-retry");
    await page.waitForFunction(() => {
      const text = document.querySelector("#play-wx")?.textContent || "";
      return text.includes("12 km/h") && text.includes("26°C") && text.includes("18:15") && !/open-meteo/i.test(text);
    }, { timeout: 15000 });
    const arrow = await page.$eval(".tk-wxarr", el => {
      const box = el.getBoundingClientRect();
      return { style: el.getAttribute("style") || "", h: box.height, w: box.width };
    });
    assert.match(arrow.style, /rotate\(/);
    assert.ok(arrow.h >= 30 && arrow.w >= 24, JSON.stringify(arrow));
    const copy = await page.$eval(".tk-wxcopy .num", el => ({ text: (el.textContent || "").trim(), h: el.getBoundingClientRect().height }));
    assert.match(copy.text, /12 km\/h · ráfagas 31 km\/h · 26°C/);
    assert.ok(copy.h < 22, JSON.stringify(copy));
    const north = holeSpan(TEE, GREEN);
    assert.ok(north && Math.abs(north.bearing) < 1, JSON.stringify(north));
    const northFace = windFace(241, north!.bearing);
    const northTurn = Math.round(windArrow(241, north!.bearing) || 0);
    const widget = await page.$eval("#play-wx", el => {
      const face = el.querySelector(".tk-wxface");
      return {
        mode: el.getAttribute("data-wind"),
        turn: el.getAttribute("data-turn"),
        face: (face?.textContent || "").trim(),
        faceH: face ? face.getBoundingClientRect().height : 0,
        note: (el.querySelector(".tk-wxnote")?.textContent || "").trim(),
      };
    });
    assert.equal(widget.mode, "hoyo");
    assert.equal(widget.face, "A favor y de izq.");
    assert.equal(widget.face, northFace);
    assert.equal(widget.turn, String(northTurn));
    assert.equal(widget.note, "");
    assert.ok(widget.faceH < 22, JSON.stringify(widget));
    const placed = await page.evaluate(() => {
      const map = document.querySelector("#tkmap");
      const text = (document.querySelector("#tkro")?.textContent || "").replace(/\s+/g, " ");
      const card = document.querySelector("#tkro")?.getBoundingClientRect();
      const pin = document.querySelector(".tk-flagpin")?.getBoundingClientRect();
      const ret = document.querySelector("#play-reticle")?.getBoundingClientRect();
      const face = document.querySelector("#play-club-tile img") as HTMLImageElement | null;
      return {
        cursor: { lat: Number(map?.getAttribute("data-cursor-lat")), lng: Number(map?.getAttribute("data-cursor-lng")) },
        ball: { lat: Number(map?.getAttribute("data-ball-lat")), lng: Number(map?.getAttribute("data-ball-lng")) },
        flag: { lat: Number(map?.getAttribute("data-flag-lat")), lng: Number(map?.getAttribute("data-flag-lng")) },
        text,
        card: card ? { left: card.left, right: card.right, top: card.top, bottom: card.bottom } : null,
        pin: pin ? { left: pin.left, right: pin.right, top: pin.top, bottom: pin.bottom } : null,
        ret: ret ? { x: ret.left, y: ret.top } : null,
        face: face ? face.naturalWidth : 0,
      };
    });
    const shownLeft = Number((placed.text.match(/(\d+)\s*yd al hoyo/) || [])[1]);
    const shownShot = Number((placed.text.match(/(\d+)\s*yd/) || [])[1]);
    const remainYd = Math.round(hav(placed.cursor, placed.flag) / YD);
    const shotYd = Math.round(hav(placed.ball, placed.cursor) / YD);
    assert.ok(Math.abs(shownLeft - remainYd) <= 1, JSON.stringify({ placed, remainYd }));
    assert.ok(Math.abs(shownShot - shotYd) <= 1, JSON.stringify({ placed, shotYd }));
    assert.ok(Math.abs(shownShot + shownLeft - 414) <= 8, JSON.stringify({ shownShot, shownLeft }));
    const midY = placed.ret && placed.pin ? (placed.ret.y + (placed.pin.top + placed.pin.bottom) / 2) / 2 : 0;
    const covers = !!placed.card && !!placed.ret && placed.card.left <= placed.ret.x && placed.card.right >= placed.ret.x && placed.card.top <= midY && placed.card.bottom >= midY;
    assert.equal(covers, false, JSON.stringify(placed));
    assert.ok(placed.face > 0, JSON.stringify(placed.face));
    await page.screenshot({ path: join(art, "web-375-clima-viento.png") });
    await page.click("#tknext");
    await page.waitForFunction(() => (document.querySelector(".tk-hn")?.textContent || "").includes("Hoyo 4"), { timeout: 15000 });
    const east = holeSpan(TEE_EAST, GREEN_EAST);
    assert.ok(east && Math.abs(east.bearing - 90) < 1, JSON.stringify(east));
    const eastFace = windFace(241, east!.bearing);
    const eastTurn = Math.round(windArrow(241, east!.bearing) || 0);
    await page.waitForFunction((face) => (document.querySelector(".tk-wxface")?.textContent || "").trim() === face, { timeout: 15000 }, eastFace);
    const turned = await page.$eval("#play-wx", el => ({
      mode: el.getAttribute("data-wind"),
      turn: el.getAttribute("data-turn"),
      face: (el.querySelector(".tk-wxface")?.textContent || "").trim(),
      bits: (el.querySelector(".num")?.textContent || "").trim(),
      src: (el.querySelector("small:not(.tk-wxnote)")?.textContent || "").trim(),
      note: (el.querySelector(".tk-wxnote")?.textContent || "").trim(),
      hole: (document.querySelector(".tk-hn")?.textContent || "").replace(/\s+/g, " ").trim(),
    }));
    assert.equal(turned.mode, "hoyo");
    assert.equal(turned.face, "A favor y de der.");
    assert.equal(turned.face, eastFace);
    assert.equal(turned.turn, String(eastTurn));
    assert.notEqual(turned.turn, String(northTurn));
    assert.match(turned.bits, /12 km\/h · ráfagas 31 km\/h · 26°C/);
    assert.equal(turned.src, "18:15");
    assert.equal(/open-meteo/i.test(`${turned.face} ${turned.bits} ${turned.src}`), false);
    assert.match(turned.hole, /Par 5/);
    assert.equal(turned.note, "");
    await page.waitForFunction(() => document.querySelectorAll("#tkmap img").length > 2, { timeout: 8000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 400));
    await page.screenshot({ path: join(art, "web-375-viento-rumbo.png") });
    const arrowOnMap = await page.$(".tk-windmark");
    if (arrowOnMap) {
      const apart = await page.evaluate(() => {
        const a = document.querySelector(".tk-windmark")!.getBoundingClientRect();
        const f = document.querySelector(".tk-flagpin")?.getBoundingClientRect();
        if (!f) return true;
        return a.right < f.left || a.left > f.right || a.bottom < f.top || a.top > f.bottom;
      });
      assert.equal(apart, true);
    }

    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-archivo?hole=3`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => {
      const text = document.querySelector("#play-wx")?.textContent || "";
      return text.includes("12 km/h") && text.includes("ráfagas 36") && text.includes("24°C");
    }, { timeout: 15000 });
    const blank = await page.$eval("#play-wx", el => ({
      mode: el.getAttribute("data-wind"),
      text: (el.textContent || "").replace(/\s+/g, " "),
      dash: (el.querySelector(".tk-wxdash")?.textContent || "").trim(),
    }));
    assert.equal(blank.mode, "sin");
    assert.equal(blank.dash, "–");
    assert.equal(/open-meteo/i.test(blank.text), false);
    await page.click("#play-wx");
    await page.waitForSelector("#play-wx-why");
    assert.match(await page.$eval("#play-wx-why", el => el.textContent || ""), /no dijo de dónde sopla/);
    await page.screenshot({ path: join(art, "web-375-viento-sin-direccion.png") });

    await page.goto(`http://127.0.0.1:${port}/#/reconstruir/live-rumbo?hole=3`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => (document.querySelector(".tk-wxface")?.textContent || "").trim() === "A favor", { timeout: 15000 });
    const badge = await page.$eval("#play-wx", el => {
      const arrow = el.querySelector(".tk-wxarr");
      const box = el.getBoundingClientRect();
      const face = el.querySelector(".tk-wxface");
      return {
        face: (face?.textContent || "").trim(),
        turn: el.getAttribute("data-turn"),
        mode: el.getAttribute("data-wind"),
        rotate: arrow?.getAttribute("style") || "",
        text: (el.textContent || "").replace(/\s+/g, " "),
        w: box.width,
        h: box.height,
        bg: getComputedStyle(el).backgroundColor,
        style: getComputedStyle(el).fontStyle,
      };
    });
    assert.equal(badge.face, "A favor");
    assert.equal(badge.mode, "hoyo");
    const turnN = Number(badge.turn);
    assert.ok(turnN <= 2 || turnN >= 358, badge.turn);
    assert.match(badge.rotate, /rotate\(\d+deg\)/);
    assert.match(badge.text, /12 km\/h · ráfagas 36 km\/h · 24°C/);
    assert.equal(/open-meteo/i.test(badge.text), false);
    assert.equal(badge.style, "normal");
    assert.equal(badge.bg, "rgb(11, 37, 69)");
    assert.ok(badge.h >= 44 && badge.w >= 120, JSON.stringify(badge));
    await page.screenshot({ path: join(art, "web-375-viento-badge.png") });
  } finally {
    await browser.close();
    server.close();
  }
});
