/* Cow Database tablet - screens. Plain JavaScript, no libraries. */
"use strict";

const APP_VERSION = "v01.3";
const S = { herdDoc: null, entries: [], herd: new Map(), byPk: new Map(), view: "herd", sel: "",
  filter: "ACTIVE", q: "", gotAt: "", sentAt: "", persisted: false };
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const D = (s) => Core.displayDate(s) || "—";

function toast(msg, ms = 2600) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), ms);
}

// ------------------------------------------------------------------ state
function resultOf(e) { return ((S.herdDoc && S.herdDoc.results) || {})[e.EntryID] || null; }
function stateOf(e) {
  const r = resultOf(e);
  if (r) return r.Result === "APPLIED" ? "APPLIED" : "REFUSED";
  return e.State;                       // NEW | SENT | CANCELLED
}
const openEntries = () => S.entries.filter((e) => !resultOf(e) && e.State !== "CANCELLED");
const unsent = () => S.entries.filter((e) => !resultOf(e) && e.State === "NEW");

function rebuild() {
  S.herd = Core.workingHerd(S.herdDoc, S.entries);
  S.byPk = new Map();
  for (const r of S.herd.values()) if (r.AnimalPK) S.byPk.set(r.AnimalPK, r);
  const opts = (rows) => rows.map((r) => `<option value="${esc(r.Tag)}">`).join("");
  const all = [...S.herd.values()].sort((a, b) => a.Tag.localeCompare(b.Tag));
  $("#tags-active").innerHTML = opts(all.filter((r) => r.Status === "ACTIVE"));
  $("#tags-all").innerHTML = opts(all);
  const lk = (S.herdDoc && S.herdDoc.lookups) || {};
  $("#medicines").innerHTML = (lk.Medicine || []).map((m) => `<option value="${esc(m)}">`).join("");
  $("#conditions").innerHTML = (lk.Condition || []).map((m) => `<option value="${esc(m)}">`).join("");
  const n = unsent().length;
  const b = $("#badge-unsent");
  b.hidden = !n;
  b.textContent = n;
  const info = S.herdDoc ? `Herd from PC ${esc(S.herdDoc.published_at.slice(0, 16))}` : "No herd yet";
  $("#top-info").innerHTML = info + (n ? `<br><b>${n} not sent</b>` : "");
}

async function saveEntry(e) {
  await Core.putEntry(e);
  const i = S.entries.findIndex((x) => x.EntryID === e.EntryID);
  if (i >= 0) S.entries[i] = e; else S.entries.push(e);
  rebuild();
}

// ------------------------------------------------------------------ routing
const TITLES = { home: "Home", herd: "Herd", book: "Cow Book", calvrec: "Calving record", matrix: "Weight Matrix", quality: "Data Quality", calving: "Calving", treatment: "Treatment",
  weight: "Weights", disposal: "Sold / dead / missing", health: "Health", camp: "Camp move",
  entries: "My entries", sync: "Sync & settings" };

function go(view, arg) {
  S.view = view;
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.go === view));
  $("#nav").classList.remove("open");
  $("#title").textContent = TITLES[view] || "Cow Database";
  const v = $("#view");
  v.scrollTop = 0;
  if (!S.herdDoc && !["sync", "entries"].includes(view)) {
    v.innerHTML = `<div class="card"><h2>No herd on this tablet yet</h2>
      <p>Go to <b>Sync &amp; settings</b> and tap <b>Get herd from OneDrive</b> (CowDB › Snapshot › herd.json).</p>
      <button class="btn" onclick="go('sync')">Open Sync</button></div>`;
    return;
  }
  ({ home: viewHome, herd: viewHerd, book: viewBook, calvrec: viewCalvRec, matrix: viewMatrix, quality: viewQuality,
    entries: viewEntries, sync: viewSync }[view] || ((a) => viewForm(view, a)))(arg);
}

// ------------------------------------------------------------------ herd + cow card
function viewHerd(tag) {
  if (tag) S.sel = tag;
  const v = $("#view");
  v.innerHTML = `<div class="split ${S.sel && tag ? "detail" : ""}" id="split">
    <div><div class="search"><input id="q" type="search" placeholder="Search tag, dam, camp" value="${esc(S.q)}">
      <div class="seg" id="flt">${["ACTIVE", "ALL", "GONE"].map((f) =>
        `<button data-f="${f}" class="${S.filter === f ? "on" : ""}">${f[0] + f.slice(1).toLowerCase()}</button>`).join("")}</div></div>
      <div id="count" class="muted"></div><ul class="list" id="list"></ul></div>
    <div id="card"></div></div>`;
  $("#q").oninput = (e) => { S.q = e.target.value; drawList(); };
  $("#flt").onclick = (e) => { const f = e.target.dataset.f; if (f) { S.filter = f; viewHerd(); } };
  drawList();
  drawCard();
  if (tag) { const li = $("#list li.on"); if (li) li.scrollIntoView({ block: "center" }); }
}
function drawList() {
  const q = Core.normTag(S.q);
  const rows = [...S.herd.values()].filter((r) =>
    (S.filter === "ALL" || (S.filter === "ACTIVE" ? r.Status === "ACTIVE" : r.Status !== "ACTIVE")) &&
    (!q || [r.Tag, r.Dam, r.Sire, r.Camp].some((x) => Core.normTag(x).includes(q))))
    .sort((a, b) => a.Tag.localeCompare(b.Tag, undefined, { numeric: true }));
  $("#count").textContent = `${rows.length} animal${rows.length === 1 ? "" : "s"}`;
  $("#list").innerHTML = rows.slice(0, 400).map((r) => `<li data-t="${esc(r.Tag)}" class="${r.Tag === S.sel ? "on" : ""}">
      <span class="tag">${esc(r.Tag)} <span class="muted">${esc(r.Sex)}</span></span>
      <span>${pill(r)}</span>
      <span class="sub">Born ${D(r.BirthDate)}${r.Dam ? " · dam " + esc(r.Dam) : ""}${r.Camp ? " · camp " + esc(r.Camp) : ""}${r.LastWeight ? " · " + esc(r.LastWeight) + " kg" : ""}</span></li>`).join("");
  $("#list").onclick = (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    S.sel = li.dataset.t;
    $("#split").classList.add("detail");
    document.querySelectorAll("#list li").forEach((x) => x.classList.toggle("on", x === li));
    drawCard();
  };
}
function pill(r) {
  if (r.Pending) return `<span class="pill pending">${r.Status === "ACTIVE" ? "new" : esc(r.Status.toLowerCase())} · not on PC yet</span>`;
  if (r.Status === "ACTIVE") return `<span class="pill">active</span>`;
  return `<span class="pill gone">${r.Status === "UNKNOWN" ? "gone" : esc(r.Status.toLowerCase())}</span>`;
}
function drawCard() {
  const el = $("#card");
  el.scrollTop = 0;
  const r = S.herd.get(Core.normTag(S.sel));
  if (!r) { el.innerHTML = `<div class="card muted">Tap an animal to see its card.</div>`; return; }
  const ev = ((S.herdDoc.events || {})[r.AnimalPK] || []).slice().reverse();
  const calves = (S.herdDoc.calves || {})[r.AnimalPK] || [];
  const mine = openEntries().filter((e) => [e.Data.AnimalTag, e.Data.CalfTag, e.Data.DamTag].some((t) => Core.normTag(t) === Core.normTag(r.Tag)));
  const act = r.Status === "ACTIVE";
  el.innerHTML = `<div class="card">
    <button class="btn ghost small back" onclick="document.getElementById('split').classList.remove('detail')">&larr; Herd</button>
    <h2>${esc(r.Tag)} ${pill(r)}</h2>
    <dl class="facts"><dt>Sex</dt><dd>${esc({ F: "Cow / heifer", M: "Bull / ox", U: "Unknown" }[r.Sex] || r.Sex)}</dd>
      <dt>Born</dt><dd>${D(r.BirthDate)}</dd><dt>Dam</dt><dd>${r.Dam ? `<a href="#" data-t="${esc(r.Dam)}">${esc(r.Dam)}</a>` : "—"}</dd>
      <dt>Sire</dt><dd>${esc(r.Sire) || "—"}</dd><dt>Status</dt><dd>${esc(r.Status === "UNKNOWN" ? "Gone - reason not recorded" : r.Status)} ${r.StatusDate ? D(r.StatusDate) : ""}</dd>
      <dt>Camp</dt><dd>${esc(r.Camp) || "—"}</dd><dt>Last weight</dt><dd>${r.LastWeight ? esc(r.LastWeight) + " kg (" + D(r.LastWeightDate) + ")" : "—"}</dd>
      <dt>Last treatment</dt><dd>${r.LastTreatment ? esc(r.LastTreatment) + " (" + D(r.LastTreatmentDate) + ")" : "—"}</dd></dl>
    ${act ? `<div class="row" style="margin-top:14px">
      ${r.Sex !== "M" ? `<button class="btn small" data-do="calving">Calving</button>` : ""}
      <button class="btn small" data-do="treatment">Treat</button><button class="btn small" data-do="weight">Weigh</button>
      <button class="btn small ghost" data-do="health">Health</button><button class="btn small ghost" data-do="camp">Move</button>
      <button class="btn small ghost" data-do="disposal">Sold / dead</button></div>` : ""}</div>
    ${mine.length ? `<div class="card"><h3>On this tablet, not on the PC yet</h3><ul class="msgs">${mine.map((e) => `<li class="w">${esc(Core.summary(e.EntryType, e.Data))}</li>`).join("")}</ul></div>` : ""}
    ${calves.length ? `<div class="card"><h3>Calves (${calves.length})</h3><div class="chips">${calves.map(([t, s, b]) => `<a href="#" class="chip" data-t="${esc(t)}">${esc(t)} ${esc(s)} · ${D(b)}</a>`).join("")}</div></div>` : ""}
    ${cardCalving(r)}${cardIssues(r)}
    <div class="card"><h3>History</h3>${ev.length ? `<table class="ev">${ev.map(([d, t]) => `<tr><td>${D(d)}</td><td>${esc(t)}</td></tr>`).join("")}</table>` : `<p class="muted">No events recorded.</p>`}</div>`;
  el.onclick = (e) => {
    const a = e.target.closest("[data-t]");
    if (a) { e.preventDefault(); S.sel = a.dataset.t; drawList(); drawCard(); return; }
    const b = e.target.closest("[data-do]");
    if (b) go(b.dataset.do, b.dataset.do === "calving" ? { DamTag: r.Tag } : { AnimalTag: r.Tag });
  };
}

// ------------------------------------------------------------------ cow book
function viewBook() {
  const rows = Object.entries(S.herdDoc.calves || {}).map(([pk, calves]) => ({ dam: S.byPk.get(pk), calves }))
    .filter((x) => x.dam).sort((a, b) => a.dam.Tag.localeCompare(b.dam.Tag, undefined, { numeric: true }));
  const max = Math.min(9, Math.max(0, ...rows.map((r) => r.calves.length)));
  $("#view").innerHTML = `<div class="card" style="overflow:auto"><p class="muted">${rows.length} dams; calves in birth order.</p>
    <table class="book"><tr><th>Cow</th><th>Status</th>${Array.from({ length: max }, (_, i) => `<th>Calf ${i + 1}</th>`).join("")}</tr>
    ${rows.map((r) => `<tr><td><b>${esc(r.dam.Tag)}</b></td><td>${pill(r.dam)}</td>${r.calves.slice(0, max).map(([t, s, b]) =>
      `<td>${esc(t)} <span class="muted">${esc(s)} ${esc((b || "").slice(0, 4))}</span></td>`).join("")}</tr>`).join("")}</table></div>`;
}

// ------------------------------------------------------------------ PC view screens (read-only, from herd.json)
const VIEWS = () => (S.herdDoc && S.herdDoc.views) || null;
const NEEDS_NEW_HERD = `<div class="card"><h2>Not in this herd file yet</h2>
  <p>This screen needs a newer herd file. On the PC press <b>Sync now</b>, then here <b>Sync &amp; settings › Get herd from OneDrive</b>.</p>
  <button class="btn" onclick="go('sync')">Open Sync</button></div>`;
const CLS = { "Every year": "ok", "At least every 2nd year": "mid", "Longer gaps": "bad", "No calves yet": "none" };
const cowLink = (tag) => `<a href="#" class="cow" data-t="${esc(tag)}">${esc(tag)}</a>`;
function linkCows(el) {
  el.onclick = (e) => { const a = e.target.closest("a.cow"); if (a) { e.preventDefault(); go("herd", a.dataset.t); } };
}
const statusPill = (st) => st === "ACTIVE" ? `<span class="pill">active</span>` : `<span class="pill gone">${esc(st === "UNKNOWN" ? "gone" : String(st || "").toLowerCase())}</span>`;

// Calving record, optionally judged from a later year (same rule as the PC's "Judge from").
function judged(r, since) {
  if (!r.Years.length) return r;
  const missed = since ? r.Missed.filter((y) => y >= since) : r.Missed;
  let run = 0, longest = 0;
  for (let i = 0; i < missed.length; i++) { run = i && missed[i] === missed[i - 1] + 1 ? run + 1 : 1; longest = Math.max(longest, run); }
  const Class = !missed.length ? "Every year" : longest <= 1 ? "At least every 2nd year" : "Longer gaps";
  return Object.assign({}, r, { Missed: missed, Class });
}
S.cr = { status: "ACTIVE", cls: "", q: "", since: 0 };
function viewCalvRec() {
  const V = VIEWS();
  if (!V) { $("#view").innerHTML = NEEDS_NEW_HERD; return; }
  const cr = V.calving_record, f = S.cr;
  $("#view").innerHTML = `<div class="search">
      <input id="crq" type="search" placeholder="Find cow" value="${esc(f.q)}">
      <select id="crs" style="width:auto"><option value="ACTIVE">Active cows</option><option value="">All cows</option></select>
      <select id="crf" style="width:auto"><option value="0">Judge from first calf</option>${cr.all_years.map((y) => `<option value="${y}">Judge from ${y}</option>`).join("")}</select></div>
    <div class="chips" id="crc"></div><p class="muted small" id="crn"></p><div class="tw" id="crt"></div>`;
  $("#crs").value = f.status; $("#crf").value = String(f.since);
  const draw = () => {
    const base = cr.rows.filter((r) => !f.status || r.Status === f.status).map((r) => judged(r, f.since));
    $("#crc").innerHTML = cr.classes.map((c) => `<button class="chip cls ${CLS[c]} ${f.cls === c ? "on" : ""}" data-c="${esc(c)}">${esc(c)}: <b>${base.filter((r) => r.Class === c).length}</b></button>`).join("");
    const q = Core.normTag(f.q);
    const rows = base.filter((r) => (!f.cls || r.Class === f.cls) && (!q || Core.normTag(r.Tag).includes(q)))
      .sort((a, b) => a.Tag.localeCompare(b.Tag, undefined, { numeric: true }));
    const yrs = cr.years.filter((y) => !f.since || y >= f.since).slice(-15);
    $("#crn").innerHTML = `${rows.length} cows · ● calved · <span class="no">–</span> no calf in a year she was expected to calve (from her first calf${f.since ? " or " + f.since + ", whichever is later," : ""} up to ${cr.upto}). Twins count once.`;
    $("#crt").innerHTML = `<table class="tbl cr"><thead><tr><th>Cow</th><th>Status</th><th>Born</th><th>Record</th><th class="num">Calves</th>${yrs.map((y) => `<th class="num">${String(y).slice(2)}</th>`).join("")}<th>Years without a calf</th></tr></thead>
      <tbody>${rows.map((r) => { const have = new Set(r.Years), miss = new Set(r.Missed);
        return `<tr><td>${cowLink(r.Tag)}</td><td>${statusPill(r.Status)}</td><td>${esc(r.BirthYear)}</td><td><span class="cls ${CLS[r.Class]}">${esc(r.Class)}</span></td><td class="num">${r.Calves || ""}</td>
        ${yrs.map((y) => have.has(y) ? `<td class="yr yes">●</td>` : miss.has(y) ? `<td class="yr no">–</td>` : `<td class="yr"></td>`).join("")}<td class="small">${r.Missed.join(", ")}</td></tr>`; }).join("")}</tbody></table>`;
  };
  $("#crq").oninput = (e) => { f.q = e.target.value; draw(); };
  $("#crs").onchange = (e) => { f.status = e.target.value; draw(); };
  $("#crf").onchange = (e) => { f.since = Number(e.target.value); draw(); };
  $("#crc").onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) { f.cls = f.cls === b.dataset.c ? "" : b.dataset.c; draw(); } };
  linkCows($("#crt"));
  draw();
}
function cardCalving(r) {
  const V = VIEWS();
  if (!V || r.Sex === "M") return "";
  const c = V.calving_record.rows.find((x) => x.AnimalPK === r.AnimalPK);
  if (!c) return "";
  return `<div class="card"><h3>Calving record <span class="cls ${CLS[c.Class]}">${esc(c.Class)}</span></h3>
    <dl class="facts"><dt>Years calved</dt><dd>${c.Years.join(", ") || "—"}</dd>
    <dt>Years without a calf</dt><dd>${c.Missed.join(", ") || "none"}</dd>
    ${c.Undated ? `<dt>Calves without a date</dt><dd>${c.Undated}</dd>` : ""}</dl></div>`;
}
function cardIssues(r) {
  const V = VIEWS();
  const list = V ? V.data_quality.filter((x) => x.AnimalPK === r.AnimalPK) : [];
  if (!list.length) return "";
  return `<div class="card"><h3>Data to check</h3><ul class="msgs">${list.map((x) =>
    `<li class="${x.Severity === "error" ? "e" : "w"}">${esc(x.Issue)}</li>`).join("")}</ul></div>`;
}

S.wm = { status: "ACTIVE", q: "" };
function viewMatrix() {
  const V = VIEWS();
  if (!V) { $("#view").innerHTML = NEEDS_NEW_HERD; return; }
  const m = V.weight_matrix, f = S.wm;
  const st = new Map([...S.herd.values()].map((r) => [r.AnimalPK, r.Status]));
  $("#view").innerHTML = `<div class="search"><input id="wq" type="search" placeholder="Find animal" value="${esc(f.q)}">
    <select id="ws" style="width:auto"><option value="ACTIVE">Active animals</option><option value="">All animals</option></select></div>
    <p class="muted small" id="wn"></p><div class="tw" id="wt"></div>`;
  $("#ws").value = f.status;
  const draw = () => {
    const q = Core.normTag(f.q);
    const rows = m.rows.filter((r) => (!f.status || (st.get(r.AnimalPK) || r.Status) === f.status) && (!q || Core.normTag(r.Tag).includes(q)));
    $("#wn").textContent = `${rows.length} animals · kg; each cell is the latest weight that year (birth weights left out). Tap a weight for its type and date.`;
    $("#wt").innerHTML = `<table class="tbl"><thead><tr><th>ID</th>${m.years.map((y) => `<th class="num">${esc(y)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${cowLink(r.Tag)}</td>${m.years.map((y) => { const c = r.Years[y];
        return c ? `<td class="num kg" data-i="${esc(r.Tag + ": " + c.kg + " kg · " + c.type + " · " + (Core.displayDate(c.date) || c.date))}">${esc(c.kg)}</td>` : `<td></td>`; }).join("")}</tr>`).join("")}</tbody></table>`;
  };
  $("#wq").oninput = (e) => { f.q = e.target.value; draw(); };
  $("#ws").onchange = (e) => { f.status = e.target.value; draw(); };
  $("#wt").onclick = (e) => {
    const a = e.target.closest("a.cow"); if (a) { e.preventDefault(); go("herd", a.dataset.t); return; }
    const c = e.target.closest("[data-i]"); if (c) toast(c.dataset.i, 4000);
  };
  draw();
}

S.dq = { sev: "", cat: "" };
function viewQuality() {
  const V = VIEWS();
  if (!V) { $("#view").innerHTML = NEEDS_NEW_HERD; return; }
  const rows = V.data_quality, f = S.dq;
  const n = (s) => rows.filter((r) => r.Severity === s).length;
  const cats = [...new Set(rows.map((r) => r.Category))].sort();
  $("#view").innerHTML = `<div class="tiles">
      <button class="tile ${f.sev === "error" ? "on" : ""}" data-s="error"><b>${n("error")}</b>Errors - impossible or conflicting</button>
      <button class="tile ${f.sev === "warning" ? "on" : ""}" data-s="warning"><b>${n("warning")}</b>Warnings - likely gaps</button>
      <button class="tile ${f.sev === "info" ? "on" : ""}" data-s="info"><b>${n("info")}</b>Info - missing history</button></div>
    <div class="search"><select id="dc" style="width:auto"><option value="">All categories</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select><span class="muted" id="dn" style="align-self:center"></span></div>
    <div class="tw" id="dt"></div>`;
  $("#dc").value = f.cat;
  const list = rows.filter((r) => (!f.sev || r.Severity === f.sev) && (!f.cat || r.Category === f.cat));
  $("#dn").textContent = `${list.length} items`;
  $("#dt").innerHTML = `<table class="tbl wrap"><thead><tr><th>Level</th><th>Category</th><th>Animal</th><th>Issue</th></tr></thead>
    <tbody>${list.slice(0, 2000).map((r) => `<tr><td><span class="sev ${esc(r.Severity)}">${esc(r.Severity)}</span></td><td>${esc(r.Category)}</td>
      <td>${r.Tag ? cowLink(r.Tag) : ""}</td><td>${esc(r.Issue)}</td></tr>`).join("")}</tbody></table>`;
  $("#view").querySelector(".tiles").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) { f.sev = f.sev === b.dataset.s ? "" : b.dataset.s; viewQuality(); } };
  $("#dc").onchange = (e) => { f.cat = e.target.value; viewQuality(); };
  linkCows($("#dt"));
}

function viewHome() {
  const s = S.herdDoc.summary || {}, V = VIEWS();
  const act = [...S.herd.values()].filter((r) => r.Status === "ACTIVE");
  const F = act.filter((r) => r.Sex === "F").length, M = act.filter((r) => r.Sex === "M").length;
  const cr = V ? V.calving_record.rows.filter((r) => r.Status === "ACTIVE") : [];
  const errs = V ? V.data_quality.filter((r) => r.Severity === "error").length : "—";
  const tile = (n, t, go_) => `<button class="tile" onclick="go('${go_}')"><b>${n}</b>${t}</button>`;
  $("#view").innerHTML = `<div class="tiles">
      ${tile(act.length, "Active animals", "herd")}${tile(F + " / " + M, "Active female / male", "herd")}
      ${tile(s.calves_this_year ?? "—", "Calves born " + (s.year || ""), "book")}${tile(errs, "Data errors to check", "quality")}
      ${tile(unsent().length, "Entries not sent yet", "entries")}</div>
    ${V ? `<div class="card"><h3>Calving record - active cows</h3><div class="chips">${V.calving_record.classes.map((c) =>
      `<button class="chip cls ${CLS[c]}" data-c="${esc(c)}">${esc(c)}: <b>${cr.filter((r) => r.Class === c).length}</b></button>`).join("")}</div></div>` : NEEDS_NEW_HERD}
    <div class="card"><h3>Record something</h3><div class="row">${["calving", "treatment", "weight", "health", "disposal", "camp"].map((k) =>
      `<button class="btn ${k === "calving" ? "" : "ghost"}" onclick="go('${k}')">${esc(TITLES[k])}</button>`).join("")}</div></div>
    <p class="muted small">Herd from the PC ${esc((S.herdDoc.published_at || "").slice(0, 16))} · app ${APP_VERSION}</p>`;
  const ch = $("#view").querySelector(".card .chips");
  if (ch) ch.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) { S.cr = { status: "ACTIVE", cls: b.dataset.c, q: "", since: 0 }; go("calvrec"); } };
}

// ------------------------------------------------------------------ forms
const today = () => Core.today();
function field(name, label, opt = {}) {
  const v = esc(opt.value || "");
  if (opt.type === "select")
    return `<label>${label}<select name="${name}">${opt.blank !== false ? `<option value=""></option>` : ""}${(opt.options || []).map((o) => {
      const [val, txt] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}" ${val === opt.value ? "selected" : ""}>${esc(txt)}</option>`;
    }).join("")}</select></label>`;
  if (opt.type === "check") return `<label class="check"><input type="checkbox" name="${name}" ${opt.value === "yes" ? "checked" : ""}> ${label}</label>`;
  if (opt.type === "area") return `<label>${label}<textarea name="${name}">${v}</textarea></label>`;
  const attrs = { tag: `list="${opt.list || "tags-active"}" autocapitalize="characters" autocomplete="off"`,
    num: `inputmode="decimal"`, date: `placeholder="2026-11-30, 30/11/2026, 2026-11 or 2026"` }[opt.type] || (opt.list ? `list="${opt.list}"` : "");
  return `<label>${label}<input name="${name}" value="${v}" ${attrs}></label>`;
}
function sexSeg(value) {
  return `<label>Sex<div class="seg" id="sex">${[["F", "Female"], ["M", "Male"], ["U", "Unknown"]].map(([k, t]) =>
    `<button type="button" data-s="${k}" class="${value === k ? "on" : ""}">${t}</button>`).join("")}</div><input type="hidden" name="Sex" value="${esc(value || "")}"></label>`;
}
const LK = (n) => ((S.herdDoc && S.herdDoc.lookups) || {})[n] || [];

const FORMS = {
  calving: (d) => `<div class="row">${field("CalfTag", "Calf tag", { type: "tag", list: "none", value: d.CalfTag })}${field("BirthDate", "Birth date", { type: "date", value: d.BirthDate || today() })}</div>
    ${sexSeg(d.Sex)}
    <div class="row">${field("DamTag", "Dam", { type: "tag", value: d.DamTag })}${field("NewDam", "New dam (not in the herd yet)", { type: "check", value: d.NewDam })}</div>
    <div class="row">${field("SireTag", "Sire", { type: "tag", list: "tags-all", value: d.SireTag })}${field("NewSire", "New sire", { type: "check", value: d.NewSire })}${field("SireNote", "Sire note (breed, if no tag)", { value: d.SireNote })}</div>
    <div class="row">${field("BirthWeight", "Calf birth weight (kg)", { type: "num", value: d.BirthWeight })}${field("DamWeight", "Dam weight at calving (kg)", { type: "num", value: d.DamWeight })}</div>
    <div class="row">${field("BirthType", "Birth type", { type: "select", options: LK("BirthType"), value: d.BirthType })}${field("CalvingEase", "Calving ease", { type: "select", options: LK("CalvingEase"), value: d.CalvingEase })}</div>
    ${field("Notes", "Notes", { type: "area", value: d.Notes })}`,
  treatment: (d) => `${groupPart(d)}<div class="row">${field("TreatmentDate", "Date", { type: "date", value: d.TreatmentDate || today() })}${field("Medicine", "Medicine", { list: "medicines", value: d.Medicine })}</div>
    <div class="row">${field("Dose", "Dose", { type: "num", value: d.Dose })}${field("Unit", "Unit", { type: "select", options: LK("Unit"), value: d.Unit })}${field("Route", "Route", { type: "select", options: LK("Route"), value: d.Route })}</div>
    <div class="row">${field("Reason", "Reason", { value: d.Reason })}${field("FollowUpDate", "Follow-up date (optional)", { type: "date", value: d.FollowUpDate })}</div>
    ${field("Notes", "Notes", { type: "area", value: d.Notes })}`,
  weight: (d) => `<div class="row">${field("WeightDate", "Date", { type: "date", value: d.WeightDate || today() })}${field("WeightType", "Weight type", { type: "select", blank: false, options: LK("WeightType").filter((t) => t !== "Birth" && t !== "DamAtCalving").concat([]), value: d.WeightType || "Spot" })}</div>
    <div id="wrows"></div><button type="button" class="btn ghost small" id="addw">+ Another animal</button>`,
  disposal: (d) => `${field("AnimalTag", "Animal", { type: "tag", value: d.AnimalTag })}
    <div class="row">${field("DisposalType", "What happened", { type: "select", options: LK("DisposalType").filter((t) => t !== "UNKNOWN").map((t) => [t, t[0] + t.slice(1).toLowerCase()]), value: d.DisposalType })}${field("DisposalDate", "Date", { type: "date", value: d.DisposalDate || today() })}</div>
    ${field("Notes", "Notes (buyer, cause, ...)", { type: "area", value: d.Notes })}`,
  health: (d) => `${field("AnimalTag", "Animal", { type: "tag", value: d.AnimalTag })}
    <div class="row">${field("DateObserved", "Date seen", { type: "date", value: d.DateObserved || today() })}${field("Condition", "Condition", { list: "conditions", value: d.Condition })}${field("Severity", "Severity", { type: "select", options: LK("Severity"), value: d.Severity })}</div>
    ${field("Symptoms", "Symptoms", { value: d.Symptoms })}${field("Notes", "Notes", { type: "area", value: d.Notes })}`,
  camp: (d) => `${groupPart(d)}<div class="row">${field("CampPK", "To camp", { type: "select", options: ((S.herdDoc && S.herdDoc.camps) || []).map((c) => [c.CampPK, `${c.CampPK} - ${c.CampName}`]), value: d.CampPK })}${field("StartDate", "From date", { type: "date", value: d.StartDate || today() })}</div>
    ${field("Notes", "Notes", { type: "area", value: d.Notes })}`,
};
const GROUP_TYPES = new Set(["treatment", "camp"]);

function groupPart(d) {
  return `<label>Animals (one or many)</label><div class="row"><input id="gtag" list="tags-active" placeholder="Type a tag, then Add" autocapitalize="characters" autocomplete="off" style="flex:1">
    <button type="button" class="btn small" id="gadd">Add</button>
    <select id="gcamp" style="flex:0 0 220px"><option value="">Add a whole camp...</option>${((S.herdDoc && S.herdDoc.camps) || []).map((c) => `<option value="${esc(c.CampPK)}">${esc(c.CampPK)} - ${esc(c.CampName)}</option>`).join("")}</select></div>
    <div class="chips" id="gchips"></div>`;
}

function viewForm(type, preset) {
  const editing = preset && preset._edit;               // existing NEW entry being changed
  const d = Object.assign({}, preset || {});
  delete d._edit;
  $("#view").innerHTML = `<div class="card"><form id="f" autocomplete="off" novalidate>${FORMS[type](d)}
    <ul class="msgs" id="msgs"></ul>
    <div class="row"><button class="btn" type="submit">${editing ? "Save changes" : "Save"}</button>
    ${type === "calving" && !editing ? `<button class="btn ghost" type="button" id="next">Save &amp; next calf</button>` : ""}
    <button class="btn ghost" type="button" onclick="go('${editing ? "entries" : "herd"}')">Cancel</button></div></form></div>`;
  const f = $("#f");
  // sex buttons
  const seg = $("#sex", f);
  if (seg) seg.onclick = (e) => { const s = e.target.dataset.s; if (!s) return; f.Sex.value = s; seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.s === s)); };
  // group picker
  const tags = [];
  const chips = () => { const c = $("#gchips", f); if (c) c.innerHTML = tags.map((t, i) => `<span class="chip">${esc(t)}<button type="button" data-i="${i}" aria-label="Remove">&times;</button></span>`).join("") || `<span class="muted">No animals added yet</span>`; };
  if (GROUP_TYPES.has(type)) {
    if (d.AnimalTag) tags.push(d.AnimalTag);
    const add = (t) => { t = String(t || "").trim(); if (t && !tags.some((x) => Core.normTag(x) === Core.normTag(t))) tags.push(t); };
    $("#gadd", f).onclick = () => { add($("#gtag", f).value); $("#gtag", f).value = ""; $("#gtag", f).focus(); chips(); };
    $("#gtag", f).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("#gadd", f).click(); } };
    $("#gcamp", f).onchange = (e) => { for (const r of S.herd.values()) if (r.Status === "ACTIVE" && r.Camp === e.target.value) add(r.Tag); e.target.value = ""; chips(); };
    $("#gchips", f).onclick = (e) => { const i = e.target.dataset.i; if (i != null) { tags.splice(+i, 1); chips(); } };
    chips();
  }
  // weigh rows
  if (type === "weight") {
    const add = (tag = "", kg = "") => {
      const r = document.createElement("div");
      r.className = "row wrow";
      r.innerHTML = `<label>Animal<input class="wt" list="tags-active" value="${esc(tag)}" autocapitalize="characters" autocomplete="off"></label><label>Weight (kg)<input class="wk" inputmode="decimal" value="${esc(kg)}"></label>`;
      $("#wrows", f).appendChild(r);
      return r;
    };
    add(d.AnimalTag, d.WeightKg);
    $("#addw", f).onclick = () => add().querySelector(".wt").focus();
  }
  const read = () => {
    const o = {};
    for (const el of f.elements) if (el.name) o[el.name] = el.type === "checkbox" ? (el.checked ? "yes" : "") : el.value.trim();
    return o;
  };
  const save = async (next) => {
    const base = read();
    let items;
    if (GROUP_TYPES.has(type)) items = tags.map((t) => Object.assign({}, base, { AnimalTag: t }));
    else if (type === "weight") items = [...f.querySelectorAll(".wrow")].map((r) => Object.assign({}, base, { AnimalTag: r.querySelector(".wt").value.trim(), WeightKg: r.querySelector(".wk").value.trim() })).filter((x) => x.AnimalTag || x.WeightKg);
    else items = [base];
    if (!items.length) { showMsgs([{ e: "Add at least one animal" }]); return; }
    const others = openEntries().filter((x) => !editing || x.EntryID !== editing);
    const out = [], fails = [];
    for (const data of items) {
      const res = Core.check(type, data, S.herd, S.herdDoc, others.concat(out));
      const who = items.length > 1 ? data.AnimalTag + ": " : "";
      if (res.errors.length) { fails.push(...res.errors.map((m) => ({ e: who + m }))); continue; }
      const e = { EntryID: editing || Core.newEntryId(), EntryType: type, EnteredAt: Core.nowStamp(), Data: data, State: "NEW" };
      out.push(e);
      fails.push(...res.warnings.map((m) => ({ w: who + m })));
    }
    if (items.length === 1 && out.length === 0) { showMsgs(fails); return; }
    for (const e of out) await saveEntry(e);
    if (out.length) toast(`Saved ${out.length} entr${out.length === 1 ? "y" : "ies"} – not sent yet`);
    if (editing) { go("entries"); return; }
    if (next) {
      go("calving", { BirthDate: base.BirthDate, SireTag: base.SireTag, SireNote: base.SireNote, NewSire: "" });
      showMsgs(fails);
      return;
    }
    if (fails.some((x) => x.e)) {                    // group: keep the failed animals on screen
      const bad = new Set(fails.filter((x) => x.e).map((x) => x.e.split(":")[0]));
      go(type, Object.assign({}, base, { AnimalTag: "" }));
      showMsgs(fails);
      if (GROUP_TYPES.has(type)) { /* re-add failed */ const g = $("#gtag"); for (const t of bad) { g.value = t; $("#gadd").click(); } }
      return;
    }
    go(type, type === "calving" ? {} : { [dateField(type)]: base[dateField(type)] });
    showMsgs(fails);
  };
  f.onsubmit = (e) => { e.preventDefault(); save(false); };
  const nx = $("#next");
  if (nx) nx.onclick = () => save(true);
}
const dateField = (t) => ({ treatment: "TreatmentDate", weight: "WeightDate", disposal: "DisposalDate", health: "DateObserved", camp: "StartDate", calving: "BirthDate" }[t]);
function showMsgs(list) {
  const m = $("#msgs");
  if (m) m.innerHTML = list.map((x) => x.e ? `<li class="e">${esc(x.e)}</li>` : `<li class="w">${esc(x.w)}</li>`).join("");
}

// ------------------------------------------------------------------ my entries
function viewEntries() {
  const groups = { NEW: [], SENT: [], REFUSED: [], APPLIED: [] };
  for (const e of S.entries) { const st = stateOf(e); if (groups[st]) groups[st].push(e); }
  const titles = { NEW: "Not sent yet", SENT: "Sent - waiting for the PC", REFUSED: "Refused by the PC", APPLIED: "Taken in by the PC" };
  const item = (e, st) => {
    const r = resultOf(e);
    return `<li><span>${esc(Core.summary(e.EntryType, e.Data))}<br><span class="muted">${esc(e.EnteredAt)}</span>
      ${r && r.Reason ? `<br><span class="${st === "REFUSED" ? "pill err" : "muted"}">${esc(r.Reason)}</span>` : ""}</span>
      <span class="row">${st === "NEW" ? `<button class="btn small ghost" data-edit="${e.EntryID}">Change</button><button class="btn small ghost" data-cancel="${e.EntryID}">Cancel</button>` : ""}
      ${st === "REFUSED" ? `<button class="btn small" data-fix="${e.EntryID}">Fix &amp; re-enter</button><button class="btn small ghost" data-drop="${e.EntryID}">Remove</button>` : ""}</span></li>`;
  };
  $("#view").innerHTML = (unsent().length ? `<div class="warn-bar"><b>${unsent().length} entr${unsent().length === 1 ? "y is" : "ies are"} only on this tablet.</b> Send them (Sync) or export a file as a backup.</div>` : "") +
    Object.keys(groups).map((k) => `<div class="card"><h3>${titles[k]} (${groups[k].length})</h3>${groups[k].length ? `<ul class="list">${groups[k].sort((a, b) => (a.EnteredAt < b.EnteredAt ? 1 : -1)).slice(0, k === "APPLIED" ? 100 : 1000).map((e) => item(e, k)).join("")}</ul>` : `<p class="muted">None</p>`}</div>`).join("");
  $("#view").onclick = async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const id = b.dataset.edit || b.dataset.cancel || b.dataset.fix || b.dataset.drop;
    const e = S.entries.find((x) => x.EntryID === id);
    if (!e) return;
    if (b.dataset.edit) go(e.EntryType, Object.assign({}, e.Data, { _edit: e.EntryID }));
    else if (b.dataset.fix) go(e.EntryType, Object.assign({}, e.Data));
    else if (b.dataset.cancel) { if (confirm("Cancel this entry? It will not be sent.")) { e.State = "CANCELLED"; await saveEntry(e); viewEntries(); } }
    else if (b.dataset.drop) { await Core.deleteEntry(id); S.entries = S.entries.filter((x) => x.EntryID !== id); rebuild(); viewEntries(); }
  };
}

// ------------------------------------------------------------------ sync
async function getHerd() {
  const doc = await OneDrive.getHerd();
  if (!doc) throw new Error("No herd.json in OneDrive yet - open the Cow Database on the PC once");
  await acceptHerd(doc);
}
async function acceptHerd(doc) {
  if (!doc || !Array.isArray(doc.herd)) throw new Error("That is not a Cow Database herd file");
  S.herdDoc = doc;
  S.gotAt = Core.nowStamp();
  await Core.kvSet("herdDoc", doc);
  await Core.kvSet("gotAt", S.gotAt);
  // tidy: forget entries the PC took in more than 60 days ago
  const cut = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  for (const e of S.entries.slice()) {
    const r = resultOf(e);
    if ((r && r.Result === "APPLIED" && r.TakenInAt && r.TakenInAt.slice(0, 10) < cut) || (e.State === "CANCELLED" && e.EnteredAt.slice(0, 10) < cut)) {
      await Core.deleteEntry(e.EntryID);
      S.entries = S.entries.filter((x) => x !== e);
    }
  }
  rebuild();
}
function entriesDoc() {
  return { schema: 1, device: "Tablet", app: APP_VERSION, written_at: Core.nowStamp(),
    entries: openEntries().sort((a, b) => (a.EnteredAt < b.EnteredAt ? -1 : 1))
      .map((e) => ({ EntryID: e.EntryID, EntryType: e.EntryType, EnteredAt: e.EnteredAt, Data: e.Data })) };
}
async function send() {
  const doc = entriesDoc();
  await OneDrive.putTabletFile(doc);
  for (const e of S.entries) if (!resultOf(e) && e.State === "NEW") { e.State = "SENT"; await Core.putEntry(e); }
  S.sentAt = Core.nowStamp();
  await Core.kvSet("sentAt", S.sentAt);
  rebuild();
  return doc.entries.length;
}
function entriesFile() {
  const doc = entriesDoc();
  const name = `cowdb-tablet-${Core.nowStamp().replace(/[-: ]/g, "").slice(0, 14)}.txt`;
  // .txt so Android's share menu accepts it; the content is JSON, the PC reads it as such.
  return { doc, file: new File([JSON.stringify(doc, null, 1)], name, { type: "text/plain" }) };
}
async function markSent() {
  for (const e of S.entries) if (!resultOf(e) && e.State === "NEW") { e.State = "SENT"; await Core.putEntry(e); }
  S.sentAt = Core.nowStamp();
  await Core.kvSet("sentAt", S.sentAt);
  rebuild();
}
/** Route B: share the entries file to the OneDrive app (CowDB > Outbox > Tablet). */
async function shareToOneDrive() {
  const { doc, file } = entriesFile();
  if (!doc.entries.length) { toast("Nothing to send - every entry is already with the PC"); return; }
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Cow Database entries" });
    } catch (e) {
      if (e && e.name === "AbortError") { toast("Not sent - sharing was cancelled"); return; }
      throw e;
    }
    await markSent();
    toast(`Shared ${doc.entries.length} entries. In OneDrive choose CowDB › Outbox › Tablet`, 5000);
  } else {
    download(file);
    await markSent();
    toast("Saved to Downloads - upload it to OneDrive CowDB › Outbox › Tablet", 5000);
  }
}
function download(file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function exportFile() {
  const { doc, file } = entriesFile();
  download(file);
  toast(`Exported ${doc.entries.length} entries (safety copy in Downloads)`, 4000);
}

async function viewSync() {
  const signed = await OneDrive.signedIn();
  const cid = (await Core.kvGet("clientId")) || "";
  const contrast = document.body.classList.contains("contrast");
  const n = openEntries().length;
  $("#view").innerHTML = `
    <div class="card"><h2>Sync with the PC (through OneDrive)</h2>
      <dl class="facts"><dt>Herd from the PC</dt><dd>${S.herdDoc ? esc(S.herdDoc.published_at) + ` (${S.herdDoc.herd.length} animals)` : "none yet"}</dd>
      <dt>Got on this tablet</dt><dd>${esc(S.gotAt) || "—"}</dd><dt>Last sent</dt><dd>${esc(S.sentAt) || "—"}</dd>
      <dt>Not sent yet</dt><dd>${unsent().length}</dd><dt>Waiting for the PC</dt><dd>${n}</dd></dl>
      <div class="row" style="margin-top:14px">
        <button class="btn" id="b-share">Send to OneDrive</button>
        <label class="btn pick">Get herd from OneDrive<input type="file" id="b-pick" accept=".json,application/json,text/plain" hidden></label>
      </div>
      <ol class="muted" style="margin:12px 0 0 18px;padding:0;line-height:1.6">
        <li><b>Send</b>: choose <b>OneDrive</b> in the share menu, then the folder <b>CowDB › Outbox › Tablet</b>, then Upload.</li>
        <li>On the PC, open the Cow Database (or Sync now): it takes the entries in and writes a new herd file.</li>
        <li><b>Get herd</b>: choose <b>OneDrive</b> in the file picker, then <b>CowDB › Snapshot › herd.json</b>.</li>
      </ol>
      <p class="muted">Recording needs no internet; only Send and Get herd do. Entries stay on this tablet until the PC has taken them in.</p></div>
    <div class="card"><h2>Safety copy</h2>
      <button class="btn ghost" id="b-exp">Export entries file</button>
      <p class="muted">Saves the entries not yet taken in to Downloads. If OneDrive is not working, copy that file into the PC's Imports folder.</p></div>
    <div class="card"><h2>This tablet</h2>
      <label class="check"><input type="checkbox" id="b-con" ${contrast ? "checked" : ""}> High contrast, large text (bright sun)</label>
      <dl class="facts"><dt>Storage kept permanently</dt><dd>${S.persisted ? "yes" : "not granted (install the app to the home screen)"}</dd><dt>App version</dt><dd>${APP_VERSION}</dd></dl>
      <p class="muted">Keep a screen lock (PIN or fingerprint) on this tablet: the herd is stored on it.</p></div>
    <details class="card"><summary><b>Optional: one-tap sync (needs a Microsoft app registration)</b></summary>
      <p class="muted">Only if a Microsoft app registration 'Cow_Database' exists. Not needed for the steps above.</p>
      ${field("cid", "App client ID", { value: cid })}
      <div class="row"><button class="btn ghost" id="b-cid">Save client ID</button>
      ${signed ? `<button class="btn ghost" id="b-out">Sign out</button><button class="btn" id="b-both">Send + Get herd (one tap)</button>` : `<button class="btn ghost" id="b-in" ${cid ? "" : "disabled"}>Sign in to OneDrive</button>`}</div></details>`;
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, 5000); } finally { btn.disabled = false; viewSync(); } };
  const bs = $("#b-share");
  bs.onclick = () => busy(bs, shareToOneDrive);
  $("#b-pick").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { await acceptHerd(JSON.parse(await file.text())); toast("Herd updated"); } catch (x) { toast(x.message || "That file is not a herd file", 5000); }
    viewSync();
  };
  $("#b-exp").onclick = exportFile;
  $("#b-cid").onclick = async () => { await Core.kvSet("clientId", $("[name=cid]").value.trim()); toast("Client ID saved"); viewSync(); };
  const bi = $("#b-in"); if (bi) bi.onclick = () => OneDrive.signIn().catch((e) => toast(e.message, 5000));
  const bo = $("#b-out"); if (bo) bo.onclick = async () => { await OneDrive.signOut(); viewSync(); };
  const bb = $("#b-both"); if (bb) bb.onclick = () => busy(bb, async () => { const k = await send(); await getHerd(); toast(`Sent ${k}; herd updated`); });
  $("#b-con").onchange = async (e) => { document.body.classList.toggle("contrast", e.target.checked); await Core.kvSet("contrast", e.target.checked); };
}

// ------------------------------------------------------------------ start
async function start() {
  $("#nav").onclick = (e) => { const b = e.target.closest("button[data-go]"); if (b) go(b.dataset.go); };
  $("#menu").onclick = () => $("#nav").classList.toggle("open");
  window.addEventListener("beforeunload", (e) => { if (unsent().length) { e.preventDefault(); e.returnValue = ""; } });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  let signedNow = false;
  try { signedNow = !!(await OneDrive.handleRedirect()); } catch (e) { toast(e.message, 6000); }
  S.herdDoc = (await Core.kvGet("herdDoc")) || null;
  S.gotAt = (await Core.kvGet("gotAt")) || "";
  S.sentAt = (await Core.kvGet("sentAt")) || "";
  S.entries = await Core.allEntries();
  document.body.classList.toggle("contrast", !!(await Core.kvGet("contrast")));
  S.persisted = await Core.askPersistentStorage();
  rebuild();
  if (signedNow) { toast("Signed in to OneDrive"); go("sync"); } else go(S.herdDoc ? "herd" : "sync");
}
start();
