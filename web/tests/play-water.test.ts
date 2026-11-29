/** Rules of Golf 17: one penalty, side drop, back-on-the-line, replay, and lost-ball stroke-and-distance. */
import assert from "node:assert/strict";
import test from "node:test";
import { ringContains, trackCancel, trackDrop, trackLost, trackNew, trackSet, trackUndoSpan, trackWater, trackWaterReplay, waterCrossing, waterDropPoint } from "../lib/play-rules";

const tee = { lat: -34.6, lng: -58.4 };
const hole = { lat: -34.6012, lng: -58.4012 };
const land = { lat: -34.60045, lng: -58.40045 };
const ring = [
  { lat: -34.6007, lng: -58.4007 },
  { lat: -34.6007, lng: -58.4002 },
  { lat: -34.6002, lng: -58.4002 },
  { lat: -34.6002, lng: -58.4007 },
];

function armed() {
  return trackSet(trackSet(trackNew(), tee), hole);
}

test("al agua agrega un solo golpe de penalidad y el deshacer los saca juntos", () => {
  const next = trackWater(armed(), land, "Dr");
  assert.equal(next.phase, "relief");
  assert.equal(next.marks.length, 2);
  assert.equal(next.marks[0].water, true);
  assert.equal(next.marks[0].lost, undefined);
  assert.equal(next.marks[0].penalty, false);
  assert.equal(next.marks[0].club, "Dr");
  assert.equal(next.marks.filter(m => m.penalty).length, 1);
  assert.equal(next.marks[1].water, true);
  assert.equal(trackUndoSpan(next.marks), 2);
  const undone = trackCancel(next);
  assert.equal(undone.marks.length, 0);
  assert.equal(undone.phase, "tracking");
  assert.equal(undone.ball?.lat, tee.lat);
});

test("el drop al costado queda seco y atrás en la línea se aleja del hoyo", () => {
  assert.equal(ringContains(land, ring), true);
  assert.equal(ringContains(tee, ring), false);
  const cross = waterCrossing(tee, land, [ring]);
  assert.equal(ringContains(cross, ring), false);
  const side = waterDropPoint("side", tee, land, hole, [ring]);
  const back = waterDropPoint("back", tee, land, hole, [ring]);
  assert.equal(ringContains(side, ring), false);
  assert.equal(ringContains(back, ring), false);
  assert.ok(side.lat > cross.lat);
  assert.ok(back.lat > land.lat);
  const bare = waterDropPoint("side", tee, land, hole, []);
  assert.ok(bare.lat > land.lat);
  assert.ok(bare.lat < tee.lat);
});

test("repetir desde donde pegué no suma otra penalidad", () => {
  const wet = trackWater(armed(), land, "LW");
  const again = trackWaterReplay(wet);
  assert.equal(again.phase, "tracking");
  assert.equal(again.marks.length, 2);
  assert.equal(again.marks.filter(m => m.penalty).length, 1);
  assert.equal(again.ball?.lat, tee.lat);
  assert.equal(again.ball?.lng, tee.lng);
});

test("el drop confirmado no agrega una segunda penalidad", () => {
  const spot = waterDropPoint("back", tee, land, hole, [ring]);
  const dropped = trackSet(trackDrop(trackWater(armed(), land, "Dr")), spot);
  assert.equal(dropped.phase, "tracking");
  assert.equal(dropped.marks.filter(m => m.penalty).length, 1);
  assert.equal(dropped.marks.at(-1)?.drop, true);
  assert.equal(dropped.ball?.lat, spot.lat);
});

test("perdida sigue siendo golpe y distancia, no agua", () => {
  const lost = trackLost(armed(), land, "Dr");
  assert.equal(lost.phase, "tracking");
  assert.equal(lost.marks[0].lost, true);
  assert.equal(lost.marks[0].water, undefined);
  assert.equal(lost.marks.filter(m => m.penalty).length, 1);
  assert.equal(lost.ball?.lat, tee.lat);
  assert.equal(trackUndoSpan(lost.marks), 2);
});
