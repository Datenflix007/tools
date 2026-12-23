/* Ansichten rund um die Forschung: Orte mit Karte, Quellen, Forschungsprotokoll, Rechner, Glossar, Berichte. */
import { alsText, alsKalender, alterZwischen, ausTageszahl, festtage, geburtAusAlter, REVOLUTIONSMONATE, revolutionZuTag, tageszahl, tagLesen, tagZuRevolution, UMSTELLUNG, wochentag } from "./kalender.js";
import { GLOSSAR, lageRaten, suchorte } from "./nachschlagen.js";
import { BERICHTE, bericht, brauchtPerson, ortsverzeichnis, quellenverzeichnis, verwandte } from "./berichte.js";
import { jahr } from "./daten.js";
import { koeffizient } from "./klug.js";
import { esc, langname, vollname, lebenszeit, mehrzahl } from "./text.js";

const GRAD = Math.PI / 180;
const nachWelt = (b, l) => [(l + 180) / 360, (1 - Math.log(Math.tan(b * GRAD) + 1 / Math.cos(b * GRAD)) / Math.PI) / 2];
const vonWelt = (x, y) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / GRAD, x * 360 - 180];
const ERGEBNISSE = { offen: "Noch offen", gefunden: "Gefunden", nichts: "Nichts gefunden", teilweise: "Teilweise" };
const heute = () => new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

export function werkstatt(k) {
  const { z, $, fragen, melden, geaendert, herunterladen } = k;
  Object.assign(z, { ort: null, karte: null, kacheln: k.kartenwunsch(), kachelfehler: false, kartenjahr: null, wege: false, quellensuche: "", werkzeug: "datum", glossarsuche: "" });
  const flaeche = () => $("#ansicht");
  const setzen = (html) => { const f = flaeche(); const oben = $(".sb-liste", f)?.scrollTop || 0; f.innerHTML = `<div class="sb-liste">${html}</div>`; $(".sb-liste", f).scrollTop = oben; };
  const personenknopf = (id) => `<button class="sb-link" data-person="${id}">${esc(langname(k.person(id)))}</button>`;

  /* ---------- Orte ---------- */

  const lage = (name) => {
    const o = z.baum.orte.get(name);
    if (o && o.breite !== null && o.laenge !== null) return { b: o.breite, l: o.laenge, eigen: true };
    const r = lageRaten(name);
    return r && { b: r[0], l: r[1], eigen: false };
  };

  /** Alle Orte mit ihren Erwähnungen und ihrer Lage, meistgenannte zuerst. */
  function orteSammeln() {
    const alle = ortsverzeichnis(z.baum);
    for (const o of z.baum.orte.keys()) if (!alle.has(o)) alle.set(o, []);
    if (z.ort && !alle.has(z.ort)) z.ort = null;
    z.orteDaten = [...alle].map(([name, l]) => ({ name, l, personen: new Set(l.map((x) => x.person)).size, lage: lage(name) })).sort((a, b) => b.personen - a.personen || a.name.localeCompare(b.name, "de"));
    return z.orteDaten;
  }

  function zeigeOrte() {
    orteSammeln();
    const jahre = z.orteDaten.flatMap((o) => o.l).map((x) => jahr(x.datum)).filter(Boolean);
    const [von, bis] = jahre.length ? [jahre.reduce((a, b) => Math.min(a, b)), jahre.reduce((a, b) => Math.max(a, b))] : [0, 0];
    const ohne = z.orteDaten.filter((o) => !o.lage).length;
    const o = z.ort && z.orteDaten.find((x) => x.name === z.ort);
    const eigen = o && z.baum.orte.get(o.name);
    const zeit = (l) => { const j = l.map((x) => jahr(x.datum)).filter(Boolean); if (!j.length) return ""; const [a, b] = [Math.min(...j), Math.max(...j)]; return a === b ? String(a) : `${a}–${b}`; };
    const je = new Map();
    if (o) for (const x of o.l) je.set(x.person, [...(je.get(x.person) || []), [x.anlass, x.datum].filter(Boolean).join(" ")]);
    setzen(`<h2>Orte</h2><p>Je größer der Punkt, desto mehr Personen kommen dort vor. Die Lage bekannter Orte ist ungefähr hinterlegt, du kannst sie genauer eintragen.</p>
      <div class="sb-karte-kasten"><div id="karte" class="sb-landkarte" tabindex="0" role="application" aria-label="Karte der Orte. Mit Pfeiltasten verschieben, mit Plus und Minus zoomen."><div class="sb-kacheln-ebene"></div><div class="sb-kartenebene"></div></div>
        <div class="sb-kartenknoepfe"><button class="sb-knopf" data-karte="plus" aria-label="Vergrößern">+</button><button class="sb-knopf" data-karte="minus" aria-label="Verkleinern">−</button><button class="sb-knopf" data-karte="alles">Alles zeigen</button></div></div>
      <div class="sb-kartenleiste">${bis > von ? `<label class="sb-inline">Bis zum Jahr <input type="range" id="kartenjahr" min="${von}" max="${bis}" value="${z.kartenjahr ?? bis}"><output id="kartenjahrwert">${z.kartenjahr ?? bis}</output></label><button class="sb-knopf" data-karte="spielen" id="kartenspiel">Zeitreise abspielen</button>` : ""}
        <label class="sb-inline"><input type="checkbox" id="wege"${z.wege ? " checked" : ""}> Wege von Geburt zu Tod</label>
        <label class="sb-inline"><input type="checkbox" id="kacheln"${z.kacheln ? " checked" : ""}> Landkarte im Hintergrund</label></div>
      <p class="sb-leise sb-klein">Die Kartenbilder kommen von openstreetmap.org. Dort wird sichtbar, welche Gegend du ansiehst, aber keine Namen oder Daten. Ohne Häkchen bleibt alles auf deinem Gerät.</p>
      ${o ? `<section class="sb-ortsblatt"><h2>${esc(o.name)}</h2>${eigen?.frueher ? `<p>Früher: ${esc(eigen.frueher)}</p>` : ""}${eigen?.notiz ? `<p>${esc(eigen.notiz)}</p>` : ""}
        <p>${o.lage ? `${o.lage.b.toLocaleString("de-DE")}° Nord, ${o.lage.l.toLocaleString("de-DE")}° Ost${o.lage.eigen ? "" : ", ungefähr"}` : "Lage unbekannt"}</p>
        <div class="sb-knoepfe"><button class="sb-knopf" data-werk="ort-aendern">Ort bearbeiten</button><button class="sb-knopf" data-schnellabfrage="ort" data-wert="${esc(o.name)}">Als Abfrage öffnen</button></div>
        <ul>${[...je].slice(0, 300).map(([id, w]) => `<li>${personenknopf(id)} <span class="sb-leise">${esc(w.join(", "))}</span></li>`).join("")}</ul></section>` : ""}
      <h2>${mehrzahl(z.orteDaten.length, "Ort", "Orte")}</h2>${ohne ? `<p>Bei ${mehrzahl(ohne, "Ort", "Orten")} fehlt die Lage. Wähle einen Ort und trage sie ein.</p>` : ""}
      <div class="sb-tafel"><table><thead><tr><th>Ort</th><th>Personen</th><th>Zeitraum</th><th>Lage</th></tr></thead><tbody>${z.orteDaten.slice(0, 600).map((x) => `<tr><td><button class="sb-link" data-ort="${esc(x.name)}">${esc(x.name)}</button></td><td>${x.personen}</td><td>${zeit(x.l)}</td><td>${x.lage ? (x.lage.eigen ? "eingetragen" : "ungefähr") : '<span class="sb-leise">fehlt</span>'}</td></tr>`).join("")}</tbody></table></div>`);
    if (!z.karte) kartePassend();
    zeichneKarte();
  }

  /**
   * Ausschnitt, der die Orte zeigt. Ohne `alle` entscheiden die meistgenannten Orte,
   * damit einzelne weit entfernte Orte die Heimatgegend nicht zu einem Punkt schrumpfen lassen.
   */
  function ausschnitt(el, { alle = false, punkte = null } = {}) {
    punkte ??= (z.orteDaten || []).filter((o) => o.lage && o.personen).map((o) => ({ n: o.personen, p: nachWelt(o.lage.b, o.lage.l) }));
    const [B, H] = [el?.clientWidth || 800, el?.clientHeight || 420];
    if (!punkte.length) { const [x, y] = nachWelt(51, 11); return { x, y, s: 256 * 2 ** 6 }; }
    let x0, x1, y0, y1;
    if (alle) [x0, x1, y0, y1] = [Math.min(...punkte.map((o) => o.p[0])), Math.max(...punkte.map((o) => o.p[0])), Math.min(...punkte.map((o) => o.p[1])), Math.max(...punkte.map((o) => o.p[1]))];
    else {
      const quantil = (achse, q) => { const l = punkte.flatMap(({ n, p }) => Array(Math.min(n, 40)).fill(p[achse])).sort((a, b) => a - b); return l[Math.round((l.length - 1) * q)]; };
      [x0, x1, y0, y1] = [quantil(0, 0.03), quantil(0, 0.97), quantil(1, 0.03), quantil(1, 0.97)];
    }
    // Rand für Punkte und Namen; auf schmalen Geräten weniger, sonst bleibt kaum Karte übrig.
    const [rx, ry] = alle ? [Math.min(120, B * 0.22), Math.min(80, H * 0.2)] : [160, 110];
    const s = Math.min(256 * 2 ** 12, Math.max(256, Math.min((B - rx) / Math.max(1e-6, x1 - x0), (H - ry) / Math.max(1e-6, y1 - y0))));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: einrasten(s, Math.floor) };
  }
  /** Wer an einem anderen Ort starb als geboren wurde, gebündelt je Ortspaar. */
  let wegeStand = null, wegeListe = [];
  function wege(bisJahr) {
    if (wegeStand !== z.baum.personen) {
      wegeStand = z.baum.personen;
      wegeListe = [...z.baum.personen.values()].map((p) => ({ von: p.geburt_ort || p.taufe_ort, nach: p.tod_ort || p.begraebnis_ort, j: jahr(p.tod_datum) })).filter((w) => w.von && w.nach && w.von !== w.nach);
    }
    const je = new Map();
    for (const w of wegeListe) if (!bisJahr || (w.j && w.j <= bisJahr)) { const s = `${w.von}\u0000${w.nach}`; je.set(s, (je.get(s) || 0) + 1); }
    return [...je].map(([s, n]) => { const [von, nach] = s.split("\u0000"); return { von, nach, n }; });
  }

  let spiel = 0;
  function anhalten() { clearInterval(spiel); spiel = 0; const b = $("#kartenspiel"); if (b) b.textContent = "Zeitreise abspielen"; }
  /** Lässt die Jahre durchlaufen; die Karte bleibt dabei verschiebbar. */
  function spielen() {
    if (spiel) { anhalten(); return; }
    const regler = $("#kartenjahr");
    const [von, bis] = [Number(regler.min), Number(regler.max)];
    let j = z.kartenjahr && z.kartenjahr < bis ? z.kartenjahr : von;
    const schritt = Math.max(1, Math.round((bis - von) / 180));
    $("#kartenspiel").textContent = "Anhalten";
    spiel = setInterval(() => {
      const r = $("#kartenjahr");
      if (z.ansicht !== "orte" || !r) { anhalten(); return; }
      j = Math.min(bis, j + schritt);
      z.kartenjahr = j >= bis ? null : j;
      r.value = j;
      $("#kartenjahrwert").textContent = j;
      zeichneKarte();
      if (j >= bis) anhalten();
    }, 90);
  }

  function kartePassend() { z.karte = ausschnitt($("#karte")); }

  function zeichneKarte(el = $("#karte"), sicht = z.karte, bisJahr = z.kartenjahr) {
    if (!el || !sicht) return;
    const [B, H] = [el.clientWidth, el.clientHeight];
    const { x, y, s } = sicht;
    const [ox, oy] = [x * s - B / 2, y * s - H / 2];
    let gitter = "";
    const echt = z.kacheln && !z.kachelfehler;
    kachelnLegen($(".sb-kacheln-ebene", el), echt, s, ox, oy, B, H);
    if (!echt) {
      const [bO, lW] = vonWelt(ox / s, oy / s), [bU, lE] = vonWelt((ox + B) / s, (oy + H) / s);
      const schritt = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 45].find((d) => (lE - lW) / d < 9) || 90;
      const wert = (v) => v.toLocaleString("de-DE", { maximumFractionDigits: 1 });
      for (let l = Math.ceil(lW / schritt) * schritt; l < lE; l += schritt) { const px = nachWelt(0, l)[0] * s - ox; gitter += `<path d="M${px} 0V${H}"/><text x="${px + 4}" y="${H - 7}">${wert(l)}° O</text>`; }
      for (let b = Math.ceil(Math.max(-85, bU) / schritt) * schritt; b < Math.min(85, bO); b += schritt) { const py = nachWelt(b, 0)[1] * s - oy; gitter += `<path d="M0 ${py}H${B}"/><text x="6" y="${py - 5}">${wert(b)}° N</text>`; }
    }
    const punkte = (z.orteDaten || []).filter((o) => o.lage).map((o) => {
      const l = bisJahr ? o.l.filter((e) => { const j = jahr(e.datum); return j && j <= bisJahr; }) : o.l;
      const [wx, wy] = nachWelt(o.lage.b, o.lage.l);
      return { name: o.name, n: new Set(l.map((e) => e.person)).size, px: wx * s - ox, py: wy * s - oy };
    }).filter((o) => (o.n || o.name === z.ort) && o.px > -40 && o.px < B + 40 && o.py > -40 && o.py < H + 40).sort((a, b) => b.n - a.n);
    const belegt = [];
    const kreise = punkte.map((o) => ({ ...o, r: echt ? Math.min(22, 5 + Math.sqrt(o.n) * 0.8) : Math.min(30, 4 + Math.sqrt(o.n) * 1.5) }));
    const namen = kreise.map((o) => {
      if (echt && o.name !== z.ort) return ""; // die Landkarte beschriftet die Orte schon selbst
      const breite = o.name.length * 7.4 + 8;
      // Rechts, links, darunter, darüber: der erste freie Platz gewinnt.
      const plaetze = [[o.px + o.r + 3, o.py - 9], [o.px - o.r - 3 - breite, o.py - 9], [o.px - breite / 2, o.py + o.r + 1], [o.px - breite / 2, o.py - o.r - 19]];
      const frei = plaetze.find(([kx, ky]) => kx > 0 && kx + breite < B && !belegt.some((c) => kx < c[2] && kx + breite > c[0] && ky < c[3] && ky + 18 > c[1]) && !kreise.some((c) => c !== o && c.px + c.r > kx && c.px - c.r < kx + breite && c.py + c.r > ky && c.py - c.r < ky + 18)) || (o.name === z.ort ? plaetze[0] : null);
      if (!frei) return "";
      belegt.push([frei[0], frei[1], frei[0] + breite, frei[1] + 18]);
      return `<text class="sb-ortsname" x="${frei[0] + breite / 2}" y="${frei[1] + 14}" text-anchor="middle">${esc(o.name)}</text>`;
    }).join("");
    const ort = new Map((z.orteDaten || []).filter((o) => o.lage).map((o) => [o.name, o.lage]));
    const linien = el.id === "karte" && z.wege ? `<g class="sb-wege">${wege(bisJahr).map((w) => {
      const [a, b] = [ort.get(w.von), ort.get(w.nach)];
      if (!a || !b) return "";
      const [ax, ay] = nachWelt(a.b, a.l), [bx, by] = nachWelt(b.b, b.l);
      const [x1, y1, x2, y2] = [ax * s - ox, ay * s - oy, bx * s - ox, by * s - oy];
      // Leichter Bogen, damit Hin- und Rückweg nebeneinander liegen.
      return `<path d="M${x1} ${y1}Q${(x1 + x2) / 2 - (y2 - y1) * 0.16} ${(y1 + y2) / 2 + (x2 - x1) * 0.16} ${x2} ${y2}" stroke-width="${Math.min(7, 1 + Math.sqrt(w.n))}"><title>${esc(w.von)} nach ${esc(w.nach)}: ${mehrzahl(w.n, "Person", "Personen")}</title></path>`;
    }).join("")}</g>` : "";
    // Maßstab: runde Strecke zwischen 60 und 150 Pixeln
    const kmProPixel = (40075 * Math.cos(vonWelt(x, y)[0] * GRAD)) / s;
    const km = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((d) => d / kmProPixel > 60) || 5000;
    $(".sb-kartenebene", el).innerHTML = `<svg width="${B}" height="${H}"><g class="sb-gitter">${gitter}</g>${linien}${kreise.map((o) => `<circle class="sb-ortspunkt${o.name === z.ort ? " ist-gewaehlt" : ""}" data-ort="${esc(o.name)}" data-n="${o.n}" cx="${o.px}" cy="${o.py}" r="${o.r}"><title>${esc(o.name)}: ${mehrzahl(o.n, "Person", "Personen")}</title></circle>`).join("")}${namen}</svg>
      <div class="sb-massstab" style="width:${km / kmProPixel}px">${km} km</div>${z.kacheln && z.kachelfehler ? '<div class="sb-herkunft">Die Landkarte ist gerade nicht erreichbar.</div>' : echt ? '<div class="sb-herkunft">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a></div>' : ""}`;
  }
  /** Kartenbilder bleiben beim Verschieben stehen und werden nur neu ausgerichtet, sonst flackert es. */
  function kachelnLegen(ebene, an, s, ox, oy, B, H) {
    if (!an) { ebene.replaceChildren(); return; }
    const stufe = Math.max(0, Math.min(19, Math.round(Math.log2(s / 256)))), n = 2 ** stufe, g = s / n;
    const vorhanden = new Map([...ebene.children].map((b) => [b.dataset.k, b]));
    const gebraucht = new Set();
    for (let i = Math.floor(ox / g); i * g < ox + B; i++) for (let j = Math.max(0, Math.floor(oy / g)); j < n && j * g < oy + H; j++) {
      const schluessel = `${stufe}/${i}/${j}`;
      gebraucht.add(schluessel);
      let bild = vorhanden.get(schluessel);
      if (!bild) {
        bild = new Image();
        bild.dataset.k = schluessel;
        bild.alt = "";
        bild.draggable = false;
        bild.addEventListener("load", () => { z.kachelgeladen = true; bild.classList.add("ist-da"); });
        bild.addEventListener("error", () => { bild.remove(); if (!z.kachelgeladen && !z.kachelfehler) { z.kachelfehler = true; alleKartenZeichnen(); } });
        bild.src = `https://tile.openstreetmap.org/${stufe}/${((i % n) + n) % n}/${j}.png`;
        ebene.append(bild);
      }
      const [l, o] = [Math.round(i * g - ox), Math.round(j * g - oy)];
      Object.assign(bild.style, { left: `${l}px`, top: `${o}px`, width: `${Math.round((i + 1) * g - ox) - l}px`, height: `${Math.round((j + 1) * g - oy) - o}px` });
    }
    for (const [schluessel, bild] of vorhanden) if (!gebraucht.has(schluessel)) bild.remove();
  }

  /* ---------- Kleine Karte im Überblick: immer alle Orte im Bild ---------- */

  /** HTML für den Überblick; gezeichnet wird erst, wenn der Kasten seine Größe hat. */
  function ortsuebersicht() {
    const orte = orteSammeln();
    const mitLage = orte.filter((o) => o.lage && o.personen);
    const ohne = orte.filter((o) => o.personen && !o.lage).length;
    return `<section class="sb-ortsuebersicht"><h3>Orte</h3>
      <p class="sb-leise">${mitLage.length ? `${mehrzahl(mitLage.length, "Ort", "Orte")} auf der Karte, je größer der Punkt, desto mehr Personen.${ohne ? ` Bei ${mehrzahl(ohne, "weiterem Ort", "weiteren Orten")} fehlt die Lage.` : ""}` : "Noch keine Orte mit bekannter Lage."}</p>
      <div id="uebersichtskarte" class="sb-landkarte sb-landkarte--klein" role="img" aria-label="Karte mit allen Orten des Stammbaums"><div class="sb-kacheln-ebene"></div><div class="sb-kartenebene"></div></div>
      <div class="sb-knoepfe"><button class="sb-knopf" data-reiter="orte">Zur Ortsansicht</button></div></section>`;
  }
  function zeichneUebersicht() {
    const el = $("#uebersichtskarte");
    if (!el || !el.clientWidth) return;
    zeichneKarte(el, ausschnitt(el, { alle: true }), null);
  }
  const auffrischen = [];
  function alleKartenZeichnen() { zeichneKarte(); zeichneUebersicht(); auffrischen.forEach((f) => f()); }
  // Seitenleiste auf, Fenster gedreht: Ausschnitt neu berechnen, damit weiter alle Orte zu sehen sind.
  const beobachter = typeof ResizeObserver === "function" ? new ResizeObserver(() => zeichneUebersicht()) : null;
  function uebersichtZeichnen() {
    const el = $("#uebersichtskarte");
    if (!el) return;
    beobachter?.disconnect();
    beobachter?.observe(el);
    zeichneUebersicht();
  }

  // Auf ganzen Zoomstufen ist die Beschriftung der Kartenbilder am schärfsten.
  const einrasten = (s, runden = Math.round) => (z.kacheln ? 256 * 2 ** Math.min(18, Math.max(0, runden(Math.log2(s / 256)))) : s);

  function karteZoomen(f, px, py) {
    const el = $("#karte");
    const c = z.karte;
    const neu = einrasten(Math.min(256 * 2 ** 18, Math.max(256, z.kacheln ? c.s * (f > 1 ? 2 : 0.5) : c.s * f)));
    const [dx, dy] = [(px ?? el.clientWidth / 2) - el.clientWidth / 2, (py ?? el.clientHeight / 2) - el.clientHeight / 2];
    z.karte = { x: c.x + dx / c.s - dx / neu, y: Math.min(1, Math.max(0, c.y + dy / c.s - dy / neu)), s: neu };
    zeichneKarte();
  }

  async function ortAendern() {
    const alt = z.ort;
    const o = z.baum.orte.get(alt) || {};
    const r = lage(alt);
    const komma = (v) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
    const w = await fragen({
      titel: `${alt} bearbeiten`, knopf: "Übernehmen",
      inhalt: `<label class="sb-feld">Name<input name="name" value="${esc(alt)}" autocomplete="off" list="orte"></label><p class="sb-leise sb-klein">Ein neuer Name gilt überall im Stammbaum. Gibt es ihn schon, werden beide Orte zusammengelegt.</p>
        <div class="sb-paar"><label class="sb-feld">Grad Nord<input name="breite" inputmode="decimal" value="${komma(o.breite ?? r?.b)}" placeholder="51,15"></label><label class="sb-feld">Grad Ost<input name="laenge" inputmode="decimal" value="${komma(o.laenge ?? r?.l)}" placeholder="11,81"></label></div>
        <p class="sb-leise sb-klein">Du kannst auch „51.1521, 11.8098“ aus einem Kartendienst in das erste Feld einfügen.</p>
        <label class="sb-feld">Frühere Namen oder Zugehörigkeit<input name="frueher" value="${esc(o.frueher || "")}" autocomplete="off"></label><label class="sb-feld">Notiz<textarea name="notiz">${esc(o.notiz || "")}</textarea></label>`,
      senden: (x) => {
        if (!x.name.trim()) throw new Error("Der Ort braucht einen Namen.");
        const paar = x.breite.trim().match(/^(-?\d+[.,]\d+)\s*[,;\s]\s*(-?\d+[.,]\d+)$/);
        if (paar) [x.breite, x.laenge] = [paar[1], paar[2]];
        const zahl = (t, max) => { if (!t.trim()) return null; const n = Number(t.trim().replace(",", ".")); if (Number.isNaN(n) || Math.abs(n) > max) throw new Error("Die Lage braucht Dezimalgrad, zum Beispiel 51,15 und 11,81."); return n; };
        const [b, l] = [zahl(x.breite, 85), zahl(x.laenge, 180)];
        if ((b === null) !== (l === null)) throw new Error("Trage beide Werte ein oder keinen.");
        return { ...x, b, l, name: x.name.trim() };
      }
    });
    if (!w) return;
    const geraten = !o.id && r && w.b === r.b && w.l === r.l; // nur Vorschlag, nicht als eigene Angabe speichern
    z.baum.ortSetzen(alt, { name: w.name, breite: geraten ? null : w.b, laenge: geraten ? null : w.l, frueher: w.frueher.trim(), notiz: w.notiz.trim() });
    z.ort = w.name;
    geaendert({ blatt: true });
  }

  /* ---------- Quellen ---------- */

  function zeigeQuellen() {
    const such = z.quellensuche.toLowerCase();
    const alle = quellenverzeichnis(z.baum);
    const liste = alle.filter(([t, l]) => !such || t.toLowerCase().includes(such) || l.some((q) => `${q.fundstelle} ${q.wortlaut} ${vollname(k.person(q.person_id))}`.toLowerCase().includes(such)));
    const offen = new Set([...document.querySelectorAll(".sb-quellgruppe[open]")].map((d) => d.dataset.titel));
    setzen(`<h2>Quellen</h2><p>${mehrzahl(z.baum.quellen.size, "Nachweis", "Nachweise")} aus ${mehrzahl(alle.length, "Quelle", "Quellen")}. Gleiche Titel sind zusammengefasst, damit du siehst, was ein Kirchenbuch schon hergegeben hat.</p>
      <label class="sb-feld sb-schmal">Suchen in Titel, Fundstelle, Abschrift und Namen<input id="quellensuche" type="search" value="${esc(z.quellensuche)}" autocomplete="off"></label>
      <div class="sb-quellen">${liste.slice(0, 300).map(([t, l]) => `<details class="sb-quellgruppe" data-titel="${esc(t)}"${offen.has(t) ? " open" : ""}><summary><b>${esc(t)}</b> <span class="sb-leise">${mehrzahl(l.length, "Nachweis", "Nachweise")}</span></summary>
        <div class="sb-knoepfe"><button class="sb-knopf" data-werk="quelle-umbenennen" data-wert="${esc(t)}">Überall umbenennen</button></div>
        <ul>${l.slice(0, 400).map((q) => `<li>${esc(q.fundstelle || "Ohne Fundstelle")}: ${personenknopf(q.person_id)}${q.bezug ? ` <span class="sb-leise">${esc(q.bezug)}</span>` : ""}${/^https?:\/\//i.test(q.url) ? ` <a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">Digitalisat</a>` : ""}${q.wortlaut ? `<blockquote>${esc(q.wortlaut)}</blockquote>` : ""}</li>`).join("")}</ul></details>`).join("") || '<p class="sb-leise">Nichts gefunden.</p>'}</div>`);
  }
  async function quelleUmbenennen(alt) {
    const w = await fragen({ titel: "Quelle umbenennen", knopf: "Umbenennen", inhalt: `<label class="sb-feld">Titel<input name="titel" value="${esc(alt)}" autocomplete="off" autofocus></label><p class="sb-leise">Gilt für alle Nachweise mit diesem Titel. Trägst du den Titel einer anderen Quelle ein, werden beide zusammengefasst.</p>`, senden: (x) => { if (!x.titel.trim()) throw new Error("Trage einen Titel ein."); return x; } });
    if (!w) return;
    const ids = quellenverzeichnis(z.baum).find(([t]) => t === alt)?.[1].map((q) => q.id) || [];
    z.baum.transaktion(() => ids.forEach((id) => z.baum.setzen("quelle", id, "titel", w.titel.trim())));
    geaendert({ blatt: true });
  }

  /* ---------- Forschungsprotokoll ---------- */

  function protokollblock() {
    const l = z.baum.q("SELECT * FROM protokoll ORDER BY id DESC");
    return `<h2>Forschungsprotokoll</h2><p>Halte fest, wo du schon gesucht hast. Auch „nichts gefunden“ ist ein Ergebnis und erspart dir den zweiten Archivbesuch.</p>
      <div class="sb-knoepfe"><button class="sb-knopf" data-werk="protokoll-neu">Suche eintragen</button></div>
      ${l.length ? `<div class="sb-tafel"><table><thead><tr><th>Datum</th><th>Wo</th><th>Gesucht</th><th>Ergebnis</th><th></th></tr></thead><tbody>${l.map((e) => `<tr><td>${esc(e.datum)}</td><td>${esc([e.archiv, e.bestand].filter(Boolean).join(", "))}</td><td>${esc(e.gesucht)}${e.person_id && k.person(e.person_id) ? `<br>${personenknopf(e.person_id)}` : ""}</td><td>${esc(ERGEBNISSE[e.ergebnis] || e.ergebnis)}${e.notiz ? `<br><span class="sb-leise">${esc(e.notiz)}</span>` : ""}</td><td><button class="sb-loesen" data-werk="protokoll-aendern" data-wert="${e.id}">Ändern</button> <button class="sb-loesen" data-weg="protokoll" data-id="${e.id}">Löschen</button></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }
  async function protokollieren(id, vorgabe = {}) {
    const e = id ? z.baum.q("SELECT * FROM protokoll WHERE id = ?", [id])[0] : { datum: heute(), ergebnis: "offen", person_id: z.gewaehlt, ...vorgabe };
    const p = e.person_id && k.person(e.person_id);
    const w = await fragen({
      titel: id ? "Suche ändern" : "Suche eintragen", knopf: "Eintragen",
      inhalt: `<div class="sb-paar"><label class="sb-feld">Datum<input name="datum" value="${esc(e.datum || "")}" autocomplete="off"></label><label class="sb-feld">Ergebnis<select name="ergebnis">${Object.entries(ERGEBNISSE).map(([w2, t]) => `<option value="${w2}"${w2 === e.ergebnis ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
        <label class="sb-feld">Archiv oder Webseite<input name="archiv" value="${esc(e.archiv || "")}" list="archive" autocomplete="off" autofocus></label><datalist id="archive">${[...new Set(z.baum.q("SELECT archiv FROM protokoll").map((x) => x.archiv).filter(Boolean))].map((a) => `<option value="${esc(a)}">`).join("")}</datalist>
        <label class="sb-feld">Bestand, Signatur, Zeitraum<input name="bestand" value="${esc(e.bestand || "")}" autocomplete="off" placeholder="z. B. Taufbuch 1780 bis 1810"></label>
        <label class="sb-feld">Wonach gesucht?<input name="gesucht" value="${esc(e.gesucht || "")}" autocomplete="off"></label>
        <label class="sb-feld">Für welche Person?<input name="wer" list="alleNamen" value="${p ? esc(k.listenname(p)) : ""}" autocomplete="off"></label><label class="sb-feld">Notiz<textarea name="notiz">${esc(e.notiz || "")}</textarea></label>`,
      senden: (x) => {
        if (!x.archiv.trim() && !x.gesucht.trim()) throw new Error("Trage ein, wo oder wonach du gesucht hast.");
        const nr = x.wer.trim() ? k.nummerAusListe(x.wer) : null;
        if (x.wer.trim() && !nr) throw new Error("Wähle die Person aus der Vorschlagsliste oder leere das Feld.");
        return { person_id: nr, datum: x.datum.trim(), archiv: x.archiv.trim(), bestand: x.bestand.trim(), gesucht: x.gesucht.trim(), ergebnis: x.ergebnis, notiz: x.notiz.trim() };
      }
    });
    if (!w) return;
    if (id) z.baum.transaktion(() => Object.entries(w).forEach(([f, v]) => z.baum.setzen("protokoll", id, f, v)));
    else z.baum.einfuegen("protokoll", w);
    geaendert();
  }

  /* ---------- Werkzeuge ---------- */

  const WERKZEUGE = { datum: "Datum umrechnen", alter: "Alter und Geburtstag", feste: "Festtage", glossar: "Glossar", berichte: "Berichte", verwandte: "Alle Verwandten", austausch: "Austausch" };
  const feld = (id, text, mehr = "") => `<label class="sb-feld">${text}<input data-rechne id="${id}" autocomplete="off" ${mehr}></label>`;

  function zeigeWerkzeuge() {
    const inhalt = {
      datum: () => `<p>Rechnet zwischen dem alten julianischen, dem heutigen gregorianischen und dem französischen Revolutionskalender um.</p>
        <div class="sb-rechner"><label class="sb-feld">Kalender der Quelle<select data-rechne id="rKalender"><option value="j">Julianisch (alter Stil)</option><option value="g">Gregorianisch (heute)</option><option value="r">Französische Republik</option></select></label>
          <div id="rNormal">${feld("rDatum", "Datum", 'placeholder="18.02.1700"')}</div><div id="rRepublik" hidden><div class="sb-paar">${feld("rTag", "Tag", 'inputmode="numeric" placeholder="18"')}<label class="sb-feld">Monat<select data-rechne id="rMonat">${REVOLUTIONSMONATE.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("")}</select></label></div>${feld("rJahr", "Jahr der Republik, 1 bis 14", 'inputmode="numeric" placeholder="8"')}</div>
          <div class="sb-ergebnis" id="rAus" role="status"></div></div>
        <h2>Wann wurde umgestellt?</h2><p>Julianisch gilt nur bis zu diesem Tag, danach ist jedes Datum schon gregorianisch.</p><div class="sb-tafel"><table><thead><tr><th>Gebiet</th><th>Letzter julianischer Tag</th><th></th></tr></thead><tbody>${UMSTELLUNG.map((u) => `<tr>${u.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`,
      alter: () => `<p>In Sterbebüchern steht oft „alt 67 Jahre, 3 Monate, 4 Tage“. Daraus ergibt sich der Geburtstag.</p>
        <div class="sb-rechner">${feld("aTod", "Gestorben am", 'placeholder="02.11.1809"')}<div class="sb-paar sb-paar--drei">${feld("aJ", "Jahre", 'inputmode="numeric"')}${feld("aM", "Monate", 'inputmode="numeric"')}${feld("aT", "Tage", 'inputmode="numeric"')}</div><div class="sb-ergebnis" id="aAus" role="status"></div></div>
        <h2>Zeit zwischen zwei Tagen</h2><div class="sb-rechner"><div class="sb-paar">${feld("bVon", "Von", 'placeholder="14.03.1742"')}${feld("bBis", "Bis", 'placeholder="02.11.1809"')}</div><div class="sb-ergebnis" id="bAus" role="status"></div></div>`,
      feste: () => `<p>Kirchenbücher nennen oft nur den Sonntag, etwa „Dom. Jubilate“ oder „3. p. Trin.“. Hier steht, welcher Tag das war.</p>
        <div class="sb-rechner"><div class="sb-paar">${feld("fJahr", "Jahr", `inputmode="numeric" value="${(z.gewaehlt && z.baum.geburtsjahr(z.gewaehlt)) || 1750}"`)}<label class="sb-feld">Kalender<select data-rechne id="fKalender"><option value="g">Gregorianisch</option><option value="j">Julianisch</option></select></label></div>${feld("fSuche", "Nur Tage mit diesem Wort", 'placeholder="z. B. Trinitatis"')}</div><div id="fAus"></div>
        <p class="sb-leise sb-klein">In evangelischen Gebieten lag Ostern 1724 und 1744 eine Woche früher als nach der gregorianischen Regel, die hier gilt.</p>`,
      glossar: () => `<p>Begriffe aus Kirchenbüchern, Akten und alten Urkunden. Die Schreibweisen schwanken stark.</p><label class="sb-feld sb-schmal">Suchen<input id="glossarsuche" type="search" value="${esc(z.glossarsuche)}" autocomplete="off"></label><div id="glossar">${glossarliste()}</div>`,
      berichte: () => `<p>Fertige Listen und Blätter als PDF oder HTML-Seite, zum Drucken, Abheften oder Verschicken.</p><ul>${Object.entries(BERICHTE).map(([a, [n, t]]) => `<li class="sb-zeile"><span><b>${n}</b>${brauchtPerson(a) && z.gewaehlt ? ` für ${esc(vollname(k.person(z.gewaehlt)))}` : ""}<br><span class="sb-leise">${t}</span></span><button class="sb-knopf" data-bericht="${a}">Erstellen</button></li>`).join("")}<li class="sb-zeile"><span><b>Familienbuch</b><br><span class="sb-leise">Alle Biographien und Artikel mit Ahnenliste</span></span><button class="sb-knopf" data-tun="familienbuch">Erstellen</button></li></ul>`,
      verwandte: () => {
        const von = z.gewaehlt ?? z.mitte;
        if (!von) return "<p>Lege zuerst eine Person an.</p>";
        const gruppen = new Map();
        for (const v of verwandte(z.baum, von)) gruppen.set(v.wort, [...(gruppen.get(v.wort) || []), v.id]);
        const n = [...gruppen.values()].reduce((a, l) => a + l.length, 0);
        return `<p>${mehrzahl(n, "Blutsverwandter", "Blutsverwandte")} von ${esc(vollname(k.person(von)))}. Wähle rechts eine andere Person, dann rechnet die Liste aus ihrer Sicht.</p>${[...gruppen].map(([w, l]) => [w, l, koeffizient(z.baum, von, l[0])]).sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0], "de", { numeric: true })).map(([w, l]) => `<details class="sb-quellgruppe"${l.length < 5 ? " open" : ""}><summary><b>${esc(w)}</b> <span class="sb-leise">${l.length}</span></summary><ul>${l.map((id) => `<li>${personenknopf(id)} <span class="sb-leise">${esc(lebenszeit(k.person(id)))}</span></li>`).join("")}</ul></details>`).join("")}`;
      },
      austausch: () => `<ul><li class="sb-zeile"><span><b>Mit einer anderen Datei vergleichen</b><br><span class="sb-leise">Zeigt, was dort neu oder anders ist, und übernimmt nur, was du auswählst.</span></span><button class="sb-knopf" data-reiter="vergleich">Vergleichen</button></li><li class="sb-zeile"><span><b>Zweiten Stammbaum dazuholen</b><br><span class="sb-leise">Fügt eine andere Stammbaum- oder GEDCOM-Datei in diesen Stammbaum ein. Doppelte Personen findest du danach unter „Forschen“.</span></span><button class="sb-knopf" data-werk="dazu">Datei wählen</button></li>
        <li class="sb-zeile"><span><b>Geburtstage in den Kalender</b><br><span class="sb-leise">Kalenderdatei (.ics) für Handy, Outlook oder Google</span></span><button class="sb-knopf" data-werk="ics">Erstellen</button></li>
        <li class="sb-zeile"><span><b>Personenliste als Tabelle</b><br><span class="sb-leise">CSV für Excel oder LibreOffice</span></span><button class="sb-knopf" data-werk="csv">Erstellen</button></li>
        <li class="sb-zeile"><span><b>Kopie mit Passwort</b><br><span class="sb-leise">Verschlüsselte Datei für Cloud, E-Mail oder USB-Stick</span></span><button class="sb-knopf" data-tun="tresor">Erstellen</button></li>
        <li class="sb-zeile"><span><b>GEDCOM für andere Programme</b><br><span class="sb-leise">Alle Personen, ohne Bilder und Dokumente</span></span><button class="sb-knopf" data-tun="ged-alle">Erstellen</button></li></ul>`
    }[z.werkzeug];
    setzen(`<h2>Werkzeuge</h2><div class="sb-knoepfe" role="group" aria-label="Werkzeug">${Object.entries(WERKZEUGE).map(([w, t]) => `<button class="sb-wort" data-werkzeug="${w}" aria-pressed="${w === z.werkzeug}">${t}</button>`).join("")}</div><div class="sb-werkzeuginhalt">${inhalt()}</div>`);
    rechnen();
  }

  function glossarliste() {
    const s = z.glossarsuche.toLowerCase().trim();
    return GLOSSAR.map(([g, l]) => [g, l.filter(([w, b]) => !s || `${w} ${b}`.toLowerCase().includes(s))]).filter(([, l]) => l.length).map(([g, l]) => `<h3>${g}</h3><dl class="sb-glossar">${l.map(([w, b]) => `<div><dt>${esc(w)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>`).join("") || '<p class="sb-leise">Kein Eintrag dazu.</p>';
  }

  function rechnen() {
    const w = (id) => $(`#${id}`)?.value.trim() || "";
    const alle = (n) => `<p>Gregorianisch: <strong>${wochentag(n)}, ${alsText(ausTageszahl(n))}</strong></p><p>Julianisch: ${alsText(ausTageszahl(n, true))}</p>${tagZuRevolution(n) ? `<p>Französische Republik: ${tagZuRevolution(n)}</p>` : ""}`;
    if (z.werkzeug === "datum" && $("#rAus")) {
      const art = w("rKalender");
      $("#rNormal").hidden = art === "r";
      $("#rRepublik").hidden = art !== "r";
      let n = null, leer = false;
      if (art === "r") { leer = !w("rTag") || !w("rJahr"); n = leer ? null : revolutionZuTag(Number(w("rTag")), Number(w("rMonat")), Number(w("rJahr"))); }
      else { leer = !w("rDatum"); const t = tagLesen(w("rDatum"), art === "j"); n = t && tageszahl(t, art === "j"); }
      $("#rAus").innerHTML = n ? alle(n) : leer ? '<p class="sb-leise">Trage ein Datum ein.</p>' : "<p>Diesen Tag gab es in dem Kalender nicht. Schreibe ihn als Tag.Monat.Jahr.</p>";
    }
    if (z.werkzeug === "alter" && $("#aAus")) {
      const tod = tagLesen(w("aTod"));
      $("#aAus").innerHTML = !tod ? `<p class="sb-leise">${w("aTod") ? "Schreibe den Todestag als Tag.Monat.Jahr." : "Trage den Todestag und das Alter ein."}</p>` : !(w("aJ") || w("aM") || w("aT")) ? '<p class="sb-leise">Jetzt noch das Alter.</p>' : (() => { const g = geburtAusAlter(tod, Number(w("aJ")) || 0, Number(w("aM")) || 0, Number(w("aT")) || 0); return `<p>Geboren etwa am <strong>${alsText(g)}</strong>, einem ${wochentag(tageszahl(g))}.</p><p class="sb-leise">Monate wurden damals verschieden gezählt, ein bis zwei Tage Abweichung sind normal.</p>`; })();
      const [von, bis] = [tagLesen(w("bVon")), tagLesen(w("bBis"))];
      const a = von && bis && alterZwischen(von, bis);
      $("#bAus").innerHTML = a ? `<p><strong>${[a.j && mehrzahl(a.j, "Jahr", "Jahre"), a.m && mehrzahl(a.m, "Monat", "Monate"), (a.t || !(a.j || a.m)) && mehrzahl(a.t, "Tag", "Tage")].filter(Boolean).join(", ")}</strong></p><p class="sb-leise">${a.tage.toLocaleString("de-DE")} Tage</p>` : `<p class="sb-leise">${von && bis ? "Das zweite Datum liegt vor dem ersten." : "Trage zwei Daten ein."}</p>`;
    }
    if (z.werkzeug === "feste" && $("#fAus")) {
      const j = Number(w("fJahr")), jul = w("fKalender") === "j", s = w("fSuche").toLowerCase();
      $("#fAus").innerHTML = j >= 300 && j <= 2400 ? `<div class="sb-tafel"><table><thead><tr><th>Tag</th><th>Datum</th><th>Wochentag</th></tr></thead><tbody>${festtage(j, jul).filter(([n]) => n.toLowerCase().includes(s)).map(([n, t]) => `<tr><td>${esc(n)}</td><td>${alsText(ausTageszahl(t, jul))}</td><td>${wochentag(t)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="sb-leise">Trage ein Jahr zwischen 300 und 2400 ein.</p>';
    }
  }

  async function berichtErstellen(art) {
    if (brauchtPerson(art) && !z.gewaehlt) { melden("Wähle zuerst eine Person."); return; }
    const wahlen = Object.entries(BERICHTE);
    const w = await fragen({
      titel: art ? BERICHTE[art][0] : `Bericht zu ${vollname(k.person(z.gewaehlt))}`, knopf: "Erstellen",
      inhalt: `${art ? "" : `<label class="sb-feld">Bericht<select name="art">${wahlen.filter(([a]) => brauchtPerson(a)).map(([a, [n]]) => `<option value="${a}">${n}</option>`).join("")}</select></label>`}
        <label class="sb-feld">Format<select name="format"><option value="pdf">PDF</option><option value="html">HTML-Seite</option></select></label>
        <label class="sb-haken"><input type="checkbox" name="schutz">Möglicherweise lebende Personen ohne Namen und Daten</label>`,
      senden: (x) => x
    });
    if (w) k.ausgeben((baum) => bericht(baum, art || w.art, z.gewaehlt), w);
  }

  async function onlineSuchen() {
    const p = k.person(z.gewaehlt);
    const lebend = z.baum.moeglicherweiseLebend(p.id);
    await fragen({
      titel: `${vollname(p)} online suchen`, knopf: "Fertig",
      inhalt: `${lebend ? '<p class="sb-warnung">Diese Person lebt möglicherweise noch. Bei FamilySearch schickst du ihren Namen an den Anbieter.</p>' : '<p class="sb-leise">Bei FamilySearch werden Name, Geburtsjahr und Ort an den Anbieter geschickt. Die anderen Seiten öffnen sich ohne Angaben.</p>'}
        <ul class="sb-suchorte">${suchorte(p, z.baum.geburtsjahr(p.id)).map(([n, url, t]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a><br><span class="sb-leise">${esc(t)}</span></li>`).join("")}</ul>
        <p class="sb-leise">Trag danach unter „Forschen“ ein, was du gefunden hast. So weißt du später, wo du schon warst.</p>`,
      senden: () => true
    });
  }

  async function kalenderExport() {
    const w = await fragen({
      titel: "Kalenderdatei erstellen", knopf: "Erstellen",
      inhalt: '<label class="sb-haken"><input type="checkbox" name="geburt" checked>Geburtstage möglicherweise lebender Personen</label><label class="sb-haken"><input type="checkbox" name="ehe" checked>Hochzeitstage bestehender Ehen</label><label class="sb-haken"><input type="checkbox" name="ahnen">Geburts- und Todestage aller Verstorbenen</label>', senden: (x) => x
    });
    if (!w) return;
    const termine = [];
    const dazu = (datum, text, uid) => { const t = tagLesen(datum); if (t) termine.push({ tag: t[0], monat: t[1], text: `${text} (${t[2]})`, uid }); };
    for (const p of z.baum.personen.values()) {
      const lebend = z.baum.moeglicherweiseLebend(p.id);
      if (lebend ? w.geburt : w.ahnen) dazu(p.geburt_datum, `Geburtstag ${vollname(p)}`, `g${p.id}`);
      if (!lebend && w.ahnen) dazu(p.tod_datum, `Todestag ${vollname(p)}`, `t${p.id}`);
      if (w.ehe) for (const e of z.baum.partnerVon.get(p.id) || []) if (e.person_a === p.id && e.art === "Ehe" && !e.ende_art && lebend && z.baum.moeglicherweiseLebend(e.partner)) dazu(e.datum, `Hochzeitstag ${vollname(p)} und ${vollname(k.person(e.partner))}`, `h${e.id}`);
    }
    if (!termine.length) { melden("Dafür gibt es keine tagesgenauen Daten."); return; }
    herunterladen(alsKalender(termine), "familie.ics", "text/calendar;charset=utf-8");
    melden(`${mehrzahl(termine.length, "Termin", "Termine")} in der Kalenderdatei.`);
  }

  /* ---------- Bedienung ---------- */

  const WERK = {
    "ort-aendern": ortAendern, "quelle-umbenennen": quelleUmbenennen, "protokoll-neu": () => protokollieren(), "protokoll-aendern": (w) => protokollieren(Number(w)),
    dazu: () => k.dazuholen(), ics: kalenderExport, csv: () => k.personenCsv()
  };
  let radweg = 0;
  let kartengriff = null, gezogen = false;
  k.app.addEventListener("pointerdown", (e) => { const el = e.target.closest("#karte"); if (!el || e.target.closest("a")) return; kartengriff = { x: e.clientX, y: e.clientY, von: { ...z.karte } }; gezogen = false; });
  addEventListener("pointermove", (e) => {
    if (!kartengriff) return;
    const [dx, dy] = [e.clientX - kartengriff.x, e.clientY - kartengriff.y];
    if (Math.hypot(dx, dy) > 4) gezogen = true;
    if (gezogen) { z.karte = { ...kartengriff.von, x: kartengriff.von.x - dx / kartengriff.von.s, y: Math.min(1, Math.max(0, kartengriff.von.y - dy / kartengriff.von.s)) }; zeichneKarte(); }
  });
  addEventListener("pointerup", (e) => {
    if (!kartengriff) return;
    kartengriff = null;
    // Beim Ziehen wird neu gezeichnet; deshalb hier selbst nachsehen, was unter dem Zeiger liegt.
    const punkt = !gezogen && document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".sb-ortspunkt");
    if (punkt) { z.ort = punkt.dataset.ort; zeigeOrte(); }
  });
  addEventListener("pointercancel", () => { kartengriff = null; });
  k.app.addEventListener("click", (e) => { const punkt = e.target.closest?.("#uebersichtskarte .sb-ortspunkt"); if (punkt) ortOeffnen(punkt.dataset.ort); });
  k.app.addEventListener("wheel", (e) => { const el = e.target.closest("#karte"); if (!el) return; e.preventDefault(); const r = el.getBoundingClientRect();
    if (z.kacheln) { radweg = Math.sign(radweg) === Math.sign(e.deltaY) ? radweg + e.deltaY : e.deltaY; if (Math.abs(radweg) < 80) return; radweg = 0; }
    karteZoomen(Math.exp(-e.deltaY / 400), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  k.app.addEventListener("keydown", (e) => {
    if (e.target.id !== "karte") return;
    const weg = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key];
    if (weg) { z.karte.x += weg[0] / z.karte.s; z.karte.y += weg[1] / z.karte.s; zeichneKarte(); } else if (e.key === "+") karteZoomen(1.5); else if (e.key === "-") karteZoomen(1 / 1.5); else return;
    e.preventDefault();
  });
  addEventListener("resize", () => { if (z.ansicht === "orte") zeichneKarte(); });

  function ortOeffnen(name) {
    z.ort = name;
    const l = lage(name);
    if (z.ansicht !== "orte") k.reiterWaehlen("orte");
    if (l && z.karte) { const [x, y] = nachWelt(l.b, l.l); Object.assign(z.karte, { x, y }); }
    zeigeOrte();
    $(".sb-liste").scrollTop = 0;
  }

  return {
    ansichten: { orte: zeigeOrte, quellen: zeigeQuellen, werkzeuge: zeigeWerkzeuge },
    ortsuebersicht, uebersichtZeichnen,
    karten: { lage, nachWelt, ausschnitt, kachelnLegen, auffrischen },
    protokollblock, protokollieren, onlineSuchen, berichtErstellen,
    /** Liefert true, wenn der Klick hierher gehörte. */
    klick(d) {
      if (d.karte) { if (d.karte === "spielen") spielen(); else if (d.karte === "alles") { kartePassend(); zeichneKarte(); } else karteZoomen(d.karte === "plus" ? 1.6 : 1 / 1.6); }
      else if (d.ort) ortOeffnen(d.ort);
      else if (d.werk) WERK[d.werk](d.wert);
      else if (d.werkzeug) { z.werkzeug = d.werkzeug; zeigeWerkzeuge(); $(".sb-liste").scrollTop = 0; }
      else if (d.bericht) berichtErstellen(d.bericht);
      else return false;
      return true;
    },
    eingabe(f) {
      if (f.id === "wege") { z.wege = f.checked; zeichneKarte(); }
      else if (f.id === "kartenjahr") { anhalten(); z.kartenjahr = f.value === f.max ? null : Number(f.value); $("#kartenjahrwert").textContent = f.value; zeichneKarte(); }
      else if (f.id === "kacheln") { z.kacheln = f.checked; Object.assign(z, { kachelfehler: false, kachelgeladen: false }); k.kartenwunsch(f.checked); z.karte.s = einrasten(z.karte.s); zeichneKarte(); }
      else if (f.id === "quellensuche") { z.quellensuche = f.value; const s = f.selectionStart; zeigeQuellen(); const n = $("#quellensuche"); n.focus(); n.setSelectionRange(s, s); }
      else if (f.id === "glossarsuche") { z.glossarsuche = f.value; $("#glossar").innerHTML = glossarliste(); }
      else if ("rechne" in f.dataset) rechnen();
      else return false;
      return true;
    }
  };
}
