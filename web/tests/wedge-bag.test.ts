/** Loft stays the wedge name. Finish and yardage stay with the same club. */
import assert from "node:assert/strict";
import test from "node:test";
import { addClub, editClub, mergeEquipment } from "../lib/bag-core";
import { wedgeTitle } from "../lib/club-face";
import { attachEquipment, gearPhoto } from "../lib/club-gear";

test("el loft grande y el color del wedge se guardan sin cambiar el palo ni las yardas", () => {
  const created = addClub([], { code: "GW", brand: "Titleist", model: "Vokey SM10", loft: 50, finish: "cromado" });
  assert.equal(created.code, "GW");
  assert.equal(created.label, "Gap wedge");
  assert.equal(created.loft, 50);
  assert.equal(created.finish, "cromado");
  const edited = editClub(created, { loft: 52, finish: "negro" });
  assert.equal(edited.code, "GW");
  assert.equal(edited.label, "Gap wedge");
  assert.equal(edited.loft, 52);
  assert.equal(edited.finish, "negro");
  assert.equal(edited.brand, "Titleist");
  const face = wedgeTitle(edited);
  assert.equal(face.title, "52°");
  assert.equal(face.loftNote, "Gap");
  assert.equal(face.usesLoft, true);
  const kept = mergeEquipment([{ code: "GW", label: "Gap wedge", enabled: true }], [edited]);
  assert.equal(kept[0].code, "GW");
  assert.equal(kept[0].loft, 52);
  assert.equal(kept[0].finish, "negro");
  const rows = attachEquipment([{ club: "Gap wedge", carry: 125, total: 130 }], [edited]);
  assert.equal(rows[0].carry, 125);
  assert.equal(rows[0].total, 130);
  assert.equal(rows[0].loft, 52);
  assert.equal(rows[0].finish, "negro");
  assert.equal(gearPhoto("Titleist", "Vokey SM10", "wedge", rows[0].finish)?.src, "/clubs/models/titleist-vokey-sm10-negro.jpg");
});

test("sin loft el wedge conserva el nombre", () => {
  const face = wedgeTitle({ code: "SW", label: "Sand wedge" });
  assert.equal(face.usesLoft, false);
  assert.equal(face.title, "Sand wedge");
  assert.equal(face.loftNote, "");
});
