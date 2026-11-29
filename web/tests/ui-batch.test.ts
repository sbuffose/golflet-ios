import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const placesOf = (rows: { v: number }[]) => {
  const out: number[] = [];
  rows.forEach((x, i) => out.push(i && x.v === rows[i - 1].v ? out[i - 1] : i + 1));
  return out;
};

test("tied scores share the same place", () => {
  assert.deepEqual(placesOf([{ v: 4 }, { v: 4 }, { v: 2 }]), [1, 1, 3]);
  assert.deepEqual(placesOf([{ v: 9 }, { v: 7 }, { v: 7 }]), [1, 2, 2]);
});

test("the closed hole can be edited and the satellite note is gone", () => {
  const track = readFileSync(new URL("../public/track.js", import.meta.url), "utf8");
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(track, /Editar hoyo/);
  assert.match(track, /Terminar vuelta/);
  assert.match(track, /Falta el hoyo|finishReview/);
  assert.match(track, /No hay tarjeta del club para esta vuelta/);
  assert.match(track, /La tarjeta queda igual/);
  assert.match(track, /id="play-shot-editor"/);
  assert.match(track, /class="tk-puttacts"/);
  assert.match(track, /id="play-hole-out"/);
  assert.match(track, /aria-label="ENTER">ENTER/);
  assert.match(track, /aria-label="Embocar">Embocar/);
  assert.doesNotMatch(track, /Embocar \(\+1\)/);
  assert.doesNotMatch(track, /data-act="hole"/);
  assert.doesNotMatch(track, /Satélite real/);
  assert.match(sw, /golflet-v167/);
  assert.match(sw, /\/clubs\/models\/titleist-gt2-driver\.jpg/);
  assert.match(sw, /\/clubs\/silhouettes\/putter\.svg/);
  const groups = readFileSync(new URL("../public/groups.js", import.meta.url), "utf8");
  assert.match(groups, /x\.v === rows\[i - 1\]\.v/);
  assert.match(groups, /Pocas tarjetas/);
  const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /#B4553F|#75AADB|#2E7D4F/i);
  assert.match(css, /\.ob-plan li\{[^}]*flex:0 0 auto/);
  assert.doesNotMatch(css, /\.ob-plan li\{[^}]*min-height/);
  const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.match(app, /GolfWRX WITB/);
  assert.match(app, /id="eq-spec"/);
  assert.match(app, /id="eq-shots"/);
});
