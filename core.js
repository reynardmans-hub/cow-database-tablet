/* Cow Database tablet - core: dates, tags, local storage, checks.
 *
 * Everything here mirrors the PC program (cowdb/dates.py, store.py, rules.py)
 * closely enough to catch mistakes in the field. The PC checks every entry
 * again when it takes it in; anything it refuses comes back with a reason.
 */
"use strict";

const Core = (() => {
  // ------------------------------------------------------------------ dates
  const ISO = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/;
  const DMY = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (n, w = 2) => String(n).padStart(w, "0");

  function checkYear(y) {
    if (y < 1950 || y > 2100) throw new Error("Year out of range: " + y);
  }
  function full(y, m, d, raw) {
    checkYear(y);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d)
      throw new Error("Not a real date: " + raw);
    return `${y}-${pad(m)}-${pad(d)}`;
  }
  /** '2023', '2023-06', '2023-06-14' from user input (same rules as the PC). */
  function parseDate(value, required) {
    const s = String(value == null ? "" : value).trim();
    if (!s) {
      if (required) throw new Error("Date is required");
      return "";
    }
    let m = ISO.exec(s);
    if (m) {
      const y = +m[1];
      if (m[2] === undefined) { checkYear(y); return pad(y, 4); }
      const mo = +m[2];
      if (mo < 1 || mo > 12) throw new Error("Month must be 1-12: " + s);
      if (m[3] === undefined) { checkYear(y); return `${pad(y, 4)}-${pad(mo)}`; }
      return full(y, mo, +m[3], s);
    }
    m = DMY.exec(s);
    if (m) return full(+m[3], +m[2], +m[1], s);
    throw new Error(`Not a date: '${s}' (use 2023, 2023-06, 2023-06-14 or 14/6/2023)`);
  }
  function displayDate(s) {
    if (!s) return "";
    if (s.length === 4) return s;
    const [y, m, d] = s.split("-");
    if (s.length === 7) return `${MONTHS[+m - 1]} ${y}`;
    return `${+d} ${MONTHS[+m - 1]} ${y}`;
  }
  function earliest(s) {
    if (!s) return null;
    if (s.length === 4) return s + "-01-01";
    if (s.length === 7) return s + "-01";
    return s;
  }
  function latest(s) {
    if (!s) return null;
    if (s.length === 4) return s + "-12-31";
    if (s.length === 7) {
      const [y, m] = s.split("-").map(Number);
      return `${s}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
    }
    return s;
  }
  /** True only when a is certainly before b, whatever the partial dates mean. */
  const definitelyBefore = (a, b) => !!(a && b && latest(a) < earliest(b));
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function nowStamp() {
    const d = new Date();
    return `${today()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  const sortKey = (s) => earliest(s) || "9999";

  // ------------------------------------------------------------------- tags
  const INVALID = new Set(["", "0", "NULL", "?", "-", "NONE", "N/A", "NA"]);
  function normTag(t) {
    let s = String(t == null ? "" : t).trim().replace(/\s+/g, " ");
    if (/^\d+\.0$/.test(s)) s = s.slice(0, -2);
    return s.toUpperCase();
  }
  const validTag = (t) => !INVALID.has(normTag(t));

  // ------------------------------------------------------- local storage (IndexedDB)
  const DB_NAME = "cowdb-tablet";
  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const r = indexedDB.open(DB_NAME, 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore("kv");
          d.createObjectStore("entries", { keyPath: "EntryID" });
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((v) => { out = v; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error("Storage write aborted"));
    });
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const kvGet = (k) => tx("kv", "readonly", (s) => req(s.get(k)));
  const kvSet = (k, v) => tx("kv", "readwrite", (s) => { s.put(v, k); });
  const allEntries = () => tx("entries", "readonly", (s) => req(s.getAll()));
  const putEntry = (e) => tx("entries", "readwrite", (s) => { s.put(e); });
  const deleteEntry = (id) => tx("entries", "readwrite", (s) => { s.delete(id); });

  async function askPersistentStorage() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        if (await navigator.storage.persisted()) return true;
        return await navigator.storage.persist();
      }
    } catch (e) { /* not available */ }
    return false;
  }

  // ------------------------------------------------------------ the herd view
  /** Herd from herd.json, with this tablet's not-yet-confirmed entries laid on top. */
  function workingHerd(herdDoc, entries) {
    const byTag = new Map();
    for (const r of (herdDoc && herdDoc.herd) || []) byTag.set(normTag(r.Tag), Object.assign({}, r));
    const results = (herdDoc && herdDoc.results) || {};
    const pending = entries.filter((e) => !results[e.EntryID] && e.State !== "CANCELLED")
      .sort((a, b) => (a.EnteredAt < b.EnteredAt ? -1 : 1));
    for (const e of pending) {
      const d = e.Data;
      if (e.EntryType === "calving") {
        for (const [tag, sex, isDam] of [[d.CalfTag, d.Sex, false],
          [d.NewDam === "yes" ? d.DamTag : "", "F", true], [d.NewSire === "yes" ? d.SireTag : "", "M", false]]) {
          const k = normTag(tag);
          if (k && !byTag.has(k)) {
            byTag.set(k, { AnimalPK: "", Tag: tag, Sex: sex || "U",
              BirthDate: tag === d.CalfTag ? d.BirthDate : "", Status: "ACTIVE",
              Dam: tag === d.CalfTag ? d.DamTag || "" : "", Sire: tag === d.CalfTag ? (d.SireTag || d.SireNote || "") : "",
              Pending: true, Camp: "", LastWeight: "", Calves: 0 });
          }
        }
      } else if (e.EntryType === "disposal") {
        const r = byTag.get(normTag(d.AnimalTag));
        if (r) { r.Status = d.DisposalType; r.StatusDate = d.DisposalDate; r.Pending = true; }
      } else if (e.EntryType === "camp") {
        const r = byTag.get(normTag(d.AnimalTag));
        if (r) r.Camp = d.CampPK;
      }
    }
    return byTag;
  }

  // ------------------------------------------------------------------ checks
  function num(d, name, label, errors, warnings, lo, hi) {
    const raw = String(d[name] || "").trim().replace(",", ".");
    if (!raw) return "";
    const v = Number(raw);
    if (!isFinite(v)) { errors.push(`${label} must be a number (got '${raw}')`); return null; }
    if (v <= 0) { errors.push(`${label} must be more than 0`); return null; }
    if (lo != null && (v < lo || v > hi)) warnings.push(`${label} ${v} is outside the usual ${lo}-${hi}`);
    return String(v);
  }
  function date(d, name, label, errors, required = true) {
    try { const v = parseDate(d[name], required); d[name] = v; return v; } catch (e) { errors.push(`${label}: ${e.message}`); return null; }
  }
  function animal(herd, tag, label, errors) {
    if (!validTag(tag)) { errors.push(`${label}: missing or invalid tag`); return null; }
    const a = herd.get(normTag(tag));
    if (!a) errors.push(`${label} ${tag} is not in the herd`);
    return a || null;
  }
  function aliveOn(a, when, label, errors) {
    if (!a || !a.Status || a.Status === "ACTIVE") return;
    if (when && a.StatusDate && definitelyBefore(when, a.StatusDate)) return;   // event before it left
    errors.push(`${label} ${a.Tag} is no longer on the farm (${a.Status.toLowerCase()}` +
      (a.StatusDate ? ` ${displayDate(a.StatusDate)})` : ")"));
  }

  /** Check one entry against the working herd. Returns {errors, warnings}; fixes date formats in place. */
  function check(type, d, herd, herdDoc, others) {
    const errors = [], warnings = [];
    const look = (herdDoc && herdDoc.lookups) || {};
    if (type === "calving") {
      if (!validTag(d.CalfTag)) errors.push("Calf tag is required");
      const bdate = date(d, "BirthDate", "Birth date", errors);
      const bw = num(d, "BirthWeight", "Calf birth weight (kg)", errors, warnings, 15, 60);
      const dw = num(d, "DamWeight", "Dam weight at calving (kg)", errors, warnings, 250, 800);
      if (validTag(d.CalfTag) && herd.has(normTag(d.CalfTag)))
        errors.push(`Tag ${d.CalfTag} is already in the herd`);
      if (validTag(d.DamTag)) {
        if (normTag(d.DamTag) === normTag(d.CalfTag)) errors.push("Dam cannot be the calf itself");
        const dam = herd.get(normTag(d.DamTag));
        if (!dam && d.NewDam !== "yes") errors.push(`Dam ${d.DamTag} is not in the herd (tick 'new dam' if this is right)`);
        if (dam) {
          if (dam.Sex === "M") errors.push(`Dam ${d.DamTag} is recorded as male`);
          if (bdate && dam.BirthDate && definitelyBefore(bdate, dam.BirthDate))
            errors.push(`Dam ${d.DamTag} was born after this calf`);
          aliveOn(dam, bdate, "Dam", errors);
        }
      } else {
        warnings.push("No dam recorded");
        if (dw) errors.push("Dam weight given but no dam");
      }
      if (validTag(d.SireTag)) {
        const sire = herd.get(normTag(d.SireTag));
        if (!sire && d.NewSire !== "yes")
          errors.push(`Sire ${d.SireTag} is not in the herd (tick 'new sire', or put a breed in Sire note)`);
        if (sire && sire.Sex === "F") errors.push(`Sire ${d.SireTag} is recorded as female`);
      } else if (!String(d.SireNote || "").trim()) warnings.push("No sire recorded");
      if (bw === "") warnings.push("No birth weight");
      if (!/^[FMU]$/.test(d.Sex || "")) errors.push("Choose the calf's sex");
    } else {
      const a = animal(herd, d.AnimalTag, "Animal", errors);
      if (type === "weight") {
        const wd = date(d, "WeightDate", "Weight date", errors);
        if (!String(d.WeightKg || "").trim()) errors.push("Weight (kg) is required");
        num(d, "WeightKg", "Weight (kg)", errors, warnings);
        const wt = d.WeightType || "Spot";
        d.WeightType = wt;
        if (a && wd) {
          const done = ((herdDoc && herdDoc.weights) || {})[a.AnimalPK] || [];
          if (done.some(([dd, tt]) => dd === wd && tt === wt))
            errors.push(`${a.Tag} already has a ${wt} weight on ${displayDate(wd)}`);
          aliveOn(a, wd, "Animal", errors);
        }
      } else if (type === "treatment") {
        const td = date(d, "TreatmentDate", "Treatment date", errors);
        if (!String(d.Medicine || "").trim()) errors.push("Medicine is required");
        if (String(d.Dose || "").trim()) {
          num(d, "Dose", "Dose", errors, warnings);
          if (!d.Unit) warnings.push("Dose given without a unit");
        }
        if (a && td) aliveOn(a, td, "Animal", errors);
      } else if (type === "health") {
        const hd = date(d, "DateObserved", "Date observed", errors);
        if (!String(d.Condition || "").trim()) errors.push("Condition is required");
        if (a && hd) aliveOn(a, hd, "Animal", errors);
      } else if (type === "disposal") {
        const dd = date(d, "DisposalDate", "Date", errors, false);
        if (!d.DisposalType) errors.push("Choose what happened (sold, dead, ...)");
        else if ((look.DisposalType || []).length && !look.DisposalType.includes(d.DisposalType))
          errors.push(`'${d.DisposalType}' is not a known status`);
        if (a && a.Status && a.Status !== "ACTIVE") errors.push(`${a.Tag} is already ${a.Status.toLowerCase()}`);
        if (a && dd && a.BirthDate && definitelyBefore(dd, a.BirthDate)) errors.push(`Date is before ${a.Tag} was born`);
        if (dd === "") warnings.push("No date");
      } else if (type === "camp") {
        const sd = date(d, "StartDate", "Start date", errors);
        const camps = ((herdDoc && herdDoc.camps) || []).map((c) => c.CampPK);
        if (!camps.includes(d.CampPK)) errors.push("Choose a camp");
        if (a && a.Camp === d.CampPK) errors.push(`${a.Tag} is already in camp ${d.CampPK}`);
        if (a && sd) aliveOn(a, sd, "Animal", errors);
      } else {
        errors.push("Unknown entry type " + type);
      }
    }
    // Same thing entered twice on this tablet?
    const sig = signature(type, d);
    if ((others || []).some((o) => o.EntryType === type && signature(type, o.Data) === sig))
      errors.push("This entry is already in My entries");
    return { errors, warnings };
  }
  function signature(type, d) {
    const k = { calving: ["CalfTag"], weight: ["AnimalTag", "WeightDate", "WeightType"],
      treatment: ["AnimalTag", "TreatmentDate", "Medicine"], health: ["AnimalTag", "DateObserved", "Condition"],
      disposal: ["AnimalTag"], camp: ["AnimalTag", "CampPK", "StartDate"] }[type] || [];
    return k.map((n) => normTag(d[n])).join("|");
  }

  function summary(type, d) {
    const g = (k) => String(d[k] || "").trim();
    switch (type) {
      case "calving": {
        const b = [`calf ${g("CalfTag")} ${g("Sex") || "U"}`, `born ${displayDate(g("BirthDate"))}`];
        if (g("DamTag")) b.push("dam " + g("DamTag"));
        if (g("SireTag") || g("SireNote")) b.push("sire " + (g("SireTag") || g("SireNote")));
        if (g("BirthWeight")) b.push(g("BirthWeight") + " kg");
        return "Calving: " + b.join(", ");
      }
      case "weight": return `Weight: ${g("AnimalTag")} ${g("WeightKg")} kg (${g("WeightType") || "Spot"}) ${displayDate(g("WeightDate"))}`;
      case "treatment": return `Treatment: ${g("AnimalTag")} ${g("Medicine")} ${displayDate(g("TreatmentDate"))}`;
      case "health": return `Health: ${g("AnimalTag")} ${g("Condition")} ${displayDate(g("DateObserved"))}`;
      case "disposal": return `Status: ${g("AnimalTag")} ${g("DisposalType")} ${displayDate(g("DisposalDate"))}`;
      case "camp": return `Camp: ${g("AnimalTag")} to ${g("CampPK")} ${displayDate(g("StartDate"))}`;
      default: return type;
    }
  }

  function newEntryId() {
    const r = Math.floor(Math.random() * 1e6).toString().padStart(6, "0");
    return `Tablet-${nowStamp().replace(/[-: ]/g, "")}-${r}`;
  }

  return { parseDate, displayDate, definitelyBefore, today, nowStamp, sortKey, normTag, validTag,
    kvGet, kvSet, allEntries, putEntry, deleteEntry, askPersistentStorage, workingHerd, check,
    summary, newEntryId };
})();

if (typeof module !== "undefined") module.exports = Core;
