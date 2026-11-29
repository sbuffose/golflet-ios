/* Cargar una vuelta ya jugada. El mapa se mueve bajo la mira, igual que en el juego.
   El punto que se deja es manual. La distancia entre dos puntos es estimada. No hay GPS ni tarjeta del club. */
(function () {
  let api = () => Promise.reject(new Error("api is not defined"));
  let esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const CLUBS = ["Dr", "3W", "5W", "Hy", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW", "Pt"];

  function roundQuery() {
    const hash = location.hash || "";
    const q = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
    const params = new URLSearchParams(q);
    const hole = Number(params.get("hole"));
    return { roundId: params.get("ronda") || "", hole: hole >= 1 && hole <= 18 ? String(hole) : "", matchId: params.get("partido") || "" };
  }

  function matchCourse(official, courses) {
    const rules = window.GolfletRules;
    if (!rules || typeof rules.matchRoundCourse !== "function") return null;
    return rules.matchRoundCourse(official, courses);
  }

  function open(root) {
    if (!root) return;
    const id = root.dataset.id || "";
    const query = roundQuery();
    if (!id && query.matchId) {
      mountMatch(root, query.matchId, query.hole);
      return;
    }
    if (!id && query.roundId) {
      mountRound(root, query.roundId, query.hole);
      return;
    }
    if (id) mountEditor(root, id, query.hole, query.roundId ? { roundId: query.roundId, back: `#/ronda/${query.roundId}` } : null);
    else { root.innerHTML = picker(); mountPicker(root); }
  }

  async function mountRound(root, roundId, hole) {
    root.innerHTML = `<div class="card"><p class="s">Leyendo esta vuelta…</p></div>`;
    let setup;
    try { setup = await api("/api/reconstructions"); }
    catch (e) {
      root.innerHTML = `<div class="card"><p class="s">${esc(e?.message || "No pudimos abrir esta vuelta.")}</p></div>`;
      return;
    }
    if (!root.isConnected) return;
    const found = (setup.reconstructions || []).find(r => r.round_id === roundId);
    if (found) {
      const saved = Number(found.current_hole);
      const picked = hole || (saved >= 1 && saved <= 18 ? String(saved) : "1");
      const next = `#/reconstruir/${found.id}?hole=${encodeURIComponent(picked)}&ronda=${encodeURIComponent(roundId)}`;
      if ((location.hash || "") !== next) location.hash = next;
      else mountEditor(root, found.id, hole, { roundId, back: `#/ronda/${roundId}` });
      return;
    }
    const official = (setup.rounds || []).find(r => r.id === roundId);
    if (!official) {
      root.innerHTML = picker();
      mountPicker(root, { roundId });
      return;
    }
    let courses = [];
    try {
      const pack = await api("/api/gps/courses");
      courses = pack.courses || [];
    } catch (_) { courses = []; }
    if (!root.isConnected) return;
    const course = matchCourse(official, courses);
    if (!course?.course_id) {
      root.innerHTML = picker();
      await mountPicker(root, { roundId, date: official.date });
      const err = root.querySelector("#rc-err");
      if (err && !err.textContent) err.textContent = "Esta es la tarjeta de la vuelta. Elegí la cancha para ver el mapa. Abrir esta pantalla no guarda golpes.";
      return;
    }
    await mountEditor(root, "", hole, {
      roundId, date: official.date, courseId: course.course_id,
      courseName: official.course || official.course_label || course.label || "",
      scoreHoles: official.holes || [],
      back: `#/ronda/${roundId}`,
    });
  }

  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const TEES = ["Azul", "Blanco", "Amarillo", "Colorado", "Negro"];
  function dayLabel(iso) {
    const [y, m, d] = String(iso || "").split("-");
    if (!y || !m || !d) return iso || "";
    return `${+d} ${MES[+m - 1] || m} ${y}`;
  }
  function roundLine(r) {
    const bits = [r.course || "Cancha"];
    if (r.tee) bits.push("Tee " + r.tee);
    if (r.gross != null && r.gross !== "") bits.push(String(r.gross));
    return bits.join(" · ");
  }

  function picker() {
    return `<div class="rc-pick" id="rc-pick">
      <div id="rc-last"></div>
      <div id="rc-rest"></div>
      <details class="rc-manual" id="rc-manual">
        <summary id="rc-manual-open">Sin tarjeta del club</summary>
        <div class="card">
          <p class="s">Elegí cancha, tee y fecha. Queda marcada como no oficial y no entra en los números del grupo, ni en pares, birdies, rachas ni en Con quién jugás.</p>
          <label class="s">Fecha<input id="rc-date" type="date" required></label>
          <label class="s">Cancha<select id="rc-course"><option value="">Cargando canchas…</option></select></label>
          <label class="s">Tee<select id="rc-tee">${TEES.map(t => `<option${t === "Blanco" ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
          <p id="rc-err" class="s"></p>
          <button class="btn" type="button" id="rc-start">Registrar golpes</button>
        </div>
      </details>
    </div>`;
  }

  function looseRow(r) {
    return `<a class="rc-row rc-off" href="#/reconstruir/${esc(r.id)}"><b>${esc(dayLabel(r.date))}</b><span>${esc(roundLine(r))}</span><em>No oficial${r.tracked ? " · Golpes cargados" : ""}</em></a>`;
  }

  function choiceRow(r, featured) {
    const href = `#/reconstruir?ronda=${encodeURIComponent(r.id)}&hole=1`;
    const state = r.tracked ? "Golpes cargados" : "Sin golpes";
    return `<a class="${featured ? "rc-feat" : "rc-row"}" href="${href}" data-round="${esc(r.id)}">
      ${featured ? `<span class="rc-kicker">Última ronda</span>` : ""}
      <b>${esc(dayLabel(r.date))}</b>
      <span>${esc(roundLine(r))}</span>
      <em>${state}</em>
    </a>`;
  }

  async function mountPicker(root, prefill) {
    const date = root.querySelector("#rc-date");
    const art = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    date.value = prefill?.date || art;
    date.max = art;
    const err = root.querySelector("#rc-err");
    root.querySelector("#rc-start").onclick = async () => {
      err.textContent = "";
      const course = root.querySelector("#rc-course").value;
      if (!course) { err.textContent = "Elegí la cancha."; return; }
      try {
        const body = { date: date.value, course_id: course, tee: root.querySelector("#rc-tee").value };
        if (prefill?.roundId) body.round_id = prefill.roundId;
        const res = await api("/api/reconstructions", { method: "POST", body: JSON.stringify(body) });
        location.hash = `#/reconstruir/${res.live_round.id}`;
      } catch (e) { err.textContent = e?.message || "No pudimos abrir la vuelta."; }
    };
    try {
      const pack = await api("/api/gps/courses");
      const courses = pack.courses || [];
      const sel = root.querySelector("#rc-course");
      sel.innerHTML = courses.length
        ? courses.map(c => `<option value="${esc(c.course_id)}">${esc(c.club_name || c.club || "")} · ${esc(c.label || c.course || c.vm_course || "Cancha")}</option>`).join("")
        : `<option value="">No hay canchas cargadas en tu cuenta</option>`;
    } catch (e) {
      err.textContent = e?.message || "No pudimos leer las canchas.";
    }
    try {
      const mine = await api("/api/reconstructions");
      const rounds = mine.rounds || [];
      const last = root.querySelector("#rc-last");
      const rest = root.querySelector("#rc-rest");
      const loose = (mine.reconstructions || []).filter(r => r.official === false || (!r.round_id && r.official !== true));
      if (rounds.length) last.innerHTML = choiceRow(rounds[0], true);
      else last.innerHTML = `<p class="s">Todavía no hay una tarjeta del club. Podés cargar los golpes igual, como vuelta no oficial.</p>`;
      const rows = [
        ...rounds.slice(rounds.length ? 1 : 0).map(r => ({ date: r.date || "", id: r.id || "", html: choiceRow(r, false) })),
        ...loose.map(r => ({ date: r.date || "", id: r.id || "", html: looseRow(r) })),
      ].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
      rest.innerHTML = rows.length ? `<div class="stitle">Otras tarjetas</div>${rows.map(r => r.html).join("")}` : "";
    } catch (e) {
      if (!err.textContent) err.textContent = e?.message || "No pudimos leer tus vueltas.";
    }
    const manual = root.querySelector("#rc-manual");
    if (manual && prefill?.roundId) manual.open = true;
  }

  let VISIT = 0;

  function scorePar(rows, n) {
    const row = (rows || []).find(h => Array.isArray(h) ? Number(h[0]) === n : Number(h.hole || h.number) === n);
    if (!row) return null;
    return Array.isArray(row) ? row[1] : (row.par || null);
  }

  function fold(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function sameRound(row, date, label, courseId) {
    if (!row || String(row.date || "").slice(0, 10) !== date) return false;
    const tail = fold(label).split("·").pop().trim();
    const blob = fold(`${row.course || ""} ${row.vm_course || ""} ${row.label || ""}`);
    if (tail && blob.includes(tail)) return true;
    if (courseId && row.club_code && row.vm_course) {
      const id = `${row.club_code}-${fold(row.vm_course).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
      if (id === courseId) return true;
    }
    return false;
  }

  function linkMatchTrack(matchId, liveId) {
    try {
      const key = `golflet.match.${matchId}`;
      const match = JSON.parse(localStorage.getItem(key) || "null");
      if (match && liveId) { match.track_id = liveId; localStorage.setItem(key, JSON.stringify(match)); }
    } catch { /* the round still opens */ }
  }

  async function mountMatch(root, matchId, hole) {
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(`golflet.match.${matchId}`) || "null"); } catch { stored = null; }
    const back = `#/partido/${matchId}?hoyo=${hole || 1}`;
    const onHoleClosed = (n, strokes) => { if (window.GolfletMatch?.applyTrack) window.GolfletMatch.applyTrack(matchId, n, strokes); };
    const date = stored?.date || new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const label = stored?.course_label || "";
    root.innerHTML = `<div class="card"><p class="s">Abriendo la vuelta de esta cancha. No cuenta para tus tarjetas.</p></div>`;
    let courseId = stored?.course_id || "";
    if (!courseId) {
      try {
        const pack = await api("/api/gps/courses");
        const want = fold(label);
        const hit = (pack.courses || []).find(c => want && fold(`${c.label || ""} ${c.course || ""} ${c.vm_course || ""}`).split(" ").some(bit => bit && want.includes(bit) && bit.length > 2));
        const named = (pack.courses || []).find(c => want && fold(c.label || c.course || c.vm_course || "").length && want.includes(fold(c.label || c.course || c.vm_course || "")));
        courseId = (named || hit)?.course_id || "";
      } catch { courseId = ""; }
    }
    let liveId = "";
    try {
      const setup = await api("/api/reconstructions");
      const rows = setup.reconstructions || [];
      const linked = rows.find(r => r.id && r.id === stored?.track_id);
      const loose = rows.filter(r => r.official === false || (!r.round_id && r.official !== true));
      const found = loose.find(r => sameRound(r, date, label, courseId)) || rows.find(r => sameRound(r, date, label, courseId));
      liveId = (found && found.id) || (linked && linked.id) || "";
      if (!liveId && courseId) {
        const created = await api("/api/reconstructions", { method: "POST", body: JSON.stringify({ date, course_id: courseId, tee: stored?.tee || undefined }) });
        liveId = created?.live_round?.id || "";
      }
    } catch { liveId = stored?.track_id || ""; }
    if (liveId) linkMatchTrack(matchId, liveId);
    if (!courseId && !liveId) {
      root.innerHTML = picker();
      await mountPicker(root);
      const err = root.querySelector("#rc-err");
      if (err) err.textContent = "Elegí la cancha. El track del partido es la vuelta no oficial de ese día y no entra en tus tarjetas.";
      return;
    }
    await mountEditor(root, liveId, hole, {
      courseId,
      date,
      courseName: label,
      back,
      onHoleClosed,
      matchId,
      unofficial: true,
    });
  }

  async function mountEditor(root, id, holeHint, pending) {
    const visit = ++VISIT;
    const mine = () => visit === VISIT && !!root.isConnected;
    document.documentElement.classList.remove("rc-map");
    root.innerHTML = `<div class="tk-host" id="rc-host"></div>`;
    const host = root.querySelector("#rc-host");
    let liveId = id || "";
    let courseId = pending?.courseId || "";
    let clubCode = pending?.clubCode || "";
    let savedHole = 0;
    let courseName = pending?.courseName || "";
    let roundId = pending?.roundId || "";
    let unofficial = pending?.unofficial === true || !roundId;
    const back = pending?.back || (roundId ? `#/ronda/${roundId}` : "#/rondas");
    let playedOn = String(pending?.date || "").slice(0, 10);
    let holes = [];
    let shots = [];
    let bag = null;
    const fail = (message) => {
      document.documentElement.classList.remove("rc-map");
      host.innerHTML = `<div class="card"><p class="s">${esc(message)}</p><button type="button" class="btn" id="rc-close">Volver a la tarjeta</button></div>`;
      const b = host.querySelector("#rc-close");
      if (b) b.onclick = () => { location.hash = back; };
    };
    try {
      if (liveId) {
        const setup = await api("/api/reconstructions");
        const row = (setup.reconstructions || []).find(r => r.id === liveId);
        if (!mine()) return;
        if (row) {
          courseName = courseName || row.course || "";
          roundId = roundId || row.round_id || "";
          if (pending?.unofficial === true) unofficial = true;
          else if (row.official === false || (!row.round_id && row.official !== true)) unofficial = true;
          else if (row.round_id) unofficial = false;
          const kept = Number(row.current_hole);
          if (kept >= 1 && kept <= 18) savedHole = kept;
          if (row.club_code) clubCode = clubCode || row.club_code;
          if (row.date) playedOn = String(row.date).slice(0, 10);
          if (!courseId && row.club_code && row.vm_course) {
            courseId = `${row.club_code}-${String(row.vm_course).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
          }
        }
      }
      if (courseId) {
        const layoutQ = /^\d{4}-\d{2}-\d{2}$/.test(playedOn) ? "?played_on=" + encodeURIComponent(playedOn) : "?layout=current";
        const geo = await api("/api/gps/courses/" + encodeURIComponent(courseId) + layoutQ);
        if (!mine()) return;
        const raw = geo.course?.holes || [];
        holes = raw.map(h => {
          const n = Number(h.hole || h.number);
          return { ...h, hole: n, par: h.par || scorePar(pending?.scoreHoles, n) };
        });
        courseName = courseName || geo.course?.course || geo.course?.label || "";
        if (geo.course?.club_code) clubCode = clubCode || geo.course.club_code;
      }
      if (liveId) {
        const pack = await api(`/api/reconstructions/${encodeURIComponent(liveId)}/shots`);
        if (!mine()) return;
        shots = pack.shots || [];
      }
      if (pending?.matchId && window.GolfletMatch?.trackShots) {
        const local = window.GolfletMatch.trackShots(pending.matchId);
        if (local.length > shots.length) shots = local;
      }
      try {
        const [pack, gear] = await Promise.all([
          api("/api/bag").catch(() => null),
          api("/api/my-clubs/items").catch(() => null),
        ]);
        const rows = Array.isArray(pack) ? pack : (Array.isArray(pack?.clubs) ? pack.clubs : (Array.isArray(pack?.bag) ? pack.bag : null));
        if (Array.isArray(rows)) bag = rows;
        const items = Array.isArray(gear?.clubs) ? gear.clubs : [];
        if (items.length && window.GolfletGear && typeof window.GolfletGear.attach === "function") bag = window.GolfletGear.attach(bag, items);
      } catch (e) {}
    } catch (e) {
      if (!mine()) return;
      fail(e?.message || "No pudimos abrir el mapa.");
      return;
    }
    if (!mine()) return;
    if (!window.GolfletTrack) { fail("No se cargó el mapa."); return; }
    const syncMatch = (rows, hole) => {
      if (!pending?.matchId || !window.GolfletMatch?.applyTrack) return;
      const mineRows = (rows || []).filter(s => Number(s.hole) === Number(hole));
      const strokes = mineRows.reduce((n, s) => n + (Number(s.penalty_strokes) > 0 ? Number(s.penalty_strokes) : 1), 0);
      if (strokes > 0) window.GolfletMatch.applyTrack(pending.matchId, Number(hole), strokes);
    };
    const holeClosed = (rows, hole) => (rows || []).some(s => Number(s.hole) === Number(hole) && s.result === "holed");
    let known = shots.slice();
    const remember = rows => { if (Array.isArray(rows)) known = rows; return rows; };
    const explicit = Number(holeHint) >= 1 && Number(holeHint) <= 18 ? Number(holeHint) : 0;
    const hole = explicit || savedHole || 1;
    window.GolfletTrack.mount(host, {
      retro: true,
      id: liveId,
      back,
      live: { course: courseName || "Golflet", course_id: courseId, club_code: clubCode || null, current_hole: hole, date: playedOn || null },
      shots,
      holes,
      course: { holes, course: courseName, course_id: courseId, club_code: clubCode || null },
      bag: Array.isArray(bag) ? bag : CLUBS.map(c => ({ code: c })),
      roundId: roundId || "",
      matchId: pending?.matchId || "",
      unofficial,
      onHoleClosed: pending?.onHoleClosed || null,
      api, esc, toast: () => {}, cid: () => "",
      onSave: async (shot) => {
        if (!mine()) return null;
        const kept = () => pending?.matchId && window.GolfletMatch?.trackKeep ? window.GolfletMatch.trackKeep(pending.matchId, shot) : null;
        try {
          if (!liveId) {
            if (!pending?.courseId || !pending?.date) throw new Error("Elegí la cancha.");
            const created = await api("/api/reconstructions", { method: "POST", body: JSON.stringify({ date: pending.date, course_id: pending.courseId, round_id: pending.roundId || undefined, tee: pending.tee || undefined }) });
            if (!mine()) return null;
            liveId = created?.live_round?.id || "";
            if (!liveId) throw new Error("No pudimos abrir la vuelta.");
            if (pending?.matchId) {
              try {
                const key = `golflet.match.${pending.matchId}`;
                const match = JSON.parse(localStorage.getItem(key) || "null");
                if (match) { match.track_id = liveId; localStorage.setItem(key, JSON.stringify(match)); }
              } catch { /* the score still returns through onHoleClosed */ }
            }
            if (!mine()) return null;
            const ronda = pending.roundId ? `&ronda=${encodeURIComponent(pending.roundId)}` : "";
            const partido = pending.matchId ? `&partido=${encodeURIComponent(pending.matchId)}` : "";
            history.replaceState(null, "", `#/reconstruir/${liveId}?hole=${shot.hole}${ronda}${partido}`);
          }
          if (!mine()) return null;
          const body = {
            hole: shot.hole,
            club: shot.club || null,
            result: shot.result || null,
            penalty_strokes: shot.penalty ? 1 : 0,
            lat: shot.from?.lat ?? null,
            lng: shot.from?.lng ?? null,
            end_lat: shot.land?.lat ?? null,
            end_lng: shot.land?.lng ?? null,
            lie: shot.lie || null,
            intent: shot.intent || null,
            distance_m: shot.distance_m ?? null,
            distance_kind: shot.distance_kind || null,
          };
          const pack = await api(`/api/reconstructions/${encodeURIComponent(liveId)}/shots`, { method: "POST", body: JSON.stringify(body) });
          if (!mine()) return null;
          const rows = Array.isArray(pack.shots) ? pack.shots : null;
          if (rows && pending?.matchId && window.GolfletMatch?.trackReplace) window.GolfletMatch.trackReplace(pending.matchId, rows);
          if (rows) { remember(rows); if (holeClosed(rows, shot.hole)) syncMatch(rows, shot.hole); return rows; }
          const local = kept();
          if (local) { remember(local); if (holeClosed(local, shot.hole)) syncMatch(local, shot.hole); return local; }
          return [];
        } catch (e) {
          const local = kept();
          if (local) { remember(local); if (holeClosed(local, shot.hole)) syncMatch(local, shot.hole); return local; }
          if (!mine()) return null;
          throw e;
        }
      },
      onStats: async (body) => {
        if (!mine() || !roundId) return null;
        const pack = await api(`/api/rounds/${encodeURIComponent(roundId)}/hole-marks`);
        if (!mine()) return null;
        const stored = (pack.marks || []).find(m => Number(m.hole) === Number(body.hole)) || null;
        const fill = window.GolfletRules && window.GolfletRules.emptyStatFill ? window.GolfletRules.emptyStatFill(stored, { putts: body.putts ?? null, gir: body.gir ?? null, fir: body.drive || null }) : null;
        if (!fill) return { mark: stored, skipped: true };
        const saved = await api(`/api/rounds/${encodeURIComponent(roundId)}/hole-marks`, { method: "PUT", body: JSON.stringify({ hole: body.hole, ...fill }) });
        if (!mine()) return null;
        return saved;
      },
      onEdit: async (shot) => {
        if (!mine()) return null;
        await api(`/api/reconstructions/${encodeURIComponent(liveId)}/shots`, { method: "PATCH", body: JSON.stringify(shot) });
        if (!mine()) return null;
        const pack = await api(`/api/reconstructions/${encodeURIComponent(liveId)}/shots`);
        if (!mine()) return null;
        const rows = pack.shots || [];
        remember(rows);
        syncMatch(rows, shot.hole);
        return rows;
      },
      onUndo: async (shotId) => {
        if (!mine()) return null;
        const holeN = (known.find(s => s.id === shotId) || {}).hole || 0;
        const drop = () => pending?.matchId && window.GolfletMatch?.trackDrop ? window.GolfletMatch.trackDrop(pending.matchId, shotId) : null;
        if (!liveId || String(shotId).startsWith("local-")) {
          const local = drop();
          if (local && holeN) syncMatch(remember(local), holeN);
          return local;
        }
        try {
          await api(`/api/reconstructions/${encodeURIComponent(liveId)}/shots?shot=${encodeURIComponent(shotId)}`, { method: "DELETE" });
          if (!mine()) return null;
          const pack = await api(`/api/reconstructions/${encodeURIComponent(liveId)}/shots`);
          if (!mine()) return null;
          const rows = pack.shots || [];
          if (pending?.matchId && window.GolfletMatch?.trackReplace) window.GolfletMatch.trackReplace(pending.matchId, rows);
          if (holeN) syncMatch(remember(rows), holeN);
          return rows;
        } catch (e) {
          const local = drop();
          if (local && holeN) syncMatch(remember(local), holeN);
          if (local) return local;
          throw e;
        }
      },
    });
  }

  window.GolfletRecon = {
    init(deps) { if (deps?.api) api = deps.api; if (deps?.esc) esc = deps.esc; },
    open,
  };
})();
