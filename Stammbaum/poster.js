/*
 * Wandposter: Ausgangsperson in der Mitte, links die Vorfahren des Vaters, rechts die der Mutter.
 * Ein Plan aus einfachen Teilen (Maße in Millimetern) dient der Vorschau und dem PDF, beide sehen deshalb gleich aus.
 */
import { esc, vollname } from "./text.js";

export const FORMATE = { a4: ["A4", 297, 210], a3: ["A3", 420, 297], a2: ["A2", 594, 420], a1: ["A1", 841, 594], a0: ["A0", 1189, 841] };
export const POSTERSTILE = {
  hell: { name: "Hell, spart Tinte", grund: "#ffffff", karte: "#f3f6f5", text: "#17272b", leise: "#52666b", linien: ["#0f6472", "#a5402d", "#7a5a12", "#5b4a8a"] },
  petrol: { name: "Petrol", grund: "#0e3b44", karte: "#16505b", text: "#f2f7f6", leise: "#b4cfd1", linien: ["#8fd0d8", "#f0a08a", "#e3c06a", "#c3b2ec"] },
  salbei: { name: "Salbei", grund: "#dfe8e2", karte: "#f7faf8", text: "#17272b", leise: "#4b5f5c", linien: ["#0f6472", "#a5402d", "#7a5a12", "#5b4a8a"] }
};
const MM = 72 / 25.4;

let stift;
export const messen = (text, groesse, fett) => { stift ??= document.createElement("canvas").getContext("2d"); stift.font = fett ? '700 100px "Alegreya"' : '400 100px "Alegreya Sans"'; return (stift.measureText(text).width * groesse) / 100; };
export const kuerzen = (text, breite, g, fett) => { if (messen(text, g, fett) <= breite) return text; let t = text; while (t.length > 1 && messen(`${t}…`, g, fett) > breite) t = t.slice(0, -1); return `${t.trim()}…`; };
export function umbrechen(text, breite, g, fett) {
  const zeilen = [];
  for (const wort of text.split(" ")) { const z = zeilen[zeilen.length - 1]; if (z !== undefined && messen(`${z} ${wort}`, g, fett) <= breite) zeilen[zeilen.length - 1] = `${z} ${wort}`; else zeilen.push(wort); }
  return zeilen;
}

export const schriftenLaden = () => Promise.all([document.fonts.load('700 20px "Alegreya"', "Aäß"), document.fonts.load('400 20px "Alegreya Sans"', "Aäß")]).catch(() => { /* dann mit Ersatzschrift */ });

export function posterPlan(baum, { mitte, tiefe, format, stil, titel, unter, bilder, diskret }) {
  const [, B, H] = FORMATE[format];
  const f = POSTERSTILE[stil];
  const teile = [];
  const text = (x, y, t, g, { fett = false, farbe = f.text, anker = "start" } = {}) => { if (t) teile.push({ t: "x", x, y, text: t, g, fett, farbe, anker }); };
  const rand = H * 0.045;
  teile.push({ t: "r", x: 0, y: 0, b: B, h: H, f: f.grund });
  let gt = H * 0.06;
  gt = Math.min(gt, (gt * (B - 2 * rand)) / Math.max(1, messen(titel, gt, true)));
  text(B / 2, rand + H * 0.05, titel, gt, { fett: true, anker: "middle" });
  text(B / 2, rand + H * 0.082, kuerzen(unter, B - 2 * rand, H * 0.021), H * 0.021, { farbe: f.leise, anker: "middle" });
  const [oben, unten] = [rand + H * 0.115, H - rand - H * 0.03];

  // Baum je Seite, nur bekannte Personen; jede ohne bekannte Eltern bekommt eine Zeile.
  const knoten = [];
  const bauen = (id, g, linie, seite, zaehler) => {
    const n = { id, g, seite, linie, eltern: [] };
    if (g < tiefe) baum.elternplaetze(id).forEach((e, i) => { if (e) n.eltern.push(bauen(e, g + 1, g === 1 ? seite * 2 + i : linie, seite, zaehler)); });
    n.reihe = n.eltern.length ? n.eltern.reduce((a, x) => a + x.reihe, 0) / n.eltern.length : zaehler.n++;
    knoten.push(n);
    return n;
  };
  const wurzeln = baum.elternplaetze(mitte).map((e, seite) => { if (!e) return null; const zaehler = { n: 0 }; const n = bauen(e, 1, -1, seite, zaehler); return { n, reihen: zaehler.n }; });
  const spalten = knoten.reduce((a, n) => Math.max(a, n.g), 0);
  const kern = B * (spalten > 4 ? 0.14 : 0.17), luecke = B * 0.014;
  const breite = spalten ? Math.min(B * 0.2, ((B - 2 * rand - kern) / 2) / spalten - luecke) : 0;
  const mitteY = (oben + unten) / 2;
  for (const n of knoten.sort((a, b) => a.g - b.g)) {
    const hoehe = Math.min((unten - oben) / wurzeln[n.seite].reihen, (unten - oben) / 2);
    n.y = mitteY + (n.reihe - (wurzeln[n.seite].reihen - 1) / 2) * hoehe;
    n.x = n.seite ? B / 2 + kern / 2 + luecke + (n.g - 1) * (breite + luecke) : B / 2 - kern / 2 - n.g * (breite + luecke);
  }
  // Vater und Mutter auf Höhe der Ausgangsperson, soweit ihre Seite dafür Platz hat
  for (const seite of [0, 1]) {
    const l = knoten.filter((n) => n.seite === seite);
    if (!l.length) continue;
    const halb = Math.min(breite * 0.27, (unten - oben) / wurzeln[seite].reihen / 2);
    const [a, b] = [Math.min(...l.map((n) => n.y)) - halb, Math.max(...l.map((n) => n.y)) + halb];
    const weg = Math.min(Math.max(mitteY - l[0].y, Math.min(0, oben - a)), Math.max(0, unten - b));
    l.forEach((n) => { n.y += weg; });
  }
  for (const seite of [0, 1]) for (let g = 1; g <= spalten; g++) {
    const l = knoten.filter((n) => n.seite === seite && n.g === g).sort((a, b) => a.y - b.y);
    let h = breite * (g === 1 ? 0.66 : 0.6);
    l.forEach((n, i) => { if (i) h = Math.min(h, (n.y - l[i - 1].y) * 0.86); h = Math.min(h, 2 * (n.y - oben), 2 * (unten - n.y)); });
    l.forEach((n) => { n.h = h; });
  }

  const verborgen = (id) => diskret && baum.moeglicherweiseLebend(id);
  const jahre = (id) => (verborgen(id) ? "" : [baum.geburtsjahr(id) && `* ${baum.geburtsjahr(id)}`, baum.todesjahr(id) && `† ${baum.todesjahr(id)}`].filter(Boolean).join("  "));
  const angaben = (id) => {
    if (verborgen(id)) return [];
    const p = baum.personen.get(id);
    const ort = (o) => o.replace(/\s*\(.*\)$/, ""); // Zusätze wie „(Unstrut)“ kosten auf dem Poster nur Platz
    const [g, t] = [[p.geburt_datum || p.taufe_datum, ort(p.geburt_ort || p.taufe_ort)].filter(Boolean).join(" "), [p.tod_datum, ort(p.tod_ort)].filter(Boolean).join(" ")];
    return [g && `* ${g}`, t && `† ${t}`, p.beruf].filter(Boolean);
  };
  const hatBild = (id) => bilder && !verborgen(id) && baum.portraetVon.get(id);

  // Verbindungen zuerst, damit die Kästen darüber liegen
  const strich = H * 0.0021;
  const farbe = (n) => (n.linie < 0 ? f.leise : f.linien[n.linie]);
  const verbinden = (x1, y1, x2, y2, c, w) => { const m = (x1 + x2) / 2; teile.push({ t: "p", d: [[x1, y1], [m, y1], [m, y2], [x2, y2]], f: c, w }); };
  for (const n of knoten) {
    if (n.g === 1) verbinden(n.seite ? B / 2 + kern / 2 : B / 2 - kern / 2, mitteY, n.seite ? n.x : n.x + breite, n.y, farbe(n), strich * 1.4);
    for (const e of n.eltern) verbinden(n.seite ? n.x + breite : n.x, n.y, n.seite ? e.x : e.x + breite, e.y, farbe(e), strich * Math.max(0.6, 1.3 - e.g * 0.12));
  }
  const klein = Math.max(1.75, H * 0.0062);
  let engste = Infinity;
  const setzen = [], jeSpalte = new Map();
  for (const n of knoten) {
    const y = n.y - n.h / 2;
    teile.push({ t: "r", x: n.x, y, b: breite, h: n.h, f: f.karte }, { t: "r", x: n.seite ? n.x : n.x + breite - strich * 1.6, y, b: strich * 1.6, h: n.h, f: farbe(n) });
    const innen = breite * 0.045;
    let [tx, tb] = [n.x + innen + (n.seite ? strich * 1.6 : 0), breite - 2 * innen - strich * 1.6];
    const bild = n.h > 11 && hatBild(n.id);
    if (bild) { const k = Math.min(n.h * 0.84, breite * 0.3); teile.push({ t: "b", x: tx, y: n.y - k / 2, b: k, id: bild }); tx += k + innen; tb -= k + innen; }
    const name = vollname(baum.personen.get(n.id)), mehr = angaben(n.id), kurz = jahre(n.id);
    // Von ausführlich bis knapp: die reichste Fassung, die noch lesbar ist
    const fassungen = [[2, mehr], [1, mehr], [2, mehr.slice(0, 2)], [1, mehr.slice(0, 2)], [2, kurz ? [kurz] : []], [1, kurz ? [kurz] : []], [1, []]];
    let wahl = null;
    // Erst in gut lesbarer Größe versuchen, nur wenn gar nichts passt, kleiner werden
    for (const mindest of [Math.max(klein, H * 0.0088), klein]) for (const [zeilen, rest] of wahl ? [] : fassungen) {
      const gross = Math.min(H * 0.019, breite * 0.115, n.h / (zeilen * 1.06 + rest.length * 0.95 + 0.45));
      for (let g = gross; g >= mindest && !wahl; g *= 0.94) { const l = zeilen === 1 ? [name] : umbrechen(name, tb, g, true); if (l.length <= zeilen && l.every((x) => messen(x, g, true) <= tb) && rest.every((x) => messen(x, g * 0.8) <= tb * 1.02)) wahl = { g, l, rest }; }
      if (wahl) break;
    }
    if (!wahl) { const rest = kurz && n.h > klein * 2.5 ? [kurz] : []; const g = Math.min(klein * 1.1, n.h / (1.4 + rest.length)); wahl = { g, l: [kuerzen(name, tb, g, true)], rest: rest.map((x) => kuerzen(x, tb, g * 0.8)) }; }
    engste = Math.min(engste, wahl.g);
    jeSpalte.set(n.g, Math.min(jeSpalte.get(n.g) ?? Infinity, wahl.g));
    setzen.push({ n, tx, wahl });
  }
  // Eine Generation, eine Schriftgröße
  for (const { n, tx, wahl } of setzen) {
    wahl.g = jeSpalte.get(n.g);
    const hoch = wahl.l.length * wahl.g * 1.06 + wahl.rest.length * wahl.g * 0.95;
    let ty = n.y - hoch / 2 + wahl.g * 0.8;
    for (const x of wahl.l) { text(tx, ty, x, wahl.g, { fett: true }); ty += wahl.g * 1.06; }
    ty -= wahl.g * 0.12;
    for (const x of wahl.rest) { text(tx, ty, x, wahl.g * 0.8, { farbe: f.leise }); ty += wahl.g * 0.95; }
  }

  // Ausgangsperson
  const bild = hatBild(mitte);
  const g = Math.min(H * 0.03, kern * 0.15);
  const zeilen = umbrechen(vollname(baum.personen.get(mitte)), kern * 0.88, g, true);
  const breiteste = Math.max(...zeilen.map((x) => messen(x, g, true)));
  const gn = Math.min(g, (g * kern * 0.88) / breiteste);
  const rest = angaben(mitte).flatMap((x) => umbrechen(x, kern * 0.9, gn * 0.62));
  const kante = bild ? kern * 0.8 : 0;
  const hoehe = kante * 1.12 + zeilen.length * gn * 1.08 + rest.length * gn * 0.76 + kern * 0.18;
  teile.push({ t: "r", x: B / 2 - kern / 2, y: mitteY - hoehe / 2, b: kern, h: hoehe, f: stil === "petrol" ? "#f2f7f6" : "#0e3b44" });
  const [hell, matt] = stil === "petrol" ? ["#17272b", "#3f565b"] : ["#ffffff", "#b4cfd1"];
  if (bild) teile.push({ t: "b", x: B / 2 - kante / 2, y: mitteY - hoehe / 2 + kern * 0.1, b: kante, id: bild });
  let y = mitteY - hoehe / 2 + kern * 0.09 + kante * 1.12 + gn * 0.82;
  for (const x of zeilen) { text(B / 2, y, x, gn, { fett: true, farbe: hell, anker: "middle" }); y += gn * 1.08; }
  y -= gn * 0.22;
  for (const x of rest) { text(B / 2, y, x, gn * 0.62, { farbe: matt, anker: "middle" }); y += gn * 0.76; }

  const fuss = H - rand * 0.7, gf = Math.max(1.8, H * 0.011);
  const m = baum.stammdaten();
  text(rand, fuss, wurzeln[0] ? "Links die Familie des Vaters, rechts die der Mutter" : "", gf, { farbe: f.leise });
  text(B - rand, fuss, [m.bearbeitung && `Zusammengestellt von ${m.bearbeitung}`, `Stand ${new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" })}`].filter(Boolean).join(", "), gf, { farbe: f.leise, anker: "end" });
  return { B, H, teile, personen: knoten.length + 1, kleinste: engste === Infinity ? null : engste * 0.8 * MM };
}

export function posterSvg({ B, H, teile }, bildadresse) {
  const n = (x) => Math.round(x * 100) / 100;
  return `<svg viewBox="0 0 ${B} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Vorschau des Posters">${teile.map((t) => {
    if (t.t === "r") return `<rect x="${n(t.x)}" y="${n(t.y)}" width="${n(t.b)}" height="${n(t.h)}" fill="${t.f}"/>`;
    if (t.t === "p") return `<path d="M${n(t.d[0][0])} ${n(t.d[0][1])}C${t.d.slice(1).map((p) => p.map(n).join(" ")).join(" ")}" fill="none" stroke="${t.f}" stroke-width="${n(t.w)}"/>`;
    if (t.t === "b") return `<image href="${bildadresse(t.id)}" x="${n(t.x)}" y="${n(t.y)}" width="${n(t.b)}" height="${n(t.b)}" preserveAspectRatio="xMidYMin slice"/>`;
    return `<text x="${n(t.x)}" y="${n(t.y)}" font-size="${n(t.g)}" fill="${t.farbe}" text-anchor="${t.anker}" style="font-family:${t.fett ? "Alegreya" : "'Alegreya Sans'"};font-weight:${t.fett ? 700 : 400}">${esc(t.text)}</text>`;
  }).join("")}</svg>`;
}

/** Porträt quadratisch zugeschnitten; nimmt das Original, damit es auch groß gedruckt scharf bleibt. */
async function quadrat(baum, id, kante) {
  const m = baum.medien.get(id);
  let bild = null;
  for (const spalte of ["daten", "vorschau"]) { try { const bytes = baum.mediumBytes(id, spalte); if (bytes) { bild = await createImageBitmap(new Blob([bytes], { type: spalte === "daten" ? m.typ : "image/jpeg" })); break; } } catch { /* nächste Fassung */ } }
  if (!bild) return null;
  const seite = Math.min(bild.width, bild.height), ziel = Math.min(kante, seite);
  const c = document.createElement("canvas");
  c.width = c.height = ziel;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, ziel, ziel);
  g.drawImage(bild, (bild.width - seite) / 2, 0, seite, seite, 0, 0, ziel, ziel);
  bild.close();
  return new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9))).arrayBuffer());
}

const RAND = 10, STOSS = 8; // Millimeter: nicht bedruckbarer Rand und Überlappung zum Kleben
/** Wenige Blätter gehen vor: Bis zu 15 Prozent darf das Poster dafür schrumpfen. */
export function blattzahl({ B, H }) {
  let gut = null;
  for (const [b, h] of [[297, 210], [210, 297]]) for (let spalten = 1; spalten < 12; spalten++) for (let reihen = 1; reihen < 12; reihen++) {
    const mass = Math.min(1, (spalten * (b - 2 * RAND - STOSS) + STOSS) / B, (reihen * (h - 2 * RAND - STOSS) + STOSS) / H);
    if (mass < 0.85) continue;
    const n = spalten * reihen;
    if (!gut || n < gut.spalten * gut.reihen || (n === gut.spalten * gut.reihen && mass > gut.mass)) gut = { b, h, spalten, reihen, mass };
  }
  return gut;
}

/** Ein Plan oder mehrere (dann je Plan eine Seite); `blaetter` verteilt den ersten auf A4. */
export async function posterPdf(baum, plaene, { titel, blaetter, laden, holen }) {
  await laden();
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState } = window.PDFLib;
  const farbe = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
  const [fett, normal] = await Promise.all([holen("schriften/Alegreya-Bold.ttf"), holen("schriften/AlegreyaSans-Regular.ttf")]);
  const doc = await PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  doc.setTitle(titel);
  doc.setCreator("Datenflix007 Ahnenforschung");
  doc.setLanguage("de-DE");
  const schrift = { true: await doc.embedFont(fett, { subset: true }), false: await doc.embedFont(normal, { subset: true }) };
  const vorrat = { true: new Set(schrift.true.getCharacterSet()), false: new Set(schrift.false.getCharacterSet()) };
  const bilder = new Map();
  const plan = [plaene].flat()[0];
  for (const { B, H, teile } of [plaene].flat()) {
    const s = doc.addPage([B * MM, H * MM]);
    for (const t of teile) if (t.t === "b" && !bilder.has(t.id)) { const bytes = await quadrat(baum, t.id, Math.round(Math.min(1600, t.b * 11.8))); if (bytes) bilder.set(t.id, await doc.embedJpg(bytes)); }
    for (const t of teile) {
      if (t.t === "r") s.drawRectangle({ x: t.x * MM, y: (H - t.y - t.h) * MM, width: t.b * MM, height: t.h * MM, color: farbe(t.f) });
      else if (t.t === "p") s.drawSvgPath(`M${t.d[0].map((v) => v * MM).join(" ")}C${t.d.slice(1).flat().map((v) => v * MM).join(" ")}`, { x: 0, y: H * MM, borderColor: farbe(t.f), borderWidth: t.w * MM });
      else if (t.t === "b") { if (bilder.has(t.id)) s.drawImage(bilder.get(t.id), { x: t.x * MM, y: (H - t.y - t.b) * MM, width: t.b * MM, height: t.b * MM }); }
      else {
        const font = schrift[t.fett], text = [...t.text].map((q) => (vorrat[t.fett].has(q.codePointAt(0)) ? q : "?")).join("");
        const w = font.widthOfTextAtSize(text, t.g * MM);
        s.drawText(text, { x: t.x * MM - (t.anker === "middle" ? w / 2 : t.anker === "end" ? w : 0), y: (H - t.y) * MM, size: t.g * MM, font, color: farbe(t.farbe) });
      }
    }
  }
  if (!blaetter) return doc.save();
  const { B, H } = plan;

  const quelle = await PDFDocument.load(await doc.save());
  const ziel = await PDFDocument.create();
  ziel.registerFontkit(window.fontkit);
  ziel.setTitle(titel);
  ziel.setLanguage("de-DE");
  const klein = await ziel.embedFont(normal, { subset: true });
  const { b, h, spalten, reihen, mass } = blattzahl(plan);
  const [gb, gh] = [B * mass, H * mass];
  const [tb, th] = [b - 2 * RAND, h - 2 * RAND];
  for (let r = 0; r < reihen; r++) for (let sp = 0; sp < spalten; sp++) {
    const [x, y] = [sp * (tb - STOSS), r * (th - STOSS)];
    const [ab, ah] = [Math.min(tb, gb - x), Math.min(th, gh - y)];
    const teil = await ziel.embedPage(quelle.getPage(0), { left: (x / mass) * MM, right: ((x + ab) / mass) * MM, top: (H - y / mass) * MM, bottom: (H - (y + ah) / mass) * MM });
    const seite = ziel.addPage([b * MM, h * MM]);
    seite.pushOperators(pushGraphicsState());
    seite.drawPage(teil, { x: RAND * MM, y: (h - RAND - ah) * MM, width: ab * MM, height: ah * MM });
    seite.pushOperators(popGraphicsState());
    const grau = rgb(0.45, 0.45, 0.45);
    // Schnittmarken: bis hierher überlappt das Blatt mit dem linken und dem oberen Nachbarn.
    const linie = (x1, y1, x2, y2) => seite.drawLine({ start: { x: x1 * MM, y: (h - y1) * MM }, end: { x: x2 * MM, y: (h - y2) * MM }, thickness: 0.5, color: grau });
    if (sp) { linie(RAND + STOSS, 4, RAND + STOSS, 9); linie(RAND + STOSS, h - 9, RAND + STOSS, h - 4); }
    if (r) { linie(4, RAND + STOSS, 9, RAND + STOSS); linie(b - 9, RAND + STOSS, b - 4, RAND + STOSS); }
    seite.drawText(`Reihe ${r + 1}, Blatt ${sp + 1}`, { x: (RAND + STOSS + 4) * MM, y: 4.5 * MM, size: 7, font: klein, color: grau });
  }
  return ziel.save();
}

export function poster(k) {
  const { z, $, melden } = k;
  Object.assign(z, { posterwahl: { format: "a2", tiefe: 4, stil: "salbei", bilder: true, diskret: false, titel: null, unter: null } });
  let plan = null;
  const grundtitel = () => { const p = k.person(z.mitte); return p.nachname ? `Familie ${p.nachname}` : z.baum.stammdaten().titel || "Unsere Familie"; };
  const grundzeile = () => `Die Vorfahren von ${vollname(k.person(z.mitte))}`;
  const werte = () => { const w = z.posterwahl; return { ...w, mitte: z.mitte, titel: w.titel ?? grundtitel(), unter: w.unter ?? grundzeile() }; };
  async function vorschau() {
    const el = $("#postervorschau");
    if (!el) return;
    await schriftenLaden();
    if (!el.isConnected) return;
    plan = posterPlan(z.baum, werte());
    el.innerHTML = posterSvg(plan, (id) => k.bildadresse(id, "vorschau"));
    const b = blattzahl(plan);
    const pt = plan.kleinste;
    $("#posterhinweis").textContent = `${plan.personen} Personen auf ${Math.round(plan.B / 10)} × ${Math.round(plan.H / 10)} cm.${pt && pt < 5.5 ? ` Die kleinste Schrift ist nur ${pt.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Punkt groß. Nimm ein größeres Format oder weniger Generationen.` : ""}`;
    $("#posterblaetter").textContent = z.posterwahl.format === "a4" ? "A4-Seite für den Drucker zu Hause" : `Auf ${b.spalten * b.reihen} A4-Blättern zum Zusammenkleben`;
    $("#posterklein").textContent = z.posterwahl.format !== "a4" && b.mass < 0.995 ? ` Zusammengeklebt wird es ${Math.round((plan.B * b.mass) / 10)} × ${Math.round((plan.H * b.mass) / 10)} cm groß, das spart Blätter.` : "";
  }
  return {
    html() {
      const w = werte();
      const wahl = (name, l, wert) => `<select data-poster="${name}">${l.map(([a, t]) => `<option value="${a}"${String(a) === String(wert) ? " selected" : ""}>${t}</option>`).join("")}</select>`;
      return `<p>Ein Poster zum Aufhängen oder Verschenken: ${esc(vollname(k.person(z.mitte)))} in der Mitte, links die Familie des Vaters, rechts die der Mutter.</p>
        <div class="sb-posterwahl"><label class="sb-feld">Titel<input data-poster="titel" value="${esc(w.titel)}" autocomplete="off"></label><label class="sb-feld">Unterzeile<input data-poster="unter" value="${esc(w.unter)}" autocomplete="off"></label>
          <label class="sb-feld">Format${wahl("format", Object.entries(FORMATE).map(([a, [n, b, h]]) => [a, `${n}, ${Math.round(b / 10)} × ${Math.round(h / 10)} cm`]), w.format)}</label>
          <label class="sb-feld">Wie weit zurück?${wahl("tiefe", [[2, "bis zu den Großeltern"], [3, "bis zu den Urgroßeltern"], [4, "vier Generationen"], [5, "fünf Generationen"], [6, "sechs Generationen"]], w.tiefe)}</label>
          <label class="sb-feld">Farbe${wahl("stil", Object.entries(POSTERSTILE).map(([a, s]) => [a, s.name]), w.stil)}</label></div>
        <label class="sb-haken"><input type="checkbox" data-poster="bilder"${w.bilder ? " checked" : ""}>Porträts zeigen, wo es welche gibt</label><label class="sb-haken"><input type="checkbox" data-poster="diskret"${w.diskret ? " checked" : ""}>Bei möglicherweise lebenden Personen nur den Namen zeigen</label>
        <div id="postervorschau" class="sb-postervorschau"></div><p id="posterhinweis"></p>
        <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-posterpdf="ganz">PDF für die Druckerei</button><button class="sb-knopf" data-posterpdf="blaetter" id="posterblaetter">Auf A4-Blättern</button></div>
        <p class="sb-leise">Beim Drucken zu Hause „Tatsächliche Größe“ einstellen. Je Blatt den linken und oberen Rand an den Marken abschneiden und auf den Nachbarn kleben.<span id="posterklein"></span></p>`;
    },
    nach: vorschau,
    feld(f) {
      if (!f.dataset.poster) return false;
      z.posterwahl[f.dataset.poster] = f.type === "checkbox" ? f.checked : f.dataset.poster === "tiefe" ? Number(f.value) : ["titel", "unter"].includes(f.dataset.poster) ? f.value.trim() : f.value;
      vorschau();
      return true;
    },
    async klick(d) {
      melden("Das Poster wird erstellt …");
      await vorschau();
      try {
        const w = werte();
        const bytes = await posterPdf(z.baum, plan, { titel: w.titel || "Poster", blaetter: d.posterpdf === "blaetter", laden: k.pdfLaden, holen: k.eigeneDatei });
        k.herunterladen(bytes, `Poster ${w.titel || "Familie"} ${FORMATE[w.format][0]}${d.posterpdf === "blaetter" ? " Blätter" : ""}.pdf`.replace(/[^\p{L}\d ._-]+/gu, ""), "application/pdf");
        melden("Das Poster ist fertig.");
      } catch (fehler) { console.error(fehler); melden(`Poster nicht möglich: ${fehler.message}`); }
    }
  };
}
