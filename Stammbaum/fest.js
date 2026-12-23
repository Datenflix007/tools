/* Zum Ausdrucken und Verschenken: Familienkalender und Namensschilder. Maße in Millimetern. */
import { kurztext } from "./artikel.js";
import { ausTageszahl, festtage } from "./kalender.js";
import { vorfahrenAbstand } from "./fragen.js";
import { kuerzen, messen, POSTERSTILE, posterPdf, posterSvg, schriftenLaden, umbrechen } from "./poster.js";
import { ehelicherName, esc, langname, mehrzahl, vollname } from "./text.js";

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const TAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const lesen = (d) => { const m = (d || "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m && [Number(m[1]), Number(m[2]), Number(m[3])]; };
const rufname = (p) => p.vorname.split(" ")[0] || p.nachname;
const werkzeug = (teile, f) => ({
  text: (x, y, t, g, { fett = false, farbe = f.text, anker = "start" } = {}) => { if (t) teile.push({ t: "x", x, y, text: t, g, fett, farbe, anker }); },
  flaeche: (x, y, b, h, farbe) => teile.push({ t: "r", x, y, b, h, f: farbe }),
  bild: (x, y, b, id) => teile.push({ t: "b", x, y, b, id })
});

/** Feiertage: rot nur, was in ganz Deutschland frei ist. */
export function feiertage(jahr) {
  const l = new Map();
  const dazu = (t, m, name, frei) => l.set(`${t}.${m}`, { name, frei });
  const NAMEN = { Karfreitag: ["Karfreitag", 1], Ostersonntag: ["Ostersonntag", 0], Ostermontag: ["Ostermontag", 1], "Christi Himmelfahrt": ["Himmelfahrt", 1], Pfingstsonntag: ["Pfingstsonntag", 0], Pfingstmontag: ["Pfingstmontag", 1], "1. Advent": ["1. Advent", 0], "2. Advent": ["2. Advent", 0], "3. Advent": ["3. Advent", 0], "4. Advent": ["4. Advent", 0] };
  dazu(6, 12, "Nikolaus"); dazu(24, 12, "Heiligabend"); dazu(31, 12, "Silvester"); dazu(31, 10, "Reformationstag");
  for (const [name, tag] of festtage(jahr)) if (NAMEN[name]) { const [t, m] = ausTageszahl(tag); const da = l.get(`${t}.${m}`); dazu(t, m, da ? `${da.name}, ${NAMEN[name][0]}` : NAMEN[name][0], Boolean(NAMEN[name][1])); }
  dazu(1, 1, "Neujahr", true); dazu(1, 5, l.get("1.5") ? `1. Mai, ${l.get("1.5").name}` : "Tag der Arbeit", true); dazu(3, 10, "Deutsche Einheit", true); dazu(25, 12, "Weihnachten", true); dazu(26, 12, "Weihnachten", true);
  return l;
}

/** Geburtstage, Hochzeitstage und Ahnen je Kalendertag. */
export function anlaesse(baum, mitte, jahr, { ahnen = true } = {}) {
  const l = new Map();
  const schalt = new Date(jahr, 1, 29).getMonth() === 1;
  const dazu = ([t, m], e) => { const s = t === 29 && m === 2 && !schalt ? "28.2" : `${t}.${m}`; l.set(s, [...(l.get(s) || []), e]); };
  for (const p of baum.personen.values()) {
    const g = lesen(p.geburt_datum);
    if (g && jahr >= g[2] && baum.moeglicherweiseLebend(p.id)) dazu(g, { rang: 0, person: p.id, text: `${rufname(p)}${jahr > g[2] ? ` ${jahr - g[2]}` : ""}`, lang: ehelicherName(p), rund: jahr > g[2] && (jahr - g[2]) % 10 === 0 });
    for (const e of baum.partnerVon.get(p.id) || []) {
      const h = lesen(e.datum);
      if (h && e.art === "Ehe" && e.person_a === p.id && !e.ende_art && jahr > h[2] && baum.moeglicherweiseLebend(e.person_a) && baum.moeglicherweiseLebend(e.person_b)) dazu(h, { rang: 1, text: `${rufname(p)} & ${rufname(baum.personen.get(e.person_b))}`, zusatz: `${jahr - h[2]}. Hochzeitstag` });
    }
  }
  if (ahnen) for (const [id, n] of vorfahrenAbstand(baum, mitte)) {
    const p = baum.personen.get(id), g = lesen(p.geburt_datum);
    if (n && n <= 4 && g && !baum.moeglicherweiseLebend(id)) dazu(g, { rang: 2, person: id, text: `${rufname(p)} * ${g[2]}` });
  }
  for (const x of l.values()) x.sort((a, b) => a.rang - b.rang);
  return l;
}

/** Je Monat ein Vorfahre mit Geburtstag, am liebsten mit Bild und Geschichte. */
function monatsmenschen(baum, mitte) {
  const ahnen = [...vorfahrenAbstand(baum, mitte)].filter(([id, n]) => n && !baum.moeglicherweiseLebend(id));
  const biographie = new Set([...baum.artikel.values()].filter((a) => a.text.trim()).map((a) => a.person_id));
  return MONATE.map((_, i) => ahnen.filter(([id]) => lesen(baum.personen.get(id).geburt_datum)?.[1] === i + 1)
    .map(([id, n]) => ({ id, wert: (baum.portraetVon.has(id) ? 6 : 0) + (biographie.has(id) ? 5 : 0) + Math.min(3, (baum.ereignisseVon.get(id) || []).length) - n })).sort((a, b) => b.wert - a.wert)[0]?.id ?? null);
}

export function kalenderPlaene(baum, { mitte, jahr, stil, titel, ahnen, format }) {
  const f = POSTERSTILE[stil], M = format === "a3" ? Math.SQRT2 : 1, [B, H] = [297, 210];
  const rot = stil === "petrol" ? "#f0a08a" : "#a5402d";
  const feste = feiertage(jahr), tage = anlaesse(baum, mitte, jahr, { ahnen }), menschen = monatsmenschen(baum, mitte);
  const fertig = (teile) => ({ B: B * M, H: H * M, teile: M === 1 ? teile : teile.map((t) => ({ ...t, ...(t.x !== undefined ? { x: t.x * M, y: t.y * M } : {}), ...(t.b ? { b: t.b * M } : {}), ...(t.h ? { h: t.h * M } : {}), ...(t.g ? { g: t.g * M } : {}) })) });

  const deckel = [];
  { const w = werkzeug(deckel, f);
    w.flaeche(0, 0, B, H, f.grund);
    const bilder = [...vorfahrenAbstand(baum, mitte).keys()].map((id) => baum.portraetVon.get(id)).filter(Boolean).slice(0, 7);
    const hoch = bilder.length ? 78 : 112;
    w.text(B / 2, hoch, String(jahr), 62, { fett: true, anker: "middle", farbe: f.linien[0] });
    const g = Math.min(17, (17 * 250) / Math.max(1, messen(titel, 17, true)));
    w.text(B / 2, hoch + 24, titel, g, { fett: true, anker: "middle" });
    if (bilder.length) { const k = Math.min(44, (B - 40 - (bilder.length - 1) * 4) / bilder.length), x0 = (B - bilder.length * k - (bilder.length - 1) * 4) / 2; bilder.forEach((id, i) => w.bild(x0 + i * (k + 4), 126, k, id)); } }

  const seiten = MONATE.map((name, m) => {
    const teile = [], w = werkzeug(teile, f);
    w.flaeche(0, 0, B, H, f.grund);
    const LI = 13, LB = 66;
    w.text(LI, 27, name, Math.min(16, (16 * LB) / messen(name, 16, true)), { fett: true, farbe: f.linien[0] });
    w.text(LI, 36, String(jahr), 7, { farbe: f.leise });
    const id = menschen[m];
    if (id) {
      const p = baum.personen.get(id), bild = baum.portraetVon.get(id);
      let y = 52;
      if (bild) { w.bild(LI, y, LB, bild); y += LB + 8; }
      for (const zeile of umbrechen(langname(p), LB, 5.6, true)) { w.text(LI, y, kuerzen(zeile, LB, 5.6, true), 5.6, { fett: true }); y += 6; }
      const jahre = [baum.geburtsjahr(id), baum.todesjahr(id)].filter(Boolean).join(" bis ");
      w.text(LI, y - 0.5, jahre, 3.8, { farbe: f.leise }); y += 6;
      const platz = Math.floor((196 - y) / 4.9);
      const zeilen = umbrechen(kurztext(baum, id, bild ? 230 : 480), LB, 3.7);
      zeilen.slice(0, platz).forEach((zeile, i) => { w.text(LI, y, i === platz - 1 && zeilen.length > platz ? kuerzen(`${zeile} …`, LB, 3.7) : zeile, 3.7); y += 4.9; });
    }
    const GX = 91, GB = B - 10 - GX, ZB = GB / 7;
    const erster = (new Date(jahr, m, 1).getDay() + 6) % 7, zahl = new Date(jahr, m + 1, 0).getDate();
    const reihen = Math.ceil((erster + zahl) / 7), GY = 19, ZH = (198 - GY) / reihen;
    TAGE.forEach((t, i) => w.text(GX + i * ZB + 2, GY - 3, t, 4, { farbe: i === 6 ? rot : f.leise }));
    for (let t = 1; t <= zahl; t++) {
      const s = (erster + t - 1) % 7, r = Math.floor((erster + t - 1) / 7), [x, y] = [GX + s * ZB, GY + r * ZH];
      const fest = feste.get(`${t}.${m + 1}`);
      w.flaeche(x + 0.6, y + 0.6, ZB - 1.2, ZH - 1.2, f.karte);
      w.text(x + 2.4, y + 7, String(t), 6, { fett: true, farbe: s === 6 || fest?.frei ? rot : f.text });
      const tb = ZB - 4;
      let zy = y + 7;
      if (fest) { const zeilen = umbrechen(fest.name, tb - 8.5, 2.6); zeilen.slice(0, 2).forEach((q, i) => w.text(x + ZB - 2.2, y + 4 + i * 2.8, kuerzen(q, tb - 7, 2.6), 2.6, { anker: "end", farbe: fest.frei ? rot : f.leise })); }
      const l = tage.get(`${t}.${m + 1}`) || [];
      const bis = y + ZH - 1.8;
      const reicht = (e) => (e.zusatz ? 7 : e.rang === 2 ? 3.6 : 4.4);
      for (const [i, e] of l.entries()) {
        const rest = l.length - i;
        if (zy + reicht(e) + (rest > 1 ? 3.4 : 0) > bis && !(rest === 1 && zy + reicht(e) <= bis)) { w.text(x + 2.4, zy + 3.4, `und ${rest} weitere`, 2.7, { farbe: f.leise }); break; }
        if (e.rang === 2) { zy += 3.6; w.text(x + 2.4, zy, kuerzen(e.text, tb, 2.8), 2.8, { farbe: f.leise }); }
        else { zy += 4.4; const g = Math.min(4, Math.max(2.9, (4 * tb) / messen(e.text, 4, true))); w.text(x + 2.4, zy, kuerzen(e.text, tb, g, true), g, { fett: true, farbe: e.rund ? f.linien[1] : f.text }); if (e.zusatz) { zy += 2.9; w.text(x + 2.4, zy, e.zusatz, 2.7, { farbe: f.leise }); } }
      }
    }
    return fertig(teile);
  });
  return [fertig(deckel), ...seiten];
}

/* ---------- Namensschilder ---------- */

/** Lebende Nachkommen einer Person mit ihren heutigen Partnern, geordnet nach Zweigen. */
export function gaeste(baum, stamm) {
  const l = new Map();
  const lebt = (id) => baum.moeglicherweiseLebend(id) && baum.personen.get(id).vorname;
  const eltern = (id) => { const e = (baum.elternVon.get(id) || []).map((x) => rufname(baum.personen.get(x.id))).filter(Boolean); const p = baum.personen.get(id); return e.length ? `${{ m: "Sohn", w: "Tochter" }[p.geschlecht] || "Kind"} von ${e.join(" und ")}` : ""; };
  const gehen = (id, zweig, tiefe) => {
    if (lebt(id) && !l.has(id)) l.set(id, { id, zweig, tiefe, bezug: tiefe ? eltern(id) : "" });
    for (const e of baum.partnerVon.get(id) || []) if (!e.ende_art && lebt(e.partner) && !l.has(e.partner)) l.set(e.partner, { id: e.partner, zweig, tiefe, bezug: `${{ m: e.art === "Ehe" ? "Mann" : "Partner", w: e.art === "Ehe" ? "Frau" : "Partnerin" }[baum.personen.get(e.partner).geschlecht] || "Gehört zu"} ${baum.personen.get(e.partner).geschlecht ? "von " : ""}${rufname(baum.personen.get(id))}` });
    for (const k of baum.kinderVon.get(id) || []) gehen(k.id, tiefe ? zweig : k.id, tiefe + 1);
  };
  gehen(stamm, null, 0);
  const zweige = [...new Set([...l.values()].map((g) => g.zweig).filter(Boolean))];
  return { gaeste: [...l.values()].sort((a, b) => zweige.indexOf(a.zweig) - zweige.indexOf(b.zweig) || a.tiefe - b.tiefe), zweige };
}

export function schilderPlaene(baum, stamm, leer) {
  const { gaeste: l, zweige } = gaeste(baum, stamm);
  const f = POSTERSTILE.hell, [SB, SH, X0, Y0] = [90, 54, 15, 13.5];
  const alle = [...l, ...Array(leer).fill(null)];
  while (alle.length % 10) alle.push(null);
  const seiten = [];
  for (let i = 0; i < alle.length; i += 10) {
    const teile = [], w = werkzeug(teile, f);
    w.flaeche(0, 0, 210, 297, "#ffffff");
    alle.slice(i, i + 10).forEach((g, j) => {
      const [x, y] = [X0 + (j % 2) * SB, Y0 + Math.floor(j / 2) * SH];
      const nr = g ? zweige.indexOf(g.zweig) : -1;
      const farbe = nr < 0 ? "#0e3b44" : f.linien[nr] ?? "#5f6f73";
      w.flaeche(x + 3, y + 3, SB - 6, 5, farbe);
      if (g) {
        const p = baum.personen.get(g.id), ruf = rufname(p), nach = p.ehename || p.nachname;
        const gr = Math.min(17, (17 * (SB - 14)) / messen(ruf, 17, true));
        w.text(x + SB / 2, y + 27, ruf, gr, { fett: true, anker: "middle" });
        w.text(x + SB / 2, y + 35.5, kuerzen(nach, SB - 14, 6.4), 6.4, { anker: "middle" });
        w.text(x + SB / 2, y + 43, kuerzen(g.bezug, SB - 12, 4), 4, { anker: "middle", farbe: f.leise });
        if (g.zweig && zweige.length > 1) w.text(x + SB / 2, y + 49, kuerzen(`Familie von ${rufname(baum.personen.get(g.zweig))}`, SB - 12, 3.6), 3.6, { anker: "middle", farbe });
      } else { w.flaeche(x + 14, y + 30, SB - 28, 0.25, "#9fb0b2"); w.flaeche(x + 24, y + 42, SB - 48, 0.25, "#9fb0b2"); }
    });
    for (let s = 0; s <= 2; s++) w.flaeche(X0 + s * SB - 0.05, Y0 - 4, 0.1, 278, "#b9c5c7");
    for (let r = 0; r <= 5; r++) w.flaeche(X0 - 4, Y0 + r * SH - 0.05, 188, 0.1, "#b9c5c7");
    seiten.push({ B: 210, H: 297, teile });
  }
  return { seiten, zahl: l.length, zweige };
}

/* ---------- Oberfläche ---------- */

const wahl = (name, l, wert, titel) => `<label class="sb-feld">${titel}<select data-fest="${name}">${l.map(([a, t]) => `<option value="${a}"${String(a) === String(wert) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
async function speichern(k, plaene, titel, datei) {
  k.melden("Das PDF wird erstellt …");
  try {
    k.herunterladen(await posterPdf(k.z.baum, plaene, { titel, laden: k.pdfLaden, holen: k.eigeneDatei }), `${datei.replace(/[^\p{L}\d ._-]+/gu, "")}.pdf`, "application/pdf");
    k.melden("Das PDF ist fertig.");
  } catch (fehler) { console.error(fehler); k.melden(`PDF nicht möglich: ${fehler.message}`); }
}

export function familienkalender(k) {
  const { z, $ } = k;
  const heute = new Date();
  const w = { jahr: heute.getFullYear() + (heute.getMonth() > 5 ? 1 : 0), stil: "salbei", format: "a4", ahnen: true, titel: null };
  const titel = () => w.titel ?? `Familie ${k.person(z.mitte).nachname || ""}`.trim();
  const plaene = () => kalenderPlaene(z.baum, { ...w, titel: titel(), mitte: z.mitte });
  async function nach() {
    await schriftenLaden();
    const el = $("#kalendervorschau");
    if (!el) return;
    el.innerHTML = plaene().map((p) => `<div>${posterSvg(p, (id) => k.bildadresse(id, "vorschau"))}</div>`).join("");
    const l = [...anlaesse(z.baum, z.mitte, w.jahr, { ahnen: false }).values()].flat();
    const ohne = [...z.baum.personen.values()].filter((p) => p.vorname && z.baum.moeglicherweiseLebend(p.id) && !lesen(p.geburt_datum)).length;
    $("#kalenderhinweis").textContent = `${mehrzahl(l.filter((e) => e.rang === 0).length, "Geburtstag", "Geburtstage")} und ${mehrzahl(l.filter((e) => e.rang === 1).length, "Hochzeitstag", "Hochzeitstage")}. Runde Geburtstage sind farbig.${ohne ? ` Bei ${mehrzahl(ohne, "Person", "Personen")} fehlt der genaue Geburtstag.` : ""} Wer ohne Todesangabe eingetragen ist, zählt als lebend; schau die Namen vor dem Drucken durch.`;
  }
  return {
    html: () => `<p>Ein Wandkalender mit allen Geburtstagen der Familie. Jeder Monat stellt außerdem einen Vorfahren vor, der in diesem Monat geboren wurde.</p>
      <div class="sb-posterwahl"><label class="sb-feld">Titel<input data-fest="titel" value="${esc(titel())}" autocomplete="off"></label>${wahl("jahr", [0, 1, 2].map((n) => [heute.getFullYear() + n, String(heute.getFullYear() + n)]), w.jahr, "Jahr")}${wahl("stil", Object.entries(POSTERSTILE).map(([a, s]) => [a, s.name]), w.stil, "Farbe")}${wahl("format", [["a4", "A4 quer"], ["a3", "A3 quer"]], w.format, "Format")}</div>
      <label class="sb-haken"><input type="checkbox" data-fest="ahnen"${w.ahnen ? " checked" : ""}>Auch die Geburtstage verstorbener Vorfahren klein eintragen</label>
      <p id="kalenderhinweis"></p><div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-festpdf="kalender">Kalender als PDF</button></div><div id="kalendervorschau" class="sb-kalendervorschau"></div>`,
    nach,
    feld(f) { const n = f.dataset.fest; if (!n) return false; w[n] = f.type === "checkbox" ? f.checked : n === "jahr" ? Number(f.value) : n === "titel" ? f.value.trim() : f.value; nach(); return true; },
    async klick() { await schriftenLaden(); await speichern(k, plaene(), `${titel()} ${w.jahr}`, `Kalender ${titel()} ${w.jahr}`); }
  };
}

export function namensschilder(k) {
  const { z, $ } = k;
  let stamm = null, leer = 5, fuer = null;
  const auswahl = () => [...vorfahrenAbstand(z.baum, z.mitte)].filter(([, n]) => n <= 4).map(([id]) => [id, gaeste(z.baum, id).gaeste.length]).filter(([, n]) => n);
  const bereit = () => { const l = auswahl(); if (fuer !== z.mitte || !l.some(([id]) => id === stamm)) { fuer = z.mitte; stamm = [...l].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; } return l; };
  async function nach() {
    await schriftenLaden();
    const el = $("#schildervorschau");
    if (!el || !stamm) return;
    const p = schilderPlaene(z.baum, stamm, leer);
    el.innerHTML = p.seiten.slice(0, 6).map((s) => `<div>${posterSvg(s, () => "")}</div>`).join("");
    $("#schilderhinweis").textContent = `${mehrzahl(p.zahl, "Schild", "Schilder")} mit Namen auf ${mehrzahl(p.seiten.length, "Blatt", "Blättern")} A4, jedes 9 × 5,4 cm.${p.zweige.length > 1 ? " Jeder Familienzweig hat seine Zeile und, bis zum vierten, seine eigene Farbe." : ""}`;
  }
  return {
    html() {
      const l = bereit();
      if (!l.length) return "<p>In diesem Stammbaum gibt es rund um die Ausgangsperson niemanden, der noch leben könnte. Namensschilder sind für die Gäste gedacht.</p>";
      return `<p>Für das Familientreffen: ein Schild für jede und jeden, mit einem Hinweis, wer zu wem gehört.</p><div class="sb-posterwahl">${wahl("stamm", l.map(([id, n]) => [id, `Nachkommen von ${vollname(k.person(id))} (${n})`]), stamm, "Wer kommt?")}${wahl("leer", [[0, "keine"], [5, "mindestens 5"], [10, "mindestens 10"], [20, "mindestens 20"]], leer, "Leere Schilder zum Ausfüllen")}</div>
        <p id="schilderhinweis"></p><div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-festpdf="schilder">Schilder als PDF</button></div><div id="schildervorschau" class="sb-kalendervorschau"></div>`;
    },
    nach,
    feld(f) { const n = f.dataset.fest; if (!n) return false; if (n === "stamm") stamm = Number(f.value); else leer = Number(f.value); nach(); return true; },
    async klick() { await schriftenLaden(); await speichern(k, schilderPlaene(z.baum, stamm, leer).seiten, "Namensschilder", `Namensschilder ${vollname(k.person(stamm))}`); }
  };
}
