/* Club der Fettsäcke – App (ES-Modul, kein Build). Styles: style.css, Hülle: index.html.
   Nach Änderungen an app.js/style.css in index.html die ?v=… Nummer hochzählen, sonst laden Browser bis zu 10 Min. die alte Datei. */

/* =====================================================================
   KONFIGURATION – hier anpassen
   ===================================================================== */
const CONFIG = {
  firebase: {
    apiKey: "AIzaSyBurXm-bT9lu_O_QddU_eUO2MwkjgmXUmo",
    authDomain: "club-der-fettsaecke.firebaseapp.com",
    projectId: "club-der-fettsaecke",
    storageBucket: "club-der-fettsaecke.firebasestorage.app",
    messagingSenderId: "121079785562",
    appId: "1:121079785562:web:a808ec1074af013dd49063"
  },
  testMode: false,  // true = Zeit per URL ?now=2026-11-30T09:00 simulierbar (nur zum Testen, in der Saison immer false)
  start: { y: 2026, m: 11, d: 23 }, // Montag, 23.11.2026 (muss ein Montag sein!)
  weeks: 24,          // Saisonlänge in Wochen (24 = ca. 6 Monate)
  etappeWeeks: 4,     // Wochen pro Etappe ("Monat")
  einsatz: 20,        // € Einsatz pro Person (einmalig)
  strafe: 5,          // € pro verpasstem Wiegen
  habitFee: 1,        // € pro Woche, in der nicht alle 3 Wochenziele erreicht sind (zählt, sobald die Woche nicht mehr nachgetragen werden kann)
  loserFee: 0.5,      // € für den Letzten im Wochenranking
  habitMaxPts: 4,     // Punkte pro Habit und Woche, wenn ihr Wochenziel erreicht ist (anteilig darunter)
  pauseWeeks: 3,      // so viele Wochen darf jeder pro Saison pausieren (krank, Urlaub); Dez 2026 von 2 auf 3 erhöht
  holdBand: 1,        // Haltephase (Ziel erreicht): volle Waage-Punkte, solange das Wiegen unter dem Ziel bleibt (so viele Prozentpunkte Puffer nach oben)
  weighStartHour: 3,  // Wiegen montags ab 3:00 Uhr …
  deadlineHour: 14,   // … bis 14:00 Uhr
  chooseHours: 12,    // so lange darf NUR der Wochenletzte die Challenge wählen, danach jeder
  backfillDays: 2,    // Habits bis zu 2 Tage nachtragen und bestätigen, Tage der Vorwoche aber nur bis Montag 14 Uhr (Wiegeschluss)
  weighPerTenth: 3,   // Waage-Punkte pro 0,1 % unter dem bisherigen Tiefstwert
  weighMaxTenths: 10, // max. 1 % pro Woche zählt (= 30 Punkte, ca. 60 % einer realistischen Woche)
  challengePts: 4,    // max. Punkte Wochen-Challenge (täglich: 1 pro Tag bis 4; 1×: 4; 2×: je 2)
  taskPts: 10,        // Punkte pro Extra-Aufgabe (jeder stellt 1 Aufgabe pro Etappe)
  teamPts: 5,         // Team-Monat: Punkte für jeden, der etwas eingetragen hat, wenn ALLE gezogenen Ziele erreicht sind
  teamDraw: 3,        // so viele Vorschläge werden pro Etappe für den Team-Monat gezogen
  activeEveryMin: 10, // "zuletzt aktiv" höchstens alle 10 Min. speichern
  vapidKey: 'BBoHd4s2c9OpkUMNpDAjTpqWl4R4Up5Zu8oMqKpo8zgY2nuYrY9TUuclbUINZmOdh_hPS2hHq2qT3Nx8OTyt1KI',       // Web-Push-Schlüssel (Firebase-Konsole → Projekteinstellungen → Cloud Messaging → Web-Push-Zertifikate). Leer = Erinnerungen aus.
  adminUids: ['ek9a9u2DM1O3Q6Lemg4jDOhIfUW2'],      // Firebase-uids der Admins (Profil → Nachtrag erlauben). Dieselbe Liste in firestore.rules: ADMINS(). Die eigene uid steht im Profil unter Konto.
  lateMaxDays: 7,     // Nachtrag: so weit in die Zukunft darf ein Admin die Frist höchstens setzen (Regeln: 8 Tage Toleranz)
};
// Wenn du start/weeks änderst: auch START_MS in firestore.rules und SEASON in reminders/send.mjs anpassen.
// Zum Ausprobieren ohne Firebase: ?demo an die URL hängen (lokale Daten), ?demo&bots=18 simuliert bis zu 20 Spieler.

/* ===================================================================== */
const DAY = 864e5;
const START = new Date(CONFIG.start.y, CONFIG.start.m - 1, CONFIG.start.d);
const QS = new URLSearchParams(location.search);
const DEMO = !CONFIG.firebase || QS.has('demo');
// Spielerfarben: 10 feste, danach im goldenen Winkel verteilt (beliebig viele Spieler)
const colorOf = i => i < 10 ? `var(--p${i + 1})` : `hsl(${Math.round((i * 137.508) % 360)} 90% 68%)`;

/* ---------- Zeit ---------- */
let NOW_OVERRIDE = null;
const now = () => NOW_OVERRIDE ? new Date(NOW_OVERRIDE) : new Date();
const dayDate = d => new Date(START.getFullYear(), START.getMonth(), START.getDate() + d);
const dayIdx = (t = now()) => Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - START) / DAY);
const slotStart = k => dayDate(7 * k);
const slotOpen = k => { const x = dayDate(7 * k); x.setHours(CONFIG.weighStartHour); return x; };
const slotDeadline = k => { const x = dayDate(7 * k); x.setHours(CONFIG.deadlineHour); return x; };
const weighHours = `${CONFIG.weighStartHour}–${CONFIG.deadlineHour} Uhr`;
const weekOfDay = d => d < 0 ? 0 : Math.floor(d / 7) + 1;
const curWeek = () => Math.min(weekOfDay(dayIdx()), CONFIG.weeks + 1); // 0 = vor Start, weeks+1 = vorbei
const etappeOf = w => Math.max(1, Math.ceil(w / CONFIG.etappeWeeks));
const NUM_ETAPPEN = Math.ceil(CONFIG.weeks / CONFIG.etappeWeeks);
function lastClosedSlot() { const t = now(); let k = -1; for (let i = 0; i <= CONFIG.weeks; i++) { if (slotDeadline(i) <= t) k = i; else break; } return k; }
function openSlot() { const t = now(), d = dayIdx(t); if (d >= 0 && d % 7 === 0 && d / 7 <= CONFIG.weeks && t >= slotOpen(d / 7) && t < slotDeadline(d / 7)) return d / 7; return null; }
function nextJoinSlot(t = now()) { for (let k = 0; k < CONFIG.weeks; k++) if (slotDeadline(k) > t) return k; return null; }
const seasonOver = () => lastClosedSlot() >= CONFIG.weeks;
/* Nachtrag (Admin-Ausnahme): bis lateUntil darf der Spieler das Wiegen für lateSlot eintragen, obwohl das Fenster zu ist.
   Mit Firebase zählt die echte Uhrzeit (die Regeln prüfen request.time), im Demo die Demo-Zeit. */
const realNow = () => DEMO ? now() : new Date();
const lateOpen = p => !!p && Number.isInteger(p.lateSlot) && p.lateSlot >= 0 && p.lateSlot <= CONFIG.weeks && tsNum(p.lateUntil) > realNow().getTime();

/* ---------- Helfer ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt1 = x => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf = x => Math.round(x).toLocaleString('de-DE');
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const fmtD = d => `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`;
const fmtLong = d => `${WDL[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.`;
const lossStr = x => (x > 0.049 ? '−' : x < -0.049 ? '+' : '±') + fmt1(Math.abs(x)) + ' %';
// 20 € / 0,75 € / 5 €: Cent nur, wenn es welche gibt
const eur = x => { const c = Math.round(x * 100); return (c / 100).toLocaleString('de-DE', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace('-', '−') + '\u00a0€'; };
const ptsStr = n => n === 1 ? '1 Punkt' : n + ' Punkte';
const tn = s => String(s).replace(/[,.]/g, m => `<span class="pp">${m}</span>`);
const andJoin = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' und ' + a[a.length - 1];
function countdown(to) {
  let s = Math.max(0, Math.floor((to - now()) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60);
  return d > 0 ? `${d} T ${h} Std` : h > 0 ? `${h} Std ${m} Min` : `${m} Min`;
}
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 3600); }
function safeLS() { try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => m[k] = String(v), removeItem: k => delete m[k] }; } }
const LS = safeLS();
// Strich-Icons (24er Raster, 1,5 px)
const I = {
  heute: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15.2l2 2 4-4"/>',
  ranking: '<path d="M3 20.5h18M5 20.5v-6h4v6M10 20.5v-12h4v12M15 20.5v-4h4v4"/>',
  challenges: '<path d="M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12"/>',
  verlauf: '<path d="M3.5 4v16.5H21"/><path d="M7 8.5l4 4 3-3 5 5.5"/>',
  regeln: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5M9 12.5h7M9 16.5h7"/>',
  check: '<path d="M5.5 12.5l4 4 9-9.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  prev: '<path d="M14.5 6l-6 6 6 6"/>',
  next: '<path d="M9.5 6l6 6-6 6"/>',
  flame: '<path d="M12 3c.7 3.3 5.5 5.2 5.5 10.3a5.5 5.5 0 0 1-11 0c0-2.5 1.2-4.1 2.5-5.3.2 1.8 1.1 3 2.2 3.4C10.9 8.7 11.1 5.6 12 3z"/>',
};
const svg = (k, c = 'ico') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${I[k]}</svg>`;
Object.assign(I, {
  ich: '<circle cx="12" cy="8" r="3.75"/><path d="M4.5 20.5c.9-4 3.8-6.25 7.5-6.25s6.6 2.25 7.5 6.25"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M7.5 10.5a5 5 0 0 1 9 0M12 10.5l1.75-2.5"/>',
  double: '<path d="M2.5 12.5l4 4 8.5-9M11.5 16l.5.5 8.5-9"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  team: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9" r="2.5"/><path d="M15.7 14.6c2.5-.2 4.2 1.5 4.8 4.9"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
  spark: '<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.8 2.8M15.2 15.2L18 18M6 18l2.8-2.8M15.2 8.8L18 6"/>',
  camera: '<path d="M3.5 8.5a2 2 0 0 1 2-2h2.2l1.6-2h5.4l1.6 2h2.2a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.75"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="9.5" r="1.75"/><path d="M20.5 15.5l-5-5-9 9"/>',
});

/* =====================================================================
   PUNKTE-LOGIK
   ===================================================================== */
/* Habits: 3 Stück, jede mit eigenem Wochenziel (1–7×). Alte Einträge (nur Text) gelten als 7×.
   Gespeichert pro Etappe in habitSets { <Etappe>: [...] }, weil Änderungen (1. Woche einer Etappe) nicht rückwirkend gelten dürfen. */
const HABIT_DEFAULT_T = 7;
const habitMax = () => 3 * CONFIG.habitMaxPts;
const normHabit = h => typeof h === 'string' ? { name: h, target: HABIT_DEFAULT_T, confirm: false } : { name: String(h?.name || ''), target: clamp(Math.round(+h?.target) || HABIT_DEFAULT_T, 1, 7), confirm: !!h?.confirm };
function normHabits(hs) { return [0, 1, 2].map(i => normHabit(hs?.[i])); }
/* Extra-Habits: beliebig viele (max. EXTRA_MAX), bringen keine Punkte und keine Strafe, nur Haken und Gruppenzwang.
   Haken in habitlogs.extra[i]. confirm = zählt erst, wenn jemand anderes den Tag bestätigt (habitok/<uid>_<Tag>_<Schlüssel>,
   Schlüssel '0'–'2' für die Punkte-Habits, 'x0'… für Extras). */
const EXTRA_MAX = 5;
/* Plätze sind fest: Haken liegen in habitlogs.extra[Platz], Bestätigungen unter 'x<Platz>'. Entfernen markiert den Platz nur
   (off: true), sonst rutschten die Haken der folgenden Extras auf das falsche Habit. Ein neues Extra nimmt einen freien Platz
   am Ende oder einen entfernten (dann mit from = Tag, ab dem es zählt; ältere Haken auf dem Platz gehören dem alten). */
const extraSlots = p => (Array.isArray(p?.extraHabits) ? p.extraHabits : []).slice(0, EXTRA_MAX).map((h, i) => ({ ...normHabit(h), i, off: !!h?.off, from: Number.isInteger(h?.from) ? h.from : 0 }));
const extrasOf = p => extraSlots(p).filter(h => h.name && !h.off);
// Editor-Zeilen ({ name, target, confirm, slot }) in die gespeicherte Liste einarbeiten, ohne Plätze zu verschieben.
// used(Platz) = es gibt schon Haken auf dem Platz (z. B. von früher entfernten Extras): dann zählt das neue erst ab heute.
function mergeExtras(cur, rows, today, used = () => false) {
  const out = (Array.isArray(cur) ? cur : []).slice(0, EXTRA_MAX).map(h => typeof h === 'string' ? { name: h, target: HABIT_DEFAULT_T, confirm: false } : { ...h });
  const keep = new Set(rows.filter(r => Number.isInteger(r.slot)).map(r => r.slot));
  out.forEach((h, i) => { if (!keep.has(i) && !h.off) out[i] = { ...h, off: true }; });
  for (const r of rows) {
    const h = { name: r.name, target: r.target, confirm: !!r.confirm };
    if (Number.isInteger(r.slot) && out[r.slot] && !out[r.slot].off) { out[r.slot] = { ...out[r.slot], ...h }; continue; }
    if (out.length < EXTRA_MAX) { out.push(used(out.length) ? { ...h, from: today } : h); continue; }
    const j = out.findIndex(x => x.off); if (j >= 0) out[j] = { ...h, from: today };
  }
  return out;
}
const isOk = (uid, d, k) => !!S.habitok?.[`${uid}_${d}_${k}`];
function habitsFor(p, w) { // gültige Habits für Woche w: Satz der Etappe (oder der letzte davor)
  const sets = p?.habitSets || {}, ks = Object.keys(sets).map(Number).filter(k => k > 0).sort((a, b) => a - b);
  if (!ks.length) return normHabits(p?.habits);
  const e = etappeOf(Math.max(1, w)), k = ks.filter(x => x <= e).pop() ?? ks[0];
  return normHabits(sets[k]);
}
const habitPts = (done, t) => Math.round(CONFIG.habitMaxPts * Math.min(done, t) / t);
// Haken pro Woche; bei Habits mit Bestätigung zählen nur bestätigte Tage (H + uid nötig, sonst alle Haken)
const tickCounts = (hl, w, H, uid) => { const c = [0, 0, 0, 0]; for (let d = 7 * (w - 1); d < 7 * w; d++) if (hl[d]) for (let i = 0; i < 4; i++) if (hl[d][i] && (i === 3 || !H?.[i]?.confirm || isOk(uid, d, String(i)))) c[i]++; return c; };
const extraCounts = (xl, w, X, uid) => X.map(h => { let n = 0; for (let d = Math.max(7 * (w - 1), h.from || 0); d < 7 * w; d++) if (xl[d]?.[h.i] && (!h.confirm || isOk(uid, d, 'x' + h.i))) n++; return n; });
// Woche w ist ab dem Wiegeschluss am Montag danach (14 Uhr) abgeschlossen: kein Nachtragen, kein Bestätigen mehr.
// Damit stehen Wochenletzter, Habit-Strafe und Punkte ab da fest (auch Woche 24 mit dem Saisonende).
const weekFinal = w => slotDeadline(w) <= now();
// Tag d darf noch abgehakt bzw. bestätigt werden: höchstens backfillDays zurück und nur, solange seine Woche offen ist
const dayOpen = d => d >= 0 && d < CONFIG.weeks * 7 && d <= dayIdx() && d >= dayIdx() - CONFIG.backfillDays && !weekFinal(weekOfDay(d));

let TEAM = {}; // Etappe -> Stand des Team-Monats (wird in compute() gesetzt)
function compute(S) {
  const C = {};
  const lc = lastClosedSlot();
  const ordered = Object.entries(S.players).sort((a, b) => (tsNum(a[1].joinedAt) - tsNum(b[1].joinedAt)) || a[0].localeCompare(b[0]));
  const hlBy = {};
  const xlBy = {};
  for (const h of Object.values(S.habitlogs)) { (hlBy[h.uid] ||= {})[h.day] = h.done || []; if (h.extra) (xlBy[h.uid] ||= {})[h.day] = h.extra; }
  ordered.forEach(([uid, p], idx) => {
    const js = p.joinedSlot || 0;
    const wb = {};
    for (const w of Object.values(S.weighins)) if (w.uid === uid && typeof w.lossPct === 'number') wb[w.slot] = w.lossPct;
    const active = wb[js] !== undefined;
    /* Pause (krank, Urlaub): Woche w = Haken Mo–So von Woche w + Wiegen am Montag danach (Slot w). Keine Punkte, keine Strafen,
       nicht im Wochenranking und nicht Wochenletzter, Streak bleibt stehen. Das nächste Wiegen vergleicht wie immer mit dem Tiefstwert. */
    const paused = new Set((Array.isArray(p.pausedWeeks) ? p.pausedWeeks : []).filter(w => Number.isInteger(w) && w > js && w <= CONFIG.weeks));
    // persönliches Ziel (max. Abnahme in % vom Startgewicht), fest ab dem Startgewicht; goalWeek = erstes Wiegen mit lossPct >= Ziel
    const goal = typeof p.maxLossPct === 'number' && p.maxLossPct > 0 ? p.maxLossPct : null;
    let goalWeek = null;
    if (goal) for (let k = js + 1; k <= CONFIG.weeks; k++) if (!paused.has(k) && wb[k] !== undefined && wb[k] >= goal - 1e-9) { goalWeek = k; break; }
    const hl = hlBy[uid] || {};
    const weeks = {};
    let best = 0;
    /* Haltephase: ab der Woche nach dem Erreichen des Ziels. Liegt das Wiegen
       unter dem Ziel (holdBand Puffer): volle Waage-Punkte, sonst 0. Habits, Challenge und Strafen laufen normal weiter (kein Bonus). */
    const wMax = CONFIG.weighMaxTenths * CONFIG.weighPerTenth, cap = wMax + habitMax() + CONFIG.challengePts;
    // Ausgestiegen (Ziel erreicht): nur Wochen bis finishedWeek zählen, danach keine Punkte und keine Strafen
    const finished = p.status === 'finished' && Number.isInteger(p.finishedWeek), lastW = finished ? Math.min(p.finishedWeek, CONFIG.weeks) : CONFIG.weeks;
    for (let w = js + 1; w <= lastW; w++) {
      if (paused.has(w)) { weeks[w] = { paused: true, weigh: 0, habits: 0, bonus: 0, weekly: 0, chCnt: 0, cnt: tickCounts(hl, w, habitsFor(p, w), uid), targets: habitsFor(p, w).map(h => h.target), met: false, hold: goalWeek !== null && w > goalWeek, inBand: false, total: 0, weighed: wb[w] !== undefined }; continue; }
      const has = wb[w] !== undefined, hold = goalWeek !== null && w > goalWeek;
      // unter dem Zielgewicht geblieben (holdBand Prozentpunkte Puffer nach oben) = volle Waage-Punkte
      const inBand = hold && has && wb[w] >= goal - CONFIG.holdBand - 1e-9;
      const weigh = hold ? (inBand ? wMax : 0) : has ? clamp(Math.floor((wb[w] - best) * 10 + 1e-6), 0, CONFIG.weighMaxTenths) * CONFIG.weighPerTenth : 0;
      if (has) best = Math.max(best, wb[w]);
      const H = habitsFor(p, w), cnt = tickCounts(hl, w, H, uid);
      const habits = H.reduce((s, h, i) => s + habitPts(cnt[i], h.target), 0);
      const met = H.every((h, i) => cnt[i] >= h.target);
      const weekly = challengePoints(S.weekly[w], cnt[3]);
      const bonus = 0; // kein Bonus mehr: in der Haltephase zählen Habits und Challenge ganz normal (Pflicht wie vorher)
      weeks[w] = { weigh, habits, bonus, weekly, chCnt: cnt[3], cnt, targets: H.map(h => h.target), met, hold, inBand, total: weigh + bonus + habits + weekly, weighed: has };
    }
    // Wochen ohne alle 3 Wochenziele, die nicht mehr nachgetragen werden können (kosten CONFIG.habitFee, auch in der Haltephase)
    const missedHabitWeeks = [];
    if (active) for (let w = js + 1; w <= lastW && weekFinal(w); w++) if (!weeks[w].met && !weeks[w].paused) missedHabitWeeks.push(w);
    const taskPts = {};
    for (const td of Object.values(S.taskDone)) {
      const t = S.tasks[td.taskId];
      if (td.uid === uid && td.confirmedBy && t && t.etappe <= etappeOf(lastW)) taskPts[t.etappe] = (taskPts[t.etappe] || 0) + CONFIG.taskPts;
    }
    const missedSlots = [];
    if (active) for (let k = js + 1; k <= Math.min(lc, lastW); k++) if (wb[k] === undefined && !paused.has(k)) missedSlots.push(k);
    const missed = missedSlots.length;
    const slots = Object.keys(wb).map(Number).sort((a, b) => a - b);
    const latest = slots.length ? wb[slots[slots.length - 1]] : 0;
    // längste Serie Wiegen ohne Verpassen (für Meilensteine)
    let run = 0, weighRun = 0;
    if (active) for (let k = js + 1; k <= lastW; k++) { if (paused.has(k)) continue; if (wb[k] !== undefined) weighRun = Math.max(weighRun, ++run); else if (k <= lc) run = 0; else break; }
    const x = { uid, name: p.name, js, wb, hl, xl: xlBy[uid] || {}, active, goal, goalWeek, hold: active && goalWeek !== null && !finished, finished, paused: [...paused].sort((a, b) => a - b), fw: lastW, finishedAt: tsNum(p.finishedAt), weeks, taskPts, teamPts: {}, missed, missedSlots, missedHabitWeeks, loserWeeks: [], latest, color: colorOf(idx), idx,
      weighRun, bestLoss: Math.max(0, ...Object.values(wb)), lastActive: tsNum(p.lastActive) };
    x.streak = active ? streakOf(x) : { cur: 0, best: 0, joker: true, jokerWeek: null };
    x.ms = MILESTONES.filter(m => m.test(x)).map(m => m.id);
    C[uid] = x;
  });
  for (let w = 1; w <= Math.min(lc, CONFIG.weeks); w++) for (const u of weekLosers(C, w)) C[u].loserWeeks.push(w);
  // Team-Monat: Bonus für jeden mit Eintrag, wenn am Ende der Etappe alle gezogenen Ziele erreicht sind
  TEAM = {};
  for (let e = 1; e <= NUM_ETAPPEN; e++) {
    const t = teamMonth(S, C, e); if (!t) continue;
    TEAM[e] = t;
    if (t.closed && t.reached) for (const u of Object.keys(t.by)) if (C[u] && !(C[u].finished && C[u].fw < etEndWeek(e))) C[u].teamPts[e] = CONFIG.teamPts;
  }
  return C;
}
function chTarget(ch) { return ch?.kind === 'daily' ? 7 : clamp(ch?.target || 1, 1, 7); }
function challengePoints(ch, n) {
  if (!ch || !n) return 0;
  if (ch.kind === 'daily') return Math.min(n, CONFIG.challengePts);
  const t = chTarget(ch); return Math.min(n, t) * Math.round(CONFIG.challengePts / t);
}
const chLabel = ch => ch.kind === 'daily' ? 'täglich' : chTarget(ch) + '× diese Woche';
function weekLosers(C, w) { // Letzte(r) einer abgeschlossenen Woche, nur wenn nicht alle gleich
  const r = rankWeek(C, w); if (r.length < 2) return [];
  const min = Math.min(...r.map(x => x.total)), max = Math.max(...r.map(x => x.total));
  return min === max ? [] : r.filter(x => x.total === min).map(x => x.uid);
}
function fees(p, e) { // e = Etappe oder null für gesamt
  const inE = w => e === null || etappeOf(w) === e;
  const einsatz = p.active && (e === null || etappeOf(p.js + 1) === e) ? CONFIG.einsatz : 0;
  // Ausstieg mit erreichtem Ziel: Einsatz zurück (in der Etappe des Ausstiegs), Strafen bis dahin bleiben im Topf
  const refund = p.active && p.finished && (e === null || etappeOf(Math.min(p.fw + 1, CONFIG.weeks)) === e) ? CONFIG.einsatz : 0;
  const missed = p.missedSlots.filter(inE).length, losers = p.loserWeeks.filter(inE).length, habitWeeks = p.missedHabitWeeks.filter(inE).length;
  const strafen = missed * CONFIG.strafe + losers * CONFIG.loserFee + habitWeeks * CONFIG.habitFee;
  return { einsatz, refund, missed, losers, habitWeeks, strafen, total: einsatz - refund + strafen };
}
const fmtDT = d => fmtD(d) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const exclusiveUntil = w => new Date(slotDeadline(w - 1).getTime() + CONFIG.chooseHours * 3600e3);
function tsNum(t) { if (!t) return 0; if (typeof t === 'number') return t; if (t.toMillis) return t.toMillis(); if (t.seconds) return t.seconds * 1000; return 0; }
function sortRank(arr) { return arr.sort((a, b) => b.total - a.total || b.latest - a.latest || a.name.localeCompare(b.name)); }
function rankWeek(C, w) {
  return sortRank(Object.values(C).filter(p => p.active && p.js < w && p.weeks[w] && !p.weeks[w].paused).map(p => ({ ...p.weeks[w], habits: p.weeks[w].habits + p.weeks[w].bonus, uid: p.uid, name: p.name, color: p.color, latest: p.latest, tasks: 0 })));
}
function rankRange(C, wFrom, wTo, etappen) {
  // Ausgestiegene nur in Etappen, die vor ihrem Ausstieg schon fertig waren (Gesamt: eigener Abschnitt "Ziel erreicht")
  return sortRank(Object.values(C).filter(p => p.active && p.js < wTo && !(p.finished && p.fw < wTo)).map(p => {
    const r = { uid: p.uid, name: p.name, color: p.color, latest: p.latest, weigh: 0, habits: 0, weekly: 0, team: 0, tasks: 0, missed: p.missed };
    for (let w = wFrom; w <= wTo; w++) if (p.weeks[w]) { r.weigh += p.weeks[w].weigh; r.habits += p.weeks[w].habits + p.weeks[w].bonus; r.weekly += p.weeks[w].weekly; }
    for (const e of etappen) { r.tasks += p.taskPts[e] || 0; r.team += p.teamPts[e] || 0; }
    r.total = r.weigh + r.habits + r.weekly + r.team + r.tasks;
    return r;
  }));
}
// Gesamt: Ausgestiegene nie (auch nicht mit Ausstieg am letzten Montag, finishedWeek = weeks), sie stehen unter "Ziel erreicht"
const rankTotal = C => rankRange(C, 1, CONFIG.weeks, Array.from({ length: NUM_ETAPPEN }, (_, i) => i + 1)).filter(r => !C[r.uid]?.finished);
const rankEtappe = (C, e) => rankRange(C, (e - 1) * CONFIG.etappeWeeks + 1, Math.min(e * CONFIG.etappeWeeks, CONFIG.weeks), [e]);
function pot(C) { const r = { total: 0, players: 0, refunds: 0, missed: 0, losers: 0, habitWeeks: 0 }; for (const p of Object.values(C)) if (p.active) { const f = fees(p, null); r.total += f.total; r.players++; r.refunds += f.refund ? 1 : 0; r.missed += f.missed; r.losers += f.losers; r.habitWeeks += f.habitWeeks; } return r; }
// eingefrorenes Ergebnis nach dem Ausstieg: "−15,2 % · Ziel nach 18 Wochen"
const frozenLine = p => `${tn(lossStr(p.wb[p.fw] ?? p.latest))} · Ziel nach ${wochen(p.goalWeek - p.js)}`;
const frozenPts = p => Object.values(p.weeks).reduce((s, w) => s + w.total, 0) + Object.values(p.taskPts).reduce((a, b) => a + b, 0) + Object.values(p.teamPts).reduce((a, b) => a + b, 0);
// Aussteigen nur mit dem aktuellen Wiegen: Montag vor 14 Uhr das heutige, sonst das vom letzten Montag (pausierte Montage
// werden übersprungen). Sonst fielen mit finishedWeek = altes Wiegen die Strafen der Wochen danach weg.
function exitSlot(me) {
  const d = dayIdx(); let r = d >= 0 && d % 7 === 0 && now() < slotDeadline(d / 7) ? d / 7 : lastClosedSlot();
  while (r > me.js && me.paused.includes(r)) r--;
  return me.wb[r] !== undefined && Math.max(...Object.keys(me.wb).map(Number)) === r ? r : null;
}
// Aussteigen geht, sobald das Ziel bei einem Wiegen erreicht war und das aktuelle Wiegen im Ziel-Band liegt
const canExit = me => !!me?.active && me.goalWeek !== null && !me.finished && !seasonOver() && exitSlot(me) !== null && me.latest >= me.goal - CONFIG.holdBand - 1e-9;
// Ziel erreicht, Aussteigen gerade nicht möglich, weil das aktuelle Wiegen fehlt
const exitWait = me => !!me?.active && me.goalWeek !== null && !me.finished && !seasonOver() && exitSlot(me) === null;
function weeklySetters(C, w) { // null = jeder, [] = noch offen
  if (w <= 1) return null;
  if (lastClosedSlot() < w - 1) return [];
  const r = rankWeek(C, w - 1); if (!r.length) return null;
  const min = Math.min(...r.map(x => x.total)); return r.filter(x => x.total === min).map(x => x.uid);
}
function canSetWeekly(S, C, w) {
  if (S.weekly[w] || w < 1 || w > CONFIG.weeks || C[S.me]?.finished) return false;
  const cw = curWeek();
  if (w === 1) return cw <= 1;
  if (cw !== w || now() < slotDeadline(w - 1)) return false; // erst nach dem Wiegen
  if (now() >= exclusiveUntil(w)) return true;                // danach: jeder, wer zuerst kommt
  const s = weeklySetters(C, w); return s === null || s.includes(S.me);
}
// Habits ändern: vor dem Start, in der 1. Woche jeder Etappe und vor dem eigenen Start (Spätstarter)
const habitsEditable = (js = 0) => { const cw = curWeek(); return cw === 0 || (cw <= CONFIG.weeks && ((cw - 1) % CONFIG.etappeWeeks === 0 || cw <= js)); };
const habitEtappe = js => Math.max(etappeOf(clamp(curWeek(), 1, CONFIG.weeks)), etappeOf(js + 1)); // für diese Etappe gilt eine Änderung jetzt
function taskEditable(e) { const cw = curWeek(); if (cw === 0) return e === 1; const end = Math.min(e * CONFIG.etappeWeeks, CONFIG.weeks); return (etappeOf(cw) === e && cw <= CONFIG.weeks) || (now() < slotDeadline(end)); }

/* ---------- Team-Monat ----------
   Jeder schlägt pro Etappe ein Ziel vor: "pro Person X pro Tag/Woche/Monat". Am ersten Montag der Etappe (Wiegeschluss)
   werden CONFIG.teamDraw Vorschläge zufällig, aber für alle gleich gezogen (Zufall aus der Etappe und den Vorschlägen).
   Das Teamziel = Satz pro Person × Spielerwochen in der Etappe (wer später einsteigt, zählt nur seine Wochen). */
const etFirstWeek = e => (e - 1) * CONFIG.etappeWeeks + 1;
const etEndWeek = e => Math.min(e * CONFIG.etappeWeeks, CONFIG.weeks);
const drawTime = e => slotDeadline(etFirstWeek(e) - 1);
const PERIOD = { day: 'Tag', week: 'Woche', month: 'Monat' };
const perWeek = i => (+i.per || 0) * (i.period === 'day' ? 7 : i.period === 'week' ? 1 : 1 / CONFIG.etappeWeeks);
function ideasFor(S, e) {
  const dt = drawTime(e).getTime();
  return Object.entries(S.teamideas || {}).filter(([, x]) => x.etappe === e && x.text)
    // nach der Ziehung eingereichte Vorschläge ignorieren (nur mit echter Uhrzeit prüfbar)
    .filter(([, x]) => NOW_OVERRIDE || !tsNum(x.ts) || tsNum(x.ts) <= dt + 5 * 60e3)
    .map(([id, x]) => ({ ...x, id })).sort((a, b) => a.id.localeCompare(b.id));
}
function drawIdeas(list, e) { // deterministisch: alle Geräte ziehen dieselben
  const r = rng('team-e' + e + '|' + list.map(x => x.id + x.text).join('|')), a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, CONFIG.teamDraw);
}
function teamMonth(S, C, e) {
  if (now() < drawTime(e)) return null;
  const tasks = drawIdeas(ideasFor(S, e), e); if (!tasks.length) return null;
  const w0 = etFirstWeek(e), w1 = etEndWeek(e), d0 = 7 * (w0 - 1), d1 = 7 * w1;
  let pw = 0; // Spielerwochen
  for (const p of Object.values(C)) if (p.active) for (let w = w0; w <= w1; w++) if (w > p.js && (!p.finished || w <= p.fw) && !p.weeks[w]?.paused) pw++;
  const by = {}, sums = {};
  for (const l of Object.values(S.teamlogs || {})) {
    if (!l.vals || l.day < d0 || l.day >= d1 || !C[l.uid]?.active || (C[l.uid].finished && l.day >= 7 * C[l.uid].fw)) continue;
    for (const t of tasks) {
      const raw = +l.vals[t.id] || 0, v = t.kind === 'count' ? (raw > 0 ? 1 : 0) : clamp(raw, 0, 1e6);
      if (!v) continue;
      sums[t.id] = (sums[t.id] || 0) + v; const b = (by[l.uid] ||= {}); b[t.id] = (b[t.id] || 0) + v;
    }
  }
  const items = tasks.map(t => { const target = Math.max(1, Math.ceil(perWeek(t) * pw - 1e-9)), sum = sums[t.id] || 0; return { ...t, target, sum, reached: sum >= target }; });
  return { e, items, by, pw, reached: items.every(i => i.reached), closed: lastClosedSlot() >= w1 };
}
const teamFmt = (g, v) => g.kind === 'count' ? `${nf(v)}×` : `${nf(v)}${g.unit ? ' ' + esc(g.unit) : ''}`;
const ideaRate = x => `${teamFmt(x, x.per)} pro Person und ${PERIOD[x.period] || 'Woche'}`;
const nextDrawE = () => { for (let e = 1; e <= NUM_ETAPPEN; e++) if (now() < drawTime(e)) return e; return null; }; // nächste Ziehung
function canSuggest(e) { // Vorschlag für Etappe e: ab Beginn der Vor-Etappe bis zur Ziehung
  return S.member && !C[S.me]?.finished && e >= 1 && e <= NUM_ETAPPEN && now() < drawTime(e) && (e === 1 || now() >= slotStart(etFirstWeek(e - 1) - 1)) && !S.teamideas['e' + e + '_' + S.me];
}
function teamEditable(d, js) { // eigener Wert für Tag d: Nachtragefenster wie Habits, bis zum Wiegeschluss nach der Etappe
  const today = dayIdx(), e = etappeOf(weekOfDay(d));
  return d >= 0 && d <= today && d >= today - CONFIG.backfillDays && d >= 7 * js && d < CONFIG.weeks * 7 && now() < slotDeadline(etEndWeek(e)) && !!TEAM[e];
}

/* ---------- Streak, Meilensteine, Aktivität ---------- */
/* Streak = Wochen am Stück mit allen 3 Wochenzielen. Die laufende Woche (und die Vorwoche, solange sie nachgetragen werden kann)
   zählt erst, wenn erledigt, bricht aber nicht. 1 Joker pro Etappe rettet die erste verpasste Woche, in der gerade eine Streak läuft. */
function streakOf(x) {
  const last = Math.min(curWeek(), CONFIG.weeks);
  let cur = 0, best = 0; const used = {};
  for (let w = x.js + 1; w <= last; w++) {
    const wk = x.weeks[w]; if (!wk) continue;
    if (wk.met) { best = Math.max(best, ++cur); continue; }
    if (!weekFinal(w) || wk.paused) continue; // läuft noch oder Pause
    const e = etappeOf(w);
    if (cur > 0 && used[e] === undefined) { used[e] = w; continue; }
    cur = 0;
  }
  const ce = etappeOf(clamp(curWeek(), 1, CONFIG.weeks));
  return { cur, best, joker: used[ce] === undefined, jokerWeek: used[ce] ?? null };
}
const wochen = n => n === 1 ? '1 Woche' : n + ' Wochen';
const MILESTONES = [
  { id: 'goal', cat: 'g', n: 0, label: 'Ziel erreicht' },
  { id: 'l2', cat: 'l', n: 2, label: '−2 %' }, { id: 'l5', cat: 'l', n: 5, label: '−5 %' }, { id: 'l7', cat: 'l', n: 7.5, label: '−7,5 %' }, { id: 'l10', cat: 'l', n: 10, label: '−10 %' },
  { id: 'w4', cat: 'w', n: 4, label: '4 Wochen ohne verpasstes Wiegen', short: '4 Wochen' },
  { id: 'w10', cat: 'w', n: 10, label: '10 Wochen ohne verpasstes Wiegen', short: '10 Wochen' },
  { id: 'w20', cat: 'w', n: 20, label: '20 Wochen ohne verpasstes Wiegen', short: '20 Wochen' },
  { id: 'sw4', cat: 's', n: 4, label: 'Streak 4 Wochen (alle Wochenziele)', short: '4-Wochen-Streak' },
  { id: 'sw12', cat: 's', n: 12, label: 'Streak 12 Wochen (alle Wochenziele)', short: '12-Wochen-Streak' },
].map(m => ({ ...m, test: x => m.cat === 'g' ? x.goalWeek !== null : (m.cat === 'l' ? x.bestLoss : m.cat === 'w' ? x.weighRun : x.streak.best) >= m.n - 1e-9 }));
const MS_BY = Object.fromEntries(MILESTONES.map(m => [m.id, m]));
const topMilestones = p => ['g', 'l', 'w', 's'].map(c => MILESTONES.filter(m => m.cat === c && p.ms.includes(m.id)).pop()).filter(Boolean);
function activity(ts) {
  if (!ts) return null;
  // echte Uhrzeit (eine simulierte Zeit im Testmodus würde sonst "seit 8 Tagen still" anzeigen); im Demo die Demo-Zeit
  const d = Math.max(0, dayIdx(DEMO ? now() : new Date()) - dayIdx(new Date(ts)));
  return d === 0 ? { t: 'heute aktiv' } : d === 1 ? { t: 'gestern aktiv' } : { t: `seit ${d} Tagen still`, still: true };
}

/* =====================================================================
   DATENSCHICHT: Demo (lokal) und Firebase
   ===================================================================== */
// Das Ziel (maxLossPct, max. Abnahme in % vom Startgewicht) steht öffentlich auf dem Spieler-Dokument: die anderen brauchen es für
// Haltephase und Ausstieg. Die kg-Werte bleiben privat (players/{uid}/private/weights, nur für den Besitzer).
const emptyState = () => ({ ready: false, synced: false, authed: false, member: false, me: null, players: {}, weighins: {}, habitlogs: {}, weekly: {}, weeklyDone: {}, tasks: {}, taskDone: {}, teamideas: {}, teamlogs: {}, habitok: {}, myWeights: {}, myPlan: {} });

function rng(seed) { let h = 1779033703 ^ seed.length; for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }

function makeDemoDB(emit) {
  const KEY = 'cdf-demo-v1';
  const ME = 'demo-me';
  const blank = () => ({ player: null, weighins: {}, habitlogs: {}, weekly: {}, weeklyDone: {}, tasks: {}, taskDone: {}, teamideas: {}, teamlogs: {}, habitok: {}, myWeights: {}, plan: {}, push: false, botPatch: {}, proofs: {}, hproofs: {} });
  let mine; try { mine = JSON.parse(LS.getItem(KEY)) || null; } catch { mine = null; }
  mine = { ...blank(), ...(mine || {}) };
  const save = () => LS.setItem(KEY, JSON.stringify(mine));
  const hb = (...a) => a.map(([name, target]) => ({ name, target }));
  const BASE = [
    { uid: 'bot-siggi', name: 'Siggi', start: 104.6, trend: 0.75, disc: 0.8, habits: hb(['Kochen statt Lieferdienst', 5], ['Keine Softdrinks', 7], ['1× 10 km laufen', 1]), joined: 1, idle: 2 / 24 },
    { uid: 'bot-julian', name: 'Julian', start: 91.2, trend: 0.55, disc: 0.65, habits: hb(['Training (min. 45 Min)', 3], ['Kein Alkohol', 5], ['Vor 0 Uhr ins Bett', 6]), joined: 2, idle: 3 },
  ];
  // ?bots=N: mehr simulierte Mitspieler (bis 20), um die Oberfläche mit vielen Leuten zu prüfen
  const EXTRA = ['Mehmet', 'Lena', 'Tobi', 'Kathi', 'Jonas', 'Ali', 'Sarah', 'Paul', 'Nico', 'Jana', 'Ben', 'Marie', 'Felix', 'Anna', 'Lukas', 'Mia', 'Emre', 'Tim'];
  const HAB = [hb(['8.000 Schritte', 5], ['Kein Zucker', 6], ['Vor 23 Uhr schlafen', 4]), hb(['Kein Bier unter der Woche', 4], ['30 Min Bewegung', 3], ['Gemüse zu jeder Mahlzeit', 5]), hb(['Treppe statt Aufzug', 7], ['Kein Snack nach 20 Uhr', 5], ['2× Krafttraining', 2])];
  const nBots = clamp(parseInt(QS.get('bots'), 10) || 2, 2, 2 + EXTRA.length);
  const BOTS = [...BASE, ...EXTRA.map((name, i) => ({ uid: 'bot-' + name.toLowerCase(), name, start: 78 + (i * 7.3) % 42, trend: .25 + (i * .37) % .65, disc: .4 + (i * .13) % .5, habits: HAB[i % 3], joined: 3 + i, idle: (i % 6) * .8 }))].slice(0, nBots);
  const WEEKLY_TXT = [{ text: 'Treppe statt Aufzug', kind: 'daily' }, { text: '2× Sport (min. 45 Min)', kind: 'count', target: 2 }, { text: 'Kein Lieferdienst', kind: 'daily' }, { text: '1× 5 km laufen', kind: 'count', target: 1 }, { text: '20 Min spazieren', kind: 'daily' }];
  const IDEAS = [
    { text: 'Schritte sammeln', kind: 'sum', per: 8000, period: 'day', unit: 'Schritte' },
    { text: 'Sport, mindestens 30 Min', kind: 'count', per: 3, period: 'week', unit: '' },
    { text: 'Laufen', kind: 'sum', per: 20, period: 'month', unit: 'km' },
    { text: 'Tage ohne Alkohol', kind: 'count', per: 5, period: 'week', unit: '' },
    { text: 'Liegestütze', kind: 'sum', per: 300, period: 'week', unit: 'Stück' },
    { text: 'Gemüse zu jeder Mahlzeit', kind: 'count', per: 4, period: 'week', unit: '' },
  ];
  function seed() {
    const S = { players: {}, weighins: {}, habitlogs: {}, weekly: {}, weeklyDone: {}, tasks: {}, taskDone: {}, teamideas: {}, teamlogs: {}, habitok: {} };
    const t = now(), tn = t.getTime() - 6e4, today = dayIdx(t), lc = lastClosedSlot(), os = openSlot();
    const past = ms => Math.min(ms, tn); // simulierte Zeitstempel nie in der Zukunft
    for (const b of BOTS) {
      S.players[b.uid] = { name: b.name, habits: b.habits, habitSets: { 1: b.habits }, joinedSlot: 0, joinedAt: b.joined, lastActive: t.getTime() - b.idle * DAY };
      // Siggi hat Extra-Habits, eins davon muss bestätigt werden (zum Ausprobieren der Bestätigen-Karte)
      if (b.uid === 'bot-siggi') S.players[b.uid].extraHabits = [{ name: 'Wohnung aufräumen', target: 3, confirm: true }, { name: '10 Min lesen', target: 5, confirm: false }];
      const r = rng(b.uid); let kg = b.start;
      for (let k = 0; k <= CONFIG.weeks; k++) {
        const due = k <= lc || (os === k && b.uid === 'bot-siggi');
        if (!due) break;
        if (k > 0) kg += -b.start * b.trend / 100 + (r() - 0.45) * 0.9;
        if (k > 0 && r() < 0.07) continue; // verpasst
        const ts = past(slotStart(k).getTime() + (6 + rng(b.uid + 'w' + k)() * 5) * 36e5);
        S.weighins[b.uid + '_' + k] = { uid: b.uid, slot: k, lossPct: Math.round((b.start - kg) / b.start * 10000) / 100, ts };
      }
      for (let d = 0; d <= today && d < CONFIG.weeks * 7; d++) {
        const rr = rng(b.uid + d), r2 = rng(b.uid + 'h' + d);
        // Wahrscheinlichkeit pro Tag passend zum Wochenziel (disc = Disziplin)
        const done = [...b.habits.map(h => rr() < Math.min(1, h.target / 7 * (b.disc + .35))), rr() < b.disc - .2];
        const late = d < today && r2() < .12; // manchmal am nächsten Morgen nachgetragen
        const ts = late ? dayDate(d + 1).getTime() + (7 + r2() * 4) * 36e5 : dayDate(d).getTime() + (d === today ? 7 + r2() * 15 : 18 + r2() * 5) * 36e5;
        if (ts > tn) continue; // heute erst, wenn es schon passiert ist
        S.habitlogs[b.uid + '_' + d] = { uid: b.uid, day: d, done, ts };
        if (b.uid === 'bot-siggi') {
          S.habitlogs[b.uid + '_' + d].extra = [rr() < .5, rr() < .7];
          if (S.habitlogs[b.uid + '_' + d].extra[0]) S.habitlogs[b.uid + '_' + d].pf = { x0: true }; // mit Foto (Gruppe bestätigt)
          // ältere Tage hat Julian schon bestätigt, die letzten 2 Tage warten noch
          if (S.habitlogs[b.uid + '_' + d].extra[0] && d < today - 1) S.habitok[`${b.uid}_${d}_x0`] = { uid: b.uid, day: d, h: 'x0', by: 'bot-julian', byName: 'Julian', ts };
        }
      }
    }
    for (let w = 1; w <= Math.min(curWeek(), CONFIG.weeks); w++) {
      if (mine.weekly[w]) continue;
      if (w === curWeek() && w > 1 && dayIdx() === 7 * (w - 1)) continue; // Montag: der Wochenletzte ist dran
      const ts = past(w === 1 ? dayDate(-2).getTime() + 20 * 36e5 : slotDeadline(w - 1).getTime() + (1 + (w % 3)) * 36e5);
      S.weekly[w] = { ...WEEKLY_TXT[(w - 1) % WEEKLY_TXT.length], setBy: w % 2 ? 'bot-julian' : 'bot-siggi', setByName: w % 2 ? 'Julian' : 'Siggi', ts };
    }
    // Team-Monat: die ersten Bots reichen Vorschläge ein, sobald das Fenster offen ist (bis zur Etappe nach der aktuellen)
    const ceT = curWeek() >= 1 ? etappeOf(Math.min(curWeek(), CONFIG.weeks)) : 0;
    for (let e = 1; e <= Math.min(ceT + 1, NUM_ETAPPEN); e++) BOTS.slice(0, 4).forEach((b, i) => {
      const from = e === 1 ? dayDate(-6).getTime() : slotStart(etFirstWeek(e - 1) - 1).getTime();
      const ts = from + (1 + i * 3 + (e % 3)) * DAY + 19 * 36e5;
      if (ts > tn) return;
      S.teamideas['e' + e + '_' + b.uid] = { ...IDEAS[(i + e * 2) % IDEAS.length], etappe: e, setBy: b.uid, setByName: b.name, ts };
    });
    const allIdeas = { ...S.teamideas, ...mine.teamideas };
    for (let e = 1; e <= ceT; e++) {
      if (now() < drawTime(e)) continue;
      const tasks = drawIdeas(ideasFor({ teamideas: allIdeas }, e), e); if (!tasks.length) continue;
      for (const b of BOTS) for (let d = 7 * (etFirstWeek(e) - 1); d < 7 * etEndWeek(e) && d < today; d++) {
        const rr = rng(b.uid + 't' + d), vals = {};
        for (const t of tasks) {
          const daily = perWeek(t) / 7, x = rr();
          if (t.kind === 'count') { if (x < daily * (b.disc + .35)) vals[t.id] = 1; }
          else if (x < .8) vals[t.id] = Math.round(daily / .8 * (b.disc + .45) * (.6 + rr() * .8));
        }
        if (Object.keys(vals).length) S.teamlogs[b.uid + '_' + d] = { uid: b.uid, day: d, etappe: e, vals };
      }
    }
    const ce = curWeek() >= 1 ? etappeOf(Math.min(curWeek(), CONFIG.weeks)) : 0;
    for (let e = 1; e <= ce; e++) {
      const e0 = 7 * CONFIG.etappeWeeks * (e - 1), into = today - e0, open = e === ce;
      const at = (dd, h) => past(dayDate(e0 + dd).getTime() + h * 36e5);
      const ta = 'e' + e + '_bot-siggi', tb = 'e' + e + '_bot-julian';
      S.tasks[ta] = { etappe: e, text: '2× 5 km laufen', createdBy: 'bot-siggi', createdByName: 'Siggi', ts: at(0, 19) };
      if (!open || into > 6) S.taskDone[ta + '_bot-siggi'] = { uid: 'bot-siggi', taskId: ta, confirmedBy: 'bot-julian', confirmedByName: 'Julian', ts: at(5, 20), confirmedAt: at(6, 8), proof: true, note: '5,3 km und 5,1 km, Screenshot von der Uhr' };
      if (!open || into > 10) {
        S.tasks[tb] = { etappe: e, text: '1 Stunde schwimmen', createdBy: 'bot-julian', createdByName: 'Julian', ts: at(1, 12) };
        S.taskDone[tb + '_bot-julian'] = { uid: 'bot-julian', taskId: tb, confirmedBy: null, ts: at(10, 18), proof: true, note: 'Hallenbad, 60 Min' };
      }
      // weitere Bots machen Siggis Aufgabe mit (nur bei ?bots=…)
      BOTS.slice(2).forEach((b, i) => {
        if (i % 3 || (open && into <= 8 + i)) return;
        S.taskDone[ta + '_' + b.uid] = { uid: b.uid, taskId: ta, confirmedBy: i % 2 ? null : 'bot-siggi', confirmedByName: i % 2 ? null : 'Siggi', ts: at(8 + (i % 5), 17), confirmedAt: i % 2 ? null : at(9 + (i % 5), 9), proof: true };
      });
    }
    return S;
  }
  function state() {
    const s = seed();
    const S = { ...emptyState(), ready: true, synced: true, authed: true, me: ME };
    S.member = !!mine.player;
    for (const k of ['players', 'weighins', 'habitlogs', 'weekly', 'weeklyDone', 'tasks', 'taskDone', 'teamideas', 'teamlogs', 'habitok']) S[k] = { ...s[k], ...(k === 'players' ? {} : mine[k] || {}) };
    if (mine.player) S.players[ME] = mine.player;
    for (const [u, x] of Object.entries(mine.botPatch || {})) if (S.players[u]) S.players[u] = { ...S.players[u], ...x }; // Admin-Nachtrag für Bots
    S.myWeights = { ...mine.myWeights }; S.myPlan = { ...(mine.plan || {}) };
    return S;
  }
  const ts = () => now().getTime();
  const S0 = () => state();
  const commit = () => { if (mine.player) mine.player.lastActive = ts(); save(); emit(state()); };
  setTimeout(() => emit(state()));
  return {
    demo: true, refresh: () => emit(state()),
    signIn() { }, signOut() { },
    reset() { LS.removeItem(KEY); for (const k of ['cdf-ms-', 'cdf-cel-', 'cdf-wrapped-']) LS.removeItem(k + ME); mine = blank(); commit(); },
    async register(d) { mine.player = { name: d.name, habits: d.habits, habitSets: d.habitSets, extraHabits: d.extraHabits || [], maxLossPct: d.maxLossPct, joinedSlot: d.joinedSlot, joinedAt: Date.now(), invite: 'DEMO' }; commit(); },
    async updatePlayer(d) { Object.assign(mine.player, d); commit(); },
    async savePlan(d) { mine.plan = { ...(mine.plan || {}), ...d }; commit(); },
    async finish(fw) { Object.assign(mine.player, { status: 'finished', finishedWeek: fw, finishedAt: ts() }); commit(); },
    // Admin: Nachtrag erlauben (lateUntil in ms, lateSlot, ggf. joinedSlot zurück)
    async setLate(uid, d) { if (uid === ME) Object.assign(mine.player, d); else mine.botPatch = { ...(mine.botPatch || {}), [uid]: { ...(mine.botPatch?.[uid] || {}), ...d } }; commit(); },
    async saveWeigh(slot, kg, lossPct, player) { mine.weighins[ME + '_' + slot] = { uid: ME, slot, lossPct, ts: ts() }; mine.myWeights[slot] = kg; if (player) Object.assign(mine.player, player); commit(); },
    // proof: { key, img } = Haken mit Foto (Gruppe bestätigt), { key, del: true } = Haken zurück, Foto weg
    async setHabit(day, done, extra, proof) {
      const id = ME + '_' + day, pf = { ...(mine.habitlogs[id]?.pf || {}) };
      mine.hproofs ||= {};
      if (proof?.img) { pf[proof.key] = true; mine.hproofs[id + '_' + proof.key] = { uid: ME, day, key: proof.key, img: proof.img.url, w: proof.img.w, h: proof.img.h, ts: ts() }; }
      else if (proof?.del) { delete pf[proof.key]; delete mine.hproofs[id + '_' + proof.key]; }
      mine.habitlogs[id] = { uid: ME, day, done, ...(extra ? { extra } : {}), ...(Object.keys(pf).length ? { pf } : {}), ts: ts() }; commit();
    },
    // Haken eines anderen bestätigen (on) oder Bestätigung zurücknehmen
    async confirmHabit(uid, day, h, on) { const id = `${uid}_${day}_${h}`; if (on) mine.habitok[id] = { uid, day, h, by: ME, byName: mine.player.name, ts: ts() }; else delete mine.habitok[id]; commit(); },
    // Demo: Julian bestätigt eigene Haken mit Bestätigungspflicht nach ein paar Sekunden
    autoConfirm(day, h) { setTimeout(() => { const id = `${ME}_${day}_${h}`; mine.habitok ||= {}; if (mine.habitok[id]) return; mine.habitok[id] = { uid: ME, day, h, by: 'bot-julian', byName: 'Julian', ts: ts() }; commit(); toast('Julian hat deinen Haken bestätigt.'); }, 3000); },
    async setWeekly(w, text, kind, target) { mine.weekly[w] = { text, kind, target, setBy: ME, setByName: mine.player.name, ts: ts() }; commit(); },
    async addTask(e, text) { const id = 'e' + e + '_' + ME; mine.tasks[id] = { etappe: e, text, createdBy: ME, createdByName: mine.player.name, ts: ts() }; commit(); },
    async deleteTask(id) { delete mine.tasks[id]; for (const k of Object.keys(mine.taskDone)) if (k.startsWith(id + '_')) delete mine.taskDone[k]; commit(); },
    // Erledigt melden mit Foto (auch erneut nach einer Ablehnung). Demo: Julian prüft nach ein paar Sekunden.
    async reportTask(id, img, note) {
      const k = id + '_' + ME;
      mine.proofs ||= {}; mine.proofs[k] = { uid: ME, taskId: id, img: img.url, w: img.w, h: img.h, ts: ts() };
      mine.taskDone[k] = { uid: ME, taskId: id, confirmedBy: null, confirmedByName: null, ts: ts(), note: note || '', proof: true };
      commit();
      setTimeout(() => { const td = mine.taskDone[k]; if (td && !td.confirmedBy && !td.rejectedBy) { Object.assign(td, { confirmedBy: 'bot-julian', confirmedByName: 'Julian', confirmedAt: ts() }); commit(); toast('Julian hat deine Aufgabe bestätigt.'); } }, 2500);
    },
    async withdrawTask(id) { const k = id + '_' + ME; delete mine.taskDone[k]; if (mine.proofs) delete mine.proofs[k]; commit(); },
    async rejectTask(tdId, reason) {
      const r = { rejectedBy: ME, rejectedByName: mine.player.name, rejectedAt: ts(), rejectReason: reason || '' };
      if (mine.taskDone[tdId]) Object.assign(mine.taskDone[tdId], r); else { const s = seed().taskDone[tdId]; if (s) mine.taskDone[tdId] = { ...s, ...r }; }
      commit();
    },
    // Foto laden (Bots: erzeugtes Platzhalterbild, keine echten Fotos)
    async loadProof(tdId) {
      if (tdId.startsWith('h:')) { const k = tdId.slice(2), m = mine.hproofs?.[k]; if (m) return m; const p = parseHp(k); return p && S0().habitlogs[p.uid + '_' + p.day]?.pf?.[p.key] ? demoProof(k, 'Demo-Beweisfoto') : null; }
      const m = mine.proofs?.[tdId]; if (m) return m; const td = S0().taskDone[tdId]; return td?.proof ? demoProof(tdId, S.tasks[td.taskId]?.text || '') : null;
    },
    async confirmTask(tdId) {
      const td = mine.taskDone[tdId] || null;
      const c = { confirmedBy: ME, confirmedByName: mine.player.name, confirmedAt: ts() };
      if (td) Object.assign(td, c);
      else { // Bot-Eintrag: als eigene Kopie übernehmen
        const s = seed().taskDone[tdId]; if (s) mine.taskDone[tdId] = { ...s, ...c };
      }
      commit();
    },
    async addTeamIdea(e, d) { mine.teamideas['e' + e + '_' + ME] = { ...d, etappe: e, setBy: ME, setByName: mine.player.name, ts: ts() }; commit(); },
    async delTeamIdea(id) { delete mine.teamideas[id]; commit(); },
    async setTeamLog(day, etappe, vals) { mine.teamlogs[ME + '_' + day] = { uid: ME, day, etappe, vals }; commit(); },
    pushState: () => mine.push ? 'on' : 'off',
    async enablePush() { mine.push = true; commit(); toast('Demo: Erinnerungen sind nur simuliert, es kommt nichts an.'); },
    async disablePush() { mine.push = false; commit(); toast('Erinnerungen aus.'); },
  };
}

// Service Worker (Push + installierbare App). Pfad relativ, damit er unter /fettsaecke/ läuft.
let SW = null;
function swReady() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(undefined);
  return SW ||= navigator.serviceWorker.register('firebase-messaging-sw.js').then(() => navigator.serviceWorker.ready);
}

async function makeFirebaseDB(cfg, emit) {
  const base = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [A, Au, F] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  const app = A.initializeApp(cfg);
  const auth = Au.getAuth(app);
  const db = F.getFirestore(app);
  let S = emptyState(); let unsubs = []; let allSubbed = false; let gen = 0;
  const fire = () => emit({ ...S });
  const fail = e => { console.error(e); toast(e.code === 'permission-denied' ? 'Keine Berechtigung (Regeln/Zeitfenster).' : 'Fehler: ' + (e.message || e)); };
  function subscribeAll() {
    if (allSubbed) return; allSubbed = true;
    // erst rendern/automatisch handeln, wenn ALLE Daten einmal geladen sind
    const need = new Set(['players', 'weighins', 'habitlogs', 'weekly', 'tasks', 'taskDone', 'teamideas', 'teamlogs', 'habitok', 'private']);
    const got = n => { if (need.delete(n) && need.size === 0) S.synced = true; };
    const my = gen;
    // Ein Listener, der mit einem Fehler abbricht, meldet sich nie wieder. Direkt nach der Anmeldung kann das passieren
    // (die Regeln sehen das neue Spieler-Dokument noch nicht) -> dann nach kurzer Pause neu abonnieren statt ewig "Lade…".
    const retry = (name, n, again) => { if (my !== gen) return false; if (n >= 6) return false; setTimeout(() => { if (my === gen) again(n + 1); }, 800 * (n + 1)); return true; };
    // optional = neue Sammlungen: fehlen die Regeln noch, bleibt die App trotzdem benutzbar
    // serverTimestamps 'estimate': eigene, noch nicht bestätigte Zeitstempel sind sofort da (Feed-Reihenfolge)
    const col = (name, optional, n = 0) => unsubs.push(F.onSnapshot(F.collection(db, name), qs => { const o = {}; qs.forEach(d => o[d.id] = d.data({ serverTimestamps: 'estimate' })); S[name] = o; if (name === 'players' && !o[S.me] && S.players[S.me]) o[S.me] = S.players[S.me]; got(name); fire(); },
      e => {
        console.warn(name, e.code);
        if (e.code === 'permission-denied' && !S.synced && retry(name, n, k => col(name, optional, k))) return;
        if (optional) { S[name] = {}; got(name); fire(); } else { fail(e); if (!S.synced) { S.loadError = true; fire(); } }
      }));
    ['players', 'weighins', 'habitlogs', 'weekly', 'tasks', 'taskDone'].forEach(n => col(n));
    ['teamideas', 'teamlogs', 'habitok'].forEach(n => col(n, true));
    const priv = (n = 0) => unsubs.push(F.onSnapshot(F.doc(db, 'players', S.me, 'private', 'weights'), s => {
      const d = s.exists() ? s.data() : {};
      S.myWeights = d.slots || {}; S.myPlan = { estKg: d.estKg, targetKg: d.targetKg };
      got('private'); fire();
    }, e => { if (!retry('private', n, priv)) { fail(e); S.loadError = true; fire(); } }));
    priv();
  }
  Au.onAuthStateChanged(auth, user => {
    unsubs.forEach(u => u()); unsubs = []; allSubbed = false; gen++; S = emptyState();
    if (!user) { S.ready = true; fire(); return; }
    S.authed = true; S.me = user.uid; S.displayName = user.displayName || '';
    if (LS.getItem('cdf-push-' + user.uid)) messaging().catch(() => { });
    // includeMetadataChanges: erst alles andere abonnieren, wenn das eigene Spieler-Dokument auf dem Server liegt.
    // Sonst lehnen die Regeln (member() = Spieler-Dokument existiert) direkt nach dem Beitreten alle Abfragen ab.
    unsubs.push(F.onSnapshot(F.doc(db, 'players', user.uid), { includeMetadataChanges: true }, snap => {
      if (snap.exists()) { S.players = { ...S.players, [user.uid]: snap.data({ serverTimestamps: 'estimate' }) }; S.member = true; if (!snap.metadata.hasPendingWrites) subscribeAll(); }
      else S.member = false;
      S.ready = true; fire();
    }, e => { S.ready = true; fail(e); fire(); }));
  });
  const me = () => S.me;
  // "zuletzt aktiv": beim Öffnen und nach eigenen Schreibvorgängen, höchstens alle CONFIG.activeEveryMin Minuten
  let lastTouch = 0;
  const touch = () => {
    if (!S.member) return;
    const t = Date.now(), k = 'cdf-active-' + S.me;
    if (t - Math.max(lastTouch, +LS.getItem(k) || 0, tsNum(S.players[S.me]?.lastActive)) < CONFIG.activeEveryMin * 60e3) return;
    lastTouch = t; LS.setItem(k, String(t));
    F.updateDoc(F.doc(db, 'players', S.me), { lastActive: F.serverTimestamp() }).catch(e => console.warn('lastActive', e.code));
  };
  const wrap = p => p.then(r => { touch(); return r; }, e => { fail(e); throw e; });
  // Push (Firebase Cloud Messaging)
  let msg = null;
  async function messaging() {
    if (msg) return msg;
    const M = await import(base + 'firebase-messaging.js');
    if (!(await M.isSupported())) return null;
    msg = { M, m: M.getMessaging(app) };
    M.onMessage(msg.m, p => toast([p.notification?.title, p.notification?.body].filter(Boolean).join(': ')));
    return msg;
  }
  const pushKey = () => 'cdf-push-' + S.me;
  // App wieder im Vordergrund (Handy entsperrt, Tab gewechselt) zählt auch als aktiv
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.synced) touch(); });
  return {
    demo: false,
    refresh: fire,
    touch: () => { if (S.synced) touch(); },
    async signIn() { const prov = new Au.GoogleAuthProvider(); try { await Au.signInWithPopup(auth, prov); } catch (e) { if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') await Au.signInWithRedirect(auth, prov); else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') fail(e); } },
    signOut: () => Au.signOut(auth),
    async register(d) {
      await F.setDoc(F.doc(db, 'players', me()), { name: d.name, habits: d.habits, habitSets: d.habitSets, extraHabits: d.extraHabits || [], maxLossPct: d.maxLossPct, joinedSlot: d.joinedSlot, joinedAt: F.serverTimestamp(), lastActive: F.serverTimestamp(), invite: d.invite }).catch(e => { if (e.code === 'permission-denied') toast('Einladungscode falsch.'); else fail(e); throw e; });
    },
    updatePlayer: d => wrap(F.updateDoc(F.doc(db, 'players', me()), d)),
    // Zielgewicht und ungefähres Gewicht bei der Anmeldung: privat, wie die kg-Werte
    savePlan: d => wrap(F.setDoc(F.doc(db, 'players', me(), 'private', 'weights'), d, { merge: true })),
    // Ausstieg mit erreichtem Ziel (einmalig, die Regeln lassen es nicht rückgängig machen)
    finish: fw => wrap(F.updateDoc(F.doc(db, 'players', me()), { status: 'finished', finishedWeek: fw, finishedAt: F.serverTimestamp() })),
    // Admin: Nachtrag erlauben (die Regeln lassen nur Admins lateUntil/lateSlot schreiben und joinedSlot auf lateSlot setzen)
    setLate: (uid, d) => wrap(F.updateDoc(F.doc(db, 'players', uid), { ...d, lateUntil: F.Timestamp.fromMillis(d.lateUntil) })),
    saveWeigh(slot, kg, lossPct, player) { // player: z. B. { maxLossPct } beim Startgewicht, im selben Schreibvorgang
      const b = F.writeBatch(db);
      if (player) b.update(F.doc(db, 'players', me()), player);
      b.set(F.doc(db, 'weighins', me() + '_' + slot), { uid: me(), slot, lossPct, ts: F.serverTimestamp() });
      b.set(F.doc(db, 'players', me(), 'private', 'weights'), { slots: { [slot]: kg } }, { merge: true });
      return wrap(b.commit());
    },
    // ts nur für die Reihenfolge im Liveticker (die Regeln prüfen nur uid/day/done)
    // proof: { key, img } = Haken mit Foto (habitproofs/<uid>_<Tag>_<Schlüssel>), { key, del: true } = Haken zurück, Foto weg.
    // pf im Tages-Dokument merkt sich, zu welchen Haken es ein Foto gibt (Fotos selbst werden nicht abonniert).
    setHabit(day, done, extra, proof) {
      const id = me() + '_' + day, pf = { ...(S.habitlogs[id]?.pf || {}) }, b = F.writeBatch(db);
      if (proof?.img) { pf[proof.key] = true; b.set(F.doc(db, 'habitproofs', id + '_' + proof.key), { uid: me(), day, key: proof.key, img: proof.img.url, w: proof.img.w, h: proof.img.h, ts: F.serverTimestamp() }); }
      else if (proof?.del) { delete pf[proof.key]; b.delete(F.doc(db, 'habitproofs', id + '_' + proof.key)); }
      b.set(F.doc(db, 'habitlogs', id), { uid: me(), day, done, ...(extra ? { extra } : {}), ...(Object.keys(pf).length ? { pf } : {}), ts: F.serverTimestamp() });
      return wrap(b.commit());
    },
    confirmHabit: (uid, day, h, on) => wrap(on ? F.setDoc(F.doc(db, 'habitok', `${uid}_${day}_${h}`), { uid, day, h, by: me(), byName: S.players[me()]?.name || '', ts: F.serverTimestamp() })
      : F.deleteDoc(F.doc(db, 'habitok', `${uid}_${day}_${h}`))),
    setWeekly: (w, text, kind, target) => F.setDoc(F.doc(db, 'weekly', String(w)), { text, kind, target, setBy: me(), setByName: S.players[me()]?.name || '', ts: F.serverTimestamp() }).then(touch, e => { toast(e.code === 'permission-denied' ? 'Zu spät, jemand anderes war schneller.' : 'Fehler: ' + e.message); throw e; }),
    addTask: (e, text) => wrap(F.setDoc(F.doc(db, 'tasks', 'e' + e + '_' + me()), { etappe: e, text, createdBy: me(), createdByName: S.players[me()]?.name || '', ts: F.serverTimestamp() })),
    deleteTask: id => wrap(F.deleteDoc(F.doc(db, 'tasks', id))),
    // Erledigt melden: Foto (proofs/<id>) und Meldung in einem Schreibvorgang. Nach einer Ablehnung: neues Foto, Ablehnung weg.
    reportTask(id, img, note) {
      const k = id + '_' + me(), td = S.taskDone[k], b = F.writeBatch(db);
      b.set(F.doc(db, 'proofs', k), { uid: me(), taskId: id, img: img.url, w: img.w, h: img.h, ts: F.serverTimestamp() });
      if (td && td.rejectedBy) b.update(F.doc(db, 'taskDone', k), { rejectedBy: null, rejectedByName: null, rejectedAt: null, rejectReason: null, ts: F.serverTimestamp(), note: note || '', proof: true });
      else b.set(F.doc(db, 'taskDone', k), { uid: me(), taskId: id, confirmedBy: null, confirmedByName: null, ts: F.serverTimestamp(), note: note || '', proof: true });
      return wrap(b.commit());
    },
    withdrawTask(id) { // zurückziehen (nur unbestätigt), Foto mit weg
      const k = id + '_' + me(), b = F.writeBatch(db);
      b.delete(F.doc(db, 'taskDone', k)); if (S.taskDone[k]?.proof) b.delete(F.doc(db, 'proofs', k));
      return wrap(b.commit());
    },
    rejectTask: (tdId, reason) => wrap(F.updateDoc(F.doc(db, 'taskDone', tdId), { rejectedBy: me(), rejectedByName: S.players[me()]?.name || '', rejectedAt: F.serverTimestamp(), rejectReason: reason || '' })),
    // Fotos werden nicht abonniert (groß), sondern erst geladen, wenn jemand sie ansieht
    async loadProof(id) { const h = id.startsWith('h:'), d = await F.getDoc(F.doc(db, h ? 'habitproofs' : 'proofs', h ? id.slice(2) : id)); return d.exists() ? d.data() : null; },
    async confirmTask(tdId) {
      const ref = F.doc(db, 'taskDone', tdId), d = { confirmedBy: me(), confirmedByName: S.players[me()]?.name || '' };
      // confirmedAt (Zeitpunkt für den Liveticker) braucht die aktuellen Regeln.
      // Sind die noch nicht veröffentlicht, lehnt Firestore ab -> ohne Zeitpunkt noch einmal.
      try { await F.updateDoc(ref, { ...d, confirmedAt: F.serverTimestamp() }); touch(); }
      catch (e) { if (e.code !== 'permission-denied') { fail(e); throw e; } await wrap(F.updateDoc(ref, d)); }
    },
    addTeamIdea: (e, d) => F.setDoc(F.doc(db, 'teamideas', 'e' + e + '_' + me()), { ...d, etappe: e, setBy: me(), setByName: S.players[me()]?.name || '', ts: F.serverTimestamp() }).then(touch, x => { toast(x.code === 'permission-denied' ? 'Geht nicht: Du hast schon einen Vorschlag oder die Ziehung war schon.' : 'Fehler: ' + x.message); throw x; }),
    delTeamIdea: id => wrap(F.deleteDoc(F.doc(db, 'teamideas', id))),
    setTeamLog: (day, etappe, vals) => wrap(F.setDoc(F.doc(db, 'teamlogs', me() + '_' + day), { uid: me(), day, etappe, vals })),
    pushState: () => LS.getItem(pushKey()) ? 'on' : 'off',
    async enablePush() {
      if (!CONFIG.vapidKey) return toast('Erinnerungen sind noch nicht eingerichtet: vapidKey fehlt in CONFIG (siehe README).');
      const x = await messaging().catch(() => null); if (!x) return toast('Dieser Browser kann keine Push-Nachrichten empfangen.');
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return toast('Benachrichtigungen sind blockiert. Erlaube sie in den Browser-Einstellungen.');
      const token = await x.M.getToken(x.m, { vapidKey: CONFIG.vapidKey, serviceWorkerRegistration: await swReady() });
      await F.setDoc(F.doc(db, 'players', me(), 'private', 'tokens'), { tokens: { [token]: { ts: F.serverTimestamp(), ua: navigator.userAgent.slice(0, 120) } } }, { merge: true });
      LS.setItem(pushKey(), token); fire(); toast('Erinnerungen sind auf diesem Gerät aktiv.');
    },
    async disablePush() {
      const token = LS.getItem(pushKey()); LS.removeItem(pushKey());
      if (token) {
        try { const x = await messaging(); if (x) await x.M.deleteToken(x.m); } catch { }
        await F.updateDoc(F.doc(db, 'players', me(), 'private', 'tokens'), new F.FieldPath('tokens', token), F.deleteField()).catch(() => { });
      }
      fire(); toast('Erinnerungen aus.');
    },
  };
}

/* =====================================================================
   UI
   ===================================================================== */
let S = emptyState(), C = {}, DB = null, CHARTS = {};
const UI = { tab: 'heute', rankMode: 'gesamt', rankWeek: null, rankEtappe: null, etView: null, habitWeek: null, chartTable: false, kgTable: false, modal: null, feedN: null, tmDay: null, obStep: 0, obDone: false, drafts: {}, force: new Set() };
// Desktop: Seitenleiste, "Ich" und "Verlauf" sind ein Tab
const DESK = matchMedia('(min-width:1025px)');
const isDesk = () => DESK.matches;
const viewTab = () => isDesk() && UI.tab === 'verlauf' ? 'ich' : UI.tab;
DESK.addEventListener?.('change', () => { if (S.ready) render(); });
const LOAD_T0 = Date.now();
let pendingRender = false, bumping = false, lastTab = null, tabsKey = '';
const TABS = [['heute', 'Heute'], ['ranking', 'Ranking'], ['challenges', 'Challenges'], ['verlauf', 'Verlauf'], ['ich', 'Ich'], ['regeln', 'Regeln']];
const TAB_KEYS = TABS.map(t => t[0]);
const initial = n => esc(String(n || '?').trim().slice(0, 1).toUpperCase() || '?');
const pct = x => fmt1(x).replace(/,0$/, '');
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function onState(ns) {
  S = ns;
  C = compute(S);
  // Startgewicht verpasst? -> automatisch nächsten Montag starten.
  // Mit Firebase nach der echten Uhrzeit: eine simulierte Zeit im Testmodus (?now=) würde joinedSlot sonst dauerhaft verschieben
  // (die Regeln lassen es nur steigen).
  const p = S.players[S.me], tj = DEMO ? now() : new Date();
  // Nicht, solange ein Admin einen Nachtrag erlaubt hat (lateUntil): dann darf das Startgewicht noch kommen.
  if (S.member && S.synced && p && !C[S.me]?.active && S.myWeights[p.joinedSlot || 0] === undefined && slotDeadline(p.joinedSlot || 0) <= tj && !bumping && !lateOpen(p)) {
    const k = nextJoinSlot(tj);
    if (k !== null && k > (p.joinedSlot || 0)) { bumping = true; DB.updatePlayer({ joinedSlot: k }).finally(() => bumping = false); }
  }
  checkMilestones();
  checkWrapped();
  checkOnboarding();
  render();
}

/* ---------- Meilensteine, Feiern, Saisonrückblick ---------- */
function seenList(key, cur) { // neue Einträge seit dem letzten Mal; beim allerersten Mal still übernehmen
  const raw = LS.getItem(key);
  let seen; try { seen = raw === null ? null : JSON.parse(raw) || []; } catch { seen = []; }
  if (seen === null) { LS.setItem(key, JSON.stringify(cur)); return []; }
  const fresh = cur.filter(x => !seen.includes(x));
  if (fresh.length) LS.setItem(key, JSON.stringify([...new Set([...seen, ...cur])]));
  return fresh;
}
// Konfetti bei jeder 5 % vom Startgewicht (bester Wert) und beim eigenen Ziel
function celebrationMarks(me) {
  const out = [];
  for (let n = 5; n <= me.bestLoss + 1e-9; n += 5) out.push('l' + n);
  if (me.goalWeek !== null) out.push('goal' + me.goal);
  return out;
}
function checkMilestones() { // einmaliger Toast (und Konfetti), wenn etwas Neues dazukommt
  const me = C[S.me]; if (!S.member || !S.synced || !me) return;
  const fresh = seenList('cdf-ms-' + S.me, me.ms);
  const cel = seenList('cdf-cel-' + S.me, celebrationMarks(me));
  if (!fresh.length && !cel.length) return;
  const msgs = fresh.filter(id => id !== 'goal').map(id => MS_BY[id].label);
  for (const m of cel) {
    if (m.startsWith('goal')) msgs.unshift(`Ziel erreicht: −${pct(me.goal)} % vom Startgewicht`);
    else if (!fresh.includes(m)) msgs.push(`−${m.slice(1)} % vom Startgewicht`);
  }
  // kurz nach der Bestätigung des Speicherns zeigen, sonst überschreibt die sie
  setTimeout(() => { toast((fresh.some(id => id !== 'goal') ? 'Meilenstein erreicht: ' : '') + msgs.join(', ')); if (cel.length) celebrate(); }, 1600);
}
function celebrate() {
  if (reducedMotion()) return;
  let fx = document.getElementById('fx');
  if (!fx) { fx = document.createElement('div'); fx.id = 'fx'; fx.className = 'fx'; fx.setAttribute('aria-hidden', 'true'); document.body.appendChild(fx); }
  const cols = ['var(--lime)', 'var(--pink)', 'var(--cyan)', 'var(--blood)', '#fff'];
  const r = Math.random;
  fx.innerHTML = Array.from({ length: 90 }, (_, i) => `<i style="--x:${(r() * 100).toFixed(1)}vw;--dx:${((r() - .5) * 40).toFixed(1)}vw;--r:${Math.round(r() * 1080 - 540)}deg;--d:${(1.8 + r() * 1.6).toFixed(2)}s;--delay:${(r() * .4).toFixed(2)}s;--w:${4 + Math.round(r() * 6)}px;background:${cols[i % cols.length]}"></i>`).join('');
  clearTimeout(celebrate._t); celebrate._t = setTimeout(() => { fx.innerHTML = ''; }, 4200);
}
function checkOnboarding() { // Einführung einmal nach dem Beitreten (bzw. für alle, die sie noch nicht gesehen haben)
  const p = S.players[S.me];
  if (!S.member || !S.synced || !p || p.onboardingDone || UI.obDone || UI.modal) return;
  UI.modal = 'onboarding'; UI.obStep = 0;
}
function closeModal() {
  if (UI.modal === 'onboarding') { UI.obDone = true; if (!S.players[S.me]?.onboardingDone) DB.updatePlayer({ onboardingDone: true }).catch(() => { }); }
  UI.modal = null; renderModal();
}
function checkWrapped() { // Saisonrückblick einmal automatisch öffnen, danach per Knopf
  const me = C[S.me];
  if (!S.member || !S.synced || !me?.active || me.finished || !seasonOver() || UI.modal) return;
  const k = 'cdf-wrapped-' + S.me; if (LS.getItem(k)) return;
  LS.setItem(k, '1'); UI.modal = 'wrapped';
}

/* ---------- Formulare: Eingaben überleben das Neuzeichnen ----------
   render() baut #app bei jedem Daten-Update (Firestore-Snapshot, 60-s-Takt) neu. Damit halb ausgefüllte Felder nicht verschwinden:
   1. Jede Eingabe landet in UI.drafts (Schlüssel = data-draft oder id). Gelöscht wird ein Entwurf erst nach erfolgreichem
      Speichern (formSaved) oder wenn das Feld wieder seinen Ausgangswert hat.
   2. Karten mit data-form, in denen gerade etwas eingegeben wird (Fokus in einem Feld oder geänderter Wert), bleiben beim
      Neuzeichnen als Knoten stehen; nur die Knoten drumherum werden ersetzt (morph). So bleiben Fokus, Cursor und Tastatur.
      UI.force (Schlüssel) zeichnet eine Karte trotzdem neu, z. B. beim Blättern innerhalb der Karte.
   3. Nach jedem Neuzeichnen kommen die Entwürfe zurück in die neuen Felder, Fokus und Cursor ebenso. */
const FIELD = 'input:not([type=file]), select, textarea';
const NO_DRAFT = new Set(['demoTime', 'testTime', 'tmDay']);
const fkey = el => el.dataset?.draft || el.id || '';
const isBox = el => el.type === 'checkbox' || el.type === 'radio';
const fval = el => isBox(el) ? el.checked : el.value;
function fdirty(el) {
  if (NO_DRAFT.has(fkey(el)) || el.disabled) return false;
  if (isBox(el)) return el.checked !== el.defaultChecked;
  if (el.tagName === 'SELECT') { const di = [...el.options].findIndex(o => o.defaultSelected); return el.selectedIndex !== (di < 0 ? 0 : di); }
  return el.value !== el.defaultValue;
}
function freset(el) { if (isBox(el)) el.checked = el.defaultChecked; else if (el.tagName === 'SELECT') { const di = [...el.options].findIndex(o => o.defaultSelected); el.selectedIndex = di < 0 ? 0 : di; } else el.value = el.defaultValue; }
// Extra-Habit-Zeilen (ohne ids): die ganze Liste als ein Entwurf
const xRows = xl => [...xl.querySelectorAll('.xrow')].map(r => ({ n: r.querySelector('input.inp').value, t: +r.querySelector('select').value || 3, c: !!r.querySelector('.hconf input')?.checked, s: r.dataset.slot !== undefined ? +r.dataset.slot : null }));
const xKey = xl => 'xl:' + xl.dataset.xlist;
function draftList(xl) { const cur = JSON.stringify(xRows(xl)); if (cur !== xl.dataset.def) UI.drafts[xKey(xl)] = cur; else delete UI.drafts[xKey(xl)]; }
function draftCapture(el) {
  const k = fkey(el), xl = el.closest?.('[data-xlist]');
  if (xl) { draftList(xl); return; }
  if (!k || NO_DRAFT.has(k)) return;
  if (fdirty(el)) UI.drafts[k] = fval(el); else delete UI.drafts[k];
}
for (const t of ['input', 'change']) document.addEventListener(t, e => { if (e.target.matches?.(FIELD) && e.target.closest('#app, #modal')) draftCapture(e.target); }, true);
const focusField = () => { const a = document.activeElement; return a && a.matches?.(FIELD + ', [data-dial]') ? a : null; };
function formBusy(f) {
  if (UI.force.has(f.dataset.form)) return false;
  const a = focusField(); if (a && f.contains(a)) return true;
  return [...f.querySelectorAll(FIELD)].some(fdirty) || [...f.querySelectorAll('[data-xlist]')].some(xl => UI.drafts[xKey(xl)] !== undefined);
}
function restoreDrafts(root) {
  if (!Object.keys(UI.drafts).length) return;
  for (const xl of root.querySelectorAll('[data-xlist]')) {
    const d = UI.drafts[xKey(xl)]; if (d === undefined || xl.contains(document.activeElement) || JSON.stringify(xRows(xl)) === d) continue;
    let rows; try { rows = JSON.parse(d); } catch { continue; }
    xl.innerHTML = rows.slice(0, EXTRA_MAX).map(r => extraRow(xl.dataset.xlist, 0, { name: r.n, target: r.t, confirm: r.c, i: Number.isInteger(r.s) ? r.s : undefined })).join('');
    const add = root.querySelector(`[data-act=xAdd][data-pre="${xl.dataset.xlist}"]`); if (add) add.hidden = rows.length >= EXTRA_MAX;
  }
  for (const el of root.querySelectorAll(FIELD)) {
    const k = fkey(el); if (!k || !(k in UI.drafts) || el.disabled || el === document.activeElement || el.closest('[data-xlist]')) continue;
    if (fval(el) === UI.drafts[k]) continue;
    if (isBox(el)) el.checked = UI.drafts[k]; else el.value = UI.drafts[k];
    if (el.id === 'kg') el.dispatchEvent(new Event('input', { bubbles: true })); // Ziel-Vorschau neben dem Startgewicht
  }
}
const syncAttrs = (a, b) => { for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name); for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value); };
const formSel = k => `[data-form="${k.dataset.form}"]`;
// a (im DOM) an b (neu) angleichen: Kinder, die eine behaltene Karte enthalten, bleiben stehen (und werden rekursiv angeglichen),
// alle anderen werden durch die neuen ersetzt. Behaltene Knoten werden nie verschoben (sonst ginge der Fokus verloren).
function morph(a, b, keep, root) {
  if (!root) syncAttrs(a, b);
  const want = [...b.childNodes], pair = new Map();
  for (const x of [...a.children]) {
    const ks = [...keep].filter(k => k === x || x.contains(k)); if (!ks.length) continue;
    const y = want.find(n => n.nodeType === 1 && !pair.has(n) && n.tagName === x.tagName && ks.some(k => n.matches(formSel(k)) || n.querySelector(formSel(k))));
    if (y) pair.set(y, x);
  }
  const stay = new Set(pair.values());
  for (const x of [...a.childNodes]) if (!stay.has(x)) x.remove();
  let cur = null;
  for (const n of want) {
    const x = pair.get(n);
    if (x) { cur = x; if (!keep.has(x)) morph(x, n, keep, false); continue; }
    if (cur) cur.after(n); else a.prepend(n);
    cur = n;
  }
}
function paint(root, html) {
  const a = focusField(), ak = a && root.contains(a) ? fkey(a) : '';
  let sel = null; try { sel = ak && a.selectionStart !== null ? [a.selectionStart, a.selectionEnd] : null; } catch { }
  const keep = [...root.querySelectorAll('[data-form]')].filter(formBusy);
  if (!keep.length) root.innerHTML = html;
  else { const t = document.createElement('div'); t.innerHTML = html; morph(root, t, new Set(keep), true); }
  UI.force.clear();
  restoreDrafts(root);
  if (ak && !a.isConnected) { // Fokus und Cursor zurück, falls das Feld doch ersetzt wurde
    const n = [...root.querySelectorAll(FIELD)].find(x => fkey(x) === ak);
    if (n) { n.focus({ preventScroll: true }); try { if (sel) n.setSelectionRange(sel[0], sel[1]); } catch { } }
  }
}
// Nach erfolgreichem Speichern: Entwürfe des Formulars löschen, Felder auf den Ausgangswert, neu zeichnen
function formSaved(form) {
  if (!form) return;
  for (const x of form.querySelectorAll(FIELD)) delete UI.drafts[fkey(x)];
  for (const xl of form.querySelectorAll('[data-xlist]')) delete UI.drafts[xKey(xl)];
  for (const f of document.querySelectorAll(formSel(form))) { for (const x of f.querySelectorAll(FIELD)) freset(x); if (f.contains(document.activeElement)) document.activeElement.blur(); }
  if (form.closest('#modal')) renderModal(); else render();
}

/* ---------- Rendern ---------- */
function render() {
  // Felder außerhalb einer data-form-Karte (z. B. Zeit im Demo-Banner): wie bisher erst nach dem Verlassen neu zeichnen
  const a = document.activeElement;
  if (a && a.matches && a.matches('#app input, #app select') && a.value && !a.closest('[data-form]')) { pendingRender = true; return; }
  if (DRAG) { pendingRender = true; return; } // Drehrad wird gerade gedreht
  pendingRender = false;
  CHARTS = {};
  const page = S.ready && S.member && S.synced, vt = viewTab();
  // Einblend-Animation nur beim Tab-Wechsel, nicht bei jedem Daten-Update
  const enter = page && lastTab !== vt;
  const dir = enter && lastTab ? Math.sign(TAB_KEYS.indexOf(vt) - TAB_KEYS.indexOf(lastTab)) : 0;
  paint(document.getElementById('app'), header() + banner() + newsHint() + body(enter, dir));
  if (page) lastTab = vt;
  renderTabs();
  hydrateProofs();
  wireCharts();
  markFeedSeen();
  animatePot();
  flushRingFx();
  if (page) DB.touch?.(); // "zuletzt aktiv" auch beim bloßen Öffnen (gedrosselt)
  if (!document.activeElement?.closest?.('#modal')) renderModal();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) render(); }, 0));
function renderTabs() {
  const nav = document.getElementById('tabs');
  document.body.classList.toggle('has-nav', !!S.member);
  if (!S.member) { nav.hidden = true; tabsKey = ''; return; }
  const me = S.players[S.me], desk = isDesk(), vt = viewTab();
  const list = desk ? TABS.filter(([k]) => k !== 'verlauf').map(([k, l]) => [k, k === 'ich' ? 'Ich & Verlauf' : l]) : TABS;
  const html = `<div class="brand">${logoImg('mark lg')}<div class="logo">Club der<br>Fettsäcke</div><div class="sub">${subline().replace(' · Topf', '<br>Topf')}</div></div>
    <div class="in">${list.map(([k, l]) => `<button data-tab="${k}">${svg(k)}<span>${l}</span></button>`).join('')}</div>
    <button class="prof" data-act="profile"><span class="avatar" aria-hidden="true" style="--pc:${C[S.me]?.color || 'var(--lime)'}">${initial(me?.name)}</span><span><b>${esc(me?.name)}</b><small>Profil und Erinnerungen</small></span></button>`;
  nav.hidden = false;
  // nur neu aufbauen, wenn sich etwas geändert hat, damit die Markierung animiert wandert
  if (html !== tabsKey) { nav.innerHTML = html; tabsKey = html; }
  nav.querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === vt; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}

function subline() {
  const cw = curWeek(); const po = pot(C);
  if (cw === 0) return `Start: ${fmtD(START)} · ${CONFIG.weeks} Wochen`;
  if (seasonOver()) return `Saison beendet · Topf ${eur(po.total)}`;
  return `Woche ${Math.min(cw, CONFIG.weeks)}/${CONFIG.weeks} · Etappe ${etappeOf(Math.min(cw, CONFIG.weeks))}/${NUM_ETAPPEN} · Topf ${eur(po.total)}`;
}
const logoImg = cls => `<img class="${cls}" src="icons/logo-256.png" alt="" width="256" height="256" decoding="async">`;
function header() {
  const me = S.players[S.me];
  const m = me && S.member;
  return `<header class="apphead">${logoImg('mark')}<div class="grow"><div class="logo">Club der Fettsäcke</div><div class="sub">${subline()}</div></div>
    ${m ? `<button class="hrules${UI.tab === 'regeln' ? ' on' : ''}" data-tab="regeln">${svg('regeln')}<span>Regeln</span></button>
    <button class="avatar" data-act="profile" aria-label="Profil und Erinnerungen" style="--pc:${C[S.me]?.color || 'var(--lime)'}">${initial(me.name)}</button>` : ''}</header>`;
}
function banner() {
  if (!DEMO && CONFIG.testMode) {
    // Zeit-Knöpfe nur im Testmodus: schreiben ?now= in die URL (bleibt beim Neuladen), "Echt" entfernt es
    const v = toLocalInput(now()), b = (u, n, l) => `<button class="tbtn" data-act="testShift" data-u="${u}" data-n="${n}">${l}</button>`;
    return `<div class="banner test"><b>Testmodus</b><span>${NOW_OVERRIDE ? 'Simulierte Zeit' : 'Echte Zeit'}</span>
      <div class="tgrp">${b('m', -1, '−1 Monat')}${b('d', -7, '−1 Woche')}${b('d', -1, '−1 Tag')}${b('d', 1, '+1 Tag')}${b('d', 7, '+1 Woche')}${b('m', 1, '+1 Monat')}</div>
      <label class="row">Zeit <input type="datetime-local" id="testTime" value="${v}"></label>
      <button class="link" data-act="demoMon">Nächster Mo 9:00</button>
      ${NOW_OVERRIDE ? '<button class="link" data-act="testReal">Echte Zeit</button>' : ''}</div>`;
  }
  if (!DEMO) return '';
  const v = NOW_OVERRIDE ? toLocalInput(new Date(NOW_OVERRIDE)) : '';
  return `<div class="banner"><b>Demo-Modus</b><span>Daten nur in diesem Browser, die anderen sind simuliert.</span>
    <label class="row">Zeit <input type="datetime-local" id="demoTime" value="${v}"></label>
    <button class="link" data-act="demoMon">Nächster Mo 9:00</button>
    <button class="link" data-act="demoReset">Zurücksetzen</button></div>`;
}
/* Ohne Push: das, was sonst als Benachrichtigung käme, als kleine Leiste oben (alle Tabs außer Challenges).
   Zuerst Neues bei den Challenges (wie newsMsg), sonst "deine Aufgabe / dein Vorschlag fehlt" (wie nudgeMsg).
   × = Neues gilt als gesehen bzw. der Fehlt-Hinweis ist für heute weg (cdf-nhint-<uid> = Tag). */
const CH_ICON = { task: 'challenges', team: 'team', challenge: 'bolt' };
function newsHint() {
  if (!S.ready || !S.member || !S.synced || viewTab() === 'challenges' || pushInfo() === 'on') return '';
  const me = C[S.me]; if (!me || me.finished || curWeek() > CONFIG.weeks) return '';
  const seen = chSeen(), fresh = chItems().filter(x => !seen.has(x.id));
  const pushLink = !DEMO && pushInfo() === 'off' ? '<button class="link nh-push" data-act="profile">Push einschalten</button>' : '';
  const box = (k, html, sub, act, off) => `<div class="nhint" role="status"><span class="fi k-${k}">${svg(CH_ICON[k])}</span><p>${html}<small>${sub}</small></p>
    <div class="nhact">${act}${pushLink}<button class="iconbtn" data-act="${off}" aria-label="Hinweis ausblenden">${svg('close')}</button></div></div>`;
  if (fresh.length) { const x = fresh[0];
    return box(x.k, `${x.html}${fresh.length > 1 ? ` <span class="muted">+${fresh.length - 1} weitere</span>` : ''}`, x.sub, '<button class="btn ghost sm" data-act="toChal">Ansehen</button>', 'chSeen'); }
  if (LS.getItem('cdf-nhint-' + S.me) === String(dayIdx())) return '';
  const cw = curWeek(), ce = curEtappe(), de = nextDrawE();
  const task = cw >= 1 && taskEditable(ce) && !S.tasks['e' + ce + '_' + S.me] && dayIdx() - (ce - 1) * CONFIG.etappeWeeks * 7 >= 2;
  const idea = de && canSuggest(de) && !S.teamideas['e' + de + '_' + S.me] && drawTime(de) - now() < 3 * DAY;
  if (!task && !idea) return '';
  return box(task ? 'task' : 'team', task ? `<b>Deine Extra-Aufgabe für Etappe ${ce} fehlt noch.</b>` : `<b>Dein Team-Vorschlag für Etappe ${de} fehlt noch.</b>`,
    task ? 'Die anderen haben ihre vielleicht schon gestellt.' : `Ziehung ${fmtDT(drawTime(de))}.`,
    `<button class="btn ghost sm" data-act="toChal">${task ? 'Stellen' : 'Vorschlagen'}</button>`, 'nhintOff');
}
const toLocalInput = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const navBar = (act, cur, min, max, label) => `<div class="wnav"><button class="iconbtn" data-act="${act}" data-d="-1" ${cur <= min ? 'disabled' : ''} aria-label="Zurück">${svg('prev')}</button><b>${label}</b><button class="iconbtn" data-act="${act}" data-d="1" ${cur >= max ? 'disabled' : ''} aria-label="Weiter">${svg('next')}</button></div>`;
const weekRange = w => `${fmtD(dayDate(7 * (w - 1)))}–${fmtD(dayDate(7 * w - 1))}`;
const shortRange = w => { const a = dayDate(7 * (w - 1)), b = dayDate(7 * w - 1); return `${a.getDate()}.${a.getMonth() + 1}.–${b.getDate()}.${b.getMonth() + 1}.`; };

function body(enter, dir) {
  if (!S.ready || (S.member && !S.synced)) {
    // Sicherheitsnetz: nie endlos drehen, nach 12 s Hinweis und Knopf zum Neuladen
    const slow = S.loadError || Date.now() - LOAD_T0 > 12000;
    if (!slow && !body._t) body._t = setTimeout(() => { body._t = null; render(); }, 12500);
    return `<p class="loading"><span class="spin" aria-hidden="true"></span>Lade…</p>${slow ? `<section class="card narrow"><p class="t2">Das dauert ungewöhnlich lange. Meist hilft neu laden.</p><button class="btn" data-act="reload">Neu laden</button></section>` : ''}`;
  }
  if (!S.authed) return `<div class="page">${viewLogin()}</div>`;
  if (!S.member) return `<div class="page">${viewRegister()}</div>`;
  const vt = viewTab();
  const title = { heute: fmtLong(now()), ranking: 'Ranking', challenges: 'Challenges', verlauf: 'Verlauf', ich: isDesk() ? 'Ich & Verlauf' : 'Mein Fortschritt', regeln: 'Regeln' }[vt];
  const v = ({ heute: viewHeute, ranking: viewRanking, challenges: viewChallenges, verlauf: viewVerlauf, ich: viewIch, regeln: () => `<div class="view"><div class="board">${pane('', viewRegeln())}</div></div>` })[vt]();
  return `<div class="page${enter ? ' enter' : ''}" style="--dir:${dir}"><h1 class="ptitle">${title}</h1>${v}</div>`;
}

// Die vier Bausteine kurz (Anmeldung und Beitreten), Zahlen aus CONFIG
function howTiles() {
  const wMax = CONFIG.weighMaxTenths * CONFIG.weighPerTenth;
  const t = (k, ic, h, big, txt) => `<div class="how" data-k="${k}"><span class="howi">${svg(ic)}</span><div><b class="howb">${big}</b><h3>${h}</h3><p>${txt}</p></div></div>`;
  return `<div class="hows">
    ${t('weigh', 'scale', 'Montags wiegen', `${CONFIG.weighStartHour}–${CONFIG.deadlineHour} Uhr`, `In Prozent vom eigenen Startgewicht, bis ${wMax} Punkte pro Woche. Die anderen sehen nie deine kg.`)}
    ${t('habits', 'check', '3 Habits', `bis ${habitMax()} P.`, 'Selbst gewählt, jedes mit eigenem Wochenziel von 1× bis 7×. Muss nicht Sport sein. Mehr gehen auch, ohne Punkte.')}
    ${t('challenge', 'bolt', 'Challenges', `+${CONFIG.taskPts} P.`, 'Wochen-Challenge, Komfortzonen-Aufgaben und ein Team-Monat, den nur alle zusammen schaffen.')}
    ${t('pot', 'ranking', 'Der Topf', tn(eur(CONFIG.einsatz)), `Einsatz pro Person, dazu Strafen fürs Schwänzen. Wer nach ${CONFIG.weeks} Wochen vorn liegt, kassiert alles.`)}
  </div>`;
}
function viewLogin() {
  const end = dayDate(CONFIG.weeks * 7 - 1);
  return `<div class="view"><div class="lgrid"><section class="card hero">${logoImg('mark xl')}
    <p class="kicker">${CONFIG.weeks} Wochen · ${fmtD(START)}${START.getFullYear()} bis ${fmtD(end)}${end.getFullYear()}</p>
    <h1 class="herot">Zusammen <em>dranbleiben.</em></h1>
    <p class="t2 lead">Ein Abnehm-Wettbewerb unter Freunden. Fair für jede Größe, weil alles in Prozent zählt.</p>
    <button class="btn big" data-act="signin">Mit Google anmelden</button>
    <p class="small muted">Danach Name, Zielgewicht, Habits und den Einladungscode aus der Gruppe eintragen.</p></section>
    ${howTiles()}${viewRegeln(true)}</div></div>`;
}
function viewRegister() {
  const k = nextJoinSlot();
  if (k === null) return `<section class="card narrow"><div class="hd"><h2>Saison vorbei</h2></div><p class="t2">Einsteigen geht erst wieder in der nächsten Saison.</p></section>`;
  return `<div class="view"><div class="lgrid reg"><section class="card regf" data-form="register"><div class="hd"><h2>Beitreten</h2></div>
    <p class="t2 small">Dein Start: <b>${fmtD(slotStart(k))}</b>, Startgewicht zwischen ${weighHours} eintragen. Einsatz: <b>${eur(CONFIG.einsatz)}</b>.</p>
    <label class="f" for="rName">Dein Name</label><input class="inp" id="rName" maxlength="20" placeholder="z. B. Robbi" value="${esc(S.displayName?.split(' ')[0] || '')}">
    ${goalPicker('r', { askStart: true })}
    <p class="small muted">${goalHint} ${helpBtn('goal')}</p>
    <label class="f">Deine 3 Habits und wie oft pro Woche ${helpBtn('habits')}</label>
    <p class="small muted">Muss nicht Sport sein, z. B. „Kochen statt Lieferdienst“ oder „1× 10 km laufen“. Jedes bringt bis zu ${CONFIG.habitMaxPts} Punkte pro Woche, egal wie oft. Zu leichte Habits darf die Gruppe ablehnen.</p>
    ${habitInputs('r', null, false)}
    <label class="f">Extra-Habits <span class="muted">(optional, ohne Punkte)</span> ${helpBtn('extras')}</label>
    <p class="small muted">Für alles, wobei dir die Gruppe Druck machen soll, z. B. Wohnung sauber halten. Bringt keine Punkte und kostet nichts. Mit „Gruppe bestätigt“ braucht jeder Haken ein Foto als Beweis und zählt erst, wenn jemand anderes ihn bestätigt.</p>
    ${extraInputs('r', [])}
    ${DEMO ? '' : `<label class="f" for="rCode">Einladungscode</label><input class="inp" id="rCode" placeholder="Code aus der Gruppe">`}
    <button class="btn full" data-act="register">Beitreten</button>
    ${DEMO ? '' : `<button class="link" data-act="signout">Mit anderem Google-Konto anmelden</button>`}</section>${howTiles()}${viewRegeln(true)}</div></div>`;
}

// Ziel (max. Abnahme in %): Eingabe, Erklärung, wer es noch ändern darf
const GOAL_MIN = 1, GOAL_MAX = 40;
const goalInput = (id, v) => `<label class="pctin"><input id="${id}" type="number" inputmode="decimal" step="0.5" min="${GOAL_MIN}" max="${GOAL_MAX}" placeholder="10" aria-label="Ziel in Prozent vom Startgewicht" value="${v ?? ''}"><span aria-hidden="true">%</span></label>`;
const goalHint = 'Am ersten Montag wiegst du dein echtes Startgewicht, daraus und aus dem Zielgewicht wird dein Ziel in Prozent. Ab dann ist es fest. Wer es erreicht, hält das Gewicht (Haltephase) oder steigt aus.';
const readGoal = id => { const g = Math.round(parseFloat(val(id).replace(',', '.')) * 10) / 10; return g >= GOAL_MIN && g <= GOAL_MAX ? g : null; };
/* ---------- Ziel-Drehrad: Gewicht + Zielgewicht → Prozent ----------
   Statt Prozent einzutippen: Gewicht eingeben, dann am Rad das Zielgewicht drehen (0,5-kg-Schritte).
   Gespeichert wird weiter maxLossPct (öffentlich) und privat estKg/targetKg. Beim echten Startgewicht am Montag
   rechnet die App das Ziel aus dem Zielgewicht neu aus (weigh-Handler). Zustand in DIAL, damit render() ihn nicht verliert. */
const DIAL = {}; let DRAG = null;
const kgParse = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return x >= 30 && x <= 300 ? Math.round(x * 10) / 10 : null; };
const half = x => Math.round(x * 2) / 2;
const dialMinKg = st => Math.ceil(st * (1 - GOAL_MAX / 100) * 2) / 2;   // höchstens GOAL_MAX %
const dialMaxKg = st => Math.floor(st * (1 - GOAL_MIN / 100) * 2) / 2;  // mindestens GOAL_MIN %
const pctOf = (st, t) => st && t ? Math.round((st - t) / st * 1000) / 10 : null;
const dialPct = d => d && d.start && d.target ? pctOf(d.start, d.target) : null;
function dialState(id, start, target) {
  const d = DIAL[id] || (DIAL[id] = { start: null, target: null });
  if (d.start == null && start) d.start = start;
  if (d.target == null && target) d.target = half(target);
  if (d.start) { if (d.target == null) d.target = half(d.start * 0.9); d.target = clamp(d.target, dialMinKg(d.start), dialMaxKg(d.start)); }
  return d;
}
const DIAL_A = 135; // Rad läuft von −135° bis +135° (0° = oben), unten ist eine Lücke
function dialInner(id) {
  const d = DIAL[id], S0 = 240, c = S0 / 2, r = 92, sw = 16, on = !!d.start, p = dialPct(d);
  const pt = (deg, rr = r) => { const a = deg * Math.PI / 180; return [c + rr * Math.sin(a), c - rr * Math.cos(a)]; };
  const arc = (a1, a2) => { const [x1, y1] = pt(a1), [x2, y2] = pt(a2); return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`; };
  const f = on ? clamp(p / GOAL_MAX, 0, 1) : 0, ang = -DIAL_A + f * 2 * DIAL_A;
  let ticks = '';
  for (let q = 0; q <= GOAL_MAX; q += 2.5) {
    const a = -DIAL_A + q / GOAL_MAX * 2 * DIAL_A, major = q % 10 === 0, [x1, y1] = pt(a, r + 13), [x2, y2] = pt(a, r + (major ? 22 : 17));
    ticks += `<line class="dt${on && q <= p + 1e-9 ? ' on' : ''}${major ? ' mj' : ''}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    if (major) { const [tx, ty] = pt(a, r + 33); ticks += `<text class="dl" x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}">${q}</text>`; }
  }
  const [kx, ky] = pt(ang);
  const svgh = `<svg viewBox="-14 -14 ${S0 + 28} ${S0 + 28}" aria-hidden="true">${ticks}
    <path class="dtrack" d="${arc(-DIAL_A, DIAL_A)}" stroke-width="${sw}"/>
    ${on && f > 0.002 ? `<path class="dfill" d="${arc(-DIAL_A, ang)}" stroke-width="${sw}" filter="url(#fx-glow)"/>` : ''}
    ${on ? `<circle class="dknob" cx="${kx.toFixed(2)}" cy="${ky.toFixed(2)}" r="15"/><circle class="dknob-i" cx="${kx.toFixed(2)}" cy="${ky.toFixed(2)}" r="5"/>` : ''}</svg>`;
  const mid = on ? `<small>Zielgewicht</small><b class="num">${tn(fmt1(d.target))}<span>kg</span></b><em>−${tn(fmt1(d.start - d.target))} kg · <b>−${tn(fmt1(p))} %</b></em>`
    : `<small>Zielgewicht</small><b class="num off">–</b><em>Erst dein Gewicht eintragen</em>`;
  return svgh + `<div class="dmid">${mid}</div>`;
}
function dialHint(d) {
  const p = dialPct(d); if (p === null) return 'Dreh am Rad oder nimm − und +. Andere sehen nur die Prozente, nie die kg.';
  const lo = Math.ceil(p / 1), hi = Math.ceil(p / 0.5);
  const tempo = p > CONFIG.weeks ? `Mehr als ${CONFIG.weeks} Wochen à 1 %: geht in dieser Saison nicht, mehr als 1 % pro Woche bringt keine Punkte.`
    : `Bei gesunden 0,5–1 % pro Woche brauchst du dafür etwa ${lo === hi ? wochen(lo) : `${lo}–${hi} Wochen`} (Saison: ${CONFIG.weeks}).`;
  return `${tempo} Andere sehen nur die Prozente.`;
}
function goalPicker(id, o) {
  const d = dialState(id, o.start, o.target), p = dialPct(d);
  const kgField = o.askStart ? `<label class="f" for="${id}Kg">${o.startLabel || 'Dein Gewicht heute'} <span class="muted">(ungefähr reicht, nur für dich)</span></label>
    <label class="kgin sm"><input id="${id}Kg" data-dialkg="${id}" type="number" inputmode="decimal" step="0.1" min="30" max="300" placeholder="0,0" aria-label="Gewicht in kg" value="${d.start ?? ''}"><span aria-hidden="true">kg</span></label>` : '';
  return `<div class="gpick">${kgField}<label class="f">${o.label || 'Dein Zielgewicht'}</label>
    <div class="dialwrap"><div class="dial${d.start ? '' : ' off'}" id="dial-${id}" data-dial="${id}" role="slider" tabindex="0" aria-label="Zielgewicht"
      aria-valuemin="${GOAL_MIN}" aria-valuemax="${GOAL_MAX}" aria-valuenow="${p ?? GOAL_MIN}" aria-valuetext="${d.start ? `${fmt1(d.target)} kg, minus ${fmt1(p)} Prozent` : 'erst Gewicht eintragen'}">${dialInner(id)}</div>
    <div class="dialbtns"><button type="button" class="btn ghost" data-act="dialStep" data-id="${id}" data-d="-0.5" aria-label="Zielgewicht 0,5 kg niedriger">−0,5 kg</button>
      <button type="button" class="btn ghost" data-act="dialStep" data-id="${id}" data-d="0.5" aria-label="Zielgewicht 0,5 kg höher">+0,5 kg</button></div></div>
    <p class="small muted dialhint" id="${id}Hint">${dialHint(d)}</p></div>`;
}
// Wert setzen und nur das Rad neu zeichnen (kein render())
function dialSet(id, target, haptic) {
  const d = DIAL[id]; if (!d) return;
  if (!d.start) { toast('Erst dein Gewicht eintragen.'); document.getElementById(id + 'Kg')?.focus(); return; }
  const t = clamp(half(target), dialMinKg(d.start), dialMaxKg(d.start));
  if (t === d.target) return;
  d.target = t; if (haptic) navigator.vibrate?.(4);
  dialPaint(id);
}
function dialPaint(id) {
  const d = DIAL[id], el = document.getElementById('dial-' + id); if (!el) return;
  el.innerHTML = dialInner(id); el.classList.toggle('off', !d.start);
  const p = dialPct(d);
  el.setAttribute('aria-valuenow', p ?? GOAL_MIN);
  el.setAttribute('aria-valuetext', d.start ? `${fmt1(d.target)} kg, minus ${fmt1(p)} Prozent` : 'erst Gewicht eintragen');
  const h = document.getElementById(id + 'Hint'); if (h) h.innerHTML = dialHint(d);
}
function dialFromPointer(e) {
  const { el, id } = DRAG, d = DIAL[id], b = el.getBoundingClientRect();
  const a = Math.atan2(e.clientX - (b.left + b.width / 2), -(e.clientY - (b.top + b.height / 2))) * 180 / Math.PI;
  const prev = clamp((dialPct(d) ?? 0) / GOAL_MAX, 0, 1);
  let f = (clamp(a, -DIAL_A, DIAL_A) + DIAL_A) / (2 * DIAL_A);
  if (Math.abs(a) > DIAL_A) f = prev > 0.5 ? 1 : 0;   // unten in der Lücke: am nächsten Ende bleiben
  if (Math.abs(f - prev) > 0.5) return;                 // kein Sprung über die Lücke hinweg
  dialSet(id, d.start * (1 - f * GOAL_MAX / 100), true);
}
document.addEventListener('pointerdown', e => {
  const el = e.target.closest?.('.dial'); if (!el) return;
  const d = DIAL[el.dataset.dial]; if (!d?.start) { toast('Erst dein Gewicht eintragen.'); return; }
  e.preventDefault(); el.focus({ preventScroll: true });
  el.setPointerCapture?.(e.pointerId); DRAG = { el, id: el.dataset.dial }; el.classList.add('drag');
  if (!e.target.closest('.dknob')) dialFromPointer(e); // Tippen auf die Skala springt dorthin
});
document.addEventListener('pointermove', e => { if (DRAG) { e.preventDefault(); dialFromPointer(e); } }, { passive: false });
const dialEnd = () => { if (!DRAG) return; DRAG.el.classList.remove('drag'); DRAG = null; if (pendingRender) render(); };
document.addEventListener('pointerup', dialEnd); document.addEventListener('pointercancel', dialEnd);
document.addEventListener('keydown', e => {
  const el = e.target.closest?.('.dial'); if (!el) return;
  const d = DIAL[el.dataset.dial]; if (!d?.start) return;
  const step = { ArrowRight: -0.5, ArrowUp: -0.5, ArrowLeft: 0.5, ArrowDown: 0.5, PageUp: -5, PageDown: 5 }[e.key];
  if (step === undefined) return; e.preventDefault(); dialSet(el.dataset.dial, d.target + step);
});
document.addEventListener('input', e => {
  const id = e.target.dataset?.dialkg;
  if (id && DIAL[id]) { const d = DIAL[id]; d.start = kgParse(e.target.value); if (d.start) dialState(id); dialPaint(id); }
  // Startgewicht am Montag: zeigen, was aus dem Zielgewicht wird
  if (e.target.id === 'kg') { const o = document.getElementById('goalLive'), t = S.myPlan?.targetKg, kg = kgParse(e.target.value); if (o && t) o.innerHTML = kg ? goalLiveTxt(kg, t) : ''; }
});
const goalLiveTxt = (kg, t) => { const g = pctOf(kg, t); return g < GOAL_MIN ? '<span class="bad">liegt nicht unter deinem Gewicht</span>' : `= <b>−${tn(fmt1(Math.min(g, GOAL_MAX)))} %</b> Ziel`; };

// Ändern geht bis zum Startgewicht. Wer (aus Testzeiten) noch kein Ziel hat, darf es im Demo-/Testmodus auch danach einmal setzen.
const goalEditable = (me, p) => !me?.active || (typeof p?.maxLossPct !== 'number' && (DEMO || CONFIG.testMode));
// Pause: laufende Woche bis Mittwoch 23:59, jede spätere jederzeit. Zurücknehmen nur, solange die Woche noch nicht begonnen hat.
const pauseDeadline = w => dayDate(7 * (w - 1) + 3);
const canUnpause = w => now() < dayDate(7 * (w - 1));
const pauseLbl = w => `Woche ${w} · ${shortRange(w)}, kein Wiegen am ${fmtD(slotStart(w))}`;
function pauseOptions(me) {
  if (!me || me.finished || me.paused.length >= CONFIG.pauseWeeks) return [];
  const out = [];
  for (let w = Math.max(me.js + 1, curWeek(), 1); w <= CONFIG.weeks; w++) if (!me.paused.includes(w) && now() < pauseDeadline(w)) out.push(w);
  return out;
}
const pausedNow = p => !!p?.weeks?.[clamp(curWeek(), 1, CONFIG.weeks)]?.paused && curWeek() >= 1;
const HOLD_LBL = 'Haltephase';
const exitBtn = me => canExit(me) ? `<button class="btn ghost danger" data-act="exitAsk">Ziel erreicht – aussteigen</button>`
  : exitWait(me) ? `<p class="small muted">Aussteigen geht nur mit dem aktuellen Wiegen${openSlot() !== null ? ': erst heute wiegen' : ', also wieder ab dem nächsten Montag'}.</p>` : '';
function goalBar(me) {
  const g = me.goal, cur = Math.max(0, me.latest), done = me.goalWeek !== null;
  if (me.hold) {
    const inb = me.latest >= g - CONFIG.holdBand - 1e-9;
    return `<div class="goalbar"><div class="row"><b class="small grow">${HOLD_LBL} ${helpBtn('hold')}</b><b class="small ${inb ? 'ok' : 'bad'}">${tn(fmt1(me.latest))}&nbsp;%</b></div>
      <p class="small t2">Bleib unter deinem Zielgewicht (mindestens −${tn(pct(g - CONFIG.holdBand))}&nbsp;%, also ${tn(pct(CONFIG.holdBand))}&nbsp;Prozentpunkt Puffer): jede Woche die vollen ${CONFIG.weighMaxTenths * CONFIG.weighPerTenth} Waage-Punkte. Darüber 0. Habits und Challenge laufen normal weiter, inklusive Strafe.</p>${exitBtn(me)}</div>`;
  }
  return `<div class="goalbar"><div class="row"><span class="small t2 grow">Dein Ziel ${helpBtn('goal')}</span><b class="small">${tn(fmt1(cur))} % von ${tn(pct(g))} %</b></div>
    <div class="bar pk${done ? ' done' : ''}" role="progressbar" aria-label="Dein Ziel" aria-valuemin="0" aria-valuemax="${g}" aria-valuenow="${fmt1(cur)}"><i style="width:${(clamp(cur / g, 0, 1) * 100).toFixed(1)}%"></i></div>${exitBtn(me)}</div>`;
}

// Habit + Wochenziel (Anmeldung und Profil)
const targetLbl = n => n === 7 ? '7× (täglich)' : n + '× pro Woche';
// Schalter "Gruppe muss bestätigen": Haken zählt erst, wenn jemand anderes ihn bestätigt
const confirmToggle = (id, on, dis, lbl) => `<label class="hconf" title="Jeder Haken braucht ein Foto als Beweis und zählt erst, wenn jemand aus der Gruppe ihn bestätigt"><input type="checkbox" id="${id}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${svg('team')}Gruppe bestätigt</span><span class="sr">${lbl}</span></label>`;
const targetSel = (id, v, dis, lbl) => `<select class="inp auto" id="${id}"${dis ? ' disabled' : ''} aria-label="${lbl}">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}"${n === v ? ' selected' : ''}>${targetLbl(n)}</option>`).join('')}</select>`;
function habitInputs(pre, hs, dis) {
  const ph = ['z. B. Kochen statt Lieferdienst', 'z. B. Keine Softdrinks', 'z. B. Vor 0 Uhr ins Bett'], def = [4, 7, 5];
  return `<div class="stack">${[0, 1, 2].map(i => `<div class="hin"><div class="row"><input class="inp grow" id="${pre}H${i}" maxlength="40" placeholder="${ph[i]}" value="${esc(hs?.[i]?.name || '')}"${dis ? ' disabled' : ''} aria-label="Habit ${i + 1}">
    ${targetSel(`${pre}T${i}`, hs?.[i]?.target ?? def[i], dis, `Wochenziel Habit ${i + 1}`)}</div>${confirmToggle(`${pre}C${i}`, hs?.[i]?.confirm, dis, `Habit ${i + 1}`)}</div>`).join('')}</div>`;
}
const readHabits = pre => [0, 1, 2].map(i => ({ name: val(pre + 'H' + i), target: clamp(parseInt(val(pre + 'T' + i), 10) || HABIT_DEFAULT_T, 1, 7), confirm: !!document.getElementById(pre + 'C' + i)?.checked }));
// Extra-Habits (ohne Punkte): jederzeit änderbar, bis zu EXTRA_MAX
const extraRow = (pre, i, h) => `<div class="hin xrow"${Number.isInteger(h?.i) ? ` data-slot="${h.i}"` : ''}><div class="row"><input class="inp grow" maxlength="40" placeholder="z. B. Wohnung aufräumen" value="${esc(h?.name || '')}" aria-label="Extra-Habit">
  ${targetSel('', h?.target ?? 3, false, 'Wochenziel Extra-Habit')}<button type="button" class="iconbtn" data-act="xDel" data-pre="${pre}" aria-label="Extra-Habit entfernen">${svg('close')}</button></div>${confirmToggle('', h?.confirm, false, 'Extra-Habit')}</div>`;
function extraInputs(pre, xs) {
  const def = JSON.stringify(xs.map(h => ({ n: h.name || '', t: h.target ?? 3, c: !!h.confirm, s: Number.isInteger(h.i) ? h.i : null })));
  return `<div class="stack" id="${pre}X" data-xlist="${pre}" data-def="${esc(def)}">${xs.map((h, i) => extraRow(pre, i, h)).join('')}</div>
    <button type="button" class="btn ghost sm" data-act="xAdd" data-pre="${pre}"${xs.length >= EXTRA_MAX ? ' hidden' : ''}>+ Extra-Habit</button>`;
}
const readExtraRows = pre => [...document.querySelectorAll(`#${pre}X .xrow`)].map(r => ({ name: r.querySelector('input.inp').value.trim().slice(0, 40), target: clamp(parseInt(r.querySelector('select').value, 10) || 3, 1, 7), confirm: !!r.querySelector('.hconf input')?.checked, slot: r.dataset.slot !== undefined ? +r.dataset.slot : null })).filter(h => h.name).slice(0, EXTRA_MAX);
const readExtras = pre => readExtraRows(pre).map(({ slot, ...h }) => h); // neue Liste (Anmeldung)
const saveExtrasOf = (p, pre) => { const xl = C[S.me]?.xl || {}; return mergeExtras(p.extraHabits, readExtraRows(pre), Math.max(0, dayIdx()), j => Object.values(xl).some(a => a?.[j])); }; // bestehende Liste (Profil, Habit-Karte)

/* ---------- Ringe (Apple-Watch-Stil), auch für das Ziel im Tab Ich ----------
   key (optional): merkt sich den letzten Wert je Ring. Ändert er sich, läuft der Ring vom alten zum neuen Stand
   (auch über mehrere Neuaufbauten hinweg, per negativer animation-delay). Wird ein Ring voll: Aufblähen + Funkenflug
   (flushRingFx nach dem Rendern); sind alle voll, leuchten die Ringe. */
const RING = {}; let RING_FX = [];
const RING_ANIM = 1100;
function ringSeen(k, p) {
  const st = RING[k], t = performance.now();
  if (!st) return (RING[k] = { p, from: p, t: 0, full: false });
  if (Math.abs(st.p - p) > 1e-6) RING[k] = { p, from: st.p, t, full: p >= 1 - 1e-9 && st.p < 1 - 1e-9 };
  return RING[k];
}
// lief der Ring gerade (Zahl daneben mit anstupsen)
const ringMoving = k => { const st = RING[k]; return !!st && st.t > 0 && performance.now() - st.t < RING_ANIM && st.from !== st.p; };
function ringSvg(rings, size, sw, gap, key) {
  const c = size / 2; let r = c - sw / 2, h = '', newFull = false, held = false;
  rings.forEach((x, i) => {
    const len = 2 * Math.PI * r, p = clamp(x.p || 0, 0, 1);
    let cls = 'rf', anim = '', from = p;
    if (key) {
      const st = ringSeen(key + ':' + i, p);
      if (st.hold && performance.now() - st.hold > 60000) st.hold = 0; // nie gesehen: nach einer Minute einfach den Endstand zeigen
      const age = performance.now() - st.t;
      if (st.hold) { held = true; from = clamp(st.from, 0, 1); cls += ' chg'; anim = `;--from:${(len * (1 - from)).toFixed(1)}`; }
      else if (st.t && age < RING_ANIM && st.from !== st.p) {
        from = clamp(st.from, 0, 1); cls += ' chg' + (st.full ? ' full' : '');
        anim = `;--from:${(len * (1 - from)).toFixed(1)};animation-delay:${-Math.round(age)}ms`;
        if (st.full && !st.fx) { st.fx = true; RING_FX.push({ key, i, c: x.c }); newFull = true; }
      }
    }
    h += `<circle class="rt" cx="${c}" cy="${c}" r="${r.toFixed(2)}" stroke-width="${sw}" style="stroke:${x.c}"/>`;
    if (p > 0.004 || from > 0.004) h += `<circle class="${cls}" cx="${c}" cy="${c}" r="${r.toFixed(2)}" stroke-width="${sw}" transform="rotate(-90 ${c} ${c})" filter="url(#fx-glow)" style="stroke:${x.c};--sw:${sw}px;--len:${len.toFixed(1)};stroke-dasharray:${len.toFixed(1)};stroke-dashoffset:${(len * (1 - p)).toFixed(1)}${anim}"/>`;
    r -= sw + gap;
  });
  const all = rings.length > 1 && rings.every(x => (x.p || 0) >= 1 - 1e-9);
  if (all && newFull) RING_FX.push({ key, all: true, cs: rings.map(x => x.c) });
  return `<svg class="rings${all && !held ? ' allfull' : ''}${all && newFull ? ' allnew' : ''}${held ? ' hold' : ''}"${key ? ` data-rk="${key}"` : ''} width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">${h}</svg>`;
}
// Funken für frisch volle Ringe: als Overlay über dem Ring (überlebt den Neuaufbau von #app)
// Ringe, die sich gerade ändern, aber nicht zu sehen sind (Handy: Raster unten, Ringe oben), warten mit der
// Animation, bis sie ins Bild scrollen (höchstens eine Minute, siehe ringSvg)
let RING_IO = null;
function flushRingFx() {
  RING_IO?.disconnect(); RING_IO = null;
  const vis = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.bottom > 48 && b.top < innerHeight - 80; };
  const late = [];
  document.querySelectorAll('#app svg[data-rk]').forEach(el => {
    const ks = Object.keys(RING).filter(k => k.startsWith(el.dataset.rk + ':') && (RING[k].hold || ringMoving(k)));
    if (!ks.length || vis(el) && !ks.some(k => RING[k].hold)) return;
    if (!vis(el)) { ks.forEach(k => { if (!RING[k].hold) RING[k].hold = performance.now(); }); el.classList.add('hold'); el.classList.remove('allnew'); late.push(el); }
  });
  let fx = RING_FX; RING_FX = [];
  fx = fx.filter(f => !late.some(el => el.dataset.rk === f.key));
  if (late.length && 'IntersectionObserver' in window) {
    RING_IO = new IntersectionObserver(es => {
      const seen = es.filter(e => e.isIntersecting); if (!seen.length) return;
      for (const e of seen) for (const k in RING) if (k.startsWith(e.target.dataset.rk + ':') && RING[k].hold) { RING[k].hold = 0; RING[k].fx = false; RING[k].t = performance.now(); }
      RING_IO.disconnect(); RING_IO = null; setTimeout(render, 120);
    }, { threshold: 0.7 });
    late.forEach(el => RING_IO.observe(el));
  }
  if (!fx.length) return;
  navigator.vibrate?.(fx.some(f => f.all) ? [12, 60, 12, 60, 30] : [10, 40, 18]);
  if (reducedMotion()) return;
  const all = fx.find(f => f.all);
  for (const f of all ? [all] : fx) {
    const svgEl = document.querySelector(`#app [data-rk="${f.key}"]`); if (!svgEl) continue;
    const b = svgEl.getBoundingClientRect(), cs = f.all ? f.cs : [f.c], n = f.all ? 36 : 16;
    const box = document.createElement('div'); box.className = 'ringfx' + (f.all ? ' all' : ''); box.setAttribute('aria-hidden', 'true');
    box.style.cssText = `left:${b.left + b.width / 2}px;top:${b.top + b.height / 2}px;--rr:${b.width / 2}px`;
    box.innerHTML = `<b style="--c:${cs[0]}"></b>` + Array.from({ length: n }, (_, j) => {
      const bw = Math.max(b.width, 64), a = (360 / n) * j + Math.random() * 10, d = bw * (f.all ? 0.75 : 0.55) + Math.random() * bw * 0.35;
      return `<i style="--a:${a.toFixed(1)}deg;--d:${d.toFixed(0)}px;--s:${(3 + Math.random() * 4).toFixed(1)}px;--t:${(0.6 + Math.random() * 0.5).toFixed(2)}s;background:${cs[j % cs.length]}"></i>`;
    }).join('');
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1400);
  }
  if (all) toast('Alle Ringe voll. Starke Woche.');
}
// gemeinsamer Glow-Filter für Ringe und Diagrammlinien (SVG-Filter, funktioniert auch in Safari)
function ensureDefs() {
  if (document.getElementById('fx-defs')) return;
  document.body.insertAdjacentHTML('beforeend', `<svg id="fx-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
    <filter id="fx-glow" filterUnits="userSpaceOnUse" x="-200" y="-200" width="4000" height="2000"><feGaussianBlur in="SourceGraphic" stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs></svg>`);
}

/* ---------- LAYOUT ----------
   Jeder Tab ist ein .board (CSS-Grid). Spaltenzahl 1–4 per Container Query auf die Inhaltsbreite (style.css, "Boards").
   .pane = Spalte bzw. Block, .grp = Gruppe, die je nach Breite eine eigene Spalte ist oder sich auflöst (display: contents).
   Auf dem Desktop ist der Inhaltsbereich genau so hoch wie das Fenster, jede Spalte scrollt für sich. */
const pane = (cls, html) => html ? `<div class="pane ${cls}">${html}</div>` : '';

/* ---------- HEUTE ---------- */
function viewHeute() {
  const me = C[S.me]; const p = S.players[S.me];
  if (seasonOver()) return seasonEnd(me);
  // Fokus (Grün): montags das Wiegen, sonst die heutige Spalte im Habit-Raster
  const wc = me.finished ? { html: finishedCard(me), due: false } : weighCard(me, p);
  // Spalten: 1 = f a b c d untereinander · 2 = [f a] [b c d] · 3 = [f a] [b] [c d] · 4 = [f] [a] [b] [c d] (f ab 3 Spalten als Kopfzeile)
  // Gruppen: gL[gF[f a]] und gB[b gR[c d]]; je nach Breite eigene Spalte oder aufgelöst (style.css).
  // Heatmap und Meilensteine nur ab 2 Spalten (style.css), damit die Startseite auf großen Schirmen nicht leer wirkt.
  // Ist heute Wiegen fällig, steht die Wiege-Karte (Pane a) vor dem Liveticker
  return `<div class="view">${feedStrip()}<div class="board dash${wc.due ? ' wdue' : ''}${me.active ? '' : ' pre'}">
    <div class="grp gL"><div class="grp gF">${pane('f', feedCard(true))}${pane('a', (me.finished ? '' : goalChoiceCard(me)) + wc.html + (me.finished ? '' : chNudgeCard(me) + statusCard(me) + potCard(me, 'p1') + loserCard() + othersHabitsCard(me, 'oa')))}</div></div>
    <div class="grp gB">${pane('b', (me.finished ? '' : habitsCard(me, p, !wc.due)) + (me.active ? heatCard(me, p) : '') + othersHabitsCard(me, 'ob'))}
    <div class="grp gR">${pane('c', (me.finished ? '' : potCard(me, 'pn')) + confirmCard(me) + weeklyCard(me))}${pane('d', teamCard(me) + (me.active ? msCard(me) : ''))}</div></div></div></div>`;
}
/* ---------- Challenges auf Heute: was neu ist und was von dir noch fehlt ----------
   Neu = Extra-Aufgaben der laufenden Etappe, Team-Vorschläge für die nächste Ziehung und die Wochen-Challenge dieser Woche,
   jeweils von anderen und noch nicht gesehen (Liste pro Gerät, cdf-chseen-<uid>; der Challenges-Tab gilt als gesehen).
   Dazu: eigene Aufgabe fehlt (direkt hier stellen), Team-Vorschlag fehlt (Ziehung in den nächsten 7 Tagen), offene Aufgaben. */
const chSeenKey = () => 'cdf-chseen-' + S.me;
function chSeen() { try { return new Set(JSON.parse(LS.getItem(chSeenKey())) || []); } catch { return new Set(); } }
function chMarkSeen(ids) { const s = chSeen(), n = s.size; ids.forEach(i => s.add(i)); if (s.size !== n) LS.setItem(chSeenKey(), JSON.stringify([...s].slice(-300))); }
const curEtappe = () => { const cw = curWeek(); return cw === 0 ? 1 : etappeOf(Math.min(cw, CONFIG.weeks)); };
function chItems() {
  const cw = curWeek(), ce = curEtappe(), de = nextDrawE(), out = [];
  for (const [id, t] of Object.entries(S.tasks)) if (t.etappe === ce && t.createdBy !== S.me && !C[t.createdBy]?.finished)
    out.push({ id: 't:' + id, k: 'task', by: t.createdBy, html: `<b>${esc(t.createdByName || '?')}</b> hat eine Extra-Aufgabe gestellt`, sub: `„${esc(t.text)}“ · +${CONFIG.taskPts} P.`, ts: tsNum(t.ts) });
  if (de) for (const x of ideasFor(S, de)) if (x.setBy !== S.me)
    out.push({ id: 'i:' + x.id, k: 'team', by: x.setBy, html: `<b>${esc(x.setByName || '?')}</b> hat ein Team-Ziel vorgeschlagen`, sub: `${esc(x.text)}, ${ideaRate(x)}`, ts: tsNum(x.ts) });
  const ch = cw >= 1 && cw <= CONFIG.weeks ? S.weekly[cw] : null;
  if (ch && ch.setBy !== S.me) out.push({ id: 'w:' + cw, k: 'challenge', by: ch.setBy, html: `<b>${esc(ch.setByName || '?')}</b> hat die Wochen-Challenge gewählt`, sub: `„${esc(ch.text)}“ · ${chLabel(ch)}`, ts: tsNum(ch.ts) });
  return out.sort((a, b) => b.ts - a.ts);
}
function chNudgeCard(me) {
  if (!S.member || me.finished || curWeek() > CONFIG.weeks) return '';
  const cw = curWeek(), ce = curEtappe(), seen = chSeen();
  const fresh = pushInfo() === 'on' ? chItems().filter(x => !seen.has(x.id)) : []; // ohne Push steht Neues oben in newsHint()
  const needTask = !S.tasks['e' + ce + '_' + S.me] && taskEditable(ce);
  const de = nextDrawE(), needIdea = de && canSuggest(de) && drawTime(de) - now() < 7 * DAY;
  const open = cw >= 1 ? Object.entries(S.tasks).filter(([id, t]) => t.etappe === ce && !C[t.createdBy]?.finished && [null, 'rej'].includes(tdState(S.taskDone[id + '_' + S.me]))) : [];
  if (!fresh.length && !needTask && !needIdea && !open.length) return '';
  let h = `<section class="card chn${fresh.length ? ' new' : ''}" data-k="task" data-form="tasksH"><div class="hd"><h2>Challenges</h2>${fresh.length ? `<span class="pill">${fresh.length} neu</span>` : `<span class="aside">Etappe ${ce}</span>`}</div>`;
  if (fresh.length) h += `<ul class="chnew">${fresh.slice(0, 4).map(x => `<li class="k-${x.k}"><span class="fi">${svg(CH_ICON[x.k])}</span><p>${x.html}<small>${x.sub}</small></p></li>`).join('')}</ul>`;
  if (needTask) h += `<div class="chme"><p class="small"><b>Deine Extra-Aufgabe für Etappe ${ce} fehlt noch.</b> Etwas raus aus der Komfortzone, alle dürfen sie machen.</p>
    <div class="row"><input class="inp grow" id="tText" maxlength="80" placeholder="z. B. 1 Stunde schwimmen" aria-label="Deine Extra-Aufgabe"><button class="btn ghost" data-act="addTask" data-e="${ce}">Stellen</button></div></div>`;
  if (needIdea) h += `<p class="small t2"><b>Dein Team-Vorschlag für Etappe ${de} fehlt.</b> Ziehung ${fmtDT(drawTime(de))}. <button class="link" data-act="toChal">Vorschlagen</button></p>`;
  if (open.length) h += `<p class="small t2">${open.length === 1 ? '1 Extra-Aufgabe ist' : `${open.length} Extra-Aufgaben sind`} für dich noch offen, je +${CONFIG.taskPts} P. <button class="link" data-act="toChal">Ansehen</button></p>`;
  if (fresh.length) h += `<div class="row chact"><button class="btn ghost sm" data-act="toChal">Zu den Challenges</button><button class="link" data-act="chSeen">Gesehen</button></div>`;
  return h + `</section>`;
}

/* ---------- Habits der anderen (Heute): Wochenziele und Haken dieser Woche, nur lesen ----------
   Gleiche Woche wie das eigene Raster (UI.habitWeek). Gestrichelt = Haken wartet auf Bestätigung. Zugeklappt merkt sich UI.ohClosed. */
// Zweimal im HTML wie der Topf: 'ob' unter dem eigenen Raster (bis 3 Spalten), 'oa' links unter dem Wochenstand (4 Spalten)
function othersHabitsCard(me, where) {
  const cw = curWeek(); if (cw < 1 || cw > CONFIG.weeks) return '';
  const others = Object.values(C).filter(o => o.uid !== S.me && o.active && !o.finished);
  if (!others.length) return '';
  const w = clamp(UI.habitWeek ?? cw, 1, cw), d0 = 7 * (w - 1), today = dayIdx(), ch = S.weekly[w];
  const closed = UI.ohClosed || (UI.ohClosed = new Set(others.length > 3 ? others.map(o => o.uid) : []));
  const dots = (on, wait) => Array.from({ length: 7 }, (_, i) => { const d = d0 + i, o = on(d); return `<i class="${o ? (wait(d) ? 'wait' : 'on') : d > today ? 'fut' : ''}${d === today ? ' td' : ''}"></i>`; }).join('');
  const row = (name, on, wait, n, t, cls = '') => `<li class="${cls}"><span class="ohn" title="${esc(name)}">${esc(name)}</span><span class="ohd" aria-hidden="true">${dots(on, wait)}</span><b class="${n >= t ? 'ok' : ''}">${n}/${t}</b></li>`;
  const blocks = others.sort((a, b) => ((b.weeks[w]?.habits || 0) - (a.weeks[w]?.habits || 0)) || a.name.localeCompare(b.name)).map(o => {
    const pl = S.players[o.uid], wk = o.weeks[w];
    let body;
    if (w <= o.js) body = `<p class="small muted">Startet in Woche ${o.js + 1}.</p>`;
    else if (wk?.paused) body = `<p class="small muted">Pause in Woche ${w}.</p>`;
    else {
      const H = habitsFor(pl, w), cnt = tickCounts(o.hl, w, H, o.uid), X = extrasOf(pl), xc = extraCounts(o.xl, w, X, o.uid);
      body = '<ul class="ohl">' + H.map((h, i) => row(h.name, d => !!o.hl[d]?.[i], d => h.confirm && !isOk(o.uid, d, String(i)), cnt[i], h.target)).join('')
        + (ch ? row('Challenge: ' + ch.text, d => !!o.hl[d]?.[3], () => false, cnt[3], chTarget(ch), 'ch') : '')
        + X.map((h, i) => row(h.name, d => !!o.xl[d]?.[i], d => h.confirm && !isOk(o.uid, d, 'x' + i), xc[i], h.target, 'x')).join('') + '</ul>';
    }
    const st = o.streak?.cur >= 2 ? ` · Streak ${o.streak.cur}` : '';
    return `<details class="oh" data-oh="${esc(o.uid)}"${closed.has(o.uid) ? '' : ' open'}><summary><i style="background:${o.color}"></i><b>${esc(o.name)}</b><span class="muted">${wk && !wk.paused ? `${wk.habits}/${habitMax()} P.` : ''}${st}</span></summary>${body}</details>`;
  }).join('');
  return `<section class="card ohc ${where}" data-k="habits"><div class="hd"><h2>Habits der anderen</h2><span class="aside">${w === cw ? 'diese Woche' : 'Woche ' + w}</span></div>${blocks}
    <p class="small muted">Gestrichelt: Haken wartet noch auf Bestätigung.</p></section>`;
}
function finishedCard(me) {
  const f = fees(me, null);
  return `<section class="card fin" data-k="me"><div class="hd"><h2>Ziel erreicht · ausgestiegen</h2>${helpBtn('exit')}</div>
    <p class="finbig num">${tn(lossStr(me.wb[me.fw] ?? me.latest))}</p>
    <p class="t2">Ziel −${tn(pct(me.goal))} % nach ${wochen(me.goalWeek - me.js)}, ausgestiegen nach Woche ${me.fw}. Du bekommst deinen Einsatz zurück (${eur(f.refund)})${f.strafen ? `, deine Strafen (${eur(f.strafen)}) bleiben im Topf` : ''}.</p>
    <p class="small muted">Keine Punkte, Strafen oder Erinnerungen mehr. Dein Ergebnis steht eingefroren unter Ranking → Gesamt → Ziel erreicht.</p></section>`;
}
function seasonEnd(me) {
  const w = rankTotal(C)[0];
  const win = `<section class="card" data-k="rank"><div class="hd"><h2>Saison beendet</h2></div>
    ${w ? `<p class="lname" style="color:var(--lime);text-shadow:0 0 28px var(--lime-glow)">${esc(w.name)}</p>
    <p class="t2">gewinnt mit <b>${nf(w.total)} Punkten</b> und ${tn(lossStr(w.latest))} seit Start und kassiert den Topf: <b>${eur(pot(C).total)}</b>.</p>` : ''}
    ${me?.active && !me.finished ? `<button class="btn" data-act="wrapped">${svg('spark')}Dein Saisonrückblick</button>` : ''}</section>`;
  return `<div class="view"><div class="board two">${pane('', win + feedCard())}${pane('', rankCards('gesamt').list)}</div></div>`;
}
function weighInput(slot, label, val, primary) {
  return `<div class="row weighrow"><label class="kgin"><input id="kg" data-draft="kg-${slot}" type="number" inputmode="decimal" step="0.1" min="30" max="300" placeholder="0,0" aria-label="Gewicht in kg" value="${val ?? ''}"><span aria-hidden="true">kg</span></label><button class="btn${primary ? '' : ' ghost'}" data-act="weigh" data-slot="${slot}">${label}</button></div>`;
}
const cdHtml = to => `<b class="cd${to - now() < 2 * 36e5 ? ' bad' : ''}">${countdown(to)}</b>`;
function weighCard(me, p) {
  const js = p.joinedSlot || 0; let os = openSlot(), until = os !== null ? slotDeadline(os) : null, dl = `${CONFIG.deadlineHour}:00 Uhr`;
  // Nachtrag (Admin-Ausnahme): außerhalb des Fensters gilt lateSlot bis lateUntil
  const late = os === null && lateOpen(p) && p.lateSlot >= js && !me.finished;
  if (late) { os = p.lateSlot; until = new Date(tsNum(p.lateUntil)); dl = fmtDT(until); }
  const lateLine = late ? `<p class="when late">Nachtrag erlaubt bis <b>${fmtDT(until)}</b> · noch ${cdHtml(until)}</p>` : '';
  if (!me.active) {
    // Ziel: fehlt es noch, wird es hier zusammen mit dem Startgewicht gespeichert (danach fest)
    const tk = S.myPlan?.targetKg;
    const goal = me.goal && tk ? `<p class="small t2">Zielgewicht <b>${tn(fmt1(tk))} kg</b> <span id="goalLive"></span> · ab dem Startgewicht fest. <button class="link" data-tab="ich">Ändern</button></p>`
      : me.goal ? `<p class="small t2">Dein Ziel: <b>−${tn(pct(me.goal))} %</b> vom Startgewicht, ab dem Startgewicht fest. <button class="link" data-tab="ich">Ändern</button></p>`
      : `<label class="f" for="mlp">Dein Ziel: so viel willst du abnehmen <span class="muted">(in %)</span></label>${goalInput('mlp', null)}<p class="small muted">${goalHint}</p>`;
    if (os === js) return { due: true, html: `<section class="card due" data-k="weigh" data-form="weigh"><div class="hd"><h2>${late ? 'Startgewicht nachtragen' : `Startgewicht bis ${dl}`}</h2>${helpBtn(late ? 'late' : 'weigh')}</div>
      ${late ? lateLine : `<p class="when">Noch ${cdHtml(until)} · andere sehen nur Prozente</p>`}${me.goal ? '' : goal}${weighInput(js, 'Speichern', '', true)}${me.goal ? goal : ''}</section>` };
    return { due: false, html: `<section class="card" data-k="weigh"><div class="hd"><h2>Startgewicht am ${fmtD(slotStart(js))}</h2>${helpBtn('weigh')}</div>
      <p class="when">${weighHours} · in <b class="cd">${countdown(slotOpen(js))}</b></p>${me.goal ? goal : '<p class="small t2">Noch kein Ziel. <button class="link" data-tab="ich">Ziel festlegen</button></p>'}</section>` };
  }
  if (os === null || os < js || me.finished) return { due: false, html: '' };
  if (me.weeks[os]?.paused) return { due: false, html: `<section class="card" data-k="weigh"><div class="hd"><h2>Heute kein Wiegen</h2>${helpBtn('pause')}<span class="aside">Woche ${os}</span></div><p class="small t2">Woche ${os} ist pausiert, das Wiegen heute fällt weg. Nächste Woche vergleicht die Waage wie immer mit deinem Tiefstwert.</p></section>` };
  if (os > js && me.wb[os] === undefined) return { due: true, html: `<section class="card due" data-k="weigh" data-form="weigh"><div class="hd"><h2>${late ? `Wiegen nachtragen` : `Wiegen bis ${dl}`}</h2>${helpBtn(late ? 'late' : 'weigh')}<span class="aside">Woche ${os}</span></div>
    ${late ? lateLine : `<p class="when">Noch ${cdHtml(until)} · verpasst = 0 Waage-Punkte und ${eur(CONFIG.strafe)}</p>`}${weighInput(os, 'Eintragen', '', true)}</section>` };
  const msg = os === js ? 'Startgewicht gespeichert.' : `Woche ${os} gewogen: <b>+${ptsStr(me.weeks[os]?.weigh ?? 0)}</b>.`;
  return { due: false, html: `<section class="card" data-k="weigh" data-form="weigh"><div class="hd"><h2>Waage</h2>${helpBtn('weigh')}<span class="aside"><b>${tn(lossStr(me.latest))}</b> seit Start</span></div>
    <p class="okline">${msg} <span class="muted">Korrigieren bis ${dl}.</span></p>${weighInput(os, 'Korrigieren', S.myWeights[os], false)}</section>` };
}
// Bei vielen Spielern: Top 3, du mit Nachbarn und der Letzte; dazwischen eine Lücke
function windowed(list, uid, max = 7) {
  if (list.length <= max) return list;
  const mi = list.findIndex(x => x.uid === uid);
  const keep = new Set([0, 1, 2, list.length - 1]);
  if (mi >= 0) for (const i of [mi - 1, mi, mi + 1]) if (i >= 0 && i < list.length) keep.add(i);
  const out = []; let prev = -1;
  for (const i of [...keep].sort((a, b) => a - b)) { if (i - prev > 1) out.push(null); out.push(list[i]); prev = i; }
  return out;
}
// Vor dem eigenen Start: Countdown + leere Ringe, damit Heute nicht leer aussieht
function preStartCard(me) {
  const st = slotStart(me.js), ms = st.getTime() - now().getTime();
  const day0 = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x; };
  const d = Math.max(0, Math.round((day0(st) - day0(now())) / DAY)), soon = ms <= 0; // Kalendertage, nicht 24-Std-Blöcke
  const defs = [['var(--lime)', 'Habits', `0/${habitMax()}`], ['var(--cyan)', 'Challenge', `0/${CONFIG.challengePts}`], ['var(--pink)', 'Waage', `–/${CONFIG.weighMaxTenths * CONFIG.weighPerTenth}`]];
  const others = Object.values(S.players).length - 1;
  return `<section class="card status" data-k="weigh"><div class="hd"><h2>${soon ? 'Los geht\'s' : 'Countdown'}</h2><span class="aside">Start ${fmtD(st)}</span></div>
    <div class="sthero"><div class="stleft"><div class="rankbig num">${soon || d === 0 ? 'Heute' : d === 1 ? 'Morgen' : `${d}<small class="unit">Tage</small>`}</div>
      <p class="small t2">${soon ? 'Startgewicht eintragen, dann zählt alles.' : `bis zu deinem Startgewicht${others > 0 ? ` · ${others} ${others === 1 ? 'Mitspieler' : 'Mitspieler'} dabei` : ''}`}</p></div>
      ${ringSvg(defs.map(x => ({ p: 0, c: x[0] })), 96, 11, 3)}</div>
    <ul class="rlegend">${defs.map(([c, l, v]) => `<li style="--c:${c}"><b>${v.split('/')[0]}<small>/${v.split('/')[1]}</small></b>${l}</li>`).join('')}</ul>
    <p class="small t2">Ab dem Startgewicht füllen sich die Ringe jede Woche neu. Bis dahin: Habits prüfen, Challenge festlegen, Team-Ziel vorschlagen.</p></section>`;
}
function statusCard(me) {
  const cw = curWeek(); if (!me.active && !me.finished) return preStartCard(me);
  if (!me.active || cw < 1 || cw > CONFIG.weeks) return '';
  let w = cw;
  if (dayIdx() === 7 * (cw - 1) && cw - 1 > me.js) w = cw - 1; // Montag: Ergebnis der Vorwoche
  const r = rankWeek(C, w); const mine = r.find(x => x.uid === S.me);
  const names = xs => andJoin(xs.map(x => esc(x.name)));
  const closed = lastClosedSlot() >= w;
  let head, note = '';
  if (w < cw) {
    head = `Woche ${w} · ${closed ? 'Endstand' : `vorläufig bis ${CONFIG.deadlineHour}:00 Uhr`}`;
    if (closed) { if (!weekLosers(C, w).length) note = 'Kein Wochenletzter, alle haben gleich viele Punkte.'; } // sonst eigene Karte darunter
    else { const open = r.filter(x => !x.weighed); note = open.length ? `Noch nicht gewogen: ${names(open)}.` : 'Alle haben gewogen.'; }
  } else { head = `Woche ${w} · bis ${fmtD(dayDate(7 * w - 1))}`; note = `Waage-Punkte kommen am ${fmtD(slotStart(w))} dazu.`; }
  let rank = '';
  if (mine) {
    const wk = me.weeks[w] || {};
    const defs = [
      { c: 'var(--lime)', v: Math.min(habitMax(), (wk.habits || 0) + (wk.bonus || 0)), max: habitMax(), l: wk.bonus ? 'Habits + Bonus' : 'Habits' },
      { c: 'var(--cyan)', v: wk.weekly || 0, max: CONFIG.challengePts, l: 'Challenge', off: !S.weekly[w] && 'keine' },
      { c: 'var(--pink)', v: wk.weigh || 0, max: CONFIG.weighMaxTenths * CONFIG.weighPerTenth, l: 'Waage', off: !wk.weighed && !closed && (w === cw ? 'ab ' + fmtD(slotStart(w)) : 'offen') },
    ];
    const rk = 'wk' + w, ringsHtml = ringSvg(defs.map(x => ({ p: x.off ? 0 : x.v / x.max, c: x.c })), 96, 11, 3, rk);
    const legend = defs.map((x, i) => `<li style="--c:${x.c}"><b${ringMoving(rk + ':' + i) ? ' class="bump"' : ''}>${x.off ? '–' : x.v}<small>/${x.max}</small></b>${x.l}${i === 2 ? helpBtn('cap') : ''}${x.off ? `<span>${x.off}</span>` : ''}</li>`).join('');
    const pos = 1 + r.filter(x => x.total > mine.total).length;
    rank = `<div class="sthero"><div class="stleft"><div class="rankbig num"><small>#</small>${pos}</div><p class="small t2">von ${r.length} · <b>${ptsStr(mine.total)}</b></p></div>
      ${ringsHtml}</div><ul class="rlegend">${legend}</ul>`;
    if (r.length >= 2) {
      const others = r.filter(x => x.uid !== S.me);
      const above = others.filter(x => x.total > mine.total), below = others.filter(x => x.total < mine.total), tied = others.filter(x => x.total === mine.total);
      const parts = [];
      if (tied.length) parts.push('gleichauf mit ' + names(tied));
      if (above.length) { const t = Math.min(...above.map(x => x.total)); parts.push(`${t - mine.total} hinter ${names(above.filter(x => x.total === t))}`); }
      else if (below.length) { const t = Math.max(...below.map(x => x.total)); parts.push(`${mine.total - t} vor ${names(below.filter(x => x.total === t))}`); }
      const topT = Math.max(1, ...r.map(x => x.total)), lo = closed ? weekLosers(C, w) : [];
      const lb = windowed(r, S.me).map(x => x ? `<div class="r${x.uid === S.me ? ' me' : ''}${lo.includes(x.uid) ? ' lo' : ''}"><span class="n">${1 + r.filter(y => y.total > x.total).length}</span><span class="nm">${esc(x.name)}</span><span class="v">${x.total}</span><span class="tr"><i style="width:${(x.total / topT * 100).toFixed(1)}%;background:${C[x.uid]?.color || 'var(--text-2)'}"></i></span></div>` : '<span class="skip" aria-hidden="true"></span>').join('');
      rank += `<p class="gap">${cap(parts.join(', ')) || 'Alle gleichauf'}. <span class="muted">${note}</span></p><div class="lb">${lb}</div>
        ${r.length > 7 ? `<button class="link" data-act="toWeekRank" data-w="${w}">Alle ${r.length} im Wochenranking</button>` : ''}`;
    } else if (note) rank += `<p class="small t2">${note}</p>`;
  } else if (me.weeks[w]?.paused) rank = `<p class="t2"><b>Pause.</b> Woche ${w} zählt für dich nicht: keine Punkte, keine Strafen, Streak bleibt stehen.</p>`;
  const pz = Object.values(C).filter(x => x.uid !== S.me && x.weeks[w]?.paused).map(x => esc(x.name));
  if (pz.length) rank += `<p class="small muted">Pause: ${andJoin(pz)}</p>`;
  const kv = me.goal ? [] : [['Seit Start', tn(lossStr(me.latest))]];
  const gb = me.goal ? goalBar(me) : goalEditable(me, S.players[S.me]) ? `<p class="small t2 sep">Noch kein Ziel gesetzt. <button class="link" data-tab="ich">Ziel festlegen</button></p>` : '';
  // Montag vor 3 Uhr: das Wiegen ist heute, nicht nächste Woche
  if (openSlot() === null) { const d0 = dayIdx(), nk = d0 % 7 === 0 && now() < slotOpen(d0 / 7) ? d0 / 7 : Math.floor(Math.max(0, d0) / 7) + 1; if (nk <= CONFIG.weeks) kv.push(['Nächstes Wiegen', fmtD(slotStart(nk))]); }
  const last = Math.max(...Object.keys(me.wb).map(Number));
  if (last > me.js && me.weeks[last]) kv.push(['Letztes Wiegen', `+${me.weeks[last].weigh} P. (Woche ${last})`]);
  if (me.missed) kv.push(['Wiegen verpasst', `<span class="bad">${me.missed}× · ${eur(me.missed * CONFIG.strafe)}</span>`]);
  if (me.missedHabitWeeks.length) kv.push(['Wochenziele verfehlt', `<span class="bad">${me.missedHabitWeeks.length}× · ${eur(me.missedHabitWeeks.length * CONFIG.habitFee)}</span>`]);
  return `<section class="card status" data-k="rank"><div class="hd"><h2>${head}</h2>${helpBtn('points')}</div>${rank}${gb}<dl class="kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>`;
}
// Ziel erreicht: die zwei Wege nebeneinander (bis man eins gewählt hat; Weitermachen ist der Normalfall)
function goalChoiceCard(me) {
  if (!canExit(me) || LS.getItem('cdf-goalchoice-' + S.me) === String(me.goalWeek)) return '';
  const wMax = CONFIG.weighMaxTenths * CONFIG.weighPerTenth;
  return `<section class="card gchoice" data-k="weigh"><div class="hd"><h2>Ziel erreicht</h2><span class="aside">−${tn(pct(me.goal))} % in ${wochen(me.goalWeek - me.js)}</span></div>
    <p class="t2">Stark. Du hast zwei Möglichkeiten:</p>
    <div class="gopts">
      <div class="gopt"><h3>Aussteigen ${helpBtn('exit')}</h3><p class="small t2"><b>${eur(CONFIG.einsatz)} Einsatz zurück</b>, danach musst du nichts mehr machen. Dein Ergebnis wird eingefroren. Frühere Strafen bleiben im Topf. Geht nicht rückgängig.</p>
        <button class="btn ghost danger full" data-act="exitAsk">Aussteigen</button></div>
      <div class="gopt on"><h3>Weitermachen ${helpBtn('hold')}</h3><p class="small t2">Alles läuft weiter wie bisher, auch Habits und Strafen. Bleibst du unter deinem Zielgewicht, gibt es jede Woche die <b>vollen ${wMax} Waage-Punkte</b>. Du spielst weiter um den Topf.</p>
        <button class="btn full" data-act="goalStay" data-w="${me.goalWeek}">Weitermachen</button></div>
    </div></section>`;
}

// Topf: groß auf Heute. Zählt beim Öffnen vom zuletzt gesehenen Stand hoch (cdf-pot-<uid>).
// Zweimal im HTML: p1 unter dem Wochenstand (1–2 Spalten), pn oben in der rechten Spalte (ab 3 Spalten), CSS blendet um.
function potCard(me, where) {
  const po = pot(C); if (!po.players) return '';
  const parts = [
    { l: 'Einsätze', v: (po.players - po.refunds) * CONFIG.einsatz, c: 'var(--text-2)' },
    { l: 'Wiegen verpasst', v: po.missed * CONFIG.strafe, n: po.missed, c: 'var(--blood)' },
    { l: 'Wochenziele verfehlt', v: po.habitWeeks * CONFIG.habitFee, n: po.habitWeeks, c: 'color-mix(in srgb,var(--blood) 70%,#000)' },
    { l: 'Wochenletzter', v: po.losers * CONFIG.loserFee, n: po.losers, c: 'color-mix(in srgb,var(--blood) 45%,#000)' },
  ].filter(x => x.v > 0);
  const seen = +LS.getItem('cdf-pot-' + S.me);
  const from = seen && seen < po.total ? seen : po.total;
  const delta = po.total - from;
  const mine = fees(me, null), lead = curWeek() >= 2 ? rankTotal(C)[0] : null;
  const bar = parts.map(x => `<i style="flex:${x.v};background:${x.c}" title="${x.l}: ${eur(x.v)}"></i>`).join('');
  const legend = parts.map(x => `<li style="--c:${x.c}"><span>${x.l}${x.n ? ` <span class="muted">${x.n}×</span>` : ''}</span><b>${tn(eur(x.v))}</b></li>`).join('');
  return `<section class="card pot ${where}" data-k="pot"><div class="hd"><h2>Topf</h2>${helpBtn('pot')}<button class="link" data-act="toKasse">Kasse</button></div>
    <div class="potrow"><p class="potbig num" data-pot="${po.total}" data-from="${from}">${tn(eur(from))}</p>
    ${delta > 0 ? `<p class="potd">+${tn(eur(delta))}<small>seit deinem letzten Besuch</small></p>` : ''}</div>
    <div class="potbar" aria-hidden="true">${bar}</div><ul class="potleg">${legend}</ul>
    <p class="small t2">${lead ? `Würde jetzt an <b>${lead.uid === S.me ? 'dich' : esc(lead.name)}</b> gehen. ` : 'Der Gesamtsieger kassiert alles. '}Dein Anteil bisher: <b>${tn(eur(mine.total))}</b>.</p></section>`;
}
// Zahl im Topf hochzählen (nur wenn seit dem letzten Besuch etwas dazukam), dann den Stand merken
function animatePot() {
  const els = [...document.querySelectorAll('#app [data-pot]')]; if (!els.length) return;
  const to = +els[0].dataset.pot, from = +els[0].dataset.from, k = 'cdf-pot-' + S.me, put = v => document.querySelectorAll('#app [data-pot]').forEach(el => el.innerHTML = tn(eur(v)));
  if (animatePot._done === to + '|' + from) { if (!animatePot._run) put(to); return; } // nach Neuaufbau nicht noch einmal
  animatePot._done = to + '|' + from;
  if (from >= to || reducedMotion()) { put(to); LS.setItem(k, String(to)); return; }
  const t0 = performance.now() + 450, dur = 1400; animatePot._run = true;
  const step = t => {
    const x = clamp((t - t0) / dur, 0, 1), e = 1 - Math.pow(1 - x, 3);
    put(Math.round((from + (to - from) * e) * 100) / 100);
    if (x < 1) requestAnimationFrame(step);
    else { animatePot._run = false; document.querySelectorAll('#app [data-pot]').forEach(el => el.classList.add('hit')); LS.setItem(k, String(to)); }
  };
  requestAnimationFrame(step);
}

// Wochenletzter der zuletzt abgeschlossenen Woche: vom Wiegeschluss am Montag bis zum nächsten Wiegen
function loserCard() {
  const lc = lastClosedSlot(), cw = curWeek();
  if (lc < 1 || cw !== lc + 1 || cw > CONFIG.weeks || openSlot() !== null) return '';
  const l = weekLosers(C, lc); if (!l.length) return '';
  const r = rankWeek(C, lc), ls = r.filter(x => l.includes(x.uid)), me = l.includes(S.me), many = ls.length > 1;
  const up = r.filter(x => !l.includes(x.uid)), next = up[up.length - 1];
  const who = me ? (many ? 'Du und ' + andJoin(ls.filter(x => x.uid !== S.me).map(x => esc(x.name))) : 'Du') : andJoin(ls.map(x => esc(x.name)));
  const ch = S.weekly[cw], ex = exclusiveUntil(cw);
  const pick = ch ? `Gewählte Challenge: ${esc(ch.text)}.` : now() < ex ? `${me ? (many ? 'Ihr wählt' : 'Du wählst') : many ? 'Sie wählen' : 'Wählt'} die Challenge bis ${fmtDT(ex)}.` : 'Die Challenge darf jetzt jeder wählen.';
  const pay = me ? `${many ? 'Ihr zahlt je' : 'Du zahlst'} ${eur(CONFIG.loserFee)}.` : `${many ? 'Zahlen je' : 'Zahlt'} ${eur(CONFIG.loserFee)}.`;
  return `<section class="card loser${me ? ' me' : ''}" data-k="loser"><div class="hd"><h2>Wochenletzter · Woche ${lc}</h2><span class="aside"><b>${ptsStr(ls[0].total)}</b></span></div>
    <p class="lname">${who}</p>
    <p class="small t2">${next ? `${next.total - ls[0].total} hinter ${esc(next.name)}. ` : ''}${pay} ${pick}</p></section>`;
}
const dayHeads = (d0, today) => [0, 1, 2, 3, 4, 5, 6].map(i => { const d = d0 + i; return `<span class="dh${d === today ? ' today' : ''}">${d === today ? 'Heute' : WD[(i + 1) % 7]}<b>${dayDate(d).getDate()}.</b></span>`; }).join('');
// Klick-Animation überlebt das Neuzeichnen nach dem Speichern: neues Element startet mit negativer Verzögerung
const TAP = { k: null, t: 0 };
function tapFx(k) { const dt = performance.now() - TAP.t; return TAP.k === k && dt < 700 ? { cls: ' tap', st: ` style="--tapd:-${Math.round(dt)}ms"` } : { cls: '', st: '' }; }
function habitsCard(me, p, focus) {
  const today = dayIdx(); const cw = curWeek();
  if (cw === 0) return `<section class="card" data-k="habits"><div class="hd"><h2>Deine Habits</h2><span class="aside">ab ${fmtD(START)}</span></div>
    <ul class="hlist">${habitsFor(p, 1).map(h => `<li><span>${esc(h.name)}</span><b>${targetLbl(h.target)}</b></li>`).join('')}</ul>
    <p class="small muted">Jedes bringt bis zu ${CONFIG.habitMaxPts} Punkte pro Woche, anteilig zum Wochenziel. Ändern über dein Profil.</p></section>`;
  const cur = Math.min(cw, CONFIG.weeks);
  const minW = Math.min(cur, Math.max(1, (p.joinedSlot || 0) + 1));
  const w = clamp(UI.habitWeek ?? cur, minW, cur);
  const d0 = 7 * (w - 1);
  const minDay = 7 * (p.joinedSlot || 0);
  const wk = me.weeks[w];
  const ch = S.weekly[w];
  const canEdit = d => d >= minDay && dayOpen(d);
  const prevEditable = w === cur && w > minW && [1, 2, 3].some(i => canEdit(d0 - i));
  const H = habitsFor(p, w), cnt = tickCounts(me.hl, w, H, me.uid);
  // Fortschritt pro Habit: "2/4", grün wenn geschafft, orange wenn nicht mehr erreichbar
  const prog = (hi, t) => {
    const open = Array.from({ length: 7 }, (_, i) => d0 + i).filter(d => d >= minDay && !me.hl[d]?.[hi] && (d > today || canEdit(d))).length;
    const cls = cnt[hi] >= t ? ' ok' : cnt[hi] + open < t ? ' bad' : '';
    const st = ringSeen(`hp${w}:${hi}`, Math.min(1, cnt[hi] / t)), pop = st.full && performance.now() - st.t < RING_ANIM ? ' pop' : '';
    return `<span class="hp${cls}${pop}" title="${cnt[hi]} von ${t}× diese Woche">${cnt[hi]}/${t}</span>`;
  };
  // Habits mit Bestätigung: Haken ohne Bestätigung warten (gestrichelt) und zählen noch nicht
  const conf = h => h?.confirm ? `<span class="cf" title="Gruppe bestätigt">${svg('team')}</span>` : '';
  const rows = H.map((h, hi) => ({ html: `<span class="hn">${esc(h.name)}${conf(h)}</span>${prog(hi, h.target)}`, plain: h.name, key: String(hi), on: d => !!me.hl[d]?.[hi], act: `data-act="habit" data-h="${hi}"`, fxk: hi, need: h.confirm }));
  if (ch) rows.push({ html: `<span class="hn"><b>Challenge:</b> ${esc(ch.text)}</span>`, plain: 'Challenge: ' + ch.text, ch: true, on: d => !!me.hl[d]?.[3], act: 'data-act="habit" data-h="3"', fxk: 3 });
  const X = extrasOf(p), xc = extraCounts(me.xl, w, X, me.uid);
  X.forEach((h, xi) => rows.push({ html: `<span class="hn">${esc(h.name)}${conf(h)}</span><span class="hp${xc[xi] >= h.target ? ' ok' : ''}">${xc[xi]}/${h.target}</span>`, plain: h.name, key: 'x' + h.i, on: d => d >= h.from && !!me.xl[d]?.[h.i], act: `data-act="habitx" data-x="${h.i}"`, fxk: 'x' + h.i, need: h.confirm, from: h.from }));
  const xEdit = UI.xEdit && !me.finished;
  let g = `<div class="hgrid${focus && !xEdit ? ' focus' : ''}"><div class="hrow hhead"><span class="hname"></span><div class="hcells">${dayHeads(d0, today)}</div></div>`;
  // Trenner zu den Extras (ohne Punkte): immer da, mit Hinzufügen/Bearbeiten direkt in der Karte
  const xActs = xEdit ? '' : `${X.length < EXTRA_MAX ? `<button class="link" data-act="xOpen" data-new="1">+ Extra-Habit</button>` : ''}${X.length ? `<button class="link" data-act="xOpen">Bearbeiten</button>` : ''}`;
  const sep = `<div class="hsep"><span>Extra, ohne Punkte ${helpBtn('extras')}</span><span class="hsepa">${xActs}</span></div>`;
  let sepDone = false;
  for (const r of rows) {
    if (r.key?.[0] === 'x' && !sepDone) { g += sep; sepDone = true; }
    g += `<div class="hrow${r.ch ? ' ch' : ''}${r.key?.[0] === 'x' ? ' xr' : ''}"><span class="hname" title="${esc(r.plain)}">${r.html}</span><div class="hcells">`;
    for (let i = 0; i < 7; i++) {
      const d = d0 + i, on = r.on(d), wait = on && r.need && !isOk(me.uid, d, r.key);
      const edit = canEdit(d) && !wk?.paused && !(r.from && d < r.from), fx = tapFx(`${r.key?.[0] === 'x' ? 'x' : 'h'}${d}_${r.key?.[0] === 'x' ? r.key.slice(1) : r.fxk}`);
      const cls = ['hc', on && 'on', wait && 'wait', d === today && 'td', d > today || d < minDay ? 'off' : edit ? '' : 'lock'].filter(Boolean).join(' ') + fx.cls;
      // byName kommt von einem anderen Spieler (Regeln prüfen es nicht): escapen, steht in Attributen
      const who = on && r.need && !wait ? ` (bestätigt von ${esc(S.habitok[`${me.uid}_${d}_${r.key}`]?.byName || 'der Gruppe')})` : wait ? ' (wartet auf Bestätigung)' : '';
      g += `<button class="${cls}"${fx.st} ${edit ? `${r.act} data-day="${d}"` : 'disabled'} aria-pressed="${on}" aria-label="${esc(r.plain)}, ${fmtD(dayDate(d))}${who}" title="${who.trim()}">${svg('check', 'ck')}</button>`;
    }
    g += '</div></div>';
  }
  if (!sepDone) g += sep;
  g += '</div>';
  // Extras direkt hier anlegen, ändern, entfernen (wie im Profil)
  const xForm = xEdit ? `<div class="xedit"><p class="small t2">Für alles, wobei die Gruppe Druck machen soll. Bringt keine Punkte und kostet nichts, auch nicht, wenn das Wochenziel fehlt. Das Wochenziel ist nur die Anzeige „2/3“. Mit „Gruppe bestätigt“ braucht jeder Haken ein Foto.</p>
    ${extraInputs('h', X)}<div class="row xbtns"><button class="btn ghost" data-act="xCancel">Abbrechen</button><button class="btn" data-act="xSave">Speichern</button></div></div>` : '';
  const st = me.streak;
  const hold = wk?.paused ? `<p class="small t2"><b>Pause:</b> Woche ${w} zählt nicht, Haken bringen hier nichts.</p>` : me.hold && w > me.goalWeek ? `<p class="small t2"><b>${HOLD_LBL}.</b> Habits laufen normal weiter, mit Punkten und Strafe.</p>` : '';
  const streak = me.active ? `<p class="streak">${svg('flame')}<span class="m">Streak <b>${wochen(st.cur)}</b></span><span class="m muted">Rekord ${st.best}</span><span class="m muted">${st.joker ? 'Joker frei' : `Joker verbraucht (Woche ${st.jokerWeek})`}</span>${helpBtn('streak')}</p>` : '';
  const hv = wk ? Math.min(habitMax(), wk.habits + (wk.bonus || 0)) : 0;
  const score = `<span class="aside hscore">${ringSvg([{ p: hv / habitMax(), c: 'var(--lime)' }], 26, 5, 0, 'hb' + w)}<b${ringMoving('hb' + w + ':0') ? ' class="bump"' : ''}>${wk ? wk.habits : 0}</b>/${habitMax()}${ch ? ` · Challenge <b>${wk ? wk.weekly : 0}</b>/${CONFIG.challengePts}` : ''}</span>`;
  // Warnung: Vorwoche kann noch nachgetragen werden, aber nicht alle Wochenziele sind erreicht (sonst Strafe)
  const pw = cur - 1, pwk = me.weeks[pw];
  let warn = '';
  if (me.active && CONFIG.habitFee && pwk && !pwk.met && !weekFinal(pw)) {
    const Hp = habitsFor(p, pw), miss = Hp.map((h, i) => pwk.cnt[i] < h.target ? `${esc(h.name)} ${pwk.cnt[i]}/${h.target}` : null).filter(Boolean);
    warn = `<p class="small bad">Woche ${pw} nicht geschafft: ${miss.join(', ')}. Nachtragen geht nur noch bis heute ${CONFIG.deadlineHour}:00 Uhr, sonst ${eur(CONFIG.habitFee)}.</p>`;
  }
  // Hinweis auf den Schluss: Wochenende/Montagmorgen für die laufende bzw. Vorwoche, danach "abgeschlossen"
  let lockNote = '';
  if (w < cur) lockNote = weekFinal(w) ? `Woche ${w} ist abgeschlossen (seit ${fmtDT(slotDeadline(w))}), Haken lassen sich nicht mehr ändern.`
    : `Woche ${w} nachtragen geht nur noch bis heute ${CONFIG.deadlineHour}:00 Uhr. Danach ist die Woche abgeschlossen.`;
  else if (today - d0 >= 5 && !wk?.paused) lockNote = `Nachtragen für diese Woche geht nur bis ${fmtD(slotStart(w))} ${CONFIG.deadlineHour}:00 Uhr, dann ist sie abgeschlossen.`;
  const lockP = lockNote && !warn ? `<p class="small muted">${lockNote}</p>` : '';
  let waitN = 0; for (const r of rows) if (r.need) for (let d = d0; d < d0 + 7; d++) if (r.on(d) && !isOk(me.uid, d, r.key)) waitN++;
  const waitP = waitN ? `<p class="small t2">${waitN === 1 ? '1 Haken wartet' : `${waitN} Haken warten`} auf Bestätigung aus der Gruppe (gestrichelt). Zählt erst danach. ${helpBtn('confirm')}</p>` : '';
  return `<section class="card" data-k="habits" data-form="habits"><div class="hd"><h2>Habits</h2>${helpBtn('habits')}${score}</div>${streak}${hold}
    ${navBar('hw', w, minW, cur, `${w === cur ? 'Diese Woche' : 'Woche ' + w} · ${shortRange(w)}`)}${g}${xForm}${waitP}${warn}${lockP}
    ${prevEditable ? `<button class="link" data-act="hw" data-d="-1">Vorwoche nachtragen (bis ${CONFIG.deadlineHour}:00 Uhr)</button>` : ''}</section>`;
}
// Bestätigen: Haken anderer mit "Gruppe bestätigt" aus den letzten Tagen, wie beim Nachtragen (dayOpen: 2 Tage, Vorwoche bis Mo 14 Uhr)
const OK_DAYS = CONFIG.backfillDays;
function confirmCard(me) {
  if (!me.active || me.finished) return '';
  const today = dayIdx(), items = [];
  for (const o of Object.values(C)) {
    if (o.uid === S.me || !o.active || o.finished) continue;
    const pl = S.players[o.uid];
    for (let d = Math.max(0, today - OK_DAYS); d <= today; d++) {
      if (!dayOpen(d)) continue;
      const H = habitsFor(pl, weekOfDay(d));
      H.forEach((h, i) => { if (h.confirm && o.hl[d]?.[i]) items.push({ o, d, k: String(i), name: h.name }); });
      extrasOf(pl).forEach(h => { if (h.confirm && d >= h.from && o.xl[d]?.[h.i]) items.push({ o, d, k: 'x' + h.i, name: h.name }); });
    }
  }
  // Extra-Aufgaben, die jemand anderes mit Foto gemeldet hat und die noch warten
  // nur Aufgaben, deren Etappe noch läuft (bis zum Montag danach, 14 Uhr); ältere stehen weiter unter Challenges
  const tasks = Object.entries(S.taskDone).filter(([, d]) => d.uid !== S.me && tdState(d) === 'wait' && C[d.uid]?.active && !C[d.uid].finished && S.tasks[d.taskId] && now() < slotDeadline(etEndWeek(S.tasks[d.taskId].etappe)));
  const tli = tasks.map(([id, d]) => `<li><i style="background:${C[d.uid].color}"></i><span><b>${esc(C[d.uid].name)}</b> ${esc(S.tasks[d.taskId].text)} <span class="muted">Aufgabe${d.proof ? ', mit Foto' : ''}</span></span>
    <button class="btn ghost sm" data-act="toProof" data-id="${esc(id)}">Prüfen</button></li>`).join('');
  const open = items.filter(x => !isOk(x.o.uid, x.d, x.k)), done = items.filter(x => isOk(x.o.uid, x.d, x.k) && S.habitok[`${x.o.uid}_${x.d}_${x.k}`]?.by === S.me);
  if (!open.length && !done.length && !tasks.length) return '';
  const day = d => d === today ? 'heute' : d === today - 1 ? 'gestern' : fmtD(dayDate(d));
  // offen: erst das Foto ansehen, dort bestätigen. Haken ohne Foto (vor der Foto-Pflicht) lassen sich nicht bestätigen.
  const hasPf = x => !!S.habitlogs[`${x.o.uid}_${x.d}`]?.pf?.[x.k];
  const li = (x, on) => `<li><i style="background:${x.o.color}"></i><span><b>${esc(x.o.name)}</b> ${esc(x.name)} <span class="muted">${day(x.d)}${on && !hasPf(x) ? ', ohne Foto: neu abhaken' : ''}</span></span>
    ${on ? (hasPf(x) ? `<button class="btn sm" data-act="hview" data-id="${esc(`${x.o.uid}_${x.d}_${x.k}`)}">${svg('image')}Ansehen</button>` : '')
      : `<button class="btn ghost sm" data-act="hok" data-u="${x.o.uid}" data-d="${x.d}" data-k="${x.k}" data-on="0">Zurücknehmen</button>`}</li>`;
  const nOpen = open.length + tasks.length;
  return `<section class="card okc" data-k="habits"><div class="hd"><h2>Bestätigen</h2>${helpBtn('confirm')}${nOpen ? `<span class="aside"><b>${nOpen}</b> offen</span>` : ''}</div>
    <p class="small t2">Hat das wirklich geklappt? Nur bestätigen, wenn du es gesehen hast oder ein Beweis da ist.</p>
    <ul class="oklist">${tli}${open.map(x => li(x, true)).join('')}${done.slice(-3).map(x => li(x, false)).join('')}</ul></section>`;
}
// Punktestand vieler Spieler als umbrechende Chips (sortiert)
const chips = arr => `<div class="chips">${arr.map(({ p, v }) => `<span class="chip${p.uid === S.me ? ' me' : ''}"><i style="background:${p.color}"></i>${esc(p.name)} <b>${v}</b></span>`).join('')}</div>`;
function weeklyCard(me) {
  const cw = curWeek(); const w = cw === 0 ? 1 : Math.min(cw, CONFIG.weeks);
  const ch = S.weekly[w];
  let inner, aside = '';
  if (ch) {
    const per = ch.kind === 'daily' ? '1 Punkt pro Tag' : `${Math.round(CONFIG.challengePts / chTarget(ch))} Punkte pro Mal`;
    const lbl = chLabel(ch);
    const stand = Object.values(C).filter(p => p.active && p.js < w && (cw === 0 || (p.weeks[w] && !p.weeks[w].paused))).map(p => ({ p, v: p.weeks[w]?.weekly || 0 })).sort((a, b) => b.v - a.v || a.p.name.localeCompare(b.p.name));
    if (cw > 0 && me.active && !me.finished) aside = `<span class="aside"><b>${me.weeks[w]?.weekly || 0}</b>/${CONFIG.challengePts} P.</span>`;
    inner = `<p class="chtext">${esc(ch.text)}</p>
      <p class="small t2">${cap(lbl)} · ${per} · von ${esc(ch.setByName)}</p>
      ${cw > 0 && stand.length ? chips(stand) : cw === 0 ? '<p class="small muted">Startet am Montag.</p>' : ''}`;
  } else if (canSetWeekly(S, C, w)) {
    const excl = w > 1 ? exclusiveUntil(w) : null;
    const why = w === 1 ? 'Die erste Challenge darf jeder festlegen, wer zuerst kommt.'
      : now() < excl ? `Du warst letzte Woche Letzter: Nur du darfst bis <b>${fmtDT(excl)}</b> wählen (noch ${countdown(excl)}).`
      : 'Der Letzte hat nichts festgelegt. Jetzt darf jeder, wer zuerst kommt.';
    inner = `<p class="small t2">${why}</p>
      <input class="inp" id="wText" maxlength="60" placeholder="z. B. Treppe statt Aufzug" aria-label="Challenge">
      <div class="row"><select class="inp grow" id="wKind" aria-label="Wie oft">
        <option value="daily">Täglich (1 P./Tag, max. ${CONFIG.challengePts})</option>
        <option value="1">1× diese Woche (${CONFIG.challengePts} P.)</option>
        <option value="2">2× diese Woche (je ${Math.round(CONFIG.challengePts / 2)} P.)</option>
      </select><button class="btn ghost" data-act="setWeekly" data-w="${w}">Festlegen</button></div>`;
  } else if (w > 1 && now() < slotDeadline(w - 1)) {
    inner = `<p class="small t2">Ab ${CONFIG.deadlineHour}:00 Uhr wählt der Wochenletzte, ${CONFIG.chooseHours} Std. lang. Danach darf jeder.</p>`;
  } else {
    const s = weeklySetters(C, w) || [];
    const names = s.map(u => C[u]?.name).filter(Boolean).map(esc).join(' / ') || 'Der Wochenletzte';
    inner = `<p class="small t2"><b>${names}</b> wählt bis ${fmtDT(exclusiveUntil(w))}. Danach darf jeder, wer zuerst kommt.</p>`;
  }
  // Hinweis auf den Team-Monat: eigener Vorschlag für die nächste Ziehung fehlt noch
  let team = '';
  const ne = nextDrawE();
  if (ne && canSuggest(ne)) team = `<p class="small t2 sep">Team-Monat Etappe ${ne}: Dein Vorschlag fehlt noch, gezogen wird ${fmtDT(drawTime(ne))}. <button class="link" data-tab="challenges">Vorschlagen</button></p>`;
  return `<section class="card" data-k="challenge" data-form="weekly"><div class="hd"><h2>Wochen-Challenge</h2>${helpBtn('weekly')}${aside}</div>${inner}${team}</section>`;
}
function teamCard(me) {
  const cw = curWeek(); if (cw < 1 || cw > CONFIG.weeks) return '';
  const ce = etappeOf(cw), prev = TEAM[ce - 1];
  // am ersten Montag der Etappe läuft bis zum Wiegeschluss noch die alte (Nachtragen), danach die neue
  const t = TEAM[ce] || (prev && !prev.closed ? prev : null); if (!t) return '';
  return `<section class="card" data-k="team" data-form="team">${teamHead(t, true)}${teamEntry(t, me)}</section>`;
}
function teamHead(t, hd) {
  const done = t.items.filter(i => i.reached).length, end = slotDeadline(etEndWeek(t.e));
  const state = t.closed ? (t.reached ? `<span class="ok">Geschafft.</span> +${CONFIG.teamPts} P. für alle mit Eintrag.` : 'Nicht geschafft, niemand bekommt den Bonus.')
    : `${t.reached ? '<span class="ok">Alle Ziele erreicht.</span> Zählt fest ab' : 'Alle schaffen bis'} ${fmtDT(end)}: +${CONFIG.teamPts} P. für jeden mit Eintrag. Ein Ziel verfehlt = keiner bekommt etwas.`;
  const items = t.items.map(i => `<div class="tmi"><div class="row top"><div class="grow"><div class="tt">${esc(i.text)}</div><div class="small muted">${ideaRate(i)} · von ${esc(i.setByName)}</div></div><span class="aside"><b>${nf(i.sum)}</b> / ${teamFmt(i, i.target)}</span></div>
    <div class="bar${i.reached ? ' done' : ''}" role="progressbar" aria-label="${esc(i.text)}" aria-valuemin="0" aria-valuemax="${i.target}" aria-valuenow="${Math.round(i.sum)}"><i style="width:${(clamp(i.sum / i.target, 0, 1) * 100).toFixed(1)}%"></i></div></div>`).join('');
  const who = Object.values(C).filter(p => t.by[p.uid]).map(p => esc(p.name));
  return `${hd ? `<div class="hd"><h2>Team-Monat · Etappe ${t.e}</h2>${helpBtn('team')}<span class="aside"><b>${done}</b>/${t.items.length} erreicht</span></div>` : ''}${items}
    <p class="small t2">${state}</p>${who.length ? `<p class="small muted">Dabei: ${andJoin(who)}</p>` : ''}`;
}
function teamEntry(t, me) {
  if (!me?.active || me.finished || t.closed) return '';
  const today = dayIdx();
  const days = Array.from({ length: CONFIG.backfillDays + 1 }, (_, i) => today - i).filter(d => etappeOf(weekOfDay(d)) === t.e && teamEditable(d, me.js));
  if (!days.length) return '';
  const day = days.includes(UI.tmDay) ? UI.tmDay : days[0];
  const mine = S.teamlogs[S.me + '_' + day]?.vals || {};
  const lbl = d => d === today ? 'Heute' : d === today - 1 ? 'Gestern' : fmtD(dayDate(d));
  const rows = t.items.map(i => {
    if (i.kind === 'count') {
      const on = (+mine[i.id] || 0) > 0, fx = tapFx('tm' + day + i.id);
      return `<div class="tmrow"><span class="hname">${esc(i.text)}</span><button class="hc${on ? ' on' : ''}${fx.cls}"${fx.st} data-act="tmTog" data-day="${day}" data-id="${esc(i.id)}" aria-pressed="${on}" aria-label="${esc(i.text)}, ${lbl(day)}">${svg('check', 'ck')}</button></div>`;
    }
    return `<div class="tmrow"><label class="hname" for="tmv-${esc(i.id)}">${esc(i.text)}</label><input class="inp" id="tmv-${esc(i.id)}" data-tm="${esc(i.id)}" data-draft="tmv-${day}-${esc(i.id)}" inputmode="decimal" autocomplete="off" placeholder="${esc(i.unit || 'Wert')}" value="${mine[i.id] ? String(mine[i.id]).replace('.', ',') : ''}"></div>`;
  }).join('');
  return `<div class="tmentry sep"><div class="row"><span class="small t2 grow">Dein Beitrag</span><select class="inp auto" id="tmDay" aria-label="Tag">${days.map(d => `<option value="${d}"${d === day ? ' selected' : ''}>${lbl(d)}</option>`).join('')}</select></div>
    ${rows}${t.items.some(i => i.kind !== 'count') ? `<button class="btn ghost full" data-act="tmSave" data-day="${day}">Eintragen</button>` : ''}</div>`;
}

/* ---------- LIVETICKER: wird nur aus den Daten im Speicher gebaut, keine eigene Sammlung ---------- */
const FEED = { seen: new Set(), init: false };
const FEED_ICON = { weigh: 'scale', habits: 'check', task: 'challenges', confirm: 'double', challenge: 'bolt', team: 'team' };
const FEED_DAYS = 14;
function feedEvents() {
  const ev = [], today = dayIdx(), from = dayDate(today - FEED_DAYS + 1).getTime();
  const nm = uid => `<b>${esc(C[uid]?.name || S.players[uid]?.name || '?')}</b>`;
  for (const [id, w] of Object.entries(S.weighins)) {
    const p = C[w.uid]; if (!p || typeof w.lossPct !== 'number') continue;
    const start = w.slot === p.js;
    const reached = w.slot === p.goalWeek;
    ev.push({ id: 'w' + id, k: 'weigh', t: tsNum(w.ts) || slotStart(w.slot).getTime() + 9 * 36e5, approx: !tsNum(w.ts),
      html: start ? `${nm(w.uid)} hat das Startgewicht eingetragen` : reached ? `${nm(w.uid)} hat gewogen und das Ziel −${tn(pct(p.goal))} % erreicht` : `${nm(w.uid)} hat gewogen`,
      sub: start ? `startet in Woche ${w.slot + 1}` : `Woche ${w.slot} · ${tn(lossStr(w.lossPct))}${p.weeks[w.slot]?.hold ? (p.weeks[w.slot].inBand ? ' · Haltephase, im Ziel' : ' · Haltephase, daneben') : ''} · +${(p.weeks[w.slot]?.weigh ?? 0) + (p.weeks[w.slot]?.bonus ?? 0)} P.` });
  }
  // Wochenziel geschafft: an dem Tag, dessen Haken das Ziel erreicht hat (Zeit = letzte Änderung dieses Tages)
  for (const p of Object.values(C)) {
    const pl = S.players[p.uid];
    for (let w = Math.max(p.js + 1, weekOfDay(Math.max(0, today - FEED_DAYS))); w <= Math.min(weekOfDay(today), CONFIG.weeks); w++) {
      const H = habitsFor(pl, w), hits = [];
      H.forEach((h, i) => { let n = 0; for (let d = 7 * (w - 1); d < 7 * w && d <= today; d++) if (p.hl[d]?.[i] && ++n === h.target) hits.push({ i, d }); });
      const lastHit = hits.length === 3 ? Math.max(...hits.map(x => x.d)) : null;
      for (const { i, d } of hits) {
        const log = S.habitlogs[p.uid + '_' + d], t = tsNum(log?.ts) || dayDate(d).getTime() + 20 * 36e5;
        const late = !!log?.ts && dayIdx(new Date(t)) > d, sub = [`${H[i].target}× in Woche ${w}`];
        if (late) sub.push(`nachgetragen für ${fmtD(dayDate(d))}`);
        if (d === lastHit && hits.every(x => x.d < d || x.i <= i)) { sub.push('alle 3 Wochenziele'); if (p.streak.cur >= 2 && w >= curWeek() - 1) sub.push(`Streak ${wochen(p.streak.cur)}`); }
        ev.push({ id: `h${p.uid}_${w}_${i}`, k: 'habits', t, approx: !log?.ts, html: `${nm(p.uid)} hat „${esc(H[i].name)}“ geschafft`, sub: sub.join(' · ') });
      }
    }
  }
  for (const [id, td] of Object.entries(S.taskDone)) {
    const task = S.tasks[td.taskId]; if (!task || !C[td.uid]) continue;
    const rt = tsNum(td.ts), ct = tsNum(td.confirmedAt), tx = `„${esc(task.text)}“`;
    if (td.confirmedBy && (ct || rt)) ev.push({ id: 'c' + id, k: 'confirm', t: ct || rt, html: `${nm(td.confirmedBy)} hat die Aufgabe von ${nm(td.uid)} bestätigt`, sub: `${tx} · +${CONFIG.taskPts} P.` });
    else if (td.rejectedBy && tsNum(td.rejectedAt)) ev.push({ id: 'rj' + id + tsNum(td.rejectedAt), k: 'task', t: tsNum(td.rejectedAt), html: `${nm(td.rejectedBy)} hat die Aufgabe von ${nm(td.uid)} abgelehnt`, sub: `${tx}${td.rejectReason ? ` · „${esc(td.rejectReason)}“` : ''}` });
    else if (!td.confirmedBy && rt) ev.push({ id: 'r' + id + rt, k: 'task', t: rt, html: `${nm(td.uid)} hat ${tx} gemeldet${td.proof ? ', mit Foto' : ''}`, sub: 'wartet auf Bestätigung' });
  }
  for (const [id, t] of Object.entries(S.tasks)) if (tsNum(t.ts) && C[t.createdBy]) ev.push({ id: 'tk' + id, k: 'task', t: tsNum(t.ts), html: `${nm(t.createdBy)} hat eine Extra-Aufgabe gestellt`, sub: `Etappe ${t.etappe} · „${esc(t.text)}“ · +${CONFIG.taskPts} P.` });
  for (const p of Object.values(C)) if (p.finished && p.finishedAt) ev.push({ id: 'x' + p.uid, k: 'weigh', t: p.finishedAt, html: `${nm(p.uid)} ist mit erreichtem Ziel ausgestiegen`, sub: frozenLine(p) });
  for (const [w, ch] of Object.entries(S.weekly)) if (tsNum(ch.ts)) ev.push({ id: 'ch' + w, k: 'challenge', t: tsNum(ch.ts), html: `${nm(ch.setBy)} hat die Challenge für Woche ${w} gewählt`, sub: esc(ch.text) });
  for (const [id, x] of Object.entries(S.teamideas)) if (tsNum(x.ts) && x.setBy) ev.push({ id: 'ti' + id, k: 'team', t: tsNum(x.ts), html: `${nm(x.setBy)} hat ein Ziel für den Team-Monat vorgeschlagen`, sub: `Etappe ${x.etappe} · ${esc(x.text)}, ${ideaRate(x)}` });
  for (const t of Object.values(TEAM)) {
    ev.push({ id: 'td' + t.e, k: 'team', t: drawTime(t.e).getTime(), html: `<b>Team-Monat Etappe ${t.e}</b> ist ausgelost`, sub: t.items.map(i => `${esc(i.text)} ${teamFmt(i, i.target)}`).join(' · ') });
    if (t.closed) ev.push({ id: 'tr' + t.e, k: 'team', t: slotDeadline(etEndWeek(t.e)).getTime(), html: `<b>Team-Monat Etappe ${t.e}</b> ${t.reached ? 'geschafft' : 'nicht geschafft'}`, sub: t.reached ? `+${CONFIG.teamPts} P. für ${andJoin(Object.keys(t.by).map(u => esc(C[u]?.name || '?')))}` : `${t.items.filter(i => i.reached).length} von ${t.items.length} Zielen erreicht, kein Bonus` });
  }
  return ev.filter(e => e.t >= from).sort((a, b) => b.t - a.t || a.id.localeCompare(b.id));
}
const feedBase = () => isDesk() ? 20 : matchMedia('(min-width:640px)').matches ? 5 : 3; // Desktop: eigene Spalte bzw. scrollende Liste
function feedCard(top) {
  const all = feedEvents(), list = all.slice(0, UI.feedN ?? (top ? feedBase() : 8)), tnow = now().getTime(), today = dayIdx();
  const dayLbl = d => d === today ? 'Heute' : d === today - 1 ? 'Gestern' : fmtLong(dayDate(d));
  const hhmm = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  let h = '', lastDay = null;
  for (const e of list) {
    const t = Math.min(e.t, tnow), d = dayIdx(new Date(t));
    if (d !== lastDay) { h += `<li class="fday">${dayLbl(d)}</li>`; lastDay = d; }
    const fresh = FEED.init && !FEED.seen.has(e.id);
    h += `<li class="fe k-${e.k}${fresh ? ' new' : ''}" data-fid="${e.id}"><span class="fi">${svg(FEED_ICON[e.k])}</span><div class="fb"><p>${e.html}</p>${e.sub ? `<p class="fs">${e.sub}</p>` : ''}</div>${e.approx ? '' : `<time>${hhmm(t)}</time>`}</li>`;
  }
  return `<section class="card feed${top ? ' top' : ''}"><div class="hd"><h2><span class="live" aria-hidden="true"></span>Liveticker</h2><span class="aside">letzte ${FEED_DAYS} Tage</span></div>
    ${all.length ? `<ol class="flist">${h}</ol>${all.length > list.length ? `<button class="link" data-act="feedMore">Ältere anzeigen (${all.length - list.length})</button>` : ''}`
      : '<p class="small t2">Noch ruhig. Sobald jemand wiegt, ein Wochenziel schafft oder eine Aufgabe bestätigt, steht es hier.</p>'}</section>`;
}
// Desktop (ab 3 Spalten): Liveticker als schmale Kopfzeile über dem Dashboard, "Alle" öffnet die ganze Liste
function feedStrip() {
  const all = feedEvents(); if (!all.length) return '';
  const tnow = now().getTime(), today = dayIdx();
  const when = t => { const d = dayIdx(new Date(t)); return d === today ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : d === today - 1 ? 'gestern' : fmtD(dayDate(d)); };
  const items = all.slice(0, 10).map(e => { const t = Math.min(e.t, tnow), fresh = FEED.init && !FEED.seen.has(e.id);
    return `<li class="fe k-${e.k}${fresh ? ' new' : ''}" data-fid="${e.id}"><span class="fi">${svg(FEED_ICON[e.k])}</span><p>${e.html}</p><time>${when(t)}</time></li>`; }).join('');
  return `<section class="tstrip" aria-label="Liveticker"><h2><span class="live" aria-hidden="true"></span>Live</h2><ol class="tsl">${items}</ol>
    <button class="btn ghost sm" data-act="feedOpen">Alle${all.length > 10 ? ` (${all.length})` : ''}</button></section>`;
}
function feedHtml(fresh) {
  return `<div class="modal${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet feedsheet" data-stop role="dialog" aria-modal="true" aria-label="Liveticker" tabindex="-1">
    <div class="hd"><span></span><button class="iconbtn" data-act="closeModal" aria-label="Schließen">${svg('close')}</button></div>${feedCard(false)}</div></div>`;
}
function markFeedSeen() { // was einmal gezeigt wurde, gleitet beim nächsten Update nicht noch einmal herein
  const els = document.querySelectorAll('#app [data-fid]');
  els.forEach(el => FEED.seen.add(el.dataset.fid));
  if (document.querySelector('#app .feed')) FEED.init = true;
}

/* ---------- RANKING ---------- */
function metaLine(p) {
  if (!p) return '';
  const a = activity(p.lastActive); const out = [];
  if (a) out.push(`<span class="${a.still ? 'still' : ''}">${a.t}</span>`);
  if (p.hold) out.push(`<span class="ms hold">${HOLD_LBL}</span>`);
  if (pausedNow(p)) out.push('<span class="ms">Pause</span>');
  if (p.streak.cur > 0) out.push(`<span class="stk" title="Streak: ${wochen(p.streak.cur)} am Stück alle Wochenziele, Rekord ${p.streak.best}">${svg('flame')}${p.streak.cur}</span>`);
  for (const m of topMilestones(p)) out.push(`<span class="ms" title="Meilenstein: ${m.label}">${m.short || m.label}</span>`);
  return out.length ? `<span class="meta">${out.join('')}</span>` : '';
}
function viewRanking() {
  const cw = curWeek(); const cwc = clamp(cw, 1, CONFIG.weeks);
  if (UI.rankWeek === null) UI.rankWeek = cwc;
  if (UI.rankEtappe === null) UI.rankEtappe = etappeOf(cwc);
  const seg = `<div class="seg" role="group" aria-label="Wertung">${[['woche', 'Woche'], ['etappe', 'Etappe'], ['gesamt', 'Gesamt'], ['kasse', 'Kasse']].map(([k, l]) => `<button class="${UI.rankMode === k ? 'on' : ''}" data-act="rmode" data-m="${k}" aria-pressed="${UI.rankMode === k}">${l}</button>`).join('')}</div>`;
  if (UI.rankMode === 'kasse') return `<div class="view">${seg}<div class="board">${pane('', viewKasse(etNav))}</div></div>`;
  const r = rankCards(UI.rankMode);
  return `<div class="view">${seg}<div class="board rank">${pane('rl', r.list)}${pane('rc', r.chart)}</div></div>`;
}
const etNav = e => navBar('re', e, 1, etappeOf(clamp(curWeek(), 1, CONFIG.weeks)), `Etappe ${e} · ${fmtD(dayDate(7 * (e - 1) * CONFIG.etappeWeeks))}–${fmtD(dayDate(7 * Math.min(e * CONFIG.etappeWeeks, CONFIG.weeks) - 1))}`);
function rankCards(mode) { // Liste (Woche/Etappe/Gesamt) und Diagramm "Punkte, aufsummiert"
  const cwc = clamp(curWeek(), 1, CONFIG.weeks);
  let list, title, note = '', losers = [];
  if (mode === 'woche') {
    const w = UI.rankWeek ?? cwc; list = rankWeek(C, w);
    title = navBar('rw', w, 1, cwc, `Woche ${w} · ${weekRange(w)}`);
    if (lastClosedSlot() < w) note = `<p class="small muted">Vorläufig: Waage-Punkte kommen am ${fmtD(slotStart(w))} bis ${CONFIG.deadlineHour} Uhr dazu.</p>`;
    const pz = Object.values(C).filter(p => p.weeks[w]?.paused).map(p => esc(p.name));
    if (pz.length) note += `<p class="small muted">Pause: ${andJoin(pz)}</p>`;
    else losers = weekLosers(C, w);
  } else if (mode === 'etappe') {
    list = rankEtappe(C, UI.rankEtappe ?? etappeOf(cwc)); title = etNav(UI.rankEtappe ?? etappeOf(cwc));
  } else {
    list = rankTotal(C);
    title = `<div class="hd"><h2>Gesamtwertung</h2>${helpBtn('points')}<span class="aside">Topf <b>${eur(pot(C).total)}</b></span></div>`;
  }
  const cols = [['Waage', 'weigh'], ['Habits', 'habits'], ['Chal&shy;lenge', 'weekly']];
  if (mode !== 'woche') cols.push(['Auf&shy;gaben', 'tasks'], ['Team', 'team']);
  if (mode === 'gesamt') cols.push(['Strafen', 'fee']);
  const top = list.length ? list[0].total : 0;
  const head = `<div class="rk head"><span class="pos">#</span><span class="who">Name</span><span class="br">${cols.map(([l]) => `<span>${l}</span>`).join('')}</span><span class="pts">Punkte</span></div>`;
  const rows = list.map(r => {
    const pos = 1 + list.filter(x => x.total > r.total).length;
    const fee = mode === 'gesamt' ? fees(C[r.uid], null).strafen : 0;
    const cls = ['rk', r.total === top && top > 0 && 'lead', r.uid === S.me && 'me', losers.includes(r.uid) && 'lo'].filter(Boolean).join(' ');
    return `<div class="${cls}"><span class="pos">${pos}</span>
      <span class="who"><span class="nm"><span class="dot" style="background:${r.color}"></span><span>${esc(r.name)}</span>${r.uid === S.me ? ' <span class="muted small">(du)</span>' : ''}${losers.includes(r.uid) ? ` <span class="tag bad">Letzter · zahlt ${eur(CONFIG.loserFee)}</span>` : ''}</span>${metaLine(C[r.uid])}</span>
      <span class="br">${cols.map(([l, k]) => `<span data-l="${l.replace(/&shy;/g, '')}">${k === 'fee' ? (fee ? tn(eur(fee)) : '–') : r[k]}</span>`).join('')}</span>
      <span class="pts"><b>${nf(r.total)}</b><small>${tn(lossStr(r.latest))}</small></span></div>`;
  }).join('');
  // Gesamt: Ausgestiegene mit eingefrorenem Ergebnis in einem eigenen Abschnitt
  const fin = mode === 'gesamt' ? Object.values(C).filter(p => p.active && p.finished).sort((a, b) => (a.goalWeek - a.js) - (b.goalWeek - b.js) || a.name.localeCompare(b.name)) : [];
  const finHtml = fin.length ? `<h3>Ziel erreicht</h3><div class="rlist fin">${fin.map(p => `<div class="rk${p.uid === S.me ? ' me' : ''}"><span class="pos">${svg('check')}</span>
      <span class="who"><span class="nm"><span class="dot" style="background:${p.color}"></span><span>${esc(p.name)}</span>${p.uid === S.me ? ' <span class="muted small">(du)</span>' : ''}</span><span class="meta"><span>${frozenLine(p)}</span><span>ausgestiegen nach Woche ${p.fw}</span></span></span>
      <span class="br"></span><span class="pts"><b>${nf(frozenPts(p))}</b><small>eingefroren</small></span></div>`).join('')}</div>` : '';
  const listCard = `<section class="card" style="--n:${cols.length}">${title}${note}${list.length ? `<div class="rlist">${head}${rows}</div>` : '<p class="muted">Noch keine Daten. Es geht los, sobald alle ihr Startgewicht eingetragen haben.</p>'}${finHtml}</section>`;
  const ps = Object.values(C).filter(p => p.active);
  CHARTS.points = { series: pointsSeries(), yFmt: v => nf(v), xFmt: k => k === 0 ? 'Start' : 'W' + k, tip: v => nf(v) + ' P.', tipHead: k => k === 0 ? 'Start' : `Woche ${k} · bis ${fmtD(dayDate(7 * k - 1))}`, xMin: 4, hi: 10, hl: S.me, aria: 'Punkte aufsummiert pro Woche' };
  const chartCard = ps.length ? `<section class="card fillc"><div class="hd"><h2>Punkte, aufsummiert</h2><span class="aside">pro Woche</span></div><div class="chart fill" data-chart="points"></div>${legend(ps)}</section>` : '';
  return { list: listCard, chart: chartCard };
}
function pointsSeries() {
  const last = clamp(curWeek(), 1, CONFIG.weeks);
  return Object.values(C).filter(p => p.active && p.js < last).map(p => {
    const pts = [[p.js, 0]]; let cum = 0;
    for (let w = p.js + 1; w <= (p.finished ? Math.min(last, p.fw) : last); w++) {
      cum += p.weeks[w]?.total || 0;
      for (let e = 1; e <= NUM_ETAPPEN; e++) if (Math.min(e * CONFIG.etappeWeeks, CONFIG.weeks, last) === w) cum += (p.taskPts[e] || 0) + (p.teamPts[e] || 0);
      pts.push([w, cum]);
    }
    return { uid: p.uid, name: p.name, color: p.color, pts };
  });
}
const legend = ps => ps.length > 4 ? `<div class="legend">${ps.map(p => `<span><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</span>`).join('')}</div>` : '';
function viewKasse() {
  const e = UI.rankEtappe;
  const ps = Object.values(C).filter(p => p.active).map(p => ({ p, f: fees(p, e), g: fees(p, null) })).sort((a, b) => b.f.total - a.f.total || a.p.name.localeCompare(b.p.name));
  const po = pot(C);
  const cell = (n, price) => n ? `${n}× <span class="muted">${tn(eur(n * price))}</span>` : '–';
  let sumE = 0, sumG = 0;
  const ref = po.refunds > 0; // Spalte "Einsatz zurück" nur, wenn jemand ausgestiegen ist
  const rows = ps.map(({ p, f, g }) => { sumE += f.total; sumG += g.total; return `<tr><td><span class="row"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</span></td><td>${f.einsatz ? tn(eur(f.einsatz)) : '–'}</td>${ref ? `<td>${f.refund ? `<span class="ok">−${tn(eur(f.refund))}</span>` : '–'}</td>` : ''}<td>${cell(f.missed, CONFIG.strafe)}</td><td>${cell(f.habitWeeks, CONFIG.habitFee)}</td><td>${cell(f.losers, CONFIG.loserFee)}</td><td><b>${tn(eur(f.total))}</b></td><td>${tn(eur(g.total))}</td></tr>`; }).join('');
  return `<section class="card">${etNav(e)}
    ${ps.length ? `<div class="tscroll"><table class="t"><tr><th>Name</th><th>Einsatz</th>${ref ? '<th>Einsatz zurück</th>' : ''}<th>Wiegen verpasst</th><th>Wochenziele verfehlt</th><th>Letzter</th><th>Etappe</th><th>Gesamt</th></tr>${rows}
    <tr class="sum"><td>Summe</td><td></td>${ref ? '<td></td>' : ''}<td></td><td></td><td></td><td>${tn(eur(sumE))}</td><td>${tn(eur(sumG))}</td></tr></table></div>` : '<p class="muted">Noch keine Daten.</p>'}
    <p class="small t2">${helpBtn('pot')} Topf gesamt: <b>${eur(po.total)}</b> (${po.players} × ${eur(CONFIG.einsatz)} Einsatz${ref ? `, ${po.refunds}× Einsatz zurück (Ziel erreicht, ausgestiegen)` : ''}, ${po.missed}× Wiegen verpasst, ${po.habitWeeks}× Wochenziele verfehlt, ${po.losers}× Letzter).</p></section>`;
}

/* ---------- CHALLENGES ---------- */
// Erklärung oben in den Challenges-Karten: ein Satz immer sichtbar, Details aufklappbar (offen, bis man sie einmal zuklappt)
const EXPL_KEY = 'cdf-expl-closed';
function explClosed() { try { return JSON.parse(LS.getItem(EXPL_KEY)) || []; } catch { return []; } }
function explain(key, intro, html) { // html = Eintrag aus HELP
  const open = !explClosed().includes(key);
  return `<p class="intro">${intro}</p><details class="expl" data-expl="${key}"${open ? ' open' : ''}><summary>So läuft's</summary>${html}</details>`;
}
document.addEventListener('toggle', ev => {
  const g = ev.target; if (g.matches?.('details[data-gal]')) { const e = +g.dataset.gal; if (g.open !== (UI.galOpen === e)) { UI.galOpen = g.open ? e : null; UI.force.add('tasks'); render(); } return; }
  if (g.matches?.('details[data-oh]')) { const c = UI.ohClosed || (UI.ohClosed = new Set()); g.open ? c.delete(g.dataset.oh) : c.add(g.dataset.oh); return; }
  const d = ev.target; if (!d.matches?.('details[data-expl]')) return;
  const s = new Set(explClosed()); d.open ? s.delete(d.dataset.expl) : s.add(d.dataset.expl);
  LS.setItem(EXPL_KEY, JSON.stringify([...s]));
}, true);
const explTask = () => explain('task', 'Einmal-Aufgaben raus aus der Komfortzone: etwas Größeres, das du sonst nicht machen würdest. Jede gilt eine ganze Etappe lang.', HELP.tasks());
const explTeam = () => explain('team', `Ein gemeinsames Ziel für die ganze Gruppe, eine Etappe lang (${CONFIG.etappeWeeks} Wochen). Alle zusammen oder keiner.`, HELP.team());
const explWeekly = () => explain('weekly', 'Jede Woche eine kleine Aufgabe für alle, z. B. „Treppe statt Aufzug“. Hier stehen die Challenges dieser Etappe und wer wie viele Punkte geholt hat.', HELP.weekly());
/* ---------- Extra-Aufgaben: Meldung mit Foto, Prüfung durch die anderen ----------
   Status einer Meldung (taskDone): bestätigt (confirmedBy) · abgelehnt (rejectedBy, mit Grund) · wartet.
   Fotos liegen in proofs/<taskDone-ID> (base64, verkleinert) und werden erst geladen, wenn jemand sie ansieht. */
const PROOF_SIDE = 1080, PROOF_TARGET = 200000, PROOF_MAX = 400000; // längste Seite in px, Ziel- und Höchstgröße (Zeichen, Regeln: < 400000)
const tdState = td => !td ? null : td.confirmedBy ? 'ok' : td.rejectedBy ? 'rej' : 'wait';
async function loadBitmap(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { } }
  return new Promise((res, rej) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { res(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Das Bild lässt sich nicht lesen. Bitte ein JPG oder PNG wählen.')); }; i.src = u; });
}
// Verkleinern auf PROOF_SIDE (längste Seite), WebP (Safari: JPEG), Qualität ab 0,7 abwärts, bis es unter PROOF_TARGET liegt.
// Nebenbei fallen die Metadaten (Ort, Kamera) weg, weil das Bild neu gezeichnet wird.
async function compressImage(file) {
  if (file.type && !file.type.startsWith('image/')) throw new Error('Bitte ein Foto wählen.');
  const src = await loadBitmap(file), sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight;
  if (!sw || !sh) throw new Error('Das Bild ist leer.');
  let side = PROOF_SIDE, best = null;
  for (let round = 0; round < 5; round++) {
    const k = Math.min(1, side / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(src, 0, 0, w, h);
    for (const q of [0.7, 0.6, 0.5, 0.4]) {
      let url = c.toDataURL('image/webp', q); if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
      if (!best || url.length < best.url.length) best = { url, w, h };
      if (url.length <= PROOF_TARGET) return best;
    }
    side = Math.round(side * 0.8);
  }
  if (best && best.url.length < PROOF_MAX) return best;
  throw new Error('Das Foto ist zu groß, bitte ein anderes nehmen.');
}
function blobUrl(dataUrl) { // data:… -> Objekt-URL (das große base64 steht dann nicht bei jedem Neuzeichnen im HTML)
  const [head, b64] = String(dataUrl).split(','), type = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg', bin = atob(b64 || ''), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([a], { type }));
}
// Demo: erzeugtes Platzhalterbild statt eines echten Fotos
const parseHp = id => { const m = /^(.+)_(\d+)_(x?\d)$/.exec(id); return m ? { uid: m[1], day: +m[2], key: m[3] } : null; }; // Habit-Foto-ID
function demoProof(tdId, label) {
  const c = document.createElement('canvas'); c.width = 720; c.height = 960; const g = c.getContext('2d'), r = rng(tdId);
  const gr = g.createLinearGradient(0, 0, 720, 960); gr.addColorStop(0, '#111'); gr.addColorStop(1, '#2c2c2e'); g.fillStyle = gr; g.fillRect(0, 0, 720, 960);
  g.strokeStyle = ['#b6ff3c', '#2de2ff', '#ff2d78'][Math.floor(r() * 3)]; g.lineWidth = 10; g.beginPath(); g.arc(360, 420, 200, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (0.55 + r() * 0.45)); g.stroke();
  g.fillStyle = '#fff'; g.font = '900 96px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText((3 + r() * 9).toFixed(1).replace('.', ','), 360, 450);
  g.font = '600 34px system-ui, sans-serif'; g.fillStyle = '#a1a1a6'; g.fillText('km · Demo-Beweisfoto', 360, 510);
  g.fillText(String(label || '').slice(0, 32), 360, 820);
  return { img: c.toDataURL('image/jpeg', 0.7), w: 720, h: 960 };
}
// Geladene Fotos: tdId -> { key, url } (key = Meldung + Zeitpunkt, nach einer neuen Meldung wird neu geladen)
const PROOF = {};
const proofKey = id => { if (id.startsWith('h:')) { const p = parseHp(id.slice(2)); return id + '|' + tsNum(S.habitlogs[p?.uid + '_' + p?.day]?.ts); } return id + '|' + tsNum(S.taskDone[id]?.ts); };
function hydrateProofs() {
  for (const el of document.querySelectorAll('img[data-proof]')) {
    const id = el.dataset.proof, k = proofKey(id), c = PROOF[id];
    if (c && c.key === k && !c.loading) { if (c.url && el.getAttribute('src') !== c.url) el.src = c.url; el.closest('.proofbox')?.classList.toggle('miss', !c.url); continue; }
    if (c?.loading === k) continue;
    if (c?.url) URL.revokeObjectURL(c.url);
    PROOF[id] = { key: k, loading: k };
    Promise.resolve(DB.loadProof?.(id)).then(d => { PROOF[id] = { key: k, url: d?.img ? blobUrl(d.img) : null }; }, () => { PROOF[id] = { key: k, url: null }; }).then(hydrateProofs);
  }
}
const proofImg = (id, alt, cls = '') => `<div class="proofbox ${cls}"><img data-proof="${esc(id)}" alt="${esc(alt)}" decoding="async"></div>`;
const RSN_MAX = 140;
function reportForm(id, again) {
  const img = UI.reportImg?.[id];
  return `<div class="report"><p class="small t2">${again ? 'Neues Foto als Beweis' : 'Foto als Beweis'}, z. B. Screenshot der Laufuhr oder ein Foto vor Ort. Alle in der Gruppe sehen es. ${helpBtn('tasks')}</p>
    ${img ? `<div class="proofbox prev"><img src="${img.prev}" alt="Dein Beweisfoto"></div>` : ''}
    <div class="row wrapr"><label class="btn ghost sm filebtn">${svg('camera')}${img ? 'Neu aufnehmen' : 'Foto aufnehmen'}<input class="sr" type="file" accept="image/*" capture="environment" data-proofin="${esc(id)}"></label>
      <label class="btn ghost sm filebtn">${svg('image')}Aus Galerie<input class="sr" type="file" accept="image/*" data-proofin="${esc(id)}"></label></div>
    <input class="inp" id="tdNote-${esc(id)}" maxlength="${RSN_MAX}" placeholder="Notiz (optional), z. B. 5,2 km in 31 Min" aria-label="Notiz zur Meldung">
    <div class="row xbtns"><button class="btn ghost" data-act="reportCancel">Abbrechen</button><button class="btn" data-act="reportSend" data-id="${esc(id)}"${img ? '' : ' disabled'}>Melden</button></div></div>`;
}
// Foto ansehen und entscheiden (nur andere, nur solange die Meldung wartet)
function proofPanel(tdId, td) {
  const n = esc(C[td.uid]?.name || S.players[td.uid]?.name || '?'), st = tdState(td), mine = td.uid === S.me, canDecide = st === 'wait' && !mine && S.member && !C[S.me]?.finished;
  const status = st === 'ok' ? `<p class="small ok">Bestätigt von ${esc(td.confirmedByName || '')}.</p>`
    : st === 'rej' ? `<p class="small bad">Abgelehnt von ${esc(td.rejectedByName || '')}${td.rejectReason ? `: „${esc(td.rejectReason)}“` : ''}.</p>` : '';
  return `<div class="proofp">${td.proof ? proofImg(tdId, `Beweisfoto von ${C[td.uid]?.name || ''}`) : '<p class="small muted">Ohne Foto gemeldet (vor der Foto-Pflicht).</p>'}
    ${td.note ? `<p class="small"><b>${n}:</b> ${esc(td.note)}</p>` : ''}${status}
    ${canDecide ? `<input class="inp" id="rjReason-${esc(tdId)}" maxlength="${RSN_MAX}" placeholder="Grund, falls du ablehnst (optional)" aria-label="Grund für die Ablehnung">
      <div class="row xbtns"><button class="btn ghost danger" data-act="rejectTd" data-id="${esc(tdId)}">Ablehnen</button><button class="btn" data-act="confirm" data-id="${esc(tdId)}">Bestätigen</button></div>` : ''}
    <div class="row"><button class="link" data-act="proofClose">Schließen</button><span class="grow"></span>${helpBtn('tasks')}</div></div>`;
}
function taskItem(id, t, canReport) {
  const tds = Object.entries(S.taskDone).filter(([, d]) => d.taskId === id), mineId = id + '_' + S.me, mine = S.taskDone[mineId], ms = tdState(mine);
  let my = '';
  if (!mine) my = canReport ? (UI.report === id ? reportForm(id) : `<button class="btn ghost sm" data-act="report" data-id="${esc(id)}">Erledigt melden</button>`) : '';
  else if (ms === 'ok') my = `<span class="tag ok">+${CONFIG.taskPts} · bestätigt von ${esc(mine.confirmedByName || '')}</span>`;
  else if (ms === 'rej') my = `<p class="small bad rejl">Abgelehnt von ${esc(mine.rejectedByName || '')}${mine.rejectReason ? `: „${esc(mine.rejectReason)}“` : ''}.</p>`
    + (canReport ? (UI.report === id ? reportForm(id, true) : `<button class="btn ghost sm" data-act="report" data-id="${esc(id)}">Neu melden</button><button class="link" data-act="withdraw" data-id="${esc(id)}">Zurückziehen</button>`) : '');
  else my = `<span class="tag">Wartet auf Bestätigung</span>${mine.proof ? `<button class="link" data-act="proofOpen" data-id="${esc(mineId)}">Dein Foto</button>` : ''}${canReport ? `<button class="link" data-act="withdraw" data-id="${esc(id)}">Zurückziehen</button>` : ''}`;
  const others = tds.filter(([, d]) => d.uid !== S.me).sort((a, b) => (C[a[1].uid]?.name || '').localeCompare(C[b[1].uid]?.name || '')).map(([tid, d]) => {
    const n = esc(C[d.uid]?.name || '?'), st = tdState(d), on = UI.proofOpen === tid ? ' on' : '';
    if (st === 'ok') return `<button class="tag ok tagb${on}" data-act="proofOpen" data-id="${esc(tid)}">${n} geschafft</button>`;
    if (st === 'rej') return `<button class="tag tagb${on}" data-act="proofOpen" data-id="${esc(tid)}">${n} abgelehnt</button>`;
    return `<button class="btn ghost sm${on}" data-act="proofOpen" data-id="${esc(tid)}">${n} prüfen</button>`;
  }).join('');
  const canDel = t.createdBy === S.me && !tds.length;
  const open = tds.find(([tid]) => tid === UI.proofOpen);
  return `<div class="task"><div class="row top"><div class="grow"><div class="tt">${esc(t.text)}</div><div class="small muted">von ${esc(t.createdByName)}</div></div>${canDel ? `<button class="link" data-act="delTask" data-id="${esc(id)}">Löschen</button>` : ''}</div>
    ${my + others ? `<div class="who">${my}${others}</div>` : ''}${open ? proofPanel(open[0], open[1]) : ''}</div>`;
}
// Beweisfotos der Etappe: erst beim Aufklappen geladen
function proofGallery(e) {
  const list = Object.entries(S.taskDone).filter(([, d]) => d.proof && S.tasks[d.taskId]?.etappe === e && C[d.uid]).sort((a, b) => tsNum(b[1].ts) - tsNum(a[1].ts));
  if (!list.length) return '';
  const open = UI.galOpen === e;
  const items = open ? list.map(([id, d]) => `<button class="galitem" data-act="photo" data-id="${esc(id)}" aria-label="Foto von ${esc(C[d.uid].name)} ansehen: ${esc(S.tasks[d.taskId].text)}">${proofImg(id, '', 'th')}
    <span><b>${esc(C[d.uid].name)}</b> ${esc(S.tasks[d.taskId].text)}<i class="${tdState(d)}">${{ ok: 'bestätigt', rej: 'abgelehnt', wait: 'wartet' }[tdState(d)]}</i></span></button>`).join('') : '';
  return `<details class="gal" data-gal="${e}"${open ? ' open' : ''}><summary>Beweisfotos · Etappe ${e} <span class="muted">(${list.length})</span></summary>${open ? `<div class="galg">${items}</div>` : ''}</details>`;
}
const habitName = (uid, day, key) => { const pl = S.players[uid]; return key[0] === 'x' ? extraSlots(pl)[+key.slice(1)]?.name : habitsFor(pl, weekOfDay(day))[+key]?.name; };
// Abhaken mit Foto (Habits mit „Gruppe bestätigt“): erst Foto, dann Haken
function hproofHtml(fresh) {
  const t = UI.hp; if (!t) return '';
  const img = UI.reportImg?.hp, dl = t.d === dayIdx() ? 'heute' : fmtD(dayDate(t.d));
  return `<div class="modal mid${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet hpsheet" data-stop role="dialog" aria-modal="true" aria-labelledby="hpT" tabindex="-1">
    <div class="hd"><h2 id="hpT">${esc(t.name)} · ${dl}</h2>${helpBtn('confirm')}<button class="iconbtn" data-act="closeModal" aria-label="Abbrechen">${svg('close')}</button></div>
    <p class="t2"><b>Gruppe bestätigt:</b> Zeig, dass du es gemacht hast. Jeder Haken braucht ein Foto, erst wenn jemand anderes es bestätigt, zählt er.</p>
    ${img ? `<div class="proofbox prev"><img src="${img.prev}" alt="Dein Beweisfoto"></div>` : ''}
    <div class="row wrapr"><label class="btn ghost sm filebtn">${svg('camera')}${img ? 'Neu aufnehmen' : 'Foto aufnehmen'}<input class="sr" type="file" accept="image/*" capture="environment" data-proofin="hp"></label>
      <label class="btn ghost sm filebtn">${svg('image')}Aus Galerie<input class="sr" type="file" accept="image/*" data-proofin="hp"></label></div>
    <div class="row xbtns"><button class="btn ghost" data-act="closeModal">Abbrechen</button><button class="btn" data-act="hpSend"${img ? '' : ' disabled'}>Abhaken</button></div></div></div>`;
}
function photoHtml(fresh) {
  if (String(UI.photo).startsWith('h:')) { // Habit mit „Gruppe bestätigt“
    const p = parseHp(UI.photo.slice(2)); if (!p) return '';
    const n = esc(C[p.uid]?.name || '?'), ok = isOk(p.uid, p.day, p.key), canOk = !ok && p.uid !== S.me && dayOpen(p.day) && !C[S.me]?.finished;
    const dl = p.day === dayIdx() ? 'heute' : p.day === dayIdx() - 1 ? 'gestern' : fmtD(dayDate(p.day));
    return `<div class="modal mid${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet photo" data-stop role="dialog" aria-modal="true" aria-label="Beweisfoto von ${n}" tabindex="-1">
      <div class="hd"><h2>${n} · ${esc(habitName(p.uid, p.day, p.key) || '')}</h2>${helpBtn('confirm')}<button class="iconbtn" data-act="closeModal" aria-label="Schließen">${svg('close')}</button></div>
      ${proofImg(UI.photo, `Beweisfoto von ${C[p.uid]?.name || ''}`, 'big')}
      <p class="small ${ok ? 'ok' : 't2'}">${dl} · ${ok ? `bestätigt von ${esc(S.habitok[`${p.uid}_${p.day}_${p.key}`]?.byName || '')}` : 'wartet auf Bestätigung'}</p>
      ${canOk ? `<div class="row xbtns"><button class="btn ghost" data-act="closeModal">Später</button><button class="btn" data-act="hok" data-u="${esc(p.uid)}" data-d="${p.day}" data-k="${p.key}" data-on="1">Bestätigen</button></div>` : ''}</div></div>`;
  }
  const id = UI.photo, td = S.taskDone[id]; if (!td) return '';
  const n = esc(C[td.uid]?.name || '?'), t = S.tasks[td.taskId];
  return `<div class="modal mid${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet photo" data-stop role="dialog" aria-modal="true" aria-label="Beweisfoto von ${n}" tabindex="-1">
    <div class="hd"><h2>${n}</h2><button class="iconbtn" data-act="closeModal" aria-label="Schließen">${svg('close')}</button></div>
    ${proofImg(id, `Beweisfoto von ${C[td.uid]?.name || ''}`, 'big')}
    <p class="small t2">${esc(t?.text || '')}${td.note ? ` · ${esc(td.note)}` : ''}</p>
    <p class="small ${tdState(td) === 'ok' ? 'ok' : tdState(td) === 'rej' ? 'bad' : 't2'}">${tdState(td) === 'ok' ? `Bestätigt von ${esc(td.confirmedByName || '')}` : tdState(td) === 'rej' ? `Abgelehnt von ${esc(td.rejectedByName || '')}${td.rejectReason ? `: „${esc(td.rejectReason)}“` : ''}` : 'Wartet auf Bestätigung'}</p></div></div>`;
}

function viewChallenges() {
  if (S.member) chMarkSeen(chItems().map(x => x.id)); // alles Neue gilt hier als gesehen
  const cw = curWeek(); const ce = cw === 0 ? 1 : etappeOf(Math.min(cw, CONFIG.weeks));
  if (UI.etView === null) UI.etView = ce;
  const e = UI.etView;
  const tasks = Object.entries(S.tasks).filter(([, t]) => t.etappe === e).sort((a, b) => tsNum(a[1].ts) - tsNum(b[1].ts));
  const ed = taskEditable(e) && S.member && !C[S.me]?.finished;
  const ws = (e - 1) * CONFIG.etappeWeeks + 1, we = Math.min(e * CONFIG.etappeWeeks, CONFIG.weeks);
  const nav = navBar('ev', e, 1, ce, `Etappe ${e} · ${fmtD(dayDate(7 * (ws - 1)))}–${fmtD(dayDate(7 * we - 1))}`);
  // Ausgestiegene zählen nicht mehr mit (weder bei den Spielern noch bei den gestellten Aufgaben)
  const nAct = Object.values(C).filter(p => (p.active || p.uid === S.me) && !p.finished).length, nSet = tasks.filter(([, t]) => !C[t.createdBy]?.finished).length;
  let h = `<section class="card" data-k="task" data-form="tasks"><div class="hd"><h2>Extra-Aufgaben</h2><span class="aside">${nSet}/${nAct} gestellt · +${CONFIG.taskPts} P.</span></div>${explTask()}`;
  if (!tasks.length) h += `<p class="t2">Noch keine Aufgaben für diese Etappe.</p>`;
  for (const [id, t] of tasks) h += taskItem(id, t, ed && cw > 0);
  if (ed && !tasks.some(([, t]) => t.createdBy === S.me)) h += `<h3>Deine Aufgabe für Etappe ${e}</h3><div class="row"><input class="inp grow" id="tText" maxlength="80" placeholder="z. B. 1 Stunde schwimmen" aria-label="Deine Aufgabe"><button class="btn${UI.report || UI.proofOpen ? ' ghost' : ''}" data-act="addTask" data-e="${e}">Stellen</button></div>`;
  else if (tasks.length) h += `<p class="small muted">Zählt, sobald jemand anderes dein Foto bestätigt.</p>`;
  h += proofGallery(e) + `</section>`;
  // Wochen-Challenges der Etappe
  let wl = '';
  for (let w = ws; w <= we; w++) {
    const ch = S.weekly[w]; if (!ch) continue;
    const who = Object.values(C).filter(p => p.weeks[w]?.weekly).map(p => ({ p, v: p.weeks[w].weekly })).sort((a, b) => b.v - a.v);
    wl += `<div class="task"><div class="row top"><span class="wk">W${w}</span><div class="grow"><div class="tt">${esc(ch.text)}</div><div class="small muted">${chLabel(ch)} · von ${esc(ch.setByName)}</div>${who.length ? `<div class="who">${chips(who)}</div>` : ''}</div></div></div>`;
  }
  const wc = `<section class="card" data-k="challenge"><div class="hd"><h2>Wochen-Challenges</h2><span class="aside">max. ${CONFIG.challengePts} P./Woche</span></div>${explWeekly()}${wl || '<p class="t2">Noch keine.</p>'}</section>`;
  // Spalten: 1 = untereinander · 2 = [Aufgaben] [Team + Challenges] · 3 = [Aufgaben] [Team] [Challenges]
  return `<div class="view">${nav}<div class="board chal">${pane('t', h)}<div class="grp gT">${pane('tm', teamSection(e, ce))}${pane('wc', wc)}</div></div></div>`;
}
function teamSection(e, ce) {
  const t = TEAM[e];
  let h = `<section class="card" data-k="team" data-form="ideas"><div class="hd"><h2>Team-Monat</h2><span class="aside">+${CONFIG.teamPts} P. wenn alle Ziele klappen</span></div>${explTeam()}`;
  if (t) h += teamHead(t, false);
  else if (now() < drawTime(e)) h += ideasBlock(e);
  else h += `<p class="t2">In dieser Etappe gab es keinen Team-Monat (keine Vorschläge).</p>`;
  if (e === ce && e < NUM_ETAPPEN && now() >= drawTime(e)) h += `<h3>Vorschläge für Etappe ${e + 1}</h3>${ideasBlock(e + 1)}`;
  return h + `</section>`;
}
function ideasBlock(e) {
  const list = ideasFor(S, e), open = now() < drawTime(e);
  let h = `<p class="small t2">Jeder schlägt ein Ziel pro Person vor. Am <b>${fmtDT(drawTime(e))}</b> werden ${CONFIG.teamDraw} davon zufällig gezogen und aufs ganze Team hochgerechnet.</p>`;
  h += list.length ? list.map(x => `<div class="task"><div class="row top"><div class="grow"><div class="tt">${esc(x.text)}</div><div class="small muted">${ideaRate(x)} · von ${esc(x.setByName)}</div></div>${x.setBy === S.me && open ? `<button class="link" data-act="delIdea" data-id="${esc(x.id)}">Zurückziehen</button>` : ''}</div></div>`).join('')
    : '<p class="small muted">Noch keine Vorschläge.</p>';
  if (canSuggest(e)) h += `<div class="stack idea"><input class="inp" id="iText" maxlength="60" placeholder="Was? z. B. Schritte sammeln" aria-label="Was soll das Team schaffen?">
    <select class="inp" id="iKind" aria-label="Art"><option value="sum">Menge: jeder trägt täglich eine Zahl ein</option><option value="count">Anzahl: jeder hakt ab (max. 1× pro Tag)</option></select>
    <div class="row wrapr"><input class="inp grow" id="iPer" inputmode="decimal" placeholder="z. B. 8000" aria-label="Wie viel pro Person"><input class="inp grow" id="iUnit" maxlength="20" placeholder="z. B. Schritte" aria-label="Einheit"><select class="inp auto" id="iPeriod" aria-label="Zeitraum"><option value="day">pro Tag</option><option value="week">pro Woche</option><option value="month">pro Monat</option></select></div>
    <button class="btn ghost" data-act="addIdea" data-e="${e}">Vorschlagen</button></div>`;
  return h;
}

/* ---------- VERLAUF ---------- */
function viewVerlauf() { // Handy/Tablet: eigener Tab
  return `<div class="view"><div class="board verl">${pane('loss', lossCard())}${pane('chron', chronicleCard())}</div></div>`;
}
function lossCard() {
  const players = Object.values(C).filter(p => p.active);
  let h = `<section class="card fillc"><div class="hd"><h2>Abnahme seit Start</h2><button class="link" data-act="ctab">${UI.chartTable ? 'Als Diagramm' : 'Als Tabelle'}</button></div>
    <p class="small muted">In Prozent vom eigenen Startgewicht.${isDesk() ? '' : ' Deine kg-Werte stehen unter <button class="link" data-tab="ich">Ich</button>, nur für dich.'}</p>`;
  if (!players.length) h += `<p class="t2">Noch keine Daten.</p>`;
  else if (UI.chartTable) {
    const maxS = Math.max(...players.flatMap(p => Object.keys(p.wb).map(Number)));
    h += `<div class="tscroll"><table class="t"><tr><th>Woche</th>${players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr>`;
    for (let k = 0; k <= maxS; k++) h += `<tr><td>${k === 0 ? 'Start' : k}</td>${players.map(p => `<td>${p.wb[k] !== undefined ? tn(lossStr(p.wb[k])) : '–'}</td>`).join('')}</tr>`;
    h += `</table></div>`;
  } else {
    CHARTS.loss = {
      series: players.map(p => ({ uid: p.uid, name: p.name, color: p.color, pts: Object.keys(p.wb).map(Number).sort((a, b) => a - b).map(k => [k, p.wb[k]]) })),
      yFmt: v => Math.abs(v) < 1e-9 ? '0' : (v > 0 ? '−' : '+') + pct(Math.abs(v)), xFmt: k => k === 0 ? 'Start' : 'W' + k,
      tip: v => lossStr(v), tipHead: k => (k === 0 ? 'Start' : 'Woche ' + k) + ' · ' + fmtD(slotStart(k)), xMin: 4, hi: 2, hl: S.me, aria: 'Abnahme in Prozent pro Woche',
    };
    h += `<div class="chart fill" data-chart="loss"></div>${legend(players)}`;
  }
  return h + `</section>`;
}
// Sieger und Letzte jeder abgeschlossenen Woche, neueste oben
function chronicleCard() {
  const lc = Math.min(lastClosedSlot(), CONFIG.weeks); if (lc < 1) return '';
  let rows = '';
  for (let w = lc; w >= 1; w--) {
    const r = rankWeek(C, w); if (!r.length) continue;
    const top = r[0].total, win = r.filter(x => x.total === top), lo = weekLosers(C, w);
    const loN = r.filter(x => lo.includes(x.uid));
    rows += `<tr><td>W${w}</td><td>${win.map(x => esc(x.name)).join(', ')} <span class="muted">${top}</span></td><td>${loN.length ? `<span class="bad">${loN.map(x => esc(x.name)).join(', ')}</span> <span class="muted">${loN[0].total}</span>` : '–'}</td></tr>`;
  }
  return rows ? `<section class="card"><div class="hd"><h2>Wochen-Chronik</h2><span class="aside">Sieger und Letzte</span></div><div class="tscroll"><table class="t chron"><tr><th>Woche</th><th>Sieger</th><th>Letzter</th></tr>${rows}</table></div></section>` : '';
}

/* Liniendiagramm: wird in echter Pixelgröße gezeichnet, damit die Schrift bei jeder Größe 12 px bleibt.
   .chart.fill in einer Spalte mit fester Höhe (Desktop, CSS setzt dann --fill: 1) füllt Breite UND Höhe des Panels,
   sonst ergibt sich die Höhe aus der Breite.
   Optionen: zero:false (y-Achse nicht ab 0, z. B. kg), x0 (erste Woche), area (Fläche bei 1 Linie), refs (Hilfslinien), hl (uid hervorheben) */
const RO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(es => es.forEach(e => drawChart(e.target))) : null;
function wireCharts() { RO?.disconnect(); document.querySelectorAll('#app .chart[data-chart]').forEach(el => { drawChart(el); RO?.observe(el); }); }
function drawChart(el) {
  const c = CHARTS[el.dataset.chart]; const W = Math.floor(el.clientWidth);
  const fill = getComputedStyle(el).getPropertyValue('--fill').trim() === '1';
  const H = fill ? Math.max(180, Math.floor(el.clientHeight)) : clamp(Math.round(W * .55), 200, 320);
  if (!c || W < 120 || el._sz === W + 'x' + H) return; el._sz = W + 'x' + H;
  const s = c.series.filter(x => x.pts.length);
  if (!s.length) { el.innerHTML = '<p class="t2">Noch keine Daten.</p>'; return; }
  const many = s.length > 6; el.classList.toggle('many', many);
  const names = c.labels ?? s.length <= 4;
  const R = names ? 14 + Math.max(...s.map(x => x.name.length * 7.4)) : 12, L = 44, T = 14, B = 26;
  const refs = c.refs || [];
  const vals = [...s.flatMap(x => x.pts.map(p => p[1])), ...refs.map(r => r.v)];
  let lo, hi;
  if (c.zero === false) { lo = Math.min(...vals); hi = Math.max(...vals); const span = c.minSpan ?? 2; if (hi - lo < span) { const m = (hi + lo) / 2; lo = m - span / 2; hi = m + span / 2; } }
  else { lo = Math.min(0, ...vals); hi = Math.max(c.hi ?? 1, ...vals); }
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= raw - 1e-9);
  lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step; if (hi <= lo) hi = lo + step;
  const x0 = c.x0 ?? 0;
  const xm = Math.max(x0 + (c.xMin ?? 4), ...s.flatMap(x => x.pts.map(p => p[0])));
  const per = (W - L - R) / (xm - x0);
  const x = k => L + per * (k - x0), y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  let g = '';
  for (let i = 0; lo + i * step <= hi + 1e-9; i++) { const v = lo + i * step; g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${Math.abs(v) < 1e-9 ? 'zero' : 'gl'}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${c.yFmt(v)}</text>`; }
  const xs = [1, 2, 4, 8, 12, 24].find(n => n * per >= 36) || 24;
  for (let k = x0; k <= xm; k += xs) g += `<text x="${x(k)}" y="${H - 8}" text-anchor="middle">${c.xFmt(k)}</text>`;
  for (const r of refs) { const yy = y(r.v).toFixed(1); g += `<line class="ref" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/>${r.label ? `<text class="reft" x="${W - R}" y="${(y(r.v) - 6).toFixed(1)}" text-anchor="end">${esc(r.label)}</text>` : ''}`; }
  let defs = '', lines = '', dl = ''; const lab = [];
  const ordered = [...s].sort((a, b) => (a.uid === c.hl) - (b.uid === c.hl)); // hervorgehobene Linie zuletzt = oben
  for (const se of ordered) {
    const lit = !many || se.uid === c.hl;
    const P = se.pts.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`);
    if (c.area && s.length === 1) {
      const id = 'ar-' + el.dataset.chart, base = (H - B).toFixed(1);
      defs += `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${se.color};stop-opacity:.32"/><stop offset="1" style="stop-color:${se.color};stop-opacity:0"/></linearGradient>`;
      lines += `<path d="M${P.join(' L')} L${x(se.pts[se.pts.length - 1][0]).toFixed(1)},${base} L${x(se.pts[0][0]).toFixed(1)},${base} Z" fill="url(#${id})"/>`;
    }
    lines += `<polyline class="ln${se.uid === c.hl ? ' hi' : ''}" style="color:${se.color}"${lit ? ' filter="url(#fx-glow)"' : ''} points="${P.join(' ')}"/>`;
    if (se.pts.length <= 12 && lit) lines += se.pts.map(p => `<circle class="pt" cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="3.5" style="color:${se.color}"/>`).join('');
    const lp = se.pts[se.pts.length - 1]; lab.push({ x: x(lp[0]), y: y(lp[1]), name: se.name });
  }
  if (names) { lab.sort((a, b) => a.y - b.y); for (let i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < 15) lab[i].y = lab[i - 1].y + 15; dl = lab.map(l => `<text class="nm" x="${(l.x + 8).toFixed(1)}" y="${(l.y + 4).toFixed(1)}">${esc(l.name)}</text>`).join(''); }
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.aria || '')}">${defs ? `<defs>${defs}</defs>` : ''}${g}<line class="xh" y1="${T}" y2="${H - B}" style="display:none"/>${lines}${dl}</svg><div class="tip" hidden></div>`;
  el._c = { x, x0, xm, per, L, s, c };
  if (el._wired) return; el._wired = true;
  const move = ev => {
    const z = el._c, svgEl = el.querySelector('svg'), tip = el.querySelector('.tip'), xh = el.querySelector('.xh'); if (!svgEl) return;
    const r = svgEl.getBoundingClientRect();
    const k = clamp(Math.round((ev.clientX - r.left - z.L) / z.per) + z.x0, z.x0, z.xm);
    let rows = z.s.map(se => ({ se, p: se.pts.find(p => p[0] === k) })).filter(o => o.p).sort((a, b) => b.p[1] - a.p[1]);
    if (!rows.length) { tip.hidden = true; xh.style.display = 'none'; return; }
    let more = 0; // bei vielen Spielern: die besten 9 und du
    if (rows.length > 10) { const keep = rows.slice(0, 9), mine = rows.find(o => o.se.uid === z.c.hl); if (mine && !keep.includes(mine)) keep.push(mine); more = rows.length - keep.length; rows = keep; }
    xh.setAttribute('x1', z.x(k)); xh.setAttribute('x2', z.x(k)); xh.style.display = '';
    tip.innerHTML = `<div class="muted" style="margin-bottom:4px">${z.c.tipHead(k)}</div>` + rows.map(o => `<div class="tr"><span class="row" style="gap:6px"><span class="dot" style="background:${o.se.color}"></span>${esc(o.se.name)}</span><b>${z.c.tip(o.p[1], k)}</b></div>`).join('') + (more ? `<div class="muted" style="margin-top:4px">+${more} weitere</div>` : '');
    tip.hidden = false;
    const px = z.x(k), tw = tip.offsetWidth;
    tip.style.left = (px + 12 + tw > r.width ? Math.max(0, px - tw - 12) : px + 12) + 'px';
  };
  el.addEventListener('pointermove', move); el.addEventListener('pointerdown', move);
  el.addEventListener('pointerleave', () => { const tip = el.querySelector('.tip'), xh = el.querySelector('.xh'); if (tip) tip.hidden = true; if (xh) xh.style.display = 'none'; });
}

/* ---------- ICH (privat: nur der eigene Browser zeigt kg und Ziel) ---------- */
function myKg() { // eigene kg aus players/{uid}/private/weights
  const me = C[S.me], ks = Object.keys(S.myWeights).map(Number).sort((a, b) => a - b);
  const lk = ks[ks.length - 1];
  return { ks, start: S.myWeights[me?.js ?? 0], last: lk !== undefined ? S.myWeights[lk] : undefined };
}
function viewIch() {
  const me = C[S.me], p = S.players[S.me];
  // Desktop: Ich und Verlauf in einem Tab. Spalten: 2 = [Ich] [Verlauf] · 3 = [Ziel, Meilensteine] [kg, Heatmap] [Verlauf] · 4 = Verlauf geteilt
  const v = isDesk() ? `<div class="grp gV">${pane('loss', lossCard())}${pane('chron', chronicleCard())}</div>` : '';
  return `<div class="view"><div class="board ich${v ? ' wv' : ''}"><div class="grp gI"><div class="grp gI1">${pane('goal', goalCard(me))}${pane('ms', msCard(me))}</div>
    <div class="grp gI2">${pane('kg', kgCard(me))}${pane('heat', heatCard(me, p))}</div></div>${v}</div></div>`;
}
function goalCard(me) {
  const p = S.players[S.me], g = me?.goal, act = !!me?.active, cur = act ? me.latest : 0, kg = myKg();
  const goalKg = g && kg.start ? kg.start * (1 - g / 100) : null; // nur für dich: Ziel in kg
  const prog = g && act ? Math.max(0, cur) / g : 0, done = !!me?.active && me.goalWeek !== null, ed = goalEditable(me, p);
  let txt;
  if (!g) txt = 'Stell dein Zielgewicht ein. Ab dem Startgewicht ist das Ziel fest.';
  else if (!act) txt = `Aktuell <b>−${tn(pct(g))} %</b>. Am ersten Montag rechnet die App das Ziel aus deinem echten Startgewicht neu aus, danach ist es fest.`;
  else if (done) txt = `<b class="ok">Ziel erreicht</b> in Woche ${me.goalWeek}.`;
  else txt = `Noch <b>${kg.last !== undefined && goalKg ? tn(fmt1(Math.max(0, kg.last - goalKg))) + ' kg' : tn(pct(g - Math.max(0, cur))) + ' %'}</b>${goalKg ? ` bis ${tn(fmt1(goalKg))} kg` : ''}, ${Math.round(prog * 100)} % geschafft.`;
  const lost = kg.start !== undefined && kg.last !== undefined ? kg.start - kg.last : null;
  const tiles = act ? `<div class="tiles">
    <div class="tile"><b class="num">${lost === null ? '–' : tn((lost > 0.049 ? '−' : lost < -0.049 ? '+' : '±') + fmt1(Math.abs(lost)))}</b><span>kg seit Start</span></div>
    <div class="tile"><b class="num">${tn(lossStr(me.bestLoss))}</b><span>bester Wert</span></div>
    <div class="tile"><b class="num">${me.streak.best}</b><span>Wochen-Streak-Rekord</span></div></div>` : '';
  const st0 = kg.start ?? S.myPlan?.estKg;
  const form = ed ? `${goalPicker('goal', { start: st0, target: S.myPlan?.targetKg ?? (g && st0 ? st0 * (1 - g / 100) : null), askStart: kg.start === undefined })}
    <button class="btn full${g ? ' ghost' : ''}" data-act="setGoal">${g ? 'Ziel ändern' : 'Ziel festlegen'}</button>`
    : g ? `<p class="small muted row">${svg('lock')}Fest seit deinem Startgewicht.</p>` : '';
  return `<section class="card goal${done ? ' done' : ''}" data-k="me" data-form="goal"><div class="hd"><h2>Dein Ziel</h2>${helpBtn('goal')}<span class="aside privnote">${svg('lock')}kg nur für dich</span></div>
    ${ed ? '' : `<div class="goalring">${ringSvg([{ p: Math.min(prog, 1), c: 'var(--pink)' }], 184, 18, 0, 'goal')}<div class="ringc"><b class="num">${act ? tn(lossStr(cur)) : '–'}</b><small>${g ? `Ziel −${tn(pct(g))} %${goalKg ? ` · ${tn(fmt1(goalKg))} kg` : ''}` : 'noch kein Ziel'}</small></div></div>`}
    <p class="small t2">${txt}</p>
    ${form}${exitBtn(me)}${tiles}
    ${seasonOver() && act ? `<button class="link" data-act="wrapped">Saisonrückblick ansehen</button>` : ''}</section>`;
}
function kgCard(me) {
  const kg = myKg();
  let h = `<section class="card kg fillc" data-k="weigh"><div class="hd"><h2>Dein Gewicht</h2>${kg.ks.length ? `<button class="link" data-act="kgtab">${UI.kgTable ? 'Als Diagramm' : 'Als Tabelle'}</button>` : ''}</div>`;
  if (!kg.ks.length) return h + `<p class="t2">Noch keine Werte. Montags ${weighHours} wiegen, dann steht hier dein Verlauf in kg.</p></section>`;
  const js = me?.js ?? kg.ks[0];
  const goalKg = me?.goal && kg.start ? kg.start * (1 - me.goal / 100) : null;
  if (UI.kgTable) {
    h += `<div class="tscroll"><table class="t"><tr><th>Woche</th><th>kg</th><th>seit Start</th><th>Punkte</th></tr>
      ${kg.ks.slice().reverse().map(k => `<tr><td>${k === js ? 'Start' : k}</td><td>${tn(fmt1(S.myWeights[k]))}</td><td>${me?.wb[k] !== undefined ? tn(lossStr(me.wb[k])) : '–'}</td><td>${k > js && me?.weeks[k] ? '+' + (me.weeks[k].weigh + me.weeks[k].bonus) : ''}</td></tr>`).join('')}</table></div>`;
  } else {
    CHARTS.kg = {
      series: [{ uid: S.me, name: 'Du', color: 'var(--pink)', pts: kg.ks.map(k => [k, S.myWeights[k]]) }], zero: false, area: true, labels: false, x0: js, xMin: 4, minSpan: 2,
      yFmt: v => pct(v), xFmt: k => k === js ? 'Start' : 'W' + k, tip: (v, k) => `${fmt1(v)} kg${k !== js && me?.wb[k] !== undefined ? ' · ' + lossStr(me.wb[k]) : ''}`,
      tipHead: k => (k === js ? 'Start' : 'Woche ' + k) + ' · ' + fmtD(slotStart(k)), refs: goalKg ? [{ v: goalKg, label: `Ziel ${fmt1(goalKg)} kg` }] : [], aria: 'Dein Gewicht in kg pro Woche',
    };
    h += `<div class="chart fill" data-chart="kg"></div>`;
  }
  return h + `<p class="small muted">Nur du siehst die kg-Werte, die anderen sehen nur Prozente.</p></section>`;
}
// GitHub-artige Heatmap über die ganze Saison: Spalte = Woche, Zeile = Wochentag (Mo–So)
function heatCard(me, p) {
  const W = CONFIG.weeks, today = dayIdx(), js = p?.joinedSlot || 0, hl = me?.hl || {};
  let cells = '', ticks = 0;
  for (let d = 0; d < W * 7; d++) {
    const done = hl[d] || [], n = done.slice(0, 3).filter(Boolean).length, lvl = Math.min(4, n + (done[3] ? 1 : 0));
    const fut = d > today, pre = d < 7 * js;
    if (!fut && !pre) ticks += n;
    const tip = fut || pre ? fmtD(dayDate(d)) : `${fmtD(dayDate(d))}: ${n} von 3${done[3] ? ' + Challenge' : ''}`;
    cells += `<i class="${fut ? 'f' : pre ? 'x' : 'l' + lvl}${d === today ? ' td' : ''}" style="--c:${Math.floor(d / 7) + d % 7}" title="${tip}"></i>`;
  }
  const top = Array.from({ length: NUM_ETAPPEN }, (_, i) => `<span style="--span:${Math.min(CONFIG.etappeWeeks, W - i * CONFIG.etappeWeeks)}">E${i + 1}</span>`).join('');
  const days = ['Mo', '', 'Mi', '', 'Fr', '', 'So'].map(t => `<span>${t}</span>`).join('');
  // Wochen mit allen 3 Wochenzielen (abgeschlossene Wochen plus die laufende, falls schon geschafft)
  const wks = Object.entries(me?.weeks || {}).filter(([w, x]) => +w <= Math.min(curWeek(), W) && (weekFinal(+w) || x.met));
  const met = wks.filter(([, x]) => x.met).length;
  const leg = `<div class="hm-legend" aria-hidden="true"><span>weniger</span>${[0, 1, 2, 3, 4].map(l => `<i class="${l ? 'l' + l : ''}"></i>`).join('')}<span>mehr</span></div>`;
  return `<section class="card heat" data-k="habits"><div class="hd"><h2>Habits, ganze Saison</h2><span class="aside">${W} Wochen · ${W * 7} Tage</span></div>
    <div class="heatbox" style="--w:${W}"><div class="heatg"><div class="hm-top" aria-hidden="true">${top}</div><div class="hm-days" aria-hidden="true">${days}</div>
    <div class="hm" role="img" aria-label="Heatmap: ${ticks} Haken, ${met} Wochen mit allen Zielen">${cells}</div></div></div>
    <div class="row" style="justify-content:space-between;flex-wrap:wrap"><p class="hm-sum"><span><b>${met}</b>${wks.length ? ` von ${wks.length}` : ''} Wochen alle Ziele</span><span><b>${ticks}</b> Haken</span></p>${leg}</div></section>`;
}
function msCard(me) {
  const cats = [['g', 'Dein Ziel'], ['l', 'Abnahme (bester Wert)'], ['w', 'Wiegen ohne Verpassen'], ['s', 'Streak']];
  const prog = m => m.cat === 'g' ? (me.goal ? `bisher ${pct(Math.max(0, me.latest))} von ${pct(me.goal)} %` : 'noch kein Ziel') : m.cat === 'l' ? `bisher ${pct(Math.max(0, me.bestLoss))} %` : m.cat === 'w' ? `bisher ${me.weighRun}` : `Rekord ${wochen(me.streak.best)}`;
  const groups = cats.map(([c, t]) => `<div><h4>${t}</h4><div class="chips">${MILESTONES.filter(m => m.cat === c).map(m => { const got = me.ms.includes(m.id); return `<span class="msi${got ? ' got' : ''}" title="${esc(m.label + (got ? ': erreicht' : ': ' + prog(m)))}">${got ? svg('check') : ''}${m.short || m.label}</span>`; }).join('')}</div></div>`).join('');
  const rest = r => tn(fmt1(Math.max(.1, Math.ceil(r * 10 - 1e-6) / 10))) + '&nbsp;%'; // aufrunden: nie "noch 0,0 %"
  const next = me.active ? ['g', 'l', 'w', 's'].map(c => MILESTONES.find(x => x.cat === c && !me.ms.includes(x.id))).filter(Boolean).map(x =>
    x.cat === 'g' ? (me.goal ? `${x.label} (noch ${rest(me.goal - me.latest)})` : null) : x.cat === 'l' ? `${x.label} (noch ${rest(x.n - me.bestLoss)})` : x.cat === 'w' ? `${x.label} (bisher ${me.weighRun})` : `${x.label} (Rekord ${wochen(me.streak.best)})`) : [];
  const nx = next.filter(Boolean);
  return `<section class="card msc" data-k="rank"><div class="hd"><h2>Meilensteine</h2>${helpBtn('ms')}<span class="aside"><b>${me.ms.length}</b>/${MILESTONES.length}</span></div><div class="msg">${groups}</div>
    ${nx.length ? `<p class="small muted">Als Nächstes: ${nx.join(' · ')}</p>` : ''}</section>`;
}

/* ---------- SAISONRÜCKBLICK (Wrapped) ---------- */
function wrappedData() {
  const p = C[S.me]; if (!p?.active) return null;
  const tot = rankTotal(C), mine = tot.find(x => x.uid === S.me); if (!mine) return null;
  const f = fees(p, null), ser = pointsSeries(), ms = ser.find(x => x.uid === S.me);
  // Nemesis: wessen Punktestand lag über die Saison im Schnitt am nächsten an deinem (Wochen, in denen beide dabei waren)?
  let nem = null;
  if (ms) for (const q of ser) {
    if (q.uid === S.me) continue;
    const qm = new Map(q.pts), from = Math.max(p.js, C[q.uid]?.js ?? 0);
    let sum = 0, n = 0, last = null;
    for (const [w, v] of ms.pts) if (w > from && qm.has(w)) { sum += Math.abs(v - qm.get(w)); n++; last = v - qm.get(w); }
    if (!n) continue;
    const avg = sum / n;
    if (!nem || avg < nem.avg - 1e-9 || (Math.abs(avg - nem.avg) < 1e-9 && q.name.localeCompare(nem.name) < 0)) nem = { name: q.name, avg, n, pts: q.pts, last };
  }
  // Wochensiege: Wochen, in denen niemand mehr Punkte hatte (bei Gleichstand zählt es für alle Ersten)
  let wins = 0, weeks = 0;
  for (let w = p.js + 1; w <= CONFIG.weeks; w++) {
    const r = rankWeek(C, w), m = r.find(x => x.uid === S.me); if (!m) continue;
    weeks++; if (r.length > 1 && m.total > 0 && m.total === r[0].total) wins++;
  }
  return { name: p.name, loss: p.latest, pos: 1 + tot.filter(x => x.total > mine.total).length, of: tot.length, total: mine.total, wins, weeks,
    strafen: f.strafen, missed: f.missed, losers: f.losers, habitWeeks: f.habitWeeks, streak: p.streak.best, nem, mine: ms?.pts || [], winner: tot[0], pot: pot(C).total };
}
function duelSvg(a, b) { // Mini-Diagramm: du (durchgezogen) gegen Nemesis (gestrichelt)
  const all = [...a, ...b], x0 = Math.min(...all.map(p => p[0])), xm = Math.max(x0 + 1, ...all.map(p => p[0])), ym = Math.max(1, ...all.map(p => p[1]));
  const Wd = 300, H = 56, x = k => ((k - x0) / (xm - x0) * (Wd - 4) + 2).toFixed(1), y = v => (H - 3 - v / ym * (H - 6)).toFixed(1);
  const line = (pts, cls) => `<polyline class="${cls}" vector-effect="non-scaling-stroke" points="${pts.map(p => `${x(p[0])},${y(p[1])}`).join(' ')}"/>`;
  return `<svg viewBox="0 0 ${Wd} ${H}" preserveAspectRatio="none" aria-hidden="true">${line(b, 'nem')}${line(a, 'me')}</svg>`;
}
function wrappedHtml(fresh) {
  const d = wrappedData(); if (!d) return '';
  const end = dayDate(CONFIG.weeks * 7 - 1), gain = d.loss < 0.05;
  const fd = d.nem ? Math.round(d.nem.last) : 0;
  const final = !d.nem ? '' : fd > 0 ? `am Ende ${ptsStr(fd)} vorn` : fd < 0 ? `am Ende ${ptsStr(-fd)} dahinter` : 'am Ende punktgleich';
  const fee = d.strafen ? [d.missed && `${d.missed}× Wiegen verpasst`, d.habitWeeks && `${d.habitWeeks}× Wochenziele verfehlt`, d.losers && `${d.losers}× Letzter`].filter(Boolean).join(' · ') : 'kein einziger Euro';
  return `<div class="wrapped${fresh ? ' fresh' : ''}" role="dialog" aria-modal="true" aria-label="Saisonrückblick" tabindex="-1">
    <article class="wcard">
      <header class="wtop"><span class="row" style="gap:6px">${logoImg('mark sm')}Club der Fettsäcke</span><span>Saison ${START.getFullYear()}/${String(end.getFullYear()).slice(2)}</span></header>
      <p class="wname">${esc(d.name)}</p>
      <div class="wb w-loss${gain ? ' gain' : ''}"><span class="wl">${gain ? 'seit Start' : 'vom Startgewicht verloren'}</span><b class="wbig" data-cnt="${d.loss}" data-f="loss">${tn(lossStr(d.loss))}</b></div>
      <div class="wgrid">
        <div class="wb w-rank"><span class="wl">Platz</span><b class="wnum" data-cnt="${d.pos}">${d.pos}</b><span class="ws">von ${d.of} · ${nf(d.total)} Punkte</span></div>
        <div class="wb w-streak"><span class="wl">Längste Streak</span><b class="wnum" data-cnt="${d.streak}">${d.streak}</b><span class="ws">Wochen am Stück, alle Ziele</span></div>
        <div class="wb w-fee"><span class="wl">Strafen in den Topf</span><b class="wnum" data-cnt="${d.strafen}" data-f="eur">${eur(d.strafen)}</b><span class="ws">${fee}</span></div>
        <div class="wb w-wins"><span class="wl">Wochensiege</span><b class="wnum" data-cnt="${d.wins}">${d.wins}</b><span class="ws">von ${d.weeks} Wochen ganz oben</span></div>
        ${d.nem ? `<div class="wb w-nem"><span class="wl">Deine Nemesis</span><b class="wnum">${esc(d.nem.name)}</b><span class="ws">im Schnitt ${tn(fmt1(d.nem.avg))} Punkte Abstand über ${d.nem.n} Wochen, ${final}</span>${duelSvg(d.mine, d.nem.pts)}</div>` : ''}
      </div>
      <footer class="wfoot"><span>Sieger: <b>${esc(d.winner.name)}</b></span><span>Topf: <b>${eur(d.pot)}</b></span></footer>
    </article>
    <div class="wact"><span class="small t2">Screenshot machen und ab in die Gruppe.</span><button class="btn ghost" data-act="closeModal">Schließen</button></div></div>`;
}
function runCountUps(root) {
  if (reducedMotion()) return;
  const els = [...root.querySelectorAll('[data-cnt]')]; if (!els.length) return;
  const F = { loss: v => lossStr(v), eur: v => eur(v), int: v => nf(v) };
  els.forEach(el => { el._to = +el.dataset.cnt; el._f = F[el.dataset.f] || F.int; el.innerHTML = tn(el._f(0)); });
  const t0 = performance.now(), dur = 1300;
  const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; els.forEach(el => { el.innerHTML = tn(el._f(el._to * e)); }); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------- ERKLÄRUNGEN ("Was bedeutet das?") ----------
   Alle Erklärtexte an einer Stelle, Zahlen immer aus CONFIG. Genutzt von den ?-Knöpfen (helpBtn → Popover bzw. Bottom Sheet),
   vom Regeln-Tab, von der Einführung und von „So läuft's“ in den Challenges-Karten.
   Jeder Eintrag: 2–5 kurze Sätze und ein Beispiel mit echten Zahlen. */
const exWeek = () => { // eine realistische Woche (Einführung, Punkte-Erklärung)
  const tenths = Math.min(6, CONFIG.weighMaxTenths), weigh = tenths * CONFIG.weighPerTenth;
  const hs = [['Kochen statt Lieferdienst', 3, 4], ['Keine Softdrinks', 6, 7], ['1× 10 km laufen', 1, 1]];
  const habits = hs.reduce((a, [, d, t]) => a + habitPts(d, t), 0), ch = challengePoints({ kind: 'daily' }, 3);
  return { tenths, weigh, hs, habits, ch, total: weigh + habits + ch };
};
const nbPct = t => t.replace(/(\d) %/g, '$1&nbsp;%').replace(/(\d) €/g, '$1&nbsp;€'); // kein Umbruch vor % und €
const hx = (items, ex) => nbPct(`<ul class="hl">${items.map(x => `<li>${x}</li>`).join('')}</ul>${ex ? `<p class="hx"><b>Beispiel:</b> ${ex}</p>` : ''}`);
const HELP_T = {
  points: 'So kommen die Punkte zusammen', weigh: 'Waage-Punkte und Tiefstwert', cap: 'Deckel: höchstens 1 % pro Woche', habits: 'Habits und Wochenziele',
  confirm: 'Gruppe bestätigt', extras: 'Extra-Habits', weekly: 'Wochen-Challenge', tasks: 'Extra-Aufgaben mit Foto-Beweis', team: 'Team-Monat',
  goal: 'Dein Ziel', hold: 'Haltephase', exit: 'Aussteigen', pause: 'Pause', streak: 'Streak und Joker', ms: 'Meilensteine', pot: 'Topf und Kasse',
  join: 'Später einsteigen', push: 'Erinnerungen', late: 'Nachtrag',
};
const HELP = {
  points: () => { const x = exWeek(), wMax = CONFIG.weighMaxTenths * CONFIG.weighPerTenth; return hx([
    `Jede Woche zählt neu: Waage bis <b>${wMax}</b>, Habits bis <b>${habitMax()}</b>, Wochen-Challenge bis <b>${CONFIG.challengePts}</b> Punkte.`,
    `Pro Etappe kommen dazu: <b>+${CONFIG.taskPts}</b> für jede bestätigte Extra-Aufgabe und <b>+${CONFIG.teamPts}</b>, wenn der Team-Monat klappt.`,
    `Alles zählt in Prozent vom eigenen Startgewicht, damit es für jede Größe fair ist.`],
    `${fmt1(x.tenths / 10)} % unter dem Tiefstwert (${x.weigh}), Habits ${x.hs.map(([, d, t]) => `${d}/${t}`).join(', ')} (${x.habits}), Challenge an 3 Tagen (${x.ch}): <b>${x.total} Punkte</b>.`); },
  weigh: () => { const t = 6, p = t * CONFIG.weighPerTenth; return hx([
    `Jeden <b>Montag ${weighHours}</b> wiegen: morgens, nüchtern, gleiche Waage. Gezählt wird in Prozent von deinem Startgewicht, die anderen sehen nie deine kg.`,
    `Punkte gibt es nur für den Teil <b>unter deinem bisherigen Tiefstwert</b>: ${CONFIG.weighPerTenth} pro 0,1 %.`,
    `Zunehmen kostet keine Punkte. Bis du wieder unter dem alten Tiefstwert bist, gibt die Waage aber 0.`,
    `Nicht gewogen = 0 Waage-Punkte und <b>${eur(CONFIG.strafe)}</b> in den Topf.`],
    `Tiefstwert −2,0 %, heute −${fmt1(2 + t / 10)} %: ${t} × 0,1 % = <b>${p} Punkte</b>. Nächste Woche −2,3 %: 0 Punkte, der Tiefstwert bleibt −${fmt1(2 + t / 10)} %.`); },
  cap: () => { const wMax = CONFIG.weighMaxTenths * CONFIG.weighPerTenth, c = CONFIG.weighMaxTenths / 10; return hx([
    `Pro Woche zählen höchstens <b>${fmt1(c)} %</b> unter dem Tiefstwert, also maximal <b>${wMax} Waage-Punkte</b>.`,
    `Was darüber hinausgeht, bringt nichts, auch nicht später. Crash-Diäten lohnen sich also nicht.`,
    `Gesund sind etwa 0,5–1 % pro Woche.`],
    `Tiefstwert −3,0 %, heute −${fmt1(3 + c + 0.5)} %: gezählt wird ${fmt1(c)} %, also ${wMax} Punkte. Dein neuer Tiefstwert ist trotzdem −${fmt1(3 + c + 0.5)} %.`); },
  habits: () => hx([
    `Du hast <b>3 eigene Habits</b>, jedes mit einem Wochenziel von 1× bis 7×. Muss nicht Sport sein.`,
    `Jedes bringt bis zu <b>${CONFIG.habitMaxPts} Punkte</b> pro Woche, anteilig: ${CONFIG.habitMaxPts} × geschafft ÷ Ziel, gerundet. Mehr als das Ziel zählt nicht.`,
    `Abhaken geht bis zu ${CONFIG.backfillDays} Tage rückwirkend, die Vorwoche aber nur bis Montag ${CONFIG.deadlineHour}:00 Uhr.`,
    `Eine Woche ohne alle 3 Wochenziele kostet <b>${eur(CONFIG.habitFee)}</b>.`,
    `Ändern geht vor dem Start und in der 1. Woche jeder Etappe. Zu leichte Habits darf die Gruppe per Veto ablehnen.`],
    `„Kochen“ mit Ziel 4×, geschafft 3×: ${CONFIG.habitMaxPts} × 3 ÷ 4 = <b>${habitPts(3, 4)} Punkte</b>. Mit 5× wären es ${habitPts(5, 4)}, nicht mehr.`),
  confirm: () => hx([
    `Bei Habits mit „Gruppe bestätigt“ braucht <b>jeder Haken ein Foto</b> als Beweis. Er zählt erst, wenn <b>jemand anderes</b> das Foto ansieht und bestätigt, bis dahin ist er gestrichelt.`,
    `Bestätigen geht wie Abhaken bis zu ${CONFIG.backfillDays} Tage danach, für die Vorwoche nur bis Montag ${CONFIG.deadlineHour}:00 Uhr.`,
    `Nur bestätigen, wenn du es gesehen hast oder ein Beweis da ist. Hier stehen auch Extra-Aufgaben, die auf eine Prüfung warten.`],
    `Siggi hakt am Dienstag „Wohnung aufräumen“ mit einem Foto der aufgeräumten Küche ab. Bestätigst du bis Donnerstag (${CONFIG.backfillDays} Tage danach), zählt der Haken, am Freitag ginge es nicht mehr.`),
  extras: () => hx([
    `Für alles, wobei die Gruppe dir Druck machen soll, z. B. Wohnung aufräumen.`,
    `Extra-Habits bringen <b>keine Punkte</b>, kosten keine Strafe und schicken keine Erinnerung.`,
    `Bis zu ${EXTRA_MAX} Stück, jederzeit änderbar: direkt in der Habit-Karte oder im Profil.`,
    `Mit „Gruppe bestätigt“ braucht jeder Haken ein Foto und zählt erst, wenn jemand anderes ihn bestätigt.`],
    `„Wohnung aufräumen“ 3× pro Woche, 2 Haken: die Zeile zeigt 2/3, an deinen Punkten und am Topf ändert sich nichts.`),
  weekly: () => { const end = CONFIG.deadlineHour + CONFIG.chooseHours, n = Math.min(5, 7); return hx([
    `Jede Woche eine kleine Aufgabe für alle, abgehakt in der Challenge-Zeile unter deinen Habits.`,
    `Montag nach dem Wiegeschluss (${CONFIG.deadlineHour}:00 Uhr) darf der <b>Wochenletzte ${CONFIG.chooseHours} Stunden lang allein</b> wählen, danach jeder, wer zuerst kommt.`,
    `Täglich: 1 Punkt pro Tag, höchstens ${CONFIG.challengePts}. 1× pro Woche: ${CONFIG.challengePts} Punkte, 2×: je ${Math.round(CONFIG.challengePts / 2)}.`,
    `Auslassen kostet nichts und bricht keine Streak.`],
    `Siggi war Letzter und wählt bis ${end >= 24 ? 'Dienstag' : 'Montag'} ${end % 24}:00 Uhr „Treppe statt Aufzug, täglich“. Wer es an ${n} Tagen schafft, bekommt <b>${challengePoints({ kind: 'daily' }, n)} Punkte</b>.`); },
  tasks: () => hx([
    `Jeder stellt <b>1 Aufgabe pro Etappe</b>, die raus aus der Komfortzone führt. Jeder darf jede machen, auch die eigene.`,
    `Gemeldet wird mit einem <b>Foto als Beweis</b> (Kamera oder Galerie), z. B. Screenshot der Laufuhr oder ein Foto vor Ort. Alle in der Gruppe sehen es.`,
    `<b>Jemand anderes</b> bestätigt oder lehnt mit Grund ab. Abgelehnt? Mit einem neuen Foto noch einmal melden, bis zum Ende der Etappe.`,
    `Bestätigt = <b>+${CONFIG.taskPts} Punkte</b>, zählt in Etappe und Gesamt, nicht in der Woche.`],
    `Siggi stellt „2× 5 km laufen“. Du meldest mit dem Screenshot deiner Uhr, Julian bestätigt: +${CONFIG.taskPts} Punkte.`),
  team: () => { const n = 3, per = 8000; return hx([
    `Jeder schlägt pro Etappe ein Ziel pro Person vor. Am ersten Montag der Etappe um ${CONFIG.deadlineHour}:00 Uhr werden <b>${CONFIG.teamDraw} gezogen</b>.`,
    `Hochgerechnet wird aufs Team: Satz pro Person × Spieler × Wochen. Pausen und Spätstarter zählen nur ihre Wochen.`,
    `Jeder trägt auf Heute bei. Sind am Ende <b>alle ${CONFIG.teamDraw} Ziele</b> erreicht, bekommt jeder mit Eintrag <b>+${CONFIG.teamPts}</b>. Fehlt eins, bekommt keiner etwas.`],
    `„${nf(per)} Schritte pro Tag“ bei ${n} Spielern und ${CONFIG.etappeWeeks} Wochen: ${nf(per)} × 7 × ${n} × ${CONFIG.etappeWeeks} = <b>${nf(per * 7 * n * CONFIG.etappeWeeks)} Schritte</b> fürs Team.`); },
  goal: () => hx([
    `Beim Beitreten stellst du dein Zielgewicht ein, die App rechnet es in Prozent um (${GOAL_MIN}–${GOAL_MAX} %).`,
    `Mit dem echten Startgewicht am ersten Montag wird es endgültig, <b>danach ist es fest</b>. Alle sehen nur den Prozentwert, die kg nur du.`,
    `Erreichst du es, wählst du: <b>weitermachen</b> (Haltephase) oder <b>aussteigen</b> und ${eur(CONFIG.einsatz)} Einsatz zurück.`],
    `Startgewicht 100 kg, Zielgewicht 90 kg: dein Ziel ist −10 %. Ab einem Wiegen mit −10,0 % ist es erreicht.`),
  hold: () => { const wMax = CONFIG.weighMaxTenths * CONFIG.weighPerTenth, hb = CONFIG.holdBand; return hx([
    `Ziel erreicht und du bleibst dabei: ab der nächsten Woche beginnt die Haltephase.`,
    `Alles läuft weiter wie vorher, auch Habits mit Strafe und die Challenge. Nur die Waage zählt anders:`,
    `Liegst du höchstens <b>${pct(hb)} Prozentpunkt${hb === 1 ? '' : 'e'}</b> über deinem Ziel, gibt es jede Woche die vollen <b>${wMax} Waage-Punkte</b>, sonst 0.`],
    `Ziel −10 %: bei −${fmt1(10 - hb + 0.4)} % gibt es ${wMax} Punkte, bei −${fmt1(10 - hb - 0.2)} % gibt es 0.`); },
  exit: () => { const f = 2 * CONFIG.strafe + 3 * CONFIG.habitFee; return hx([
    `Aussteigen geht, wenn du dein Ziel erreicht hast und dein <b>aktuelles Wiegen</b> im Ziel-Band liegt (höchstens ${pct(CONFIG.holdBand)} Prozentpunkt darüber).`,
    `Du bekommst deinen <b>Einsatz von ${eur(CONFIG.einsatz)} zurück</b>, frühere Strafen bleiben im Topf.`,
    `Danach keine Punkte, Strafen oder Erinnerungen mehr, dein Ergebnis wird eingefroren. Den Topf kannst du nicht mehr gewinnen. <b>Geht nicht rückgängig.</b>`],
    `Ziel −8 % nach 14 Wochen, bisher 2× Wiegen verpasst und 3 Wochen ohne alle Ziele: du bekommst ${eur(CONFIG.einsatz)} zurück, die ${eur(f)} Strafen bleiben drin.`); },
  pause: () => hx([
    `Krank oder im Urlaub? Bis zu <b>${CONFIG.pauseWeeks} Wochen</b> pro Saison kannst du im Profil pausieren.`,
    `Eine Pause gilt für eine ganze Woche (Mo–So) und das Wiegen am Montag danach. Die laufende Woche geht bis Mittwoch 23:59.`,
    `In der Pause: keine Punkte, keine Strafen, nicht Wochenletzter, keine Erinnerungen. Die Streak bleibt stehen.`],
    `Pause in Woche 6: Haken zählen nicht, das Wiegen am Montag danach fällt weg, keine ${eur(CONFIG.strafe)}. Danach vergleicht die Waage wie immer mit deinem Tiefstwert.`),
  streak: () => hx([
    `Die Streak zählt <b>Wochen am Stück mit allen 3 Wochenzielen</b>. Punkte gibt es dafür nicht, nur Ehre und Meilensteine.`,
    `Die laufende Woche zählt, sobald sie geschafft ist. Pause und Haltephase unterbrechen nicht, die Challenge zählt nicht mit.`,
    `Pro Etappe hast du <b>1 Joker</b>: Er rettet automatisch die erste verpasste Woche, solange eine Streak läuft.`],
    `5 Wochen geschafft, Woche 6 verpasst: der Joker springt ein, die Streak läuft weiter. Verpasst du in derselben Etappe noch eine, fängt sie bei 0 an.`),
  ms: () => hx([
    `Ziel erreicht · −2, −5, −7,5 und −10 % vom Startgewicht (bester Wert) · 4, 10 und 20 Wochen ohne verpasstes Wiegen · Streak 4 und 12 Wochen.`,
    `Sie bringen keine Punkte, stehen aber im Ranking und im Tab Ich.`],
    `Bester Wert −5,3 %: „−2 %“ und „−5 %“ sind erreicht, als Nächstes kommt „−7,5 %“ (noch 2,2 %).`),
  pot: () => { const f = CONFIG.strafe + 2 * CONFIG.habitFee + CONFIG.loserFee; return hx([
    `Jeder zahlt einmal <b>${eur(CONFIG.einsatz)} Einsatz</b>.`,
    `Dazu <b>${eur(CONFIG.strafe)}</b> pro verpasstem Wiegen, <b>${eur(CONFIG.habitFee)}</b> pro Woche ohne alle 3 Wochenziele und <b>${eur(CONFIG.loserFee)}</b> für den Wochenletzten (nur wenn nicht alle gleich viele Punkte haben).`,
    `Der <b>Gesamtsieger</b> nach Woche ${CONFIG.weeks} bekommt alles. Wer was zahlt, steht unter Ranking → Kasse, nach Etappe.`],
    `1× Wiegen verpasst, 2 Wochen ohne alle Ziele, 1× Letzter: ${eur(CONFIG.strafe)} + ${eur(2 * CONFIG.habitFee)} + ${eur(CONFIG.loserFee)} = <b>${eur(f)}</b> zusätzlich zum Einsatz.`); },
  join: () => hx([
    `Neue Leute können jederzeit einsteigen und starten am nächsten Montag mit ihrem Startgewicht.`,
    `Verpasst jemand sein Startgewicht, rutscht sein Start automatisch eine Woche weiter.`,
    `Für Spätstarter ist die Etappenwertung die faire Chance.`],
    `Einstieg am Mittwoch in Woche 3: Startgewicht am Montag danach, gezählt wird ab Woche 4.`),
  push: () => hx([
    `Im Profil einschalten: <b>Montag 8:00 Uhr</b>, wenn du noch nicht gewogen hast, und <b>täglich 21:00 Uhr</b>, wenn ein Wochenziel offen ist und das Habit heute noch nicht abgehakt ist.`,
    `Auch in der Haltephase, aber nicht in Pausenwochen und nicht nach dem Ausstieg.`,
    `Dazu eine Nachricht, sobald jemand eine Extra-Aufgabe, einen Team-Vorschlag oder die Wochen-Challenge einträgt (8–22 Uhr), und um 18 Uhr ein Hinweis, wenn deine eigene Aufgabe oder dein Vorschlag noch fehlt.`,
    `Auf dem iPhone nur aus der installierten App (Teilen → „Zum Home-Bildschirm“, ab iOS 16.4).`],
    `Donnerstag 21:00 Uhr, „Kochen“ steht bei 2/4 und ist heute nicht abgehakt: du bekommst „Kochen 2/4“.`),
  late: () => hx([
    `Wer das Wiegefenster am Montag (${weighHours}) verpasst hat, kann einen Admin um einen Nachtrag bitten.`,
    `Der Admin erlaubt das Wiegen dieses Montags bis zu einer Frist, höchstens ${CONFIG.lateMaxDays} Tage. Auf Heute steht dann „Nachtrag erlaubt bis …“.`,
    `Fehlt noch dein Startgewicht, beginnt dein Start wieder an diesem Montag, dann zählen auch die Haken dieser Woche. Nach der Frist gilt das Wiegen als verpasst wie immer.`],
    `Julian hat am Montag um 15 Uhr noch nicht gewogen. Der Admin erlaubt den Nachtrag bis 23:59 Uhr, Julian trägt um 18 Uhr ein: kein verpasstes Wiegen, keine ${eur(CONFIG.strafe)}.`),
};
const helpBtn = k => `<button type="button" class="qbtn" data-act="help" data-k="${k}" aria-label="Erklärung: ${HELP_T[k]}" aria-haspopup="dialog">?</button>`;
// Popover (Desktop) bzw. Bottom Sheet (Handy/Tablet). Eigene Ebene außerhalb von #app und #modal: Neuzeichnen schließt sie nicht.
let HELP_OPEN = null;
function openHelp(k, btn) {
  closeHelp(false);
  let box = document.getElementById('help');
  if (!box) { box = document.createElement('div'); box.id = 'help'; document.body.appendChild(box); }
  const pop = isDesk();
  box.className = pop ? 'help pop' : 'help sheetm';
  box.innerHTML = `${pop ? '' : '<div class="helpbg" data-act="helpClose"></div>'}<div class="helpbox" role="dialog" aria-modal="${pop ? 'false' : 'true'}" aria-labelledby="helpT" tabindex="-1">
    <div class="hd"><h2 id="helpT">${HELP_T[k]}</h2><button class="iconbtn" data-act="helpClose" aria-label="Erklärung schließen">${svg('close')}</button></div>${HELP[k]()}</div>`;
  HELP_OPEN = { k, btn }; btn?.setAttribute('aria-expanded', 'true');
  const hb = box.querySelector('.helpbox');
  if (pop && btn) { // unter (oder über) dem Knopf, im Fenster halten
    const r = btn.getBoundingClientRect(), w = Math.min(380, innerWidth - 32);
    hb.style.width = w + 'px'; hb.style.left = clamp(r.left + r.width / 2 - w / 2, 16, innerWidth - w - 16) + 'px';
    const h = hb.offsetHeight, below = r.bottom + 8 + h <= innerHeight - 16;
    hb.style.top = (below ? r.bottom + 8 : Math.max(16, r.top - 8 - h)) + 'px';
  }
  hb.focus({ preventScroll: true });
}
function closeHelp(refocus = true) {
  const box = document.getElementById('help'); if (!box || !HELP_OPEN) return;
  const { k, btn } = HELP_OPEN; HELP_OPEN = null; box.innerHTML = ''; box.className = ''; btn?.removeAttribute('aria-expanded');
  if (refocus) (btn?.isConnected ? btn : document.querySelector(`.qbtn[data-k="${k}"]`))?.focus({ preventScroll: true });
}
window.addEventListener('resize', () => { if (HELP_OPEN && isDesk()) closeHelp(false); });

/* ---------- REGELN ---------- */
// compact (Anmeldung): Abschnitte als aufklappbare Liste statt Textwand
function viewRegeln(compact) {
  const end = dayDate(CONFIG.weeks * 7 - 1);
  // Abschnitte = Einträge aus HELP (dieselben Texte wie hinter den ?-Knöpfen)
  const sec = k => compact ? `<details class="rs" id="r-${k}"><summary>${HELP_T[k]}</summary>${HELP[k]()}</details>`
    : `<div class="rs" id="r-${k}"><h3>${HELP_T[k]}</h3>${HELP[k]()}</div>`;
  const keys = ['points', 'weigh', 'cap', 'habits', 'confirm', 'extras', 'weekly', 'tasks', 'team', 'goal', 'hold', 'exit', 'pause', 'streak', 'ms', 'pot', 'join', 'push', 'late'];
  return `<section class="card rules${compact ? ' compact' : ''}"><div class="hd"><h2>${compact ? 'Alle Regeln' : 'Regeln'}</h2>${S.member ? '<button class="link" data-act="obOpen">Einführung nochmal ansehen</button>' : ''}</div><div class="rcols">
  <div class="rs"><p><b>${CONFIG.weeks} Wochen</b> (${fmtD(START)}${START.getFullYear()} bis ${fmtD(end)}${end.getFullYear()}), aufgeteilt in <b>${NUM_ETAPPEN} Etappen</b> à ${CONFIG.etappeWeeks} Wochen. Alles wird in <b>Prozent vom eigenen Startgewicht</b> gerechnet, damit es für jede Größe fair ist. In einer normalen Woche kommt gut die Hälfte der Punkte von der Waage.</p></div>
  ${keys.map(sec).join('')}
  </div></section>`;
}

/* ---------- PROFIL / OVERLAYS ---------- */
function pushInfo() {
  if (DB.pushState() === 'on') return 'on';
  if (DEMO) return 'off';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (ios && !standalone) return 'ios';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'off';
}
function pauseBlock() {
  const me = C[S.me]; if (!me || me.finished) return '';
  const left = CONFIG.pauseWeeks - me.paused.length, opts = pauseOptions(me);
  const list = me.paused.map(w => `<div class="row"><span class="small grow">${pauseLbl(w)}</span>${canUnpause(w) ? `<button class="link" data-act="unpause" data-w="${w}">Zurücknehmen</button>` : ''}</div>`).join('');
  return `<h3>Pause (krank, Urlaub) ${helpBtn('pause')}</h3>
    <p class="small t2">Noch <b>${left}</b> von ${CONFIG.pauseWeeks} Pausenwochen. Eine Pause gilt für eine ganze Woche (Mo–So) und das Wiegen am Montag danach: keine Punkte, keine Strafen, Streak bleibt stehen. Die laufende Woche geht bis Mittwoch 23:59.</p>
    ${list}${opts.length ? `<div class="row"><select class="inp grow" id="pWeek" aria-label="Woche pausieren">${opts.map(w => `<option value="${w}">${pauseLbl(w)}</option>`).join('')}</select><button class="btn ghost" data-act="pause">Pausieren</button></div>` : ''}`;
}
// Admin (CONFIG.adminUids, im Demo jeder): Nachtrag erlauben, wenn jemand das Wiegefenster verpasst hat
const isAdmin = () => DEMO || (CONFIG.adminUids || []).includes(S.me);
function adminBlock() {
  if (!isAdmin()) return '';
  const lc = Math.min(lastClosedSlot(), CONFIG.weeks), tnow = realNow();
  const ps = Object.entries(S.players).filter(([, x]) => x.status !== 'finished').sort((a, b) => String(a[1].name).localeCompare(String(b[1].name)));
  const active = ps.filter(([, x]) => lateOpen(x));
  const slotLbl = k => `${fmtD(slotStart(k))} · ${k === 0 ? 'Startgewicht' : `Woche ${k} (bzw. Start)`}`;
  const list = active.map(([u, x]) => `<div class="row"><span class="small grow"><b>${esc(x.name)}</b>: ${slotLbl(x.lateSlot)}, bis ${fmtDT(new Date(tsNum(x.lateUntil)))}</span><button class="link" data-act="revokeLate" data-u="${esc(u)}">Aufheben</button></div>`).join('');
  const def = new Date(tnow); def.setHours(23, 59, 0, 0); if (def <= tnow) def.setDate(def.getDate() + 1);
  const slots = []; for (let k = Math.max(0, lc - 2); k <= lc; k++) slots.push(k);
  const form = slots.length ? `<label class="f" for="aP">Spieler</label><select class="inp" id="aP">${ps.map(([u, x]) => `<option value="${esc(u)}">${esc(x.name)}${u === S.me ? ' (du)' : ''}</option>`).join('')}</select>
    <label class="f" for="aS">Wiegen</label><select class="inp" id="aS">${slots.map(k => `<option value="${k}"${k === lc ? ' selected' : ''}>${slotLbl(k)}</option>`).join('')}</select>
    <label class="f" for="aU">Nachtrag erlaubt bis</label><div class="row"><input class="inp grow" type="datetime-local" id="aU" value="${toLocalInput(def)}"><button class="btn ghost" data-act="grantLate">Nachtrag erlauben</button></div>`
    : '<p class="small muted">Noch ist kein Wiegefenster vorbei.</p>';
  return `<h3>Admin: Nachtrag erlauben ${helpBtn('late')}</h3>
    <p class="small t2">Für Notfälle, wenn jemand das Wiegefenster verpasst hat. Bis zur gewählten Zeit darf er das Wiegen dieses Montags eintragen. Fehlt noch sein Startgewicht, beginnt er wieder an diesem Montag, dann gehen auch die Haken dieser Woche.</p>
    ${list}${form}`;
}
function profileHtml(fresh) {
  const p = S.players[S.me]; const he = habitsEditable(p.joinedSlot || 0);
  const code = p.invite && !DEMO ? `<h3>Neue Leute einladen</h3><p class="small t2">Schick ihnen den Link und den Code <b>${esc(p.invite)}</b>.</p>` : '';
  const when = 'montags 8:00 Uhr, wenn du noch nicht gewogen hast, und täglich 21:00 Uhr, wenn Habits offen sind';
  const push = {
    on: `<p class="small t2">Aktiv auf diesem Gerät: ${when}.</p><button class="link" data-act="pushOff">Ausschalten</button>`,
    off: `<p class="small t2">Push-Nachricht ${when}.</p><button class="btn ghost" data-act="push">Erinnerungen aktivieren</button>`,
    ios: `<p class="small t2">Auf dem iPhone gehen Erinnerungen nur aus der installierten App: in Safari auf Teilen → „Zum Home-Bildschirm“, dann die App von dort öffnen (ab iOS 16.4).</p>`,
    unsupported: `<p class="small t2">Dieser Browser kann keine Push-Nachrichten empfangen.</p>`,
    denied: `<p class="small t2">Benachrichtigungen sind für diese Seite blockiert. Erlaube sie in den Browser-Einstellungen und öffne das Profil neu.</p>`,
  }[pushInfo()];
  return `<div class="modal${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet" data-stop data-form="profile" role="dialog" aria-modal="true" aria-labelledby="pTitle" tabindex="-1">
    <div class="hd"><h2 id="pTitle">Profil</h2><button class="iconbtn" data-act="closeModal" aria-label="Schließen">${svg('close')}</button></div>
    <label class="f" for="pName">Name</label><input class="inp" id="pName" maxlength="20" value="${esc(p.name)}">
    <label class="f">Habits ${he ? '' : '<span class="muted">(gesperrt bis zur 1. Woche der nächsten Etappe)</span>'} ${helpBtn('habits')}</label>
    ${habitInputs('p', normHabits(p.habits), !he)}
    <p class="small muted">Jedes bringt bis zu ${CONFIG.habitMaxPts} Punkte pro Woche, anteilig zum Wochenziel. Änderungen gelten ab der laufenden Etappe.</p>
    <label class="f">Extra-Habits <span class="muted">(ohne Punkte, jederzeit änderbar)</span> ${helpBtn('extras')}</label>
    ${extraInputs('p', extrasOf(p))}
    <button class="btn full" data-act="saveProfile">Speichern</button>
    ${pauseBlock()}
    <h3>Erinnerungen ${helpBtn('push')}</h3>${push}
    <h3>Dein Fortschritt</h3><p class="small t2">Ziel, Gewichtsverlauf in kg, Heatmap und Meilensteine stehen im Tab <button class="link" data-tab="ich">Ich</button>.</p>
    ${code}
    ${adminBlock()}
    ${DEMO ? '' : `<h3>Konto</h3><p class="small muted">Deine Nutzer-ID: <code class="uid">${esc(S.me)}</code></p><button class="link" data-act="signout">Abmelden</button>`}</div></div>`;
}
/* Einführung: 3 Screens, alle Zahlen aus CONFIG */
function exampleWeek() { // eine realistische Woche: 0,6 % runter, Habits fast geschafft, Challenge 3× (Zahlen aus exWeek, wie in HELP.points)
  const { tenths, weigh, hs, habits, ch, total } = exWeek();
  const seg = (v, c, l) => `<i style="flex:${v};background:${c}" title="${l} ${v}"></i>`;
  return `<div class="obex"><div class="obbar">${seg(weigh, 'var(--pink)', 'Waage')}${seg(habits, 'var(--lime)', 'Habits')}${seg(ch, 'var(--cyan)', 'Challenge')}</div>
    <ul class="rlegend obleg"><li style="--c:var(--pink)"><b>${weigh}</b>Waage: −${fmt1(tenths / 10)} % unter dem Tiefstwert</li>
    <li style="--c:var(--lime)"><b>${habits}</b>Habits: ${hs.map(([n, d, t]) => `${d}/${t}`).join(', ')}</li>
    <li style="--c:var(--cyan)"><b>${ch}</b>Challenge: 3 Tage</li>
    <li class="obsum"><b>${total}</b>Punkte, davon ${Math.round(weigh / total * 100)} % von der Waage</li></ul></div>`;
}
function onboardingHtml(fresh) {
  const n = 3, st = clamp(UI.obStep, 0, n - 1), me = C[S.me];
  const screens = [
    // Texte aus HELP (wie hinter den ?-Knöpfen und im Regeln-Tab)
    ['Punkte', `<div class="obh noex">${HELP.points()}</div><h3>Eine realistische Woche</h3>${exampleWeek()}<p class="small muted">Wo etwas nicht klar ist, steht ein <span class="qbtn inl" aria-hidden="true">?</span><span class="sr">Fragezeichen</span> daneben: antippen erklärt es.</p>`],
    ['Wiegen', `${me && !me.active ? `<p class="t2">Dein Startgewicht: <b>${fmtLong(slotStart(me.js))}</b>, ${weighHours}.</p>` : ''}<div class="obh">${HELP.weigh()}</div>
      <h3>${HELP_T.goal}${me?.goal ? ` · −${tn(pct(me.goal))} %` : ''}</h3><div class="obh">${HELP.goal()}</div>`],
    ['Kasse', `<div class="obh">${HELP.pot()}</div>`],
  ];
  const [title, body] = screens[st];
  return `<div class="modal mid${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet ob" data-stop role="dialog" aria-modal="true" aria-labelledby="obTitle" tabindex="-1">
    <div class="hd"><span class="obdots" aria-label="Schritt ${st + 1} von ${n}">${Array.from({ length: n }, (_, i) => `<i class="${i === st ? 'on' : ''}"></i>`).join('')}</span><button class="link" data-act="closeModal">Überspringen</button></div>
    <h2 id="obTitle" class="obt">${title}</h2>${body}
    <div class="row obnav">${st > 0 ? `<button class="btn ghost" data-act="obNav" data-d="-1">Zurück</button>` : ''}<span class="grow"></span>
    ${st < n - 1 ? `<button class="btn" data-act="obNav" data-d="1">Weiter</button>` : `<button class="btn" data-act="closeModal">Los geht's</button>`}</div></div></div>`;
}
function exitHtml(fresh) {
  const me = C[S.me]; if (!canExit(me)) return '';
  const f = fees(me, null), fw = exitSlot(me);
  return `<div class="modal mid${fresh ? ' fresh' : ''}" data-act="closeModal"><div class="sheet confirm" data-stop role="alertdialog" aria-modal="true" aria-labelledby="xTitle" tabindex="-1">
    <div class="hd"><h2 id="xTitle">Wirklich aussteigen?</h2>${helpBtn('exit')}<button class="iconbtn" data-act="closeModal" aria-label="Abbrechen">${svg('close')}</button></div>
    <p class="t2">Ziel −${tn(pct(me.goal))} % erreicht nach ${wochen(me.goalWeek - me.js)}, aktuell <b>${tn(lossStr(me.latest))}</b>.</p>
    <ul class="small t2 xlist">
      <li>Dein Ergebnis wird nach Woche ${fw} eingefroren und steht in der Gesamtwertung unter „Ziel erreicht“.</li>
      <li>Du bekommst deinen Einsatz zurück (${eur(CONFIG.einsatz)}).${f.strafen ? ` Deine Strafen bis jetzt (${eur(f.strafen)}) bleiben im Topf.` : ''}</li>
      <li>Ab dann keine Punkte, keine Strafen, keine Erinnerungen und kein Wochen- oder Etappenranking mehr. Den Topf kannst du nicht mehr gewinnen.</li>
      <li><b>Das lässt sich nicht rückgängig machen.</b> Wer bleibt, ist in der Haltephase: Alles läuft weiter wie bisher, auch Habits und Strafen.</li></ul>
    <div class="row wrapr"><button class="btn danger" data-act="exitDo" data-w="${fw}">Aussteigen</button><button class="btn ghost" data-act="closeModal">Doch bleiben</button></div></div></div>`;
}
function renderModal() {
  const m = document.getElementById('modal');
  const k = S.member && S.synced ? UI.modal : null;
  if (!k) { if (m.innerHTML) m.innerHTML = ''; m.dataset.k = ''; document.body.classList.remove('locked'); return; }
  const fresh = m.dataset.k !== k;
  if (k === 'wrapped' && !fresh) return; // nicht neu zeichnen, sonst laufen Animationen und Zähler erneut
  const sc = m.querySelector('.sheet')?.scrollTop || 0;
  const html = k === 'wrapped' ? wrappedHtml(fresh) : k === 'exit' ? exitHtml(fresh) : k === 'onboarding' ? onboardingHtml(fresh) : k === 'feed' ? feedHtml(fresh) : k === 'photo' ? photoHtml(fresh) : k === 'hproof' ? hproofHtml(fresh) : profileHtml(fresh);
  if (!html) { UI.modal = null; renderModal(); return; }
  if (fresh) { m.innerHTML = html; restoreDrafts(m); } else paint(m, html);
  m.dataset.k = k; document.body.classList.add('locked'); hydrateProofs();
  if (!fresh) { const sh = m.querySelector('.sheet'); if (sh && sh.scrollTop !== sc) sh.scrollTop = sc; return; }
  // Fokus ins Overlay (ohne Tastatur aufzuklappen), damit Daten-Updates es nicht neu zeichnen
  m.querySelector('.sheet, .wrapped')?.focus({ preventScroll: true });
  if (k === 'wrapped') setTimeout(() => runCountUps(m), 250);
}

/* ---------- EVENTS ---------- */
// Haken setzen/entfernen (alle 3 Habits + Challenge bzw. alle Extra-Plätze mitschreiben), proof siehe DB.setHabit
async function tickHabit(d, x, i, on, proof) {
  const cur = (C[S.me].hl[d] || []).slice(0, 4).map(Boolean); while (cur.length < (x ? 3 : 4)) cur.push(false);
  let ex = C[S.me].xl[d] ? [...C[S.me].xl[d]] : undefined;
  if (x) { const X = extraSlots(S.players[S.me]); ex = Array.from({ length: Math.min(EXTRA_MAX, Math.max(X.length, i + 1)) }, (_, j) => !!C[S.me].xl[d]?.[j]); ex[i] = on; }
  else cur[i] = on;
  await DB.setHabit(d, cur, ex, proof);
  const hr = now().getHours(); if (on && !x && hr >= 1 && hr < 5) toast('Geh schlafen. Schlaf ist auch ein Habit.'); // nachts abgehakt
}
const val = id => (document.getElementById(id)?.value || '').trim();
const intVal = id => parseInt(val(id).replace(/[^\d]/g, ''), 10);
function setTab(tab) { UI.tab = TAB_KEYS.includes(tab) ? tab : 'heute'; window.scrollTo(0, 0); render(); }
function go(tab) { // Tab im Hash merken (Neuladen, Lesezeichen), ohne den Verlauf vollzuschreiben
  if (UI.modal === 'profile') UI.modal = null;
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
  setTab(tab);
}
window.addEventListener('hashchange', () => setTab(location.hash.slice(1)));
function tapStart(el, key) { // Federn sofort starten, render() übernimmt den Stand
  TAP.k = key; TAP.t = performance.now();
  el.classList.remove('tap'); el.style.removeProperty('--tapd'); void el.offsetWidth; el.classList.add('tap');
}
document.addEventListener('click', async ev => {
  if (HELP_OPEN && !ev.target.closest('#help .helpbox, .qbtn')) { const bg = ev.target.closest('#help'); closeHelp(!!bg); if (bg) return; }
  const tab = ev.target.closest('[data-tab]');
  if (tab) { go(tab.dataset.tab); return; }
  const el = ev.target.closest('[data-act]'); if (!el) return;
  if (el.dataset.act === 'closeModal' && ev.target.closest('[data-stop]') && el.classList.contains('modal')) return;
  const a = el.dataset.act, form = el.closest('[data-form]');
  try {
    switch (a) {
      case 'signin': await DB.signIn(); break;
      case 'signout': UI.modal = null; await DB.signOut(); break;
      case 'register': {
        const name = val('rName'), habits = readHabits('r'), dl = DIAL.r, maxLossPct = dialPct(dl);
        if (!name) return toast('Name fehlt.');
        if (!dl?.start) return toast('Bitte dein ungefähres Gewicht eintragen.');
        if (!maxLossPct) return toast('Bitte dein Zielgewicht am Rad einstellen.');
        if (habits.some(h => !h.name)) return toast('Bitte alle 3 Habits eintragen.');
        const k = nextJoinSlot(); if (k === null) return;
        document.activeElement?.blur();
        await DB.register({ name, habits, habitSets: { [etappeOf(k + 1)]: habits }, extraHabits: readExtras('r'), maxLossPct, joinedSlot: k, invite: DEMO ? 'DEMO' : val('rCode') });
        await DB.savePlan({ estKg: dl.start, targetKg: dl.target }).catch(() => { });
        formSaved(form); break; // danach öffnet sich die Einführung (nennt auch den Starttermin)
      }
      case 'weigh': {
        const slot = +el.dataset.slot; const kg = parseFloat(val('kg').replace(',', '.'));
        if (!(kg >= 30 && kg <= 300)) return toast('Bitte ein gültiges Gewicht eingeben.');
        const p = S.players[S.me]; const js = p.joinedSlot || 0;
        let loss = 0, extra = null;
        if (slot !== js) { const st = S.myWeights[js]; if (!st) return toast('Startgewicht fehlt.'); loss = Math.round((st - kg) / st * 10000) / 100; }
        else if (typeof p.maxLossPct !== 'number') { // Ziel fehlt noch: zusammen mit dem Startgewicht festschreiben
          const g = readGoal('mlp'); if (!g) return toast(`Erst dein Ziel eintragen (${GOAL_MIN}–${GOAL_MAX} %).`);
          extra = { maxLossPct: g };
        } else if (S.myPlan?.targetKg && C[S.me]?.wb[js] === undefined) {
          // erstes Startgewicht: Ziel aus dem Zielgewicht neu rechnen (im selben Schreibvorgang, danach ist es fest)
          const g = pctOf(Math.round(kg * 10) / 10, S.myPlan.targetKg);
          if (g < GOAL_MIN) return toast('Dein Zielgewicht liegt nicht unter deinem Startgewicht. Unter „Ich“ anpassen.');
          const gg = Math.min(g, GOAL_MAX); if (gg !== p.maxLossPct) extra = { maxLossPct: gg };
        }
        document.activeElement?.blur();
        await DB.saveWeigh(slot, Math.round(kg * 10) / 10, loss, extra); formSaved(form);
        toast(slot === js ? `Startgewicht gespeichert${extra?.maxLossPct ? `. Dein Ziel: −${pct(extra.maxLossPct)} %` : ''}.` : `Gespeichert: ${lossStr(loss)} seit Start`); break;
      }
      case 'habit': case 'habitx': { // Punkte-Habit (data-h) bzw. Extra-Habit ohne Punkte (data-x)
        const d = +el.dataset.day, x = a === 'habitx', i = +(x ? el.dataset.x : el.dataset.h), key = x ? 'x' + i : String(i);
        if (!dayOpen(d)) { render(); return toast(`Die Woche ist seit Montag ${CONFIG.deadlineHour}:00 Uhr abgeschlossen.`); }
        const h = x ? extraSlots(S.players[S.me])[i] : i < 3 ? habitsFor(S.players[S.me], weekOfDay(d))[i] : null;
        if (x && (!h || h.off || d < h.from)) { render(); return; }
        const on = x ? !!C[S.me].xl[d]?.[i] : !!C[S.me].hl[d]?.[i];
        // Gruppe bestätigt: Abhaken nur mit Foto
        if (!on && h?.confirm) { UI.hp = { d, i, x, key, name: h.name }; if (UI.reportImg?.hp?.prev) URL.revokeObjectURL(UI.reportImg.hp.prev); delete (UI.reportImg ||= {}).hp; UI.modal = 'hproof'; renderModal(); break; }
        tapStart(el, `${x ? 'x' : 'h'}${d}_${i}`);
        el.classList.toggle('on'); el.setAttribute('aria-pressed', el.classList.contains('on')); // sofortiges Feedback
        await tickHabit(d, x, i, !on, h?.confirm ? { key, del: true } : null);
        break;
      }
      case 'hpSend': {
        const t = UI.hp, img = UI.reportImg?.hp; if (!t || !img) return toast('Erst ein Foto aufnehmen oder auswählen.');
        if (!dayOpen(t.d)) { UI.modal = null; renderModal(); return toast('Dieser Tag ist schon abgeschlossen.'); }
        el.disabled = true;
        await tickHabit(t.d, t.x, t.i, true, { key: t.key, img });
        URL.revokeObjectURL(img.prev); delete UI.reportImg.hp; UI.hp = null; UI.modal = null; renderModal();
        TAP.k = `${t.x ? 'x' : 'h'}${t.d}_${t.i}`; TAP.t = performance.now(); render();
        toast('Abgehakt. Wartet jetzt auf Bestätigung aus der Gruppe.'); DB.autoConfirm?.(t.d, t.key);
        break;
      }
      case 'hok': { // Haken eines anderen bestätigen / zurücknehmen
        if (!dayOpen(+el.dataset.d)) { render(); return toast('Dieser Tag kann nicht mehr bestätigt werden.'); }
        const on = el.dataset.on !== '0';
        el.disabled = true; await DB.confirmHabit(el.dataset.u, +el.dataset.d, el.dataset.k, on);
        if (UI.modal === 'photo') { UI.modal = null; renderModal(); }
        if (on) toast(`Bestätigt. ${S.players[el.dataset.u]?.name || ''} bekommt den Haken.`); // toast() setzt textContent, kein esc()
        break;
      }
      case 'xAdd': { // weitere Zeile für ein Extra-Habit (ohne neu zu rendern, damit Eingaben bleiben)
        const box = document.getElementById(el.dataset.pre + 'X'); if (!box) break;
        const n = box.querySelectorAll('.xrow').length; if (n >= EXTRA_MAX) break;
        box.insertAdjacentHTML('beforeend', extraRow(el.dataset.pre, n, null));
        box.querySelector('.xrow:last-child input')?.focus();
        if (n + 1 >= EXTRA_MAX) el.hidden = true;
        draftList(box);
        break;
      }
      case 'xOpen': { // Extras in der Habit-Karte bearbeiten (data-new: gleich eine leere Zeile dazu)
        UI.xEdit = true; UI.force.add('habits'); render();
        if (el.dataset.new) { const add = document.querySelector('#app [data-act=xAdd][data-pre=h]'); if (add && !add.hidden) add.click(); }
        else document.querySelector('#hX .xrow input')?.focus({ preventScroll: true });
        break;
      }
      case 'xCancel': { UI.xEdit = false; const box = document.getElementById('hX'); if (box) delete UI.drafts[xKey(box)]; UI.force.add('habits'); render(); break; }
      case 'xSave': {
        const p = S.players[S.me], rows = readExtraRows('h');
        document.activeElement?.blur();
        await DB.updatePlayer({ extraHabits: saveExtrasOf(p, 'h') });
        UI.xEdit = false; UI.force.add('habits'); formSaved(form);
        toast(rows.length ? 'Extra-Habits gespeichert.' : 'Extra-Habits entfernt.'); break;
      }
      case 'xDel': { const box = el.closest('[data-xlist]'); el.closest('.xrow')?.remove(); document.querySelector(`[data-act=xAdd][data-pre="${el.dataset.pre}"]`)?.removeAttribute('hidden'); if (box) draftList(box); break; }
      case 'hw': {
        const cur = Math.min(curWeek(), CONFIG.weeks); const minW = Math.min(cur, Math.max(1, (S.players[S.me]?.joinedSlot || 0) + 1));
        UI.habitWeek = clamp((UI.habitWeek ?? cur) + +el.dataset.d, minW, cur); if (UI.habitWeek === cur) UI.habitWeek = null; UI.force.add('habits'); render(); break;
      }
      case 'setWeekly': {
        const t = val('wText'); if (!t) return toast('Text fehlt.');
        const k = document.getElementById('wKind')?.value || 'daily';
        document.activeElement?.blur();
        await DB.setWeekly(+el.dataset.w, t, k === 'daily' ? 'daily' : 'count', k === 'daily' ? 7 : +k); formSaved(form); toast('Challenge gespeichert.'); break;
      }
      case 'addIdea': {
        const e = +el.dataset.e, text = val('iText'), kind = val('iKind') === 'count' ? 'count' : 'sum', period = ['day', 'week', 'month'].includes(val('iPeriod')) ? val('iPeriod') : 'week';
        const per = Math.round(parseFloat(val('iPer').replace(/\./g, '').replace(',', '.')) * 100) / 100, unit = kind === 'sum' ? val('iUnit').slice(0, 20) : '';
        if (!text) return toast('Was soll das Team schaffen?');
        if (!(per > 0 && per <= 1e6)) return toast('Wie viel pro Person? Bitte eine Zahl eintragen.');
        const maxCount = { day: 1, week: 7, month: 7 * CONFIG.etappeWeeks }[period];
        if (kind === 'count' && per > maxCount) return toast(`Abhaken geht höchstens 1× pro Tag, also max. ${maxCount} pro ${PERIOD[period]}.`);
        document.activeElement?.blur();
        await DB.addTeamIdea(e, { text, kind, per, period, unit }); formSaved(form); toast(`Vorschlag für Etappe ${e} gespeichert.`); break;
      }
      case 'delIdea': await DB.delTeamIdea(el.dataset.id); toast('Vorschlag zurückgezogen.'); break;
      case 'tmTog': {
        const d = +el.dataset.day, id = el.dataset.id, e = etappeOf(weekOfDay(d));
        if (!teamEditable(d, C[S.me]?.js || 0)) return toast('Dieser Tag ist nicht mehr offen.');
        const vals = { ...(S.teamlogs[S.me + '_' + d]?.vals || {}) }; const on = (+vals[id] || 0) > 0;
        tapStart(el, 'tm' + d + id); el.classList.toggle('on', !on);
        vals[id] = on ? 0 : 1; await DB.setTeamLog(d, e, vals); break;
      }
      case 'tmSave': {
        const d = +el.dataset.day, e = etappeOf(weekOfDay(d));
        if (!teamEditable(d, C[S.me]?.js || 0)) return toast('Dieser Tag ist nicht mehr offen.');
        const vals = { ...(S.teamlogs[S.me + '_' + d]?.vals || {}) };
        for (const inp of document.querySelectorAll('#app [data-tm]')) {
          const raw = inp.value.trim(), v = raw ? Math.round(parseFloat(raw.replace(/\./g, '').replace(',', '.')) * 100) / 100 : 0;
          if (!(v >= 0 && v <= 1e6)) return toast('Bitte Zahlen zwischen 0 und 1.000.000 eintragen.');
          vals[inp.dataset.tm] = v;
        }
        document.activeElement?.blur();
        await DB.setTeamLog(d, e, vals); formSaved(form); toast(`Eingetragen für ${fmtD(dayDate(d))}.`); break;
      }
      case 'reload': location.reload(); break;
      case 'addTask': { const t = val('tText'); if (!t) return toast('Text fehlt.'); document.activeElement?.blur(); await DB.addTask(+el.dataset.e, t); formSaved(form); toast('Aufgabe gestellt. Die anderen bekommen Bescheid.'); break; }
      case 'toChal': chMarkSeen(chItems().map(x => x.id)); go('challenges'); break;
      case 'chSeen': chMarkSeen(chItems().map(x => x.id)); render(); break;
      case 'nhintOff': LS.setItem('cdf-nhint-' + S.me, String(dayIdx())); render(); break;
      case 'delTask': await DB.deleteTask(el.dataset.id); break;
      case 'report': UI.report = el.dataset.id; UI.proofOpen = null; UI.force.add('tasks'); render(); break;
      case 'reportCancel': if (UI.report) { delete (UI.reportImg ||= {})[UI.report]; delete UI.drafts['tdNote-' + UI.report]; } UI.report = null; UI.force.add('tasks'); render(); break;
      case 'reportSend': {
        const id = el.dataset.id, img = UI.reportImg?.[id]; if (!img) return toast('Erst ein Foto aufnehmen oder auswählen.');
        if (img.url.length >= PROOF_MAX) return toast('Das Foto ist zu groß.');
        const note = val('tdNote-' + id).slice(0, RSN_MAX); el.disabled = true; document.activeElement?.blur();
        await DB.reportTask(id, img, note);
        URL.revokeObjectURL(img.prev); delete UI.reportImg[id]; UI.report = null; UI.force.add('tasks'); formSaved(form);
        toast('Gemeldet. Jetzt muss jemand anderes dein Foto bestätigen.'); break;
      }
      case 'withdraw': await DB.withdrawTask(el.dataset.id); toast('Meldung zurückgezogen.'); break;
      case 'proofOpen': UI.proofOpen = UI.proofOpen === el.dataset.id ? null : el.dataset.id; UI.report = null; UI.force.add('tasks'); render(); break;
      case 'proofClose': UI.proofOpen = null; UI.force.add('tasks'); render(); break;
      case 'confirm': {
        const td = S.taskDone[el.dataset.id]; if (td && (td.uid === S.me || td.rejectedBy)) return;
        await DB.confirmTask(el.dataset.id); UI.proofOpen = null; UI.force.add('tasks'); render(); toast(`Bestätigt. ${C[td?.uid]?.name || ''} bekommt +${CONFIG.taskPts} Punkte.`); break;
      }
      case 'rejectTd': {
        const id = el.dataset.id, td = S.taskDone[id]; if (!td || td.uid === S.me || tdState(td) !== 'wait') return;
        const reason = val('rjReason-' + id).slice(0, RSN_MAX); el.disabled = true;
        await DB.rejectTask(id, reason); delete UI.drafts['rjReason-' + id]; UI.proofOpen = null; UI.force.add('tasks'); render();
        toast(`Abgelehnt. ${C[td.uid]?.name || ''} kann mit einem neuen Foto noch einmal melden.`); break;
      }
      case 'photo': UI.photo = el.dataset.id; UI.modal = 'photo'; renderModal(); break;
      case 'hview': UI.photo = 'h:' + el.dataset.id; UI.modal = 'photo'; renderModal(); break;
      case 'toProof': { const td = S.taskDone[el.dataset.id]; UI.proofOpen = el.dataset.id; UI.etView = S.tasks[td?.taskId]?.etappe ?? UI.etView; go('challenges'); break; }
      case 'rmode': UI.rankMode = el.dataset.m; render(); break;
      case 'rw': UI.rankWeek = clamp(UI.rankWeek + +el.dataset.d, 1, CONFIG.weeks); render(); break;
      case 're': UI.rankEtappe = clamp(UI.rankEtappe + +el.dataset.d, 1, NUM_ETAPPEN); render(); break;
      case 'ev': UI.etView = clamp(UI.etView + +el.dataset.d, 1, NUM_ETAPPEN); render(); break;
      case 'toWeekRank': UI.rankMode = 'woche'; UI.rankWeek = +el.dataset.w; go('ranking'); break;
      case 'feedOpen': UI.modal = 'feed'; renderModal(); break;
      case 'toKasse': UI.rankMode = 'kasse'; go('ranking'); break;
      case 'goalStay': LS.setItem('cdf-goalchoice-' + S.me, el.dataset.w); toast('Haltephase: unter dem Zielgewicht bleiben, Habits weiter abhaken.'); render(); break;
      case 'dialStep': dialSet(el.dataset.id, DIAL[el.dataset.id]?.target + +el.dataset.d); break;
      case 'ctab': UI.chartTable = !UI.chartTable; render(); break;
      case 'kgtab': UI.kgTable = !UI.kgTable; render(); break;
      case 'feedMore': UI.feedN = (UI.feedN ?? feedBase()) + 12; render(); break;
      case 'setGoal': {
        const dg = DIAL.goal, g = dialPct(dg); if (!g) return toast(dg?.start ? 'Bitte dein Zielgewicht am Rad einstellen.' : 'Bitte dein ungefähres Gewicht eintragen.');
        if (!goalEditable(C[S.me], S.players[S.me])) return toast('Dein Ziel ist seit dem Startgewicht fest.');
        document.activeElement?.blur(); await DB.updatePlayer({ maxLossPct: g });
        await DB.savePlan(S.myWeights[S.players[S.me]?.joinedSlot || 0] ? { targetKg: dg.target } : { estKg: dg.start, targetKg: dg.target }); formSaved(form);
        toast(C[S.me]?.active ? `Ziel gespeichert: −${pct(g)} %.` : `Ziel gespeichert: −${pct(g)} %. Ab dem Startgewicht ist es fest.`); break;
      }
      case 'wrapped': UI.modal = 'wrapped'; renderModal(); break;
      case 'profile': UI.modal = 'profile'; renderModal(); break;
      case 'exitAsk': UI.modal = 'exit'; renderModal(); break;
      case 'pause': {
        const w = parseInt(val('pWeek'), 10), me = C[S.me];
        if (!pauseOptions(me).includes(w)) return toast('Diese Woche kann nicht mehr pausiert werden.');
        await DB.updatePlayer({ pausedWeeks: [...me.paused, w].sort((a, b) => a - b) }); delete UI.drafts.pWeek; renderModal(); toast(`Woche ${w} pausiert.`); break;
      }
      case 'unpause': {
        const w = +el.dataset.w, me = C[S.me];
        if (!canUnpause(w)) return toast('Die Woche hat schon begonnen.');
        await DB.updatePlayer({ pausedWeeks: me.paused.filter(x => x !== w) }); renderModal(); toast(`Pause für Woche ${w} zurückgenommen.`); break;
      }
      case 'exitDo': {
        if (!canExit(C[S.me])) { UI.modal = null; renderModal(); return toast('Aussteigen geht gerade nicht.'); }
        UI.modal = null; renderModal(); await DB.finish(exitSlot(C[S.me]));
        toast('Ausgestiegen. Ziel erreicht, Einsatz kommt zurück. Glückwunsch!'); celebrate(); break;
      }
      case 'grantLate': { // Admin: Nachtrag erlauben
        if (!isAdmin()) return;
        const uid = val('aP'), slot = parseInt(val('aS'), 10), until = new Date(val('aU')), pl = S.players[uid], tnow = realNow();
        if (!pl) return toast('Bitte einen Spieler wählen.');
        if (!Number.isInteger(slot) || slot < 0 || slot > CONFIG.weeks) return toast('Bitte ein Wiegen wählen.');
        if (!(until > tnow)) return toast('Die Frist muss in der Zukunft liegen.');
        if (until - tnow > CONFIG.lateMaxDays * DAY) return toast(`Höchstens ${CONFIG.lateMaxDays} Tage.`);
        const js = pl.joinedSlot || 0, started = !!C[uid]?.active;
        if (started && slot < js) return toast(`${pl.name} hat schon ein Startgewicht (${fmtD(slotStart(js))}).`);
        const d = { lateUntil: until.getTime(), lateSlot: slot };
        if (!started && slot !== js) d.joinedSlot = slot; // noch kein Startgewicht: Start auf diesen Montag
        await DB.setLate(uid, d); for (const k of ['aP', 'aS', 'aU']) delete UI.drafts[k]; renderModal();
        toast(`${pl.name} darf bis ${fmtDT(until)} nachtragen.`); break;
      }
      case 'revokeLate': { if (!isAdmin()) return; await DB.setLate(el.dataset.u, { lateUntil: realNow().getTime() - 1000 }); renderModal(); toast('Nachtrag aufgehoben.'); break; }
      case 'help': if (HELP_OPEN?.k === el.dataset.k) closeHelp(); else openHelp(el.dataset.k, el); break;
      case 'helpClose': closeHelp(); break;
      case 'closeModal': closeModal(); break;
      case 'obNav': UI.obStep = clamp(UI.obStep + +el.dataset.d, 0, 2); renderModal(); document.querySelector('#modal .sheet')?.scrollTo(0, 0); break;
      case 'obOpen': UI.modal = 'onboarding'; UI.obStep = 0; renderModal(); break;
      case 'push': await DB.enablePush(); renderModal(); break;
      case 'pushOff': await DB.disablePush(); renderModal(); break;
      case 'saveProfile': {
        const name = val('pName'); if (!name) return toast('Name fehlt.');
        const p = S.players[S.me], js = p.joinedSlot || 0, d = { name, extraHabits: saveExtrasOf(p, 'p') };
        if (habitsEditable(js)) {
          const hs = readHabits('p'); if (hs.some(h => !h.name)) return toast('3 Habits nötig.');
          // pro Etappe speichern, damit alte Wochen ihre alten Ziele behalten
          const e = habitEtappe(js), sets = { ...(p.habitSets || {}) };
          if (!Object.keys(sets).length && etappeOf(js + 1) < e) sets[etappeOf(js + 1)] = normHabits(p.habits);
          sets[e] = hs; d.habits = hs; d.habitSets = sets;
        }
        document.activeElement?.blur(); await DB.updatePlayer(d); UI.modal = null; formSaved(form); toast('Gespeichert'); break;
      }
      case 'demoReset': DB.reset(); UI.rankWeek = UI.rankEtappe = UI.etView = UI.habitWeek = null; break;
      case 'testShift': { const t = now(); if (el.dataset.u === 'm') t.setMonth(t.getMonth() + +el.dataset.n); else t.setDate(t.getDate() + +el.dataset.n); setNow(t); break; }
      case 'testReal': setNow(null); break;
      case 'demoMon': { const d = dayIdx(); const k = Math.max(0, Math.floor(d / 7) + 1); const t = slotStart(Math.min(k, CONFIG.weeks)); t.setHours(9); setNow(t); break; }
    }
  } catch (e) { console.warn(e); /* Fehler wurde schon angezeigt */ }
});
document.addEventListener('change', async ev => {
  if (ev.target.closest?.('.hconf') && ev.target.checked) toast('Gruppe bestätigt: Jeder Haken braucht ein Foto als Beweis. Er zählt erst, wenn jemand anderes ihn bestätigt.');
  const pin = ev.target.dataset?.proofin;
  if (pin && ev.target.files?.[0]) {
    const f = ev.target.files[0]; ev.target.value = '';
    try {
      toast('Foto wird verkleinert…');
      const img = await compressImage(f); img.prev = blobUrl(img.url);
      const old = (UI.reportImg ||= {})[pin]; if (old?.prev) URL.revokeObjectURL(old.prev);
      UI.reportImg[pin] = img;
      if (pin === 'hp') renderModal(); else { UI.force.add('tasks'); render(); }
      toast(`Foto bereit (${Math.round(img.url.length * 0.75 / 1024)} KB).`);
    } catch (e) { toast(e.message || 'Das Foto ging nicht.'); }
    return;
  }
  if ((ev.target.id === 'demoTime' || ev.target.id === 'testTime') && ev.target.value) setNow(new Date(ev.target.value));
  if (ev.target.id === 'tmDay') { UI.tmDay = +ev.target.value; ev.target.blur(); UI.force.add('team'); render(); } // Werte des anderen Tags bleiben als Entwurf
});
function setNow(t) {
  NOW_OVERRIDE = t ? t.getTime() : null;
  if (DEMO) LS.setItem('cdf-demo-now', String(NOW_OVERRIDE));
  else { const u = new URL(location.href); if (t) u.searchParams.set('now', toLocalInput(t)); else u.searchParams.delete('now'); history.replaceState(null, '', u); }
  UI.rankWeek = UI.rankEtappe = UI.etView = UI.habitWeek = null; DB.refresh();
}
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && HELP_OPEN) { closeHelp(); return; }
  if (ev.key === 'Escape' && UI.modal) { closeModal(); return; }
  if (ev.key === 'Enter' && ev.target.matches('#app input')) { const b = ev.target.closest('.row, .tmentry, .idea')?.querySelector('.btn'); if (b) b.click(); }
});

const tick60 = () => { if (S.ready && !UI.modal) render(); }; // Countdown & Co. jede Minute

/* ---------- START ---------- */
(async function init() {
  ensureDefs();
  const h = location.hash.slice(1); if (TAB_KEYS.includes(h)) UI.tab = h;
  const q = QS.get('now');
  if (DEMO) {
    const stored = +LS.getItem('cdf-demo-now');
    if (q) NOW_OVERRIDE = new Date(q).getTime();
    else if (stored) NOW_OVERRIDE = stored;
    else { const t = dayDate(14); t.setHours(9); NOW_OVERRIDE = Math.max(Date.now(), t.getTime()); }
    DB = makeDemoDB(onState);
  } else {
    if (CONFIG.testMode && q) NOW_OVERRIDE = new Date(q).getTime();
    swReady().catch(e => console.warn('Service Worker', e));
    try { DB = await makeFirebaseDB(CONFIG.firebase, onState); }
    catch (e) { console.error(e); document.getElementById('app').innerHTML = `<section class="card"><div class="hd"><h2>Verbindung fehlgeschlagen</h2></div><p class="t2">Firebase konnte nicht geladen werden. Prüf die Config in app.js.</p></section>`; }
  }
  setInterval(tick60, 60000);
  window.__cdf = { emit: () => DB?.refresh(), tick: tick60, drafts: () => ({ ...UI.drafts }) }; // für tests/forms.mjs (zeichnet nur neu, liest nichts)
})();
