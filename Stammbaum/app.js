import { Stammbaum } from "./daten.js";
import { gedcomEinlesen, gedcomSchreiben, gedcomText } from "./gedcom.js";
import { beispielFuellen } from "./beispiel.js";
import { DARSTELLUNGEN, FARBEN, LINIENARTEN, STILE, VERSCHIEBBAR, linienpfad, zeichnen } from "./darstellung.js";
import { GEWICHTE, STRITTIG, abwaegen, doppelungen, freitextVerstehen, geburtSchaetzen, koeffizient, verwandtschaft, zusammenfuehren } from "./klug.js";
import { ABFRAGEFELDER, SQL_BEISPIELE, VERGLEICHE, abfragen, alsCsv, jahrestage, sqlLesen, statistik } from "./auswertung.js";
import { pdfLaden, PAPIER, alsHtml, alsPdf, artikelInhalt, buchInhalt, exportkopie, teilbaumBytes, textAlsHtml } from "./export.js";
import { ARTEN, artikelSeite, entwurf, kiBiographie, kurzfassung, namenVerknuepfen, textZuHtml, verweise, zeitgeschichte } from "./artikel.js";
import { fragenVorschlagen, fragenZu, kiAntwortLesen, kiAuftrag, vorfahrenAbstand } from "./fragen.js";
import { lesansicht } from "./lesen.js";
import { werkstatt } from "./werkstatt.js";
import { assistent } from "./assistent.js";
import { lesepult } from "./lesepult.js";
import { fassungen } from "./fassungen.js";
import { erzaehlen } from "./erzaehlen.js";
import { istTon, markenVon, uhr } from "./interview.js";
import { abgleich } from "./abgleich.js";
import { abschliessen, aufschliessen, istTresor } from "./tresor.js";
import { uebernehmen } from "./zusammen.js";
import { esc, langname, vollname, lebenszeit, mehrzahl, kuerzen as textKuerzen } from "./text.js";

const $ = (auswahl, wurzel = document) => wurzel.querySelector(auswahl);
const app = $("#app");
const dialog = $("#dialog");
const dateiwahl = $("#dateiwahl");
const DATEITYP = [{ description: "Stammbaum (SQLite)", accept: { "application/vnd.sqlite3": [".sqlite", ".sqlite3", ".db"] } }];

const z = {
  baum: null, name: "", handle: null, stand: 0, offen: false, gespeichertUm: null,
  mitte: null, gewaehlt: null, ansicht: "baum", form: "vorfahren", tiefe: 5, vorschlaege: 8, vorschlagFuer: "alle",
  teil: null, zu: new Set(), artikel: null, schreibt: false, schlagwort: "", ziel: null, treffer: null, verlauf: [], verlaufsort: -1, bearbeiten: false, karte: null, ort: null, kartenjahr: null, ereignisArt: "", offenesEreignis: null, sql: null, abfrage: { alle: true, regeln: [{ feld: "nachname", vergleich: "enthaelt", wert: "" }] }, stil: "haus", linien: "eckig", farben: "ohne", anordnung: {}, zoom: 1, sortierung: "name"
};
let SQL = null;

/* ---------- Kleine Helfer ---------- */

const person = (id) => z.baum.personen.get(id);
const uhrzeit = (d) => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const groesse = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`);

let meldungsUhr;
function melden(text, aktion) {
  const feld = $("#meldung");
  feld.innerHTML = `<span>${esc(text)}</span>`;
  if (aktion) {
    const knopf = document.createElement("button");
    knopf.className = "sb-link";
    knopf.textContent = aktion.text;
    knopf.addEventListener("click", () => { feld.hidden = true; aktion.tun(); });
    feld.append(knopf);
  }
  feld.hidden = false;
  clearTimeout(meldungsUhr);
  meldungsUhr = setTimeout(() => { feld.hidden = true; }, aktion ? 12000 : 6000);
}

/** Zeigt ein Formular. `senden` darf einen Fehler werfen, der dann im Dialog steht. */
function fragen({ titel, inhalt = "", knopf, senden, gefahr = false, breit = false, vorbereiten }) {
  return new Promise((fertig) => {
    dialog.classList.toggle("ist-breit", breit);
    dialog.innerHTML = `<form novalidate><h2 id="dialogTitel">${esc(titel)}</h2>${inhalt}<p class="sb-fehler" role="alert" hidden></p>
      <div class="sb-dialog__fuss"><button type="button" class="sb-knopf" data-abbruch>Abbrechen</button><button class="sb-knopf ${gefahr ? "sb-knopf--gefahr" : "sb-knopf--haupt"}">${esc(knopf)}</button></div></form>`;
    const formular = $("form", dialog);
    let ergebnis = null;
    vorbereiten?.(formular);
    let laeuft = false;
    formular.addEventListener("submit", async (ereignis) => {
      ereignis.preventDefault();
      if (laeuft) return;
      try {
        let antwort = senden ? senden(Object.fromEntries(new FormData(formular))) : true;
        if (antwort instanceof Promise) {
          laeuft = true;
          try { antwort = await antwort; } finally { laeuft = false; }
          if (!formular.isConnected || !dialog.open) return;
        }
        ergebnis = antwort ?? true;
        dialog.close();
      } catch (fehler) {
        const feld = $(".sb-fehler", dialog);
        feld.textContent = fehler.message;
        feld.hidden = false;
      }
    });
    $("[data-abbruch]", dialog).addEventListener("click", () => dialog.close());
    dialog.onclose = () => fertig(ergebnis);
    dialog.showModal();
  });
}

/* ---------- Merker im Browser: letzte Datei und ungespeicherte Änderungen ---------- */

const merker = {
  oeffnen: () => new Promise((ok, nein) => {
    const anfrage = indexedDB.open("datenflix-stammbaum", 1);
    anfrage.onupgradeneeded = () => anfrage.result.createObjectStore("merker");
    anfrage.onsuccess = () => ok(anfrage.result);
    anfrage.onerror = () => nein(anfrage.error);
  }),
  async tun(modus, aufgabe) {
    try {
      const db = await this.oeffnen();
      return await new Promise((ok, nein) => {
        const vorgang = db.transaction("merker", modus);
        const anfrage = aufgabe(vorgang.objectStore("merker"));
        vorgang.oncomplete = () => { db.close(); ok(anfrage.result); };
        vorgang.onerror = vorgang.onabort = () => { db.close(); nein(vorgang.error); };
      });
    } catch {
      return undefined; // z. B. privates Fenster: Dann gibt es nur die Datei selbst.
    }
  },
  lesen(name) { return this.tun("readonly", (s) => s.get(name)); },
  setzen(name, wert) { return this.tun("readwrite", (s) => s.put(wert, name)); },
  weg(name) { return this.tun("readwrite", (s) => s.delete(name)); }
};

let entwurfsUhr;
/** Nach jeder Änderung: Zwischenspeicher neu, Entwurf sichern, Anzeige nachziehen. */
function geaendert({ blatt = false } = {}) {
  z.baum.schrittAbschliessen();
  z.baum.laden();
  z.offen = true;
  zeigeStand();
  clearTimeout(entwurfsUhr);
  entwurfsUhr = setTimeout(() => {
    if (z.baum && z.offen && !z.probe) merker.setzen("entwurf", { name: z.name, handle: z.handle, stand: z.stand, bytes: z.baum.bytes(), zeit: new Date() });
  }, z.baum.medien.size ? 2500 : 700); // mit Anhängen dauert das Sichern länger
  if (blatt) zeigeBlatt();
  zeigeAnsichtBald();
}

/* Beim Klick aus einem Feld heraus feuert „change“ vor dem Klick. Die Ansicht darf erst
   danach neu gezeichnet werden, sonst verschwindet das angeklickte Element. */
let zeigerUnten = false;
let ansichtFaellig = false;
addEventListener("pointerdown", () => { zeigerUnten = true; }, true);
for (const art of ["pointerup", "pointercancel"]) addEventListener(art, () => { zeigerUnten = false; if (ansichtFaellig) setTimeout(zeigeAnsichtBald); }, true);
function zeigeAnsichtBald() {
  ansichtFaellig = zeigerUnten;
  if (!zeigerUnten && z.baum) zeigeAnsicht();
}

/* ---------- Dateien ---------- */

async function sqlBereit() {
  if (SQL) return SQL;
  if (!window.initSqlJs) throw new Error("Die Datenbank-Bibliothek konnte nicht geladen werden. Lade die Seite neu.");
  SQL = await window.initSqlJs({ locateFile: (datei) => new URL(`vendor/${datei}`, import.meta.url).href });
  return SQL;
}

async function darfErsetzen() {
  if (erzaehler.aufnahme()) { melden("Beende zuerst die laufende Aufnahme."); return false; }
  if (z.baum && !z.offen) return true;
  const name = z.baum ? z.name : (await merker.lesen("entwurf"))?.name;
  if (!name) return true;
  return Boolean(await fragen({
    titel: "Änderungen verwerfen?", gefahr: true, knopf: "Verwerfen",
    inhalt: `<p>In „${esc(name)}“ gibt es Änderungen, die noch nicht in der Datei stehen.</p>`
  }));
}

/** Stil, Linien und Farben stehen in der Datei; unbekannte Werte fallen auf den Standard zurück. */
function aussehenLesen(baum) {
  let a = {};
  try { a = JSON.parse(baum.info("aussehen") || "{}") || {}; } catch { /* beschädigter Eintrag */ }
  return { stil: STILE[a.stil] ? a.stil : "haus", linien: LINIENARTEN[a.linien] ? a.linien : "eckig", farben: FARBEN[a.farben] ? a.farben : "ohne" };
}

const anordnungsname = () => `anordnung:${z.form}:${z.teil ?? z.mitte}`;
function anordnungLesen() {
  try {
    const a = JSON.parse(z.baum.info(anordnungsname()) || "{}");
    return Object.fromEntries(Object.entries(a).filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)));
  } catch { return {}; }
}

function baumEinsetzen(baum, { name, handle = null, stand = 0, offen = false, probe = false }) {
  vergleicher.schliessen();
  clearTimeout(entwurfsUhr);
  z.baum?.schliessen();
  bilderLeeren();
  Object.assign(z, { baum, name, handle, stand, offen, probe, gespeichertUm: null, ansicht: "baum", form: DARSTELLUNGEN[baum.info("darstellung")] ? baum.info("darstellung") : "vorfahren", zoom: 1, vorschlaege: 8, vorschlagFuer: "alle", teil: null, zu: new Set(), artikel: null, schreibt: false, schlagwort: "", ziel: null, treffer: null, verlauf: [], verlaufsort: -1, bearbeiten: false, karte: null, ort: null, kartenjahr: null, ereignisArt: "", offenesEreignis: null, sql: null, abfrage: { alle: true, regeln: [{ feld: "nachname", vergleich: "enthaelt", wert: "" }] }, ...aussehenLesen(baum) });
  const gemerkt = Number(baum.info("mittelpunkt"));
  z.mitte = baum.personen.has(gemerkt) ? gemerkt : [...baum.personen.keys()][0] ?? null;
  z.gewaehlt = z.mitte;
  baum.mitschneiden();
  document.body.classList.remove("blatt-offen");
  z.bearbeiten = immerBearbeiten();
  verlaufMerken(z.gewaehlt);
  zeigeWerk();
}

async function dateiLaden(datei, handle = null) {
  try {
    const sql = await sqlBereit();
    const roh = new Uint8Array(await datei.arrayBuffer());
    if (!(await darfErsetzen())) return;
    const bytes = await entsperren(roh);
    if (!bytes) return;
    // Beim Speichern soll die geschützte Datei nicht offen überschrieben werden.
    if (bytes !== roh) { datei = new File([], datei.name.replace(/\.[^.]+$/, ".sqlite"), { lastModified: Date.now() }); handle = null; }
    const istSqlite = new TextDecoder("latin1").decode(bytes.slice(0, 15)) === "SQLite format 3";
    if (!istSqlite && /\.(ged|gedcom)$/i.test(datei.name)) {
      const baum = new Stammbaum(sql);
      let bericht;
      try { bericht = gedcomEinlesen(baum, gedcomText(bytes)); } catch (fehler) { baum.schliessen(); throw fehler; }
      baumEinsetzen(baum, { name: datei.name.replace(/\.[^.]+$/, ".sqlite"), offen: true });
      geaendert();
      const luecken = bericht.ausgelassen.slice(0, 8).map(([tag, n]) => `${tag} (${n})`).join(", ");
      await fragen({
        titel: `${mehrzahl(bericht.personen, "Person", "Personen")} übernommen`, knopf: "Weiter",
        inhalt: `<p>Die GEDCOM-Datei bleibt unverändert. Speichere den Stammbaum jetzt als eigene Datei.</p>
          ${luecken ? `<p class="sb-oder">Nicht übernommen, weil es dafür hier kein Feld gibt: ${esc(luecken)}${bericht.ausgelassen.length > 8 ? " und weitere" : ""}.</p>` : ""}
          ${bericht.ansel ? '<p class="sb-oder">Die Datei nutzt die alte Zeichenkodierung ANSEL. Prüfe Umlaute oder exportiere sie im Ursprungsprogramm als UTF-8.</p>' : ""}`
      });
      return;
    }
    if (!istSqlite) throw new Error("Dieses Format wird nicht unterstützt. Möglich sind Stammbaum-Dateien (.sqlite) und GEDCOM (.ged).");
    const baum = new Stammbaum(sql, bytes);
    await merker.weg("entwurf");
    baumEinsetzen(baum, { name: datei.name, handle, stand: datei.lastModified });
    if (handle) merker.setzen("letzte", { name: datei.name, handle });
    if (baum.umgestellt) { geaendert(); melden("Die Datei stammt aus einer früheren Version und wurde erweitert. Beim nächsten Speichern wird das übernommen."); }
  } catch (fehler) {
    await fragen({ titel: "Datei nicht geöffnet", knopf: "Verstanden", inhalt: `<p>${esc(fehler.message)}</p>` });
  }
}

async function oeffnen() {
  if (!window.showOpenFilePicker) { dateiwahl.click(); return; }
  try {
    const [handle] = await showOpenFilePicker({ types: [{ description: "Stammbaum oder GEDCOM", accept: { "application/vnd.sqlite3": [".sqlite", ".sqlite3", ".db"], "text/plain": [".ged", ".gedcom"] } }] });
    await dateiLaden(await handle.getFile(), handle);
  } catch (fehler) {
    if (fehler.name !== "AbortError") dateiwahl.click();
  }
}

async function letzteOeffnen() {
  const letzte = await merker.lesen("letzte");
  try {
    if ((await letzte.handle.requestPermission({ mode: "readwrite" })) !== "granted") return;
    await dateiLaden(await letzte.handle.getFile(), letzte.handle);
  } catch {
    await merker.weg("letzte");
    await zeigeStart();
    melden(`„${letzte?.name ?? "Die Datei"}“ wurde nicht gefunden. Wähle sie über „Datei öffnen“ neu aus.`);
  }
}

async function entwurfOeffnen() {
  const e = await merker.lesen("entwurf");
  try {
    baumEinsetzen(new Stammbaum(await sqlBereit(), e.bytes), { name: e.name, handle: e.handle, stand: e.stand, offen: true });
  } catch (fehler) {
    melden(fehler.message);
  }
}

function herunterladen(inhalt, name, typ) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([inhalt], { type: typ }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

let speichertGerade = false;
async function speichern(neuerOrt = false) {
  if (!z.baum || speichertGerade) return;
  textMerken();
  document.activeElement?.blur?.(); // laufende Eingabe übernehmen
  speichertGerade = true;
  try {
    const warProbe = z.probe;
    let handle = neuerOrt ? null : z.handle;
    if (!handle && window.showSaveFilePicker) handle = await showSaveFilePicker({ suggestedName: z.name, types: DATEITYP });
    const bytes = z.baum.bytes();
    if (handle) {
      if (handle === z.handle && z.stand) {
        const aktuell = await handle.getFile().catch(() => null);
        if (aktuell && aktuell.lastModified !== z.stand) {
          const trotzdem = await fragen({
            titel: "Datei wurde anderswo geändert", gefahr: true, knopf: "Trotzdem überschreiben",
            inhalt: `<p>„${esc(z.name)}“ wurde seit dem Öffnen von außen verändert, etwa auf einem anderen Gerät. Überschreibst du sie, gehen jene Änderungen verloren. Mit „Speichern unter“ im Menü behältst du beide Fassungen.</p>`
          });
          if (!trotzdem) return;
        }
      }
      if ((await handle.queryPermission?.({ mode: "readwrite" })) !== "granted" && (await handle.requestPermission?.({ mode: "readwrite" })) === "denied") {
        throw new Error("Der Browser darf nicht in die Datei schreiben. Nutze „Speichern unter“ im Menü.");
      }
      const strom = await handle.createWritable();
      await strom.write(bytes);
      await strom.close();
      const datei = await handle.getFile();
      Object.assign(z, { handle, name: datei.name, stand: datei.lastModified });
      merker.setzen("letzte", { name: datei.name, handle });
    } else {
      herunterladen(bytes, z.name, "application/vnd.sqlite3");
      melden(`„${z.name}“ wurde heruntergeladen. Öffne beim nächsten Mal diese Fassung.`);
    }
    clearTimeout(entwurfsUhr);
    if (!z.probe) await merker.weg("entwurf");
    z.probe = false;
    z.offen = false;
    z.gespeichertUm = new Date();
    zeigeStand();
    if (!warProbe) archiv.nachSpeichern(bytes, !handle);
  } catch (fehler) {
    if (fehler.name !== "AbortError") melden(`Nicht gespeichert: ${fehler.message}`);
  } finally {
    speichertGerade = false;
  }
}

function gedcomExport(lebendeSchuetzen) {
  const { text, geschuetzt } = gedcomSchreiben(z.baum, { lebendeSchuetzen });
  herunterladen(text, z.name.replace(/\.[^.]+$/, "") + (lebendeSchuetzen ? "-weitergabe" : "") + ".ged", "text/plain;charset=utf-8");
  melden(lebendeSchuetzen ? `GEDCOM-Datei erstellt. ${mehrzahl(geschuetzt, "möglicherweise lebende Person ist", "möglicherweise lebende Personen sind")} ohne Namen und Daten enthalten.` : "GEDCOM-Datei erstellt.");
}

async function neuerBaum() {
  if (!(await darfErsetzen())) return;
  const werte = await fragen({
    titel: "Neuen Stammbaum beginnen", knopf: "Stammbaum anlegen",
    inhalt: `<p class="sb-leise">Mit wem beginnt die Suche? Meist bist du das selbst oder ein Eltern- oder Großelternteil.</p>${namensfelder()}`,
    senden: personPruefen
  });
  if (!werte) return;
  try {
    const baum = new Stammbaum(await sqlBereit());
    const id = baum.einfuegen("person", werte);
    baum.setInfo("mittelpunkt", id);
    baum.laden();
    const endung = werte.nachname.toLowerCase().replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "");
    baumEinsetzen(baum, { name: `stammbaum${endung ? `-${endung}` : ""}.sqlite` });
    z.bearbeiten = true;
    geaendert({ blatt: true });
  } catch (fehler) {
    melden(fehler.message);
  }
}

async function beispiel(gross = false) {
  try {
    const fuellen = gross ? (await import("./beispiel-gross.js")).grossesBeispiel : beispielFuellen;
    const baum = new Stammbaum(await sqlBereit());
    fuellen(baum);
    baumEinsetzen(baum, { name: gross ? "beispiel-gross.sqlite" : "beispiel.sqlite", probe: true });
    melden("Diese Familie ist erfunden. Probiere alles aus, es kann nichts kaputtgehen.");
  } catch (fehler) {
    melden(fehler.message);
  }
}

async function schliessen() {
  if (!(await darfErsetzen())) return;
  clearTimeout(entwurfsUhr);
  if (!z.probe) await merker.weg("entwurf");
  z.baum.schliessen();
  bilderLeeren();
  Object.assign(z, { baum: null, handle: null, offen: false });
  document.body.classList.remove("blatt-offen");
  zeigeStart();
}

/* ---------- Startseite ---------- */

function leereTafel() {
  const kaesten = [];
  const linien = [];
  const zeichne = (gen, y, hoehe) => {
    const x = gen * 138 + 4;
    kaesten.push(`<rect x="${x}" y="${y - 19}" width="104" height="38" rx="3" fill="var(--tafel)" stroke="${gen ? "var(--tafelrand)" : "var(--messing)"}" stroke-width="${gen ? 1 : 2}" opacity="${1 - gen * 0.17}"/><text x="${x + 52}" y="${y + 6}" text-anchor="middle" font-family="Alegreya, Georgia, serif" font-size="16" fill="var(--messing)" opacity="${1 - gen * 0.2}">${2 ** gen + index[gen]++}</text>`);
    if (gen === 3) return;
    for (const richtung of [-1, 1]) {
      const zielY = y + (richtung * hoehe) / 4;
      linien.push(`<path d="M${x + 104} ${y}h17V${zielY}h17" fill="none" stroke="var(--messing)" opacity="${0.8 - gen * 0.2}"/>`);
      zeichne(gen + 1, zielY, hoehe / 2);
    }
  };
  const index = [0, 0, 0, 0];
  zeichne(0, 200, 400);
  return `<svg viewBox="0 0 530 400" aria-hidden="true">${linien.join("")}${kaesten.join("")}</svg>`;
}

async function zeigeStart() {
  const [entwurf, letzte] = await Promise.all([merker.lesen("entwurf"), merker.lesen("letzte")]);
  document.title = "Ahnenforschung · Datenflix007";
  app.innerHTML = `
    <section class="sb-start">
      <div>
        <h1>Ahnenforschung</h1>
        <p class="sb-start__text">Öffne deine Stammbaum-Datei, arbeite an der Stelle weiter, an der du aufgehört hast, und speichere sie wieder. Ein Konto brauchst du nicht: Dein Stand ist die Datei.</p>
        ${entwurf ? `<div class="sb-weiter"><p>In „${esc(entwurf.name)}“ gibt es Änderungen vom ${esc(new Date(entwurf.zeit).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }))}, die nicht gespeichert wurden.</p><div><button class="sb-knopf" data-tun="entwurf">Wiederherstellen</button><button class="sb-knopf sb-knopf--gefahr" data-tun="entwurf-weg">Verwerfen</button></div></div>` : ""}
        ${letzte?.handle ? `<div class="sb-weiter"><p>Zuletzt bearbeitet: „${esc(letzte.name)}“</p><div><button class="sb-knopf" data-tun="letzte">Weiterarbeiten</button><button class="sb-knopf" data-tun="letzte-weg">Eintrag entfernen</button></div></div>` : ""}
        <div class="sb-start__knoepfe"><button class="sb-knopf sb-knopf--haupt" data-tun="oeffnen">Datei öffnen</button><button class="sb-knopf" data-tun="neu">Neuen Stammbaum beginnen</button></div>
        <p class="sb-start__probe"><span>Erst mit einer erfundenen Familie ausprobieren:</span><button class="sb-link" data-tun="beispiel">klein, 17 Personen</button> <button class="sb-link" data-tun="beispiel-gross">groß, über 1100 Personen</button></p>
      </div>
      <div class="sb-start__bild">${leereTafel()}</div>
    </section>
    <section class="sb-erklaerung">
      <div><h2>Die Datei gehört dir</h2><p>Der Stammbaum ist eine SQLite-Datenbank auf deinem Gerät. Die Seite lädt sie nirgendwohin hoch. Leg Sicherungskopien an, denn eine zweite Fassung gibt es sonst nicht.</p></div>
      <div><h2>Speichern je nach Browser</h2><p>Chrome und Edge am Computer schreiben direkt in deine Datei zurück. In Firefox, Safari und am Handy lädst du beim Speichern eine neue Fassung herunter und öffnest beim nächsten Mal diese.</p></div>
      <div><h2>Auch ohne Internet</h2><p>Nach dem ersten Besuch öffnet sich die Seite auch ohne Verbindung, etwa im Lesesaal eines Archivs. Nur der Kartenhintergrund und die Links zu Datenbanken brauchen Internet.</p></div>
      <div><h2>Umstieg von anderen Programmen</h2><p>GEDCOM-Dateien (.ged) aus anderen Ahnenprogrammen kannst du direkt öffnen. Exportieren geht ebenso, auf Wunsch ohne die Daten lebender Personen.</p></div>
      <p class="sb-fusszeile"><a href="https://datenflix007.github.io/">Zur Webseite von Datenflix007</a><button class="sb-link" data-tun="thema">Hell oder dunkel</button></p>
    </section>`;
}

/* ---------- Arbeitsfläche ---------- */

const zeichen = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const REITER = {
  ueberblick: ["Überblick", "M4 20V10M10 20V4M16 20v-8M21 20H3"],
  baum: ["Stammbaum", "M9 12h3M12 6v12M12 6h3M12 18h3M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6z"],
  personen: ["Personen", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6.500 7-6.500s7 2.500 7 6.500M16 3.500a4 4 0 0 1 0 7M18.500 15c2.200.900 3.500 3 3.500 6"],
  ereignisse: ["Ereignisse", "M4 5h16v16H4zM4 10h16M8 2v5M16 2v5M8 14h3M8 17h7"],
  orte: ["Orte", "M12 21c4-5 7-8.500 7-12a7 7 0 0 0-14 0c0 3.500 3 7 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z"],
  quellen: ["Quellen", "M4 5c3-1.500 6-1 8 1 2-2 5-2.500 8-1v14c-3-1.500-6-1-8 1-2-2-5-2.500-8-1zM12 6v14"],
  artikel: ["Artikel", "M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6"],
  medien: ["Medien", "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.500 9.500h.010"],
  erzaehlen: ["Erzählen", "M4 5h16v11h-9l-4 4v-4H4zM8 9h8M8 12h5"],
  lesepult: ["Lesepult", "M3 4h8v13H3zM5.500 7.500h3M5.500 10.500h3M14 6h7M14 10h7M14 14h4M5 21l3-4M9 21l-1-4"],
  assistent: ["Assistent", "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.700.600 1 1.300 1 2.100h5c0-.800.300-1.500 1-2.100A6 6 0 0 0 12 3z"],
  weiter: ["Forschen", "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L21 21"],
  abfragen: ["Abfragen", "M4 5h16M7 11h10M10 17h4"],
  werkzeuge: ["Werkzeuge", "M5 3h14v18H5zM8 6.500h8v3H8zM8.500 13h.010M12 13h.010M15.500 13h.010M8.500 17h.010M12 17h.010M15.500 17h.010"]
};

function zeigeWerk() {
  document.title = `${z.name} · Ahnenforschung`;
  app.innerHTML = `
    <div class="sb-werk">
      <nav class="sb-reiter" aria-label="Bereiche">${Object.entries(REITER).map(([schluessel, [text, bild]]) => `<button data-reiter="${schluessel}">${zeichen(bild)}<span>${text}</span></button>`).join("")}<a class="sb-heim" href="https://datenflix007.github.io/" title="Zur Webseite von Datenflix007">Datenflix007</a></nav>
      <div class="sb-leiste">
        <div class="sb-datei"><strong id="dateiname"></strong><span id="dateistand"></span></div>
        <div class="sb-schritte"><button data-tun="rueckgaengig" id="rueck" aria-label="Rückgängig">${zeichen("M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3")}</button><button data-tun="wiederholen" id="vor" aria-label="Wiederholen">${zeichen("M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3")}</button></div>
        <div class="sb-suche"><input type="search" id="suche" role="combobox" aria-expanded="false" aria-controls="treffer" placeholder="Suchen, fragen oder Befehl (Strg+K)" aria-label="Personen, Artikel und Befehle suchen" autocomplete="off"><div class="sb-treffer" id="treffer" role="listbox" hidden></div></div>
        <button class="sb-symbol sb-thema" data-tun="thema" aria-label="Zwischen heller und dunkler Ansicht wechseln" title="Hell oder dunkel">${zeichen("M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300L19 19M5 19l1.700-1.700M17.300 6.700L19 5")}${zeichen("M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z")}<span></span></button>
        <button class="sb-knopf sb-knopf--haupt" id="speichern" data-tun="speichern">Speichern</button>
        <details class="sb-menue"><summary class="sb-knopf">Menü</summary><div>
          <button data-tun="speichern-unter">Speichern unter</button>
          <button data-tun="stammdaten">Angaben zum Stammbaum<small>Titel, Bearbeitung, Beschreibung, Rechte</small></button>
          <button data-tun="familienbuch">Familienbuch erstellen<small>Alle Biographien und Artikel mit Ahnenliste</small></button>
          <button data-tun="export">Als PDF oder HTML exportieren<small>Die aktuelle Darstellung oder den Teilbaum</small></button>
          <button data-tun="ged-alle">Als GEDCOM exportieren<small>Alle Personen, ohne Bilder und Dokumente</small></button>
          <button data-tun="ged-schutz">GEDCOM zum Weitergeben<small>Möglicherweise Lebende ohne Namen und Daten</small></button>
          <button data-tun="thema">Hell oder dunkel umschalten</button>
          <button data-tun="thema-system">Hell oder dunkel wie im System</button>
          <button data-tun="immer-bearbeiten">Personen immer zum Bearbeiten öffnen<small id="immerStand"></small></button>
          <button data-tun="fassungen">Frühere Fassungen<small>Kopien beim Speichern, nur in diesem Browser</small></button>
          <button data-tun="oeffnen">Andere Datei öffnen</button>
          <button data-tun="schliessen">Stammbaum schließen</button>
        </div></details>
      </div>
      <section class="sb-ansicht" id="ansicht" aria-label="Arbeitsbereich"></section>
      <aside class="sb-blatt" id="blatt" aria-label="Personenblatt"></aside>
    </div>`;
  zeigeStand();
  zeigeAnsicht({ zentrieren: true });
  zeigeBlatt();
}

function zeigeStand() {
  if (!$("#dateistand")) return;
  $("#dateiname").textContent = z.name;
  const stand = $("#dateistand");
  stand.textContent = z.offen ? "Nicht gespeicherte Änderungen" : z.gespeichertUm ? `Gespeichert um ${uhrzeit(z.gespeichertUm)}` : mehrzahl(z.baum.personen.size, "Person", "Personen");
  stand.classList.toggle("ist-offen", z.offen);
  $("#speichern").classList.toggle("ist-ruhig", !z.offen);
  for (const [id, liste, wort] of [["#rueck", z.baum.schritte, "Rückgängig"], ["#vor", z.baum.spaeter, "Wiederholen"]]) {
    const letzter = liste[liste.length - 1];
    $(id).disabled = !letzter;
    $(id).title = letzter ? `${wort}: ${letzter.text}` : wort;
  }
}

function zeigeAnsicht({ zentrieren = false } = {}) {
  $(".sb-werk")?.setAttribute("data-ansicht", z.ansicht);
  document.querySelectorAll("[data-reiter]").forEach((k) => k.setAttribute("aria-pressed", String(k.dataset.reiter === z.ansicht)));
  if (z.ansicht === "baum") zeigeBaum(zentrieren);
  else if (z.ansicht === "medien") zeigeMedien();
  else if (z.ansicht === "artikel") zeigeArtikel();
  else if (z.ansicht === "personen") zeigePersonen();
  else if (z.ansicht === "assistent") helfer.zeigen();
  else if (z.ansicht === "lesepult") pult.zeigen();
  else if (z.ansicht === "erzaehlen") erzaehler.zeigen();
  else if (z.ansicht === "vergleich") vergleicher.zeigen();
  else if (werk.ansichten[z.ansicht]) werk.ansichten[z.ansicht]();
  else if (z.ansicht === "ueberblick") zeigeUeberblick();
  else if (z.ansicht === "ereignisse") zeigeEreignisse();
  else if (z.ansicht === "abfragen") zeigeAbfragen();
  else zeigeWeiter();
}

/* ---------- Baum ---------- */

function zeigeBaum(zentrieren) {
  const flaeche = $("#ansicht");
  if (!z.mitte) {
    flaeche.innerHTML = '<div class="sb-liste"><h2>Der Stammbaum ist leer</h2><p>Lege die erste Person an, von der aus du suchen willst.</p><div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-tun="erste">Person anlegen</button></div></div>';
    return;
  }
  const alt = $(".sb-rolle", flaeche);
  const position = alt && !zentrieren ? [alt.scrollLeft, alt.scrollTop] : null;
  if (z.teil && !person(z.teil)) z.teil = null;
  z.anordnung = VERSCHIEBBAR.has(z.form) ? anordnungLesen() : {};
  const plan = zeichnen(z.baum, z, { portraet });
  const geordnet = Object.keys(z.anordnung).length > 0;
  const wahl = (name, text, moeglich) => `<label class="sb-feld">${text}<select data-aussehen="${name}">${Object.entries(moeglich).map(([w, t]) => `<option value="${w}"${w === z[name] ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  const aussehenOffen = $(".sb-aussehen", flaeche)?.open;
  flaeche.innerHTML = `<div class="sb-formen" role="group" aria-label="Darstellung">${Object.entries(DARSTELLUNGEN).map(([f, text]) => `<button data-form-wahl="${f}" aria-pressed="${f === z.form}">${text}</button>`).join("")}</div>
    ${z.teil ? `<div class="sb-teilleiste"><span>Teilbaum von <strong>${esc(langname(person(z.teil)))}</strong></span><button class="sb-link" data-tun="teil-ende">Ganzen Stammbaum zeigen</button></div>` : ""}
    ${z.form === "verbindung" ? verbindungsleiste() : ""}
    ${z.treffer ? `<div class="sb-teilleiste"><span>${mehrzahl(z.treffer.size, "Treffer ist", "Treffer sind")} hervorgehoben</span><button class="sb-link" data-tun="treffer-weg">Hervorhebung aufheben</button></div>` : ""}
    ${plan.legende ? `<div class="sb-teilleiste sb-legende">${plan.legende.map(([k, t]) => `<span><svg width="26" height="8" aria-hidden="true"><path class="${k}" d="M0 4H26"/></svg>${t}</span>`).join("")}</div>` : ""}
    ${plan.hinweis ? `<div class="sb-teilleiste">${esc(plan.hinweis)}</div>` : ""}
    <div class="sb-rolle" data-stil="${z.stil}" tabindex="-1"><div class="sb-huelle${plan.mittig ? " ist-mittig" : ""}"><div class="sb-baum${VERSCHIEBBAR.has(z.form) ? " ist-beweglich" : ""}">${plan.html}</div></div></div>
    <div class="sb-werkzeug"><button class="sb-knopf" data-tun="kleiner" aria-label="Verkleinern">−</button><button class="sb-knopf" data-tun="groesser" aria-label="Vergrößern">+</button><button class="sb-knopf" data-tun="einpassen">Einpassen</button>
    <select id="tiefe" aria-label="Angezeigte Generationen">${[3, 4, 5, 7, 10, 99].map((n) => `<option value="${n}"${n === z.tiefe ? " selected" : ""}>${n === 99 ? "Alle Generationen" : `${n} Generationen`}</option>`).join("")}</select>
    <details class="sb-aussehen"${aussehenOffen ? " open" : ""}><summary class="sb-knopf">Aussehen</summary><div>${wahl("stil", "Stil", STILE)}${VERSCHIEBBAR.has(z.form) && z.form !== "netz" ? wahl("linien", "Linien", LINIENARTEN) : ""}${["liste", "orte"].includes(z.form) ? "" : wahl("farben", "Farben zeigen", FARBEN)}${VERSCHIEBBAR.has(z.form) ? '<p class="sb-leise">Knoten lassen sich ziehen. Mit gedrückter Umschalttaste kommt der ganze Zweig mit. Auf dem Handy: kurz halten, dann ziehen.</p>' : ""}${geordnet ? '<button class="sb-link" data-tun="anordnung-weg">Anordnung zurücksetzen</button>' : ""}</div></details>
    <button class="sb-knopf" data-tun="export">Exportieren</button></div>`;
  const rolle = $(".sb-rolle", flaeche);
  const element = $(".sb-baum", flaeche);
  element.style.width = `${plan.breite}px`;
  plan.hoehe ||= element.scrollHeight + 90; // die Ahnenliste misst sich selbst
  z.plan = plan;
  const leiste = $(".sb-formen", flaeche);
  const aktiv = $('[aria-pressed="true"]', leiste);
  if (aktiv.offsetLeft + aktiv.offsetWidth > leiste.clientWidth) leiste.scrollLeft = aktiv.offsetLeft - 60;
  masse();
  if (position) [rolle.scrollLeft, rolle.scrollTop] = position;
  else {
    rolle.scrollTop = plan.mitteY * z.zoom - rolle.clientHeight / 2;
    if (z.form !== "vorfahren" && z.form !== "nachfahren") rolle.scrollLeft = plan.mitteX * z.zoom - rolle.clientWidth / 2;
  }
}

function verbindungsleiste() {
  const start = z.teil ?? z.mitte;
  const ziel = z.ziel && person(z.ziel);
  const v = ziel && z.ziel !== start ? verwandtschaft(z.baum, start, z.ziel) : null;
  const k = ziel && z.ziel !== start ? koeffizient(z.baum, start, z.ziel) : 0;
  return `<div class="sb-teilleiste"><label class="sb-inline">Verbindung von ${esc(vollname(person(start)))} zu <input id="ziel" list="alleNamen" autocomplete="off" placeholder="Namen eintippen und auswählen" value="${ziel && z.ziel !== start ? esc(listenname(ziel)) : ""}"></label>
    <span>${!ziel || z.ziel === start ? "Wähle eine zweite Person." : v ? `<strong>${esc(v.wort)}</strong>${k ? `, rechnerisch ${(k * 100).toLocaleString("de-DE", { maximumFractionDigits: 2 })} % gemeinsames Erbgut` : ""}` : "Keine Verwandtschaft mit eigenem Namen, der Weg ist unten zu sehen, falls es einen gibt."}</span></div>`;
}

/** Überträgt Zoom und Größe auf die Zeichenfläche. */
function masse() {
  const { breite, hoehe } = z.plan;
  $(".sb-huelle").style.cssText = `width:${breite * z.zoom}px;height:${hoehe * z.zoom}px`;
  $(".sb-baum").style.cssText = `width:${breite}px;height:${hoehe}px;transform:scale(${z.zoom})`;
}

/** Zoomt um einen Punkt der Fläche; ohne Faktor wird alles eingepasst. */
function zoomen(faktor, px, py) {
  const rolle = $(".sb-rolle");
  if (!rolle || !z.plan) return;
  const alt = z.zoom;
  px ??= rolle.clientWidth / 2;
  py ??= rolle.clientHeight / 2;
  const [x, y] = [(rolle.scrollLeft + px) / alt, (rolle.scrollTop + py) / alt];
  z.zoom = faktor ? Math.min(2, Math.max(0.15, alt * faktor)) : Math.min(1, Math.max(0.15, Math.min(rolle.clientWidth / z.plan.breite, rolle.clientHeight / z.plan.hoehe)));
  masse();
  rolle.scrollLeft = x * z.zoom - px;
  rolle.scrollTop = y * z.zoom - py;
}

/** Beim Wechsel der Darstellung: alles zeigen, solange es lesbar bleibt, sonst rund um die gewählte Person. */
function lesbarEinpassen() {
  zoomen(0);
  const rolle = $(".sb-rolle");
  if (!rolle || !z.plan || z.zoom >= 0.5) return;
  z.zoom = 0.6;
  masse();
  const k = z.plan.knoten?.find((n) => n.id === z.gewaehlt) || z.plan.knoten?.find((n) => n.id === (z.teil ?? z.mitte));
  if (!k) return;
  const karte = rolle.querySelector(".ist-gewaehlt") || rolle.querySelector(`[data-person="${k.id}"]`);
  if (!karte) return;
  const [a, b] = [karte.getBoundingClientRect(), rolle.getBoundingClientRect()];
  rolle.scrollLeft += a.left + a.width / 2 - b.left - rolle.clientWidth / 2;
  rolle.scrollTop += a.top + a.height / 2 - b.top - rolle.clientHeight / 2;
}

/* ---------- Export ---------- */

async function exportieren() {
  if (!z.mitte) return;
  if (z.ansicht !== "baum") { z.ansicht = "baum"; zeigeAnsicht({ zentrieren: true }); }
  const ids = z.plan.ids;
  const lebend = [...ids].filter((id) => z.baum.moeglicherweiseLebend(id)).length;
  const name = langname(person(z.teil ?? z.mitte));
  const option = ([w, t], gewaehlt) => `<option value="${w}"${w === gewaehlt ? " selected" : ""}>${t}</option>`;
  const wahl = await fragen({
    titel: "Exportieren", knopf: "Exportieren",
    inhalt: `<p>Exportiert wird, was du gerade siehst: <strong>${DARSTELLUNGEN[z.form]}</strong>${z.teil ? `, Teilbaum von ${esc(name)}` : ""}, ${mehrzahl(ids.size, "Person", "Personen")}.</p>
      <label class="sb-feld">Format<select name="format"><option value="pdf">PDF zum Drucken und Verschicken</option><option value="html">HTML-Seite zum Anklicken und Zoomen</option><option value="sqlite">Stammbaum-Datei nur mit diesen Personen</option></select></label>
      <div data-nur="pdf html"><label class="sb-feld">Titel<input name="titel" value="${esc(`Stammbaum ${name}`)}" autocomplete="off"></label></div>
      <div data-nur="pdf">${z.form === "liste" ? '<p class="sb-leise" style="margin-top:10px">Die Ahnenliste wird auf A4-Seiten umbrochen.</p>' : `<label class="sb-feld">Papier<select name="papier">${Object.entries(PAPIER).map((o) => option(o, "plakat")).join("")}</select></label>`}</div>
      <div data-nur="pdf html"><label class="sb-feld">Stil<select name="stil">${Object.entries(STILE).filter(([w]) => w !== "haus").map((o) => option(o, ["nacht", "haus"].includes(z.stil) ? "papier" : z.stil)).join("")}</select></label></div>
      <div data-nur="html"><label class="sb-haken"><input type="checkbox" name="notizen">Biographien, Notizen und Quellen mitnehmen</label></div>
      <div>${lebend ? `<label class="sb-haken"><input type="checkbox" name="schutz">${mehrzahl(lebend, "möglicherweise lebende Person", "möglicherweise lebende Personen")} ohne Namen und Daten zeigen</label><p class="sb-leise" style="font-size:.86rem">Empfohlen, wenn du die Datei weitergibst oder veröffentlichst.</p>` : ""}</div>`,
    vorbereiten: (formular) => {
      const zeigen = () => formular.querySelectorAll("[data-nur]").forEach((b) => { b.hidden = !b.dataset.nur.split(" ").includes(formular.format.value); });
      formular.format.addEventListener("change", zeigen);
      zeigen();
    },
    senden: (w) => w
  });
  if (!wahl) return;
  melden("Der Export wird erstellt …");
  await new Promise((ok) => setTimeout(ok, 30));
  let kopie;
  try {
    const sql = await sqlBereit();
    kopie = exportkopie(sql, z.baum, { lebendeSchuetzen: Boolean(wahl.schutz) });
    const stamm = z.name.replace(/\.[^.]+$/, "") + (z.teil ? "-teilbaum" : "");
    // Der Titel nennt sonst eine Person, die im Bild anonym bleibt.
    const kern = z.teil ?? z.mitte;
    const titel = wahl.schutz && z.baum.moeglicherweiseLebend(kern) && wahl.titel.includes(name) ? "Stammbaum" : wahl.titel.trim();
    if (wahl.format === "pdf") {
      const { bytes, seiten } = await alsPdf(kopie, z, { stil: wahl.stil, papier: wahl.papier || "a4", titel, meta: kopie.stammdaten() });
      herunterladen(bytes, `${stamm}-${z.form}.pdf`, "application/pdf");
      melden(`PDF erstellt, ${mehrzahl(seiten, "Seite", "Seiten")}.`);
    } else if (wahl.format === "html") {
      herunterladen(await alsHtml(kopie, z, { stil: wahl.stil, titel, notizen: Boolean(wahl.notizen) }), `${stamm}-${z.form}.html`, "text/html;charset=utf-8");
      melden("HTML-Seite erstellt. Sie läuft in jedem Browser, auch ohne Internet.");
    } else {
      herunterladen(teilbaumBytes(kopie, ids, kern), `${stamm}-auszug.sqlite`, "application/vnd.sqlite3");
      melden(`Stammbaum-Datei mit ${mehrzahl(ids.size, "Person", "Personen")} erstellt. Dein Stammbaum bleibt unverändert.`);
    }
  } catch (fehler) {
    console.error(fehler);
    melden(`Export nicht möglich: ${fehler.message}`);
  } finally {
    kopie?.schliessen();
  }
}

/* ---------- Überblick ---------- */

const zahl = (n, stellen = 0) => n.toLocaleString("de-DE", { maximumFractionDigits: stellen });

/** Waagerechte Balken mit direkter Beschriftung; eine Reihe, eine Farbe. */
function balken(zeilen, { max = Math.max(1, ...zeilen.map((r) => r.wert)), leer = "Noch keine Daten." } = {}) {
  if (!zeilen.length) return `<p class="sb-leise">${leer}</p>`;
  return `<div class="sb-balkenliste">${zeilen.map((r) => `<div title="${esc(r.titel || `${r.name}: ${r.text}`)}"><span>${r.klick ? `<button class="sb-link" ${r.klick}>${esc(r.name)}</button>` : esc(r.name)}</span><i><b style="width:${Math.max(r.wert ? 0.8 : 0, (r.wert / max) * 100)}%"></b></i><em>${esc(r.text)}</em></div>`).join("")}</div>`;
}

function zeigeUeberblick() {
  const flaeche = $("#ansicht");
  const s = statistik(z.baum, z.mitte);
  const nr = (id) => `<button class="sb-link" data-person="${id}">${esc(vollname(person(id)))}</button>`;
  const gen = ["Ausgangsperson", "Eltern", "Großeltern", "Urgroßeltern", "Ururgroßeltern"];
  const monate = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  const maxMonat = Math.max(1, ...s.monate);
  const tage = jahrestage(z.baum);
  const suche = (feld, wert) => `data-schnellabfrage="${feld}" data-wert="${esc(wert)}"`;
  const saetze = [];
  if (s.frueheste) saetze.push(`Am weitesten zurück reicht die Linie bis zu ${nr(s.frueheste[0])}, geboren ${esc(person(s.frueheste[0]).geburt_datum || person(s.frueheste[0]).taufe_datum || `um ${s.frueheste[1]}`)}.`);
  if (s.aelteste) saetze.push(`Das höchste belegte Alter erreichte ${nr(s.aelteste.id)} mit etwa ${s.aelteste.alter} Jahren.`);
  if (s.heiratsalter.anzahl) saetze.push(`Geheiratet wurde im Schnitt ${[s.heiratsalter.w && `mit ${zahl(s.heiratsalter.w, 1)} Jahren (Frauen)`, s.heiratsalter.m && `mit ${zahl(s.heiratsalter.m, 1)} Jahren (Männer)`].filter(Boolean).join(" und ")}.`);
  if (s.kinder.paare) saetze.push(`Auf eine Ehe kommen im Schnitt ${zahl(s.kinder.mittel, 1)} bekannte Kinder.`);
  if (s.schwund.plaetze > s.schwund.verschieden) saetze.push(`Ahnenschwund: ${s.schwund.plaetze} Plätze der Ahnentafel verteilen sich auf ${s.schwund.verschieden} verschiedene Personen.`);
  const schritte = [...z.baum.schritte].slice(-12).reverse();
  const stamm = z.baum.stammdaten();
  const oben = $(".sb-liste", flaeche)?.scrollTop || 0;
  flaeche.innerHTML = `<div class="sb-liste sb-ueberblick"><h2 class="sb-titel">${esc(stamm.titel || z.name.replace(/\.[^.]+$/, ""))}</h2>
    <p>${[mehrzahl(z.baum.personen.size, "Person", "Personen"), mehrzahl(z.baum.ereignisse.size, "Ereignis", "Ereignisse"), mehrzahl(z.baum.quellen.size, "Quelle", "Quellen"), mehrzahl(z.baum.medien.size, "Anhang", "Anhänge"), mehrzahl(z.baum.artikel.size, "Text", "Texte")].join(", ")}</p>
    <div class="sb-ueberblick-raster"><aside class="sb-ueberblick-seite">${werk.ortsuebersicht()}</aside>
    <div class="sb-felder">
      ${helfer.schritte()}
      <section class="ist-breit"><h3>Wie weit ist die Ahnentafel?</h3><p class="sb-leise">Bekannte Vorfahren von ${z.mitte ? esc(vollname(person(z.mitte))) : "niemandem"} je Generation, gemessen an allen möglichen Plätzen.</p>
        ${balken(s.generationen.slice(1, 10).map((g) => ({ name: gen[g.g] || `${g.g + 1}. Generation`, wert: g.bekannt / g.moeglich, text: `${zahl(g.bekannt)} von ${zahl(g.moeglich)}` })), { max: 1, leer: "Noch keine Vorfahren eingetragen." })}</section>
      <section class="ist-breit"><h3>Wie gut ist sie belegt?</h3><p class="sb-leise">Anteil der bekannten Vorfahren.</p>
        ${balken(s.guete.filter(([, g]) => g.von).map(([name, g]) => ({ name, wert: g.hat / g.von, text: `${g.hat} von ${g.von}` })), { max: 1, leer: "Noch keine Vorfahren eingetragen." })}</section>
      ${saetze.length ? `<section><h3>Auffälliges</h3><ul>${saetze.map((t) => `<li>${t}</li>`).join("")}</ul></section>` : ""}
      ${lesezeichen().length ? `<section><h3>Lesezeichen</h3><ul>${lesezeichen().map((id) => `<li>${nr(id)} <span class="sb-leise">${esc(lebenszeit(person(id)))}</span></li>`).join("")}</ul></section>` : ""}
      <section><h3>Jahrestage in den nächsten zwei Wochen</h3>${tage.length ? `<ul>${tage.map((t) => `<li><strong>${t.in === 0 ? "Heute" : t.tag}</strong> ${nr(t.person)}, ${t.text}${t.jahre ? ` vor ${t.jahre} Jahren` : ""}</li>`).join("")}</ul>` : '<p class="sb-leise">Keine mit genauem Datum.</p>'}</section>
      <section><h3>Lebensdauer nach Geburtszeit</h3>${balken(s.lebensdauer.map((l) => ({ name: `${l.von}–${l.von + 24}`, wert: l.mittel, text: `${zahl(l.mittel, 0)} Jahre`, titel: `Geboren ${l.von} bis ${l.von + 24}: im Mittel ${zahl(l.mittel, 1)} Jahre, ${mehrzahl(l.anzahl, "Person", "Personen")}` })), { max: 100, leer: "Dafür braucht es Personen mit Geburts- und Todesjahr." })}</section>
      <section><h3>Geburten im Jahreslauf</h3>${s.monate.some(Boolean) ? `<div class="sb-saeulen" role="img" aria-label="${s.monate.map((n, i) => `${monate[i]} ${n}`).join(", ")}">${s.monate.map((n, i) => `<div title="${monate[i]}: ${mehrzahl(n, "Geburt", "Geburten")}"><em>${n || ""}</em><b style="height:${(n / maxMonat) * 92}px"></b><span>${monate[i]}</span></div>`).join("")}</div>` : '<p class="sb-leise">Dafür braucht es tagesgenaue Geburtsdaten.</p>'}</section>
      <section><h3>Häufigste Geburtsnamen</h3>${balken(s.nachnamen.map(([name, n]) => ({ name, wert: n, text: String(n), klick: suche("nachname", name) })))}</section>
      <section><h3>Häufigste Orte</h3>${balken(s.orte.map(([name, n]) => ({ name, wert: n, text: String(n), klick: suche("ort", name) })))}</section>
      <section><h3>Berufe</h3>${balken(s.berufe.map(([name, n]) => ({ name, wert: n, text: String(n), klick: suche("beruf", name) })), { leer: "Noch keine Berufe eingetragen." })}</section>
      <section><h3>Verlauf dieser Sitzung</h3>${schritte.length ? `<ol class="sb-verlauf">${schritte.map((t) => `<li><time>${uhrzeit(new Date(t.zeit))}</time> ${esc(t.text)}</li>`).join("")}</ol><p class="sb-leise">Strg+Z nimmt den obersten Schritt zurück.</p>` : '<p class="sb-leise">Noch keine Änderungen.</p>'}</section>
    </div></div></div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
  werk.uebersichtZeichnen();
}

/* ---------- Ereignisse ---------- */

const EREIGNISARTEN = ["Taufe", "Heirat", "Konfirmation", "Umzug", "Wohnort", "Ausbildung", "Beruf", "Militärdienst", "Auswanderung", "Einwanderung", "Hauskauf", "Volkszählung", "Ehrung", "Testament", "Begräbnis", "Verbindung", "Sonstiges"];
const ROLLEN = ["Hauptperson", "Pate", "Patin", "Trauzeuge", "Trauzeugin", "Zeuge", "Zeugin", "Vormund", "Geistlicher", "Anzeigende Person", "Arbeitgeber", "Nachbar", "Mitreisend", "Beteiligt"];

function ereignisblock(e) {
  const quellen = [...z.baum.quellen.values()].filter((q) => e.beteiligte.some((b) => b.id === q.person_id) || q.id === e.quelle_id);
  return `<details class="sb-ereignis" data-ereignis="${e.id}"${z.offenesEreignis === e.id ? " open" : ""}><summary><span class="sb-ereigniszeit">${esc(e.datum || "ohne Datum")}</span><span><b>${esc(e.art)}</b> ${e.beteiligte.map((b) => `${esc(vollname(person(b.id)))}${b.rolle === "Hauptperson" ? "" : ` <span class="sb-leise">(${esc(b.rolle)})</span>`}`).join(", ")}${e.ort ? ` <span class="sb-leise">in ${esc(e.ort)}</span>` : ""}</span></summary>
    <div class="sb-paar">${eingabe("ereignis", e.id, "art", "Art", e.art, 'list="ereignisarten"')}${eingabe("ereignis", e.id, "datum", "Datum", e.datum)}</div>
    <div class="sb-paar">${eingabe("ereignis", e.id, "ort", "Ort", e.ort)}<label class="sb-feld">Quelle<select data-tabelle="ereignis" data-id="${e.id}" data-feld="quelle_id"><option value="">Keine</option>${quellen.map((q) => `<option value="${q.id}"${q.id === e.quelle_id ? " selected" : ""}>${esc(textKuerzen([q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "), 60))}</option>`).join("")}</select></label></div>
    <label class="sb-feld" style="margin-top:10px">Beschreibung<textarea data-tabelle="ereignis" data-id="${e.id}" data-feld="beschreibung">${esc(e.beschreibung)}</textarea></label>
    <p class="sb-leise" style="margin-top:12px">Beteiligte</p>
    ${e.beteiligte.map((b) => `<div class="sb-zeile"><span><button class="sb-link" data-person="${b.id}">${esc(vollname(person(b.id)))}</button> <span class="sb-leise">${esc(b.rolle)}</span></span><button class="sb-loesen" data-beteiligt-weg="${e.id}-${b.id}" data-rolle="${esc(b.rolle)}">Entfernen</button></div>`).join("")}
    <form class="sb-beteiligen" data-form="beteiligen" data-id="${e.id}"><input name="wer" list="alleNamen" autocomplete="off" aria-label="Person" placeholder="Person aus dem Stammbaum"><input name="rolle" list="rollen" autocomplete="off" aria-label="Rolle" placeholder="Rolle, z. B. Pate"><button class="sb-knopf">Hinzufügen</button></form>
    <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--gefahr" data-weg="ereignis" data-id="${e.id}">Ereignis löschen</button></div></details>`;
}
const ereignislisten = () => `<datalist id="ereignisarten">${[...new Set([...EREIGNISARTEN, ...[...z.baum.ereignisse.values()].map((e) => e.art)])].map((a) => `<option value="${esc(a)}">`).join("")}</datalist><datalist id="rollen">${[...new Set([...ROLLEN, ...[...z.baum.ereignisse.values()].flatMap((e) => e.beteiligte.map((b) => b.rolle))])].map((a) => `<option value="${esc(a)}">`).join("")}</datalist>`;

function zeigeEreignisse() {
  const flaeche = $("#ansicht");
  const oben = $(".sb-liste", flaeche)?.scrollTop || 0;
  const alle = [...z.baum.ereignisse.values()];
  const arten = [...new Set(alle.map((e) => e.art))].sort((a, b) => a.localeCompare(b, "de"));
  if (z.ereignisArt && !arten.includes(z.ereignisArt)) z.ereignisArt = "";
  const jahr4 = (e) => Number(e.datum.match(/\d{4}/)?.[0]) || 9999;
  const gezeigt = alle.filter((e) => !z.ereignisArt || e.art === z.ereignisArt).sort((a, b) => jahr4(a) - jahr4(b));
  flaeche.innerHTML = `<div class="sb-liste"><h2>Ereignisse</h2><p>Alles, was über Geburt, Heirat und Tod hinausgeht: Umzüge, Ausbildung, Militärdienst. Trägst du Paten, Zeugen oder Vormünder ein, erscheinen sie in der Darstellung „Netzwerk“.</p>
    <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-tun="ereignis-neu">${z.gewaehlt ? `Ereignis zu ${esc(textKuerzen(vollname(person(z.gewaehlt)), 28))}` : "Ereignis anlegen"}</button></div>
    ${arten.length > 1 ? `<div class="sb-knoepfe" role="group" aria-label="Art">${arten.map((a) => `<button class="sb-wort" data-ereignisart="${esc(a)}" aria-pressed="${a === z.ereignisArt}">${esc(a)}</button>`).join("")}</div>` : ""}
    <div class="sb-ereignisse">${gezeigt.slice(0, 500).map(ereignisblock).join("")}</div>${gezeigt.length > 500 ? `<p>und ${gezeigt.length - 500} weitere</p>` : ""}${ereignislisten()}</div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
}

async function ereignisNeu() {
  if (!z.gewaehlt) { melden("Wähle zuerst eine Person."); return; }
  const w = await fragen({
    titel: `Ereignis zu ${vollname(person(z.gewaehlt))}`, knopf: "Anlegen",
    inhalt: `<label class="sb-feld">Art<input name="art" list="arten2" autocomplete="off" autofocus placeholder="z. B. Umzug"></label><datalist id="arten2">${EREIGNISARTEN.map((a) => `<option value="${a}">`).join("")}</datalist>
      <div class="sb-paar" style="margin-top:12px"><label class="sb-feld">Datum<input name="datum" autocomplete="off"></label><label class="sb-feld">Ort<input name="ort" list="orte" autocomplete="off"></label></div>
      <label class="sb-feld">Beschreibung<textarea name="beschreibung"></textarea></label>
      <div class="sb-oder"><label class="sb-feld">Weitere Person, etwa Pate oder Zeugin<input name="wer" list="alleNamen" autocomplete="off"></label><label class="sb-feld">Rolle dieser Person<input name="rolle" list="rollen2" autocomplete="off"></label><datalist id="rollen2">${ROLLEN.map((a) => `<option value="${a}">`).join("")}</datalist></div>`,
    senden: (x) => {
      if (!x.art.trim()) throw new Error("Um was für ein Ereignis geht es? Trage eine Art ein.");
      const nr = x.wer.trim() ? nummerAusListe(x.wer) : null;
      if (x.wer.trim() && !nr) throw new Error("Wähle die weitere Person aus der Vorschlagsliste oder leere das Feld.");
      return { ...x, nr };
    }
  });
  if (!w) return;
  const id = z.baum.transaktion(() => {
    const e = z.baum.einfuegen("ereignis", { art: w.art.trim(), datum: w.datum.trim(), ort: w.ort.trim(), beschreibung: w.beschreibung.trim() });
    z.baum.beteiligen(e, z.gewaehlt);
    if (w.nr) z.baum.beteiligen(e, w.nr, w.rolle.trim() || "Beteiligt");
    return e;
  });
  z.offenesEreignis = id;
  geaendert({ blatt: true });
}

/* ---------- Aussagen abwägen ---------- */

function aussagenblock(p) {
  const felder = abwaegen(z.baum, p.id);
  const quellen = z.baum.q("SELECT * FROM quelle WHERE person_id = ? ORDER BY id", [p.id]);
  return `${felder.map((f) => `<div class="sb-streit"><h4>${esc(f.name)}</h4>
    ${f.werte.map((w, i) => `<div class="sb-behauptung${i === 0 && f.klar ? " ist-vorn" : ""}"><div class="sb-zeile"><b>${esc(w.wert || "ohne Angabe")}</b><span class="sb-leise">${mehrzahl(w.punkte, "Punkt", "Punkte")}</span></div>
      ${w.aussagen.map((a) => `<details><summary>${esc(a.quelle_id && z.baum.quellen.has(a.quelle_id) ? z.baum.quellen.get(a.quelle_id).titel || "Quelle ohne Titel" : "Ohne Quelle")}${a.begruendung ? `: ${esc(textKuerzen(a.begruendung, 60))}` : ""}</summary>
        ${eingabe("aussage", a.id, "wert", "Angabe", a.wert)}
        <label class="sb-feld">Quelle<select data-tabelle="aussage" data-id="${a.id}" data-feld="quelle_id"><option value="">Keine</option>${quellen.map((q) => `<option value="${q.id}"${q.id === a.quelle_id ? " selected" : ""}>${esc(textKuerzen(q.titel || "Quelle ohne Titel", 60))}</option>`).join("")}</select></label>
        ${auswahl("aussage", a.id, "gewicht", "Beweiskraft", a.gewicht, GEWICHTE)}
        ${eingabe("aussage", a.id, "begruendung", "Warum?", a.begruendung)}
        <button class="sb-loesen" data-weg="aussage" data-id="${a.id}">Angabe löschen</button></details>`).join("")}</div>`).join("")}
    ${f.abweichend ? `<p class="sb-leise">Eingetragen ist „${esc(f.aktuell || "nichts")}“, besser belegt ist „${esc(f.werte[0].wert)}“. <button class="sb-link" data-uebernimm="${f.feld}" data-wert="${esc(f.werte[0].wert)}">Übernehmen</button></p>` : f.klar ? "" : '<p class="sb-leise">Gleichstand: Beide Angaben sind gleich gut belegt.</p>'}</div>`).join("")}
    <div class="sb-knoepfe"><button class="sb-knopf" data-tun="aussage-neu">${felder.length ? "Weitere Angabe festhalten" : "Widersprüchliche Angaben festhalten"}</button></div>`;
}

async function aussageNeu() {
  const p = person(z.gewaehlt);
  const quellen = z.baum.q("SELECT * FROM quelle WHERE person_id = ? ORDER BY id", [p.id]);
  const quellwahl = (name) => `<label class="sb-feld">Quelle<select name="${name}"><option value="">Keine</option>${quellen.map((q) => `<option value="${q.id}">${esc(textKuerzen([q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "), 70))}</option>`).join("")}</select></label>`;
  const w = await fragen({
    titel: "Angabe festhalten", knopf: "Festhalten",
    inhalt: `<p class="sb-leise">Wenn Quellen sich widersprechen, halte jede Angabe einzeln fest. Die Seite wägt sie nach Beweiskraft ab.</p>
      <label class="sb-feld">Worum geht es?<select name="feld">${Object.entries(STRITTIG).map(([k, t]) => `<option value="${k}"${k === "geburt_datum" ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <label class="sb-feld">Angabe laut Quelle<input name="wert" autocomplete="off" autofocus></label>${quellwahl("quelle_id")}
      <label class="sb-feld">Beweiskraft<select name="gewicht">${GEWICHTE.map(([k, t]) => `<option value="${k}"${k === 2 ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <label class="sb-feld">Warum schätzt du das so ein?<input name="begruendung" autocomplete="off"></label>
      <label class="sb-haken"><input type="checkbox" name="bisher" checked>Die bisher eingetragene Angabe als zweite Aussage aufnehmen, falls sie fehlt</label>`,
    senden: (x) => { if (!x.wert.trim()) throw new Error("Trage ein, was die Quelle angibt."); return x; }
  });
  if (!w) return;
  z.baum.transaktion(() => {
    const schon = (z.baum.aussagenVon.get(p.id) || []).filter((a) => a.feld === w.feld).map((a) => a.wert.toLowerCase());
    if (w.bisher && p[w.feld] && p[w.feld].toLowerCase() !== w.wert.trim().toLowerCase() && !schon.includes(p[w.feld].toLowerCase())) z.baum.einfuegen("aussage", { person_id: p.id, feld: w.feld, wert: p[w.feld], gewicht: 2, begruendung: "Bisherige Angabe" });
    z.baum.einfuegen("aussage", { person_id: p.id, feld: w.feld, wert: w.wert.trim(), quelle_id: Number(w.quelle_id) || null, gewicht: Number(w.gewicht), begruendung: w.begruendung.trim() });
  });
  geaendert({ blatt: true });
}

/* ---------- Abfragen ---------- */

const gespeicherteAbfragen = () => { try { const l = JSON.parse(z.baum.info("abfragen") || "[]"); return Array.isArray(l) ? l.filter((a) => a?.name && Array.isArray(a.regeln)) : []; } catch { return []; } };

function zeigeAbfragen() {
  const flaeche = $("#ansicht");
  if (z.sql !== null) { zeigeSql(flaeche); return; }
  const oben = $(".sb-liste", flaeche)?.scrollTop || 0;
  const { regeln, alle } = z.abfrage;
  const treffer = abfragen(z.baum, z.mitte, z.abfrage);
  z.ergebnis = treffer;
  const unfertig = regeln.some((r) => ABFRAGEFELDER[r.feld][1] !== "janein" && !["leer", "gefuellt"].includes(r.vergleich) && !String(r.wert).trim());
  const vergleich = new Intl.Collator("de").compare;
  const liste = treffer.map(person).sort((a, b) => vergleich(`${a.nachname} ${a.vorname}`, `${b.nachname} ${b.vorname}`));
  const gemerkt = gespeicherteAbfragen();
  const auswahlliste = (name, werte, wert) => `<select ${name}>${Object.entries(werte).map(([k, t]) => `<option value="${k}"${k === wert ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  flaeche.innerHTML = `<div class="sb-liste"><h2>Abfragen</h2>
    <p>Finde Personen über beliebig viele Bedingungen, speichere die Abfrage oder hebe die Treffer im Stammbaum hervor.</p>
    ${gemerkt.length ? `<div class="sb-knoepfe" role="group" aria-label="Gespeicherte Abfragen">${gemerkt.map((a, i) => `<span class="sb-gemerkt"><button class="sb-wort" data-abfrage-laden="${i}">${esc(a.name)}</button><button class="sb-loesen" data-abfrage-weg="${i}" aria-label="${esc(a.name)} löschen">✕</button></span>`).join("")}</div>` : ""}
    <div class="sb-regeln"><label class="sb-inline">Es ${auswahlliste('id="abfrageAlle"', { ja: "müssen alle Bedingungen", nein: "reicht eine Bedingung" }, alle ? "ja" : "nein")} zutreffen</label>
      ${regeln.map((r, i) => { const sorte = ABFRAGEFELDER[r.feld][1]; return `<div class="sb-regel" data-regel="${i}">${auswahlliste('data-r="feld" aria-label="Feld"', Object.fromEntries(Object.entries(ABFRAGEFELDER).map(([k, [t]]) => [k, t])), r.feld)}${auswahlliste('data-r="vergleich" aria-label="Vergleich"', VERGLEICHE[sorte], r.vergleich)}${sorte === "janein" || ["leer", "gefuellt"].includes(r.vergleich) ? "<span></span>" : `<input data-r="wert" value="${esc(r.wert)}" aria-label="Wert" ${sorte === "zahl" ? 'inputmode="numeric"' : ""}>`}<button class="sb-loesen" data-regel-weg="${i}" aria-label="Bedingung entfernen">✕</button></div>`; }).join("")}
      <button class="sb-link" data-tun="regel-neu">Bedingung hinzufügen</button></div>
    <div class="sb-knoepfe"><button class="sb-knopf" data-tun="abfrage-zeigen"${treffer.length ? "" : " disabled"}>Im Stammbaum hervorheben</button><button class="sb-knopf" data-tun="abfrage-merken">Abfrage speichern</button><button class="sb-knopf" data-tun="abfrage-csv"${treffer.length ? "" : " disabled"}>Als CSV</button><button class="sb-knopf" data-tun="sql">SQL verwenden</button></div>
    <h2>${unfertig && !treffer.length ? "Trage oben einen Wert ein" : `${mehrzahl(treffer.length, "Person", "Personen")} gefunden`}</h2>
    ${liste.length ? `<div class="sb-tafel"><table><thead><tr><th>Name</th><th>Geburt</th><th>Tod</th><th>Beruf</th></tr></thead><tbody>${liste.slice(0, 500).map((p) => `<tr><td><button class="sb-link" data-person="${p.id}">${esc(langname(p))}</button></td><td>${esc([p.geburt_datum, p.geburt_ort].filter(Boolean).join(", "))}</td><td>${esc([p.tod_datum, p.tod_ort].filter(Boolean).join(", "))}</td><td>${esc(p.beruf)}</td></tr>`).join("")}</tbody></table></div>` : ""}</div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
}

function zeigeSql(flaeche) {
  if ($("#sqltext", flaeche)) return; // Eingabe nicht überschreiben
  flaeche.innerHTML = `<div class="sb-liste"><h2>SQL-Abfrage</h2><p>Dein Stammbaum ist eine SQLite-Datenbank, hier kannst du sie direkt befragen. Lesen ist erlaubt, Ändern nicht.</p>
    <div class="sb-knoepfe">${Object.keys(SQL_BEISPIELE).map((n) => `<button class="sb-wort" data-sqlbeispiel="${esc(n)}">${esc(n)}</button>`).join("")}</div>
    <textarea id="sqltext" class="sb-code" spellcheck="false" aria-label="SQL">${esc(z.sql)}</textarea>
    <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-tun="sql-los">Ausführen</button><button class="sb-knopf" data-tun="sql-csv">Als CSV</button><button class="sb-knopf" data-tun="sql-ende">Zurück zu den Bedingungen</button></div>
    <details class="sb-weitere"><summary>Tabellen und Spalten</summary><dl class="sb-schema">${z.baum.q("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((t) => `<div><dt>${esc(t.name)}</dt><dd>${z.baum.q(`PRAGMA table_info("${t.name}")`).map((c) => esc(c.name)).join(", ")}</dd></div>`).join("")}</dl></details>
    <div id="sqlergebnis" aria-live="polite"></div></div>`;
}

function sqlAusfuehren() {
  z.sql = $("#sqltext").value;
  const ziel = $("#sqlergebnis");
  try {
    const beginn = performance.now();
    const e = z.sqlErgebnis = sqlLesen(z.baum, z.sql);
    const idSpalte = e.spalten.indexOf("id");
    ziel.innerHTML = `<h2>${mehrzahl(e.zeilen.length, "Zeile", "Zeilen")}${e.mehr ? ", gekürzt" : ""}</h2><p>${zahl(performance.now() - beginn, 1)} ms</p>${e.spalten.length ? `<div class="sb-tafel"><table><thead><tr>${e.spalten.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${e.zeilen.map((r) => `<tr>${r.map((w, i) => `<td>${i === idSpalte && e.spalten.includes("vorname") && z.baum.personen.has(w) ? `<button class="sb-link" data-person="${w}">${w}</button>` : w === null ? '<span class="sb-leise">NULL</span>' : esc(w)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}`;
  } catch (fehler) {
    z.sqlErgebnis = null;
    ziel.innerHTML = `<p class="sb-fehler" role="alert">${/readonly/.test(fehler.message) ? "Diese Anweisung würde Daten ändern. Hier ist nur Lesen möglich." : esc(fehler.message)}</p>`;
  }
}

/* ---------- Befehle in der Suche ---------- */

const BEFEHLE = [
  ...Object.entries(REITER).map(([k, [t]]) => [t, () => reiterWaehlen(k), "Bereich"]),
  ...Object.entries(DARSTELLUNGEN).map(([k, t]) => [`Darstellung ${t}`, () => { z.ansicht = "baum"; if (k === "verbindung" && !z.ziel) z.ziel = z.gewaehlt; z.form = k; z.baum.setInfo("darstellung", k); z.zoom = 1; zeigeAnsicht({ zentrieren: true }); lesbarEinpassen(); }, "Stammbaum"]),
  ["Speichern", () => speichern(), "Datei"], ["Rückgängig", () => zurueckOderVor("rueckgaengig"), "Bearbeiten"], ["Wiederholen", () => zurueckOderVor("wiederholen"), "Bearbeiten"],
  ["Neue Person anlegen", () => ersteAnlegen(), "Bearbeiten"], ["Neues Ereignis anlegen", () => ereignisNeu(), "Bearbeiten"], ["Neuer Artikel", () => artikelNeu(), "Bearbeiten"],
  ["Exportieren als PDF oder HTML", () => exportieren(), "Datei"], ["Familienbuch erstellen", () => textExport("buch"), "Datei"], ["SQL-Abfrage", () => { z.sql ??= Object.values(SQL_BEISPIELE)[0]; reiterWaehlen("abfragen"); }, "Abfragen"],
  ["Hell oder dunkel umschalten", () => themaWechseln(), "Aussehen"], ["Angaben zum Stammbaum", () => stammdatenBearbeiten(), "Datei"], ["Diese Person bearbeiten", () => AKTIONEN.bearbeiten(), "Bearbeiten"], ["Diese Person online suchen", () => werk.onlineSuchen(), "Forschen"],
  ...[["datum", "Datum umrechnen"], ["alter", "Geburtstag aus dem Alter"], ["feste", "Festtage und Sonntage"], ["glossar", "Glossar"], ["berichte", "Berichte"], ["verwandte", "Alle Verwandten"], ["austausch", "Zweiten Stammbaum dazuholen"]].map(([w, t]) => [t, () => { z.werkzeug = w; reiterWaehlen("werkzeuge"); }, "Werkzeuge"]),
  ...[["hinweise", "Hinweise prüfen"], ["archiv", "Archivbesuch planen"], ["auslesen", "Kirchenbucheintrag auslesen"], ["fragen", "Frage stellen"]].map(([w, t]) => [t, () => { z.assistent = w; reiterWaehlen("assistent"); }, "Assistent"]),
  ["Vorführung für die Familie", () => { z.erzaehlteil = "vorfuehren"; reiterWaehlen("erzaehlen"); }, "Erzählen"], ...[["wanderung", "Wanderungskarte der Vorfahren"], ["interview", "Interview aufnehmen"], ["poster", "Wandposter gestalten"], ["quiz", "Familienquiz spielen"], ["kalender", "Familienkalender drucken"], ["schilder", "Namensschilder fürs Familientreffen"]].map(([w, t]) => [t, () => { z.erzaehlteil = w; reiterWaehlen("erzaehlen"); }, "Erzählen"]), ["Familien-Webseite erstellen", () => { z.erzaehlteil = "webseite"; reiterWaehlen("erzaehlen"); }, "Erzählen"], ["Stammbäume vergleichen", () => reiterWaehlen("vergleich"), "Werkzeuge"], ["Kopie mit Passwort", () => tresorErstellen(), "Datei"]
];

function reiterWaehlen(k) {
  textMerken();
  if (k === "artikel") Object.assign(z, { artikel: null, schreibt: false });
  z.ansicht = k;
  document.body.classList.remove("blatt-offen");
  $("#ansicht").replaceChildren();
  zeigeAnsicht({ zentrieren: true });
}

/* ---------- Hell und dunkel ---------- */

function themaSetzen(t) {
  if (t) document.documentElement.dataset.thema = t; else delete document.documentElement.dataset.thema;
}
function themaWechseln() {
  const dunkel = (document.documentElement.dataset.thema || (matchMedia("(prefers-color-scheme: dark)").matches ? "dunkel" : "hell")) === "dunkel";
  themaSetzen(dunkel ? "hell" : "dunkel");
  merken("stammbaum-thema", dunkel ? "hell" : "dunkel");
}
function merken(name, wert) { try { if (wert) localStorage.setItem(name, wert); else localStorage.removeItem(name); } catch { /* privates Fenster */ } }
function immerBearbeiten() { try { return localStorage.getItem("stammbaum-bearbeiten") === "immer"; } catch { return false; } }
try { themaSetzen(localStorage.getItem("stammbaum-thema")); } catch { /* privates Fenster */ }

/* ---------- Artikel und Biographien ---------- */

const bildFuerText = (id) => bildadresse(id, "daten");
const artikelDatum = (a) => (a.geaendert ? new Date(`${a.geaendert.replace(" ", "T")}Z`).toLocaleDateString("de-DE") : "");

function artikelKarte(a) {
  const bild = a.person_id ? portraet(a.person_id) : (() => { const b = verweise(a.text, "Bild")[0]; return b ? bildadresse(b, "vorschau") : ""; })();
  return `<li><button class="sb-artikelkarte" data-artikel="${a.id}">${bild ? `<img src="${bild}" alt="">` : ""}<span><b>${esc(a.titel || "Ohne Titel")}</b><small>${esc([a.art, a.stand === "Entwurf" ? "Entwurf" : "", artikelDatum(a) && `geändert am ${artikelDatum(a)}`].filter(Boolean).join(", "))}</small><span>${esc(kurzfassung(z.baum, a)) || "Noch kein Text"}</span></span></button></li>`;
}

function zeigeArtikel() {
  const flaeche = $("#ansicht");
  const a = z.artikel && z.baum.artikel.get(z.artikel);
  if (!a) { z.artikel = null; z.schreibt = false; }
  if (a && z.schreibt) {
    // Beim Schreiben nur die Vorschau erneuern, sonst springt der Cursor.
    if ($(".sb-schreiben", flaeche)?.dataset.id === String(a.id)) { vorschau(); return; }
    schreibansicht(flaeche, a);
    return;
  }
  const oben = $(".sb-liste", flaeche)?.dataset.stelle === String(a?.id ?? "liste") ? $(".sb-liste", flaeche).scrollTop : 0;
  if (a) {
    flaeche.innerHTML = `<div class="sb-liste" data-stelle="${a.id}"><div class="sb-textleiste"><button class="sb-link" data-tun="artikel-liste">Alle Artikel</button><span></span><button class="sb-knopf" data-tun="artikel-schreiben">Bearbeiten</button><button class="sb-knopf" data-tun="artikel-export">Exportieren</button></div>
      ${artikelSeite(z.baum, a, { bild: bildFuerText, portraet: a.person_id ? portraet(a.person_id) : "" })}</div>`;
  } else {
    const alle = [...z.baum.artikel.values()].sort((x, y) => (x.geaendert < y.geaendert ? 1 : -1));
    const worte = [...new Set(alle.flatMap((x) => x.schlagworte.split(",").map((w) => w.trim()).filter(Boolean)))].sort((x, y) => x.localeCompare(y, "de"));
    if (!worte.includes(z.schlagwort)) z.schlagwort = "";
    const gezeigt = z.schlagwort ? alle.filter((x) => x.schlagworte.split(",").map((w) => w.trim()).includes(z.schlagwort)) : alle;
    const p = z.gewaehlt && person(z.gewaehlt);
    const hat = p && alle.some((x) => x.person_id === p.id);
    flaeche.innerHTML = `<div class="sb-liste" data-stelle="liste"><h2>Biographien und Artikel</h2><p>Schreibe Lebensbilder zu einzelnen Personen oder freie Artikel, etwa über einen Ort, ein Haus oder ein Ereignis. Personen, Bilder und Quellen lassen sich im Text verlinken.</p>
      <div class="sb-knoepfe">${p && !hat ? `<button class="sb-knopf sb-knopf--haupt" data-biographie="${p.id}">Biographie von ${esc(textKuerzen(vollname(p), 28))} schreiben</button>` : ""}<button class="sb-knopf" data-tun="artikel-neu">Neuer Artikel</button>${alle.length ? '<button class="sb-knopf" data-tun="familienbuch">Familienbuch erstellen</button>' : ""}</div>
      ${worte.length ? `<div class="sb-knoepfe" role="group" aria-label="Schlagworte">${worte.map((w) => `<button class="sb-wort" data-schlagwort="${esc(w)}" aria-pressed="${w === z.schlagwort}">${esc(w)}</button>`).join("")}</div>` : ""}
      ${gezeigt.length ? `<ul class="sb-artikelliste">${gezeigt.map(artikelKarte).join("")}</ul>` : ""}</div>`;
  }
  $(".sb-liste", flaeche).scrollTop = oben;
}

function schreibansicht(flaeche, a) {
  const feld = (name, text, mehr = "") => `<label class="sb-feld">${text}<input data-tabelle="artikel" data-id="${a.id}" data-feld="${name}" value="${esc(a[name])}" autocomplete="off" ${mehr}></label>`;
  const werkzeug = [["fett", "Fett", "Fett"], ["kursiv", "Kursiv", "Kursiv"], ["titel", "Überschrift", "Überschrift"], ["liste", "Liste", "Aufzählung"], ["zitat", "Zitat", "Zitat"], ["link", "Link", "Internetadresse verlinken"], ["person", "Person", "Person verlinken"], ["bild", "Bild", "Bild einfügen"], ["quelle", "Quelle", "Quelle als Fußnote"], ["artikel", "Artikel", "Anderen Artikel verlinken"]];
  flaeche.innerHTML = `<div class="sb-schreiben" data-id="${a.id}">
    <div class="sb-textleiste"><button class="sb-link" data-tun="artikel-liste">Alle Artikel</button><span></span><button class="sb-knopf sb-knopf--haupt" data-tun="artikel-lesen">Fertig</button></div>
    ${feld("titel", "Titel")}
    <div class="sb-schreibfelder">${auswahl("artikel", a.id, "art", "Art", a.art, ARTEN.filter((x) => a.person_id || x !== "Biographie").map((x) => [x, x]))}${auswahl("artikel", a.id, "stand", "Stand", a.stand, [["Entwurf", "Entwurf"], ["Fertig", "Fertig"]])}${feld("verfasser", "Verfasst von", 'list="verfasser"')}${feld("datum", "Datum")}${feld("schlagworte", "Schlagworte, mit Komma")}</div>
    <div class="sb-schreibleiste" role="toolbar" aria-label="Text gestalten">${werkzeug.map(([w, t, h]) => `<button data-format="${w}" title="${h}">${t}</button>`).join("")}</div>
    <div class="sb-schreibhilfe">${a.person_id ? `<button class="sb-link" data-tun="artikel-entwurf">Entwurf aus den Daten einsetzen</button><button class="sb-link" data-tun="artikel-zeit">Zeitgeschichte anhängen</button>` : ""}<button class="sb-link" data-tun="artikel-namen">Namen automatisch verlinken</button>${a.person_id ? '<button class="sb-link" data-tun="artikel-ki">Von einer KI ausformulieren lassen</button>' : ""}</div>
    <div class="sb-schreibflaeche"><textarea id="artikeltext" data-tabelle="artikel" data-id="${a.id}" data-feld="text" aria-label="Text" placeholder="${a.person_id ? "Schreibe los oder lass dir oben einen Entwurf aus den eingetragenen Daten einsetzen." : "Schreibe los. Eine Leerzeile trennt Absätze."}">${esc(a.text)}</textarea><div class="sb-vorschau sb-text" aria-label="Vorschau"></div></div>
    <datalist id="verfasser">${[...new Set([z.baum.stammdaten().bearbeitung, ...[...z.baum.artikel.values()].map((x) => x.verfasser)].filter(Boolean))].map((v) => `<option value="${esc(v)}">`).join("")}</datalist>
    <details class="sb-weitere"><summary>Weitere Metadaten</summary>${metablock("artikel", a.id)}</details>
    <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--gefahr" data-tun="artikel-weg">Artikel löschen</button></div></div>`;
  vorschau();
}

function vorschau() {
  const feld = $("#artikeltext");
  if (feld) $(".sb-vorschau").innerHTML = textZuHtml(z.baum, feld.value, { bild: bildFuerText }) || '<p class="sb-leise">Hier erscheint die Vorschau.</p>';
}

let textUhr;
/** Übernimmt den Text beim Tippen, damit auch ein Absturz nichts kostet. */
function textMerken() {
  pult.sichern();
  clearTimeout(textUhr);
  const feld = $("#artikeltext");
  const a = feld && z.baum?.artikel.get(Number(feld.dataset.id));
  if (!a || a.text === feld.value) return;
  z.baum.setzen("artikel", a.id, "text", feld.value);
  geaendert({ blatt: true });
}

function textSetzen(neu, von = neu.length, bis = von) {
  const feld = $("#artikeltext");
  feld.value = neu;
  feld.focus();
  feld.setSelectionRange(von, bis);
  textMerken();
  vorschau();
}

/** Fügt an der Schreibmarke ein; Markierter Text wird umschlossen. */
function einfuegenImText(vor, nach = "", ersatz = "") {
  const feld = $("#artikeltext");
  const [von, bis] = [feld.selectionStart, feld.selectionEnd];
  const mitte = feld.value.slice(von, bis) || ersatz;
  textSetzen(feld.value.slice(0, von) + vor + mitte + nach + feld.value.slice(bis), von + vor.length, von + vor.length + mitte.length);
}

function zeilenweise(zeichen) {
  const feld = $("#artikeltext");
  const von = feld.value.lastIndexOf("\n", feld.selectionStart - 1) + 1;
  const bis = feld.selectionEnd;
  const neu = (feld.value.slice(von, bis) || "").split("\n").map((t) => zeichen + t).join("\n");
  textSetzen(feld.value.slice(0, von) + neu + feld.value.slice(bis), von + neu.length);
}

const sauber = (text) => text.replace(/[\[\]|\n]/g, " ").trim();

async function textwerkzeug(art) {
  const feld = $("#artikeltext");
  if (art === "fett") return einfuegenImText("**", "**", "fetter Text");
  if (art === "kursiv") return einfuegenImText("*", "*", "kursiver Text");
  if (art === "titel") return zeilenweise("## ");
  if (art === "liste") return zeilenweise("- ");
  if (art === "zitat") return zeilenweise("> ");
  const [von, bis] = [feld.selectionStart, feld.selectionEnd];
  const markiert = feld.value.slice(von, bis);
  const a = z.baum.artikel.get(Number(feld.dataset.id));
  const setzen = (text) => { feld.setSelectionRange(von, bis); const neu = feld.value.slice(0, von) + text + feld.value.slice(bis); textSetzen(neu, von + text.length); };
  if (art === "link") {
    const w = await fragen({ titel: "Internetadresse verlinken", knopf: "Einfügen", inhalt: `<label class="sb-feld">Adresse<input name="url" type="url" placeholder="https://" autofocus></label><label class="sb-feld">Linktext<input name="text" value="${esc(markiert)}"></label>`, senden: (x) => { if (!/^https?:\/\/\S+$/i.test(x.url.trim())) throw new Error("Die Adresse muss mit https:// oder http:// beginnen."); return x; } });
    if (w) setzen(`[${sauber(w.text) || w.url.trim()}](${w.url.trim().replace(/\)/g, "%29")})`);
  } else if (art === "person") {
    const w = await fragen({ titel: "Person verlinken", knopf: "Einfügen", inhalt: `<label class="sb-feld">Person<input name="wer" list="alleNamen" autocomplete="off" placeholder="Namen eintippen und auswählen" autofocus></label><label class="sb-feld">Text im Artikel, falls anders<input name="text" value="${esc(markiert)}"></label>`, senden: (x) => { const nr = nummerAusListe(x.wer); if (!nr) throw new Error("Wähle eine Person aus der Vorschlagsliste."); return { nr, text: x.text }; } });
    if (w) setzen(`[[Person ${w.nr}|${sauber(w.text) || sauber(vollname(person(w.nr)))}]]`);
  } else {
    const angebot = {
      bild: () => [...z.baum.medien.values()].sort((x, y) => y.personen.includes(a.person_id) - x.personen.includes(a.person_id)).map((m) => [m.id, mediumTitel(m)]),
      quelle: () => [...z.baum.quellen.values()].sort((x, y) => (y.person_id === a.person_id) - (x.person_id === a.person_id)).map((q) => [q.id, `${[q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", ")} (${vollname(person(q.person_id))})`]),
      artikel: () => [...z.baum.artikel.values()].filter((x) => x.id !== a.id).map((x) => [x.id, x.titel || "Ohne Titel"])
    }[art]();
    const text = { bild: ["Bild einfügen", "Noch keine Bilder im Stammbaum. Füge sie zuerst im Personenblatt hinzu."], quelle: ["Quelle als Fußnote einfügen", "Noch keine Quellen eingetragen. Lege sie zuerst im Personenblatt an."], artikel: ["Artikel verlinken", "Es gibt noch keinen anderen Artikel."] }[art];
    if (!angebot.length) { melden(text[1]); return; }
    const w = await fragen({ titel: text[0], knopf: "Einfügen", inhalt: `<label class="sb-feld">Auswahl<select name="id" autofocus>${angebot.slice(0, 1500).map(([id, t]) => `<option value="${id}">${esc(textKuerzen(t, 90))}</option>`).join("")}</select></label>${art === "bild" ? '<label class="sb-feld">Bildunterschrift, falls anders<input name="text"></label>' : ""}`, senden: (x) => x });
    if (!w) return;
    if (art === "bild") setzen(`${von && !feld.value.slice(0, von).endsWith("\n\n") ? "\n\n" : ""}[[Bild ${w.id}|${sauber(w.text) || sauber(mediumTitel(z.baum.medien.get(Number(w.id))))}]]\n\n`);
    else if (art === "quelle") { feld.setSelectionRange(bis, bis); textSetzen(`${feld.value.slice(0, bis)}[[Quelle ${w.id}]]${feld.value.slice(bis)}`, bis + `[[Quelle ${w.id}]]`.length); }
    else setzen(`[[Artikel ${w.id}|${sauber(markiert) || sauber(z.baum.artikel.get(Number(w.id)).titel || "Artikel")}]]`);
  }
}

function artikelOeffnen(id, schreiben = false) {
  textMerken();
  Object.assign(z, { ansicht: "artikel", artikel: id, schreibt: schreiben });
  document.body.classList.remove("blatt-offen");
  $("#ansicht").replaceChildren();
  zeigeAnsicht();
}

function biographieSchreiben(id) {
  const vorhanden = [...z.baum.artikel.values()].find((a) => a.person_id === id);
  const nr = vorhanden?.id ?? z.baum.einfuegen("artikel", { person_id: id, art: "Biographie", titel: langname(person(id)), verfasser: z.baum.stammdaten().bearbeitung || "" });
  if (!vorhanden) geaendert({ blatt: true });
  artikelOeffnen(nr, true);
}

async function artikelNeu() {
  const w = await fragen({ titel: "Neuer Artikel", knopf: "Anlegen", inhalt: `<label class="sb-feld">Titel<input name="titel" autocomplete="off" autofocus></label><label class="sb-feld">Art<select name="art">${ARTEN.filter((x) => x !== "Biographie").map((x) => `<option>${x}</option>`).join("")}</select></label>`, senden: (x) => { if (!x.titel.trim()) throw new Error("Gib dem Artikel einen Titel."); return x; } });
  if (!w) return;
  const id = z.baum.einfuegen("artikel", { art: w.art, titel: w.titel.trim(), verfasser: z.baum.stammdaten().bearbeitung || "" });
  geaendert();
  artikelOeffnen(id, true);
}

async function kiText() {
  const a = z.baum.artikel.get(z.artikel);
  if (z.baum.moeglicherweiseLebend(a.person_id)) { melden("Diese Person lebt möglicherweise noch. Ihre Daten gibt die Seite nicht in einen KI-Auftrag."); return; }
  textMerken();
  const warten = fragen({
    titel: "Von einer KI ausformulieren lassen", knopf: "Text übernehmen", breit: true,
    inhalt: `<p>Kopiere den Auftrag in ein KI-Programm deiner Wahl und füge die Antwort unten ein. Die Seite selbst sendet nichts.</p>
      <label class="sb-feld">1. Auftrag, du kannst ihn vorher anpassen<textarea id="kiText" rows="9">${esc(kiBiographie(z.baum, a))}</textarea></label>
      <p class="sb-leise">Darin können auch Namen von Kindern oder Partnern stehen, die noch leben. Lies ihn vor dem Kopieren durch.</p>
      <div class="sb-knoepfe"><button type="button" class="sb-knopf" id="kiKopieren">Auftrag kopieren</button></div>
      <label class="sb-feld">2. Antwort der KI<textarea name="antwort" rows="7"></textarea></label>
      <p class="sb-leise">Der bisherige Text wird ersetzt. Vergleiche das Ergebnis mit deinen Daten, denn eine KI kann trotz Verbot etwas dazuerfinden.</p>`,
    senden: ({ antwort }) => { if (antwort.trim().length < 20) throw new Error("Füge zuerst die Antwort ein."); return antwort.trim(); }
  });
  kopierknopf();
  const text = await warten;
  if (text) textErsetzen(text, "Der Text der KI ist eingesetzt.");
}

/** Ersetzt den ganzen Text und bietet den alten wieder an. */
function textErsetzen(neu, meldung) {
  const alt = $("#artikeltext").value;
  const id = z.artikel;
  textSetzen(neu, 0);
  if (alt.trim()) melden(meldung, { text: "Rückgängig", tun: () => { if (z.artikel === id && $("#artikeltext")) textSetzen(alt); } });
}

async function textExport(art) {
  textMerken();
  const a = art === "artikel" ? z.baum.artikel.get(z.artikel) : null;
  if (!a && !z.baum.artikel.size && !z.mitte) return;
  const stammdaten = z.baum.stammdaten();
  const betroffen = [...z.baum.personen.keys()].filter((id) => z.baum.moeglicherweiseLebend(id));
  const nennt = a ? betroffen.filter((id) => id === a.person_id || verweise(a.text, "Person").includes(id)) : betroffen;
  const w = await fragen({
    titel: a ? "Artikel exportieren" : "Familienbuch erstellen", knopf: "Exportieren",
    inhalt: `${a ? "" : `<p>Alle ${mehrzahl(z.baum.artikel.size, "Biographie oder Artikel", "Biographien und Artikel")} in der Reihenfolge der Ahnen, danach die Ahnenliste.</p><label class="sb-feld">Titel<input name="titel" value="${esc(stammdaten.titel || `Familienbuch ${z.mitte ? vollname(person(z.mitte)) : ""}`)}"></label>`}
      <label class="sb-feld">Format<select name="format"><option value="pdf">PDF</option><option value="html">HTML-Seite</option>${a ? '<option value="md">Markdown-Text</option>' : ""}</select></label>
      <label class="sb-feld">Stil<select name="stil">${Object.entries(STILE).filter(([w]) => w !== "haus").map(([k, t]) => `<option value="${k}"${k === (["nacht", "haus"].includes(z.stil) ? "papier" : z.stil) ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      ${nennt.length ? (a ? `<p class="sb-warnung">Der Artikel nennt ${mehrzahl(nennt.length, "möglicherweise lebende Person", "möglicherweise lebende Personen")}. Frage vor einer Veröffentlichung nach.</p>` : `<label class="sb-haken"><input type="checkbox" name="schutz">${mehrzahl(nennt.length, "möglicherweise lebende Person", "möglicherweise lebende Personen")} schützen</label><p class="sb-leise" style="font-size:.86rem">Ihre Daten und alle Texte, die sie nennen, bleiben dann draußen.</p>`) : ""}`,
    senden: (x) => x
  });
  if (!w) return;
  const name = (t) => t.toLowerCase().replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "") || "text";
  if (w.format === "md") {
    herunterladen(`# ${a.titel}\n\n${a.text}\n`, `${name(a.titel)}.md`, "text/markdown;charset=utf-8");
    melden("Markdown-Datei erstellt.");
    return;
  }
  melden("Der Export wird erstellt …");
  await new Promise((ok) => setTimeout(ok, 30));
  let kopie;
  try {
    kopie = exportkopie(await sqlBereit(), z.baum, { lebendeSchuetzen: Boolean(w.schutz) });
    const titel = a ? a.titel : w.titel.trim() || "Familienbuch";
    const inhalt = a ? await artikelInhalt(kopie, kopie.artikel.get(a.id)) : await buchInhalt(kopie, z, { titel, folge: [...vorfahrenAbstand(kopie, z.mitte).keys()] });
    const meta = { ...stammdaten, ...(a?.verfasser ? { bearbeitung: a.verfasser } : {}) };
    if (w.format === "pdf") {
      const { bytes, seiten } = await alsPdf(kopie, z, { stil: w.stil, titel, meta, inhalt });
      herunterladen(bytes, `${name(titel)}.pdf`, "application/pdf");
      melden(`PDF erstellt, ${mehrzahl(seiten, "Seite", "Seiten")}.`);
    } else {
      herunterladen(await textAlsHtml({ inhalt, titel, meta, stil: w.stil }), `${name(titel)}.html`, "text/html;charset=utf-8");
      melden("HTML-Seite erstellt.");
    }
  } catch (fehler) {
    console.error(fehler);
    melden(`Export nicht möglich: ${fehler.message}`);
  } finally { kopie?.schliessen(); }
}

/* ---------- Metadaten ---------- */

const METAFELDER = {
  person: ["Konfession", "Rufname", "Titel", "Ausbildung", "Militärdienst", "Wohnort", "Auszeichnung", "Mitgliedschaft", "Nationalität", "Todesursache", "GND", "Wikidata"],
  medium: ["Urheber", "Rechte", "Aufnahmeort", "Archiv", "Signatur", "Original bei", "Maße", "Rückseite"],
  quelle: ["Archiv", "Bestand", "Zugriff am", "Sprache", "Schrift", "Rechte", "Film-Nr."],
  artikel: ["Ort", "Zeitraum", "Rechte", "Anlass", "Veröffentlicht in", "Sprache"]
};

function metablock(objekt, id) {
  const zeilen = z.baum.metadaten(objekt, id);
  return `<div class="sb-meta" data-meta="${objekt}-${id}">${zeilen.map((m) => `<div class="sb-metazeile"><input data-tabelle="metadatum" data-id="${m.id}" data-feld="feld" value="${esc(m.feld)}" list="metafelder-${objekt}" aria-label="Bezeichnung" placeholder="Bezeichnung" autocomplete="off"><input data-tabelle="metadatum" data-id="${m.id}" data-feld="wert" value="${esc(m.wert)}" aria-label="${esc(m.feld || "Wert")}" placeholder="Wert" autocomplete="off"><button type="button" class="sb-loesen" data-meta-weg="${m.id}" aria-label="${esc(m.feld || "Zeile")} entfernen">✕</button></div>`).join("")}
    <button type="button" class="sb-link" data-meta-neu="${objekt}-${id}">Angabe hinzufügen</button><datalist id="metafelder-${objekt}">${[...new Set([...METAFELDER[objekt], ...eigeneFelder(objekt)])].map((f) => `<option value="${esc(f)}">`).join("")}</datalist></div>`;
}
const eigeneFelder = (objekt) => z.baum.q("SELECT DISTINCT feld FROM metadatum WHERE objekt = ? AND feld <> '' LIMIT 100", [objekt]).map((m) => m.feld);

/** Baut nur den betroffenen Block neu, damit Fokus und Scrollstand bleiben. */
function metaErneuern(objekt, id, fokus) {
  z.baum.laden();
  document.querySelectorAll(`[data-meta="${objekt}-${id}"]`).forEach((b) => { b.outerHTML = metablock(objekt, id); });
  geaendert();
  if (fokus) $(`[data-meta="${objekt}-${id}"] [data-id="${fokus}"]`)?.focus();
}

/** Behandelt Klicks auf Metadaten im Blatt, im Editor und im Bilddialog. */
function metaKlick(d) {
  if (d.metaNeu) {
    const [objekt, id] = d.metaNeu.split("-");
    metaErneuern(objekt, Number(id), z.baum.einfuegen("metadatum", { objekt, objekt_id: Number(id) }));
    return true;
  }
  if (d.metaWeg) {
    const m = z.baum.q("SELECT * FROM metadatum WHERE id = ?", [Number(d.metaWeg)])[0];
    z.baum.loeschen("metadatum", m.id);
    metaErneuern(m.objekt, m.objekt_id);
    return true;
  }
  return false;
}

async function stammdatenBearbeiten() {
  const m = z.baum.stammdaten();
  const w = await fragen({
    titel: "Angaben zum Stammbaum", knopf: "Übernehmen",
    inhalt: `<p class="sb-leise">Diese Angaben stehen in deiner Datei und erscheinen in Exporten.</p>
      <label class="sb-feld">Titel<input name="titel" value="${esc(m.titel || "")}" placeholder="z. B. Familie Mustermann aus Naumburg" autofocus></label>
      <label class="sb-feld">Bearbeitet von<input name="bearbeitung" value="${esc(m.bearbeitung || "")}"></label>
      <label class="sb-feld">Beschreibung<textarea name="beschreibung">${esc(m.beschreibung || "")}</textarea></label>
      <label class="sb-feld">Rechte und Weitergabe<input name="rechte" value="${esc(m.rechte || "")}" placeholder="z. B. Nur für die Familie oder CC BY 4.0" list="rechte"></label><datalist id="rechte"><option value="Nur für die Familie"><option value="CC BY 4.0"><option value="CC BY-SA 4.0"><option value="Alle Rechte vorbehalten"></datalist>`,
    senden: (x) => x
  });
  if (!w) return;
  z.baum.setInfo("stammdaten", JSON.stringify(Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))));
  geaendert();
}

/** Aufnahmezeit und Kamera aus den EXIF-Daten eines JPEG. Standortdaten werden bewusst nicht ausgelesen. */
function exifLesen(b) {
  try {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (d.getUint16(0) !== 0xffd8) return {};
    let o = 2;
    while (o < b.length - 10 && d.getUint16(o) !== 0xffe1) { if (d.getUint8(o) !== 0xff) return {}; o += 2 + d.getUint16(o + 2); }
    if (d.getUint32(o + 4) !== 0x45786966) return {};
    const t = o + 10;
    const le = d.getUint16(t) === 0x4949;
    const lesen = (start, marken) => {
      const e = {};
      for (let i = 0; i < d.getUint16(t + start, le); i++) {
        const p = t + start + 2 + i * 12;
        const name = marken[d.getUint16(p, le)];
        if (!name) continue;
        const n = d.getUint32(p + 4, le);
        e[name] = d.getUint16(p + 2, le) === 2 ? new TextDecoder("latin1").decode(b.subarray(n > 4 ? t + d.getUint32(p + 8, le) : p + 8, (n > 4 ? t + d.getUint32(p + 8, le) : p + 8) + n)).replace(/\0.*$/s, "").trim() : d.getUint32(p + 8, le);
      }
      return e;
    };
    const haupt = lesen(d.getUint32(t + 4, le), { 0x010f: "marke", 0x0110: "modell", 0x8769: "mehr", 0x013b: "urheber" });
    const mehr = haupt.mehr ? lesen(haupt.mehr, { 0x9003: "zeit" }) : {};
    const z2 = mehr.zeit?.match(/^(\d{4}):(\d\d):(\d\d)/);
    return { "Digital aufgenommen": z2 && z2[1] !== "0000" ? `${z2[3]}.${z2[2]}.${z2[1]}` : "", Kamera: [haupt.modell?.startsWith(haupt.marke) ? "" : haupt.marke, haupt.modell].filter(Boolean).join(" "), Urheber: haupt.urheber || "" };
  } catch { return {}; }
}

/* ---------- Bilder und Dokumente ---------- */

// Nur diese Typen öffnet die Seite selbst. HTML oder SVG könnten Skripte enthalten und werden nur heruntergeladen.
const BILDTYPEN = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
const MAX_ANHANG = 50 * 1048576;
const adressen = new Map();

function bilderLeeren() {
  for (const adresse of adressen.values()) URL.revokeObjectURL(adresse);
  adressen.clear();
}

function bildadresse(id, spalte) {
  const m = z.baum.medien.get(id);
  if (!m || (spalte === "vorschau" ? !m.hat_vorschau : !BILDTYPEN.includes(m.typ))) return "";
  const schluessel = `${spalte}${id}`;
  if (!adressen.has(schluessel)) adressen.set(schluessel, URL.createObjectURL(new Blob([z.baum.mediumBytes(id, spalte)], { type: spalte === "vorschau" ? "image/jpeg" : m.typ })));
  return adressen.get(schluessel);
}
const portraet = (personId) => (z.baum.portraetVon.has(personId) ? bildadresse(z.baum.portraetVon.get(personId), "vorschau") : "");
const mediumTitel = (m) => m.titel || m.dateiname;
const dateiart = (m) => (istTon(m) ? "Ton" : m.typ === "application/pdf" ? "PDF" : (m.dateiname.match(/\.([^.]{1,5})$/)?.[1] || "Datei").toUpperCase());

function kachel(id) {
  const m = z.baum.medien.get(id);
  const bild = bildadresse(id, "vorschau");
  return `<button class="sb-kachel" data-medium="${id}">${bild ? `<img src="${bild}" alt="" loading="lazy">` : `<span class="sb-dateiart">${esc(dateiart(m))}</span>`}<b>${esc(mediumTitel(m))}</b>${m.datum ? `<span>${esc(m.datum)}</span>` : ""}</button>`;
}

function skalieren(bild, kante, guete) {
  const faktor = Math.min(1, kante / Math.max(bild.width, bild.height));
  const flaeche = document.createElement("canvas");
  flaeche.width = Math.max(1, Math.round(bild.width * faktor));
  flaeche.height = Math.max(1, Math.round(bild.height * faktor));
  const stift = flaeche.getContext("2d");
  stift.fillStyle = "#fff";
  stift.fillRect(0, 0, flaeche.width, flaeche.height);
  stift.drawImage(bild, 0, 0, flaeche.width, flaeche.height);
  return new Promise((ok, nein) => flaeche.toBlob(async (b) => (b ? ok(new Uint8Array(await b.arrayBuffer())) : nein(new Error("Bild nicht lesbar"))), "image/jpeg", guete));
}

async function anhaengen(dateien, quelleId = null) {
  const baum = z.baum;
  const personId = z.gewaehlt;
  if (!baum || !personId || !dateien.length) return;
  const zuGross = dateien.filter((d) => d.size > MAX_ANHANG);
  const passend = dateien.filter((d) => d.size <= MAX_ANHANG && d.size > 0);
  const gross = passend.some((d) => BILDTYPEN.includes(d.type) && d.type !== "image/gif" && d.size > 3 * 1048576);
  let verkleinern = false;
  if (gross) {
    const wahl = await fragen({
      titel: "Große Bilder", knopf: "Hinzufügen",
      inhalt: `<p>Mindestens ein Bild ist größer als 3 MB. Alle Anhänge liegen in deiner Stammbaum-Datei, sie wächst also mit.</p>
        <label class="sb-haken"><input type="radio" name="groesse" value="original" checked>Original behalten</label>
        <label class="sb-haken"><input type="radio" name="groesse" value="klein">Auf 3000 Pixel verkleinern, kleine Schrift kann leiden</label>`,
      senden: (w) => w
    });
    if (!wahl) return;
    verkleinern = wahl.groesse === "klein";
  }
  const neu = [];
  for (const datei of passend) {
    let daten = new Uint8Array(await datei.arrayBuffer());
    let typ = datei.type || (/\.pdf$/i.test(datei.name) ? "application/pdf" : "");
    let name = datei.name;
    let vorschau = null;
    const exif = typ === "image/jpeg" ? exifLesen(daten) : {};
    if (BILDTYPEN.includes(typ)) {
      try {
        const bild = await createImageBitmap(datei);
        exif.Bildgröße = `${bild.width} × ${bild.height} Pixel`;
        if (verkleinern && typ !== "image/gif" && datei.size > 3 * 1048576) {
          const klein = await skalieren(bild, 3000, 0.88);
          if (klein.length < daten.length) { daten = klein; typ = "image/jpeg"; name = name.replace(/\.[^.]+$/, "") + ".jpg"; }
        }
        vorschau = await skalieren(bild, 360, 0.82);
        bild.close();
      } catch { /* Beschädigtes Bild: als Datei behalten, nur ohne Vorschau. */ }
    }
    neu.push({ titel: datei.name.replace(/\.[^.]+$/, ""), dateiname: name, typ, daten, vorschau, quelle_id: quelleId, exif });
  }
  if (z.baum !== baum || !baum.personen.has(personId)) return;
  if (neu.length) {
    const ids = baum.transaktion(() => neu.map(({ exif, ...m }) => {
      const id = baum.mediumAnlegen(personId, m);
      for (const [feld, wert] of Object.entries(exif)) if (wert) baum.einfuegen("metadatum", { objekt: "medium", objekt_id: id, feld, wert });
      return id;
    }));
    const erstesBild = ids.find((id) => baum.medien.get(id).hat_vorschau);
    if (erstesBild && !quelleId && !baum.portraetVon.has(personId) && neu.length === 1) {
      geaendert({ blatt: true });
      melden("Hinzugefügt. Soll es als Porträt im Stammbaum erscheinen?", { text: "Als Porträt", tun: () => { baum.portraetSetzen(personId, erstesBild); geaendert({ blatt: true }); } });
    } else {
      geaendert({ blatt: true });
      melden(`${mehrzahl(neu.length, "Datei", "Dateien")} bei ${vollname(person(personId))} hinzugefügt.`);
    }
  }
  if (zuGross.length) melden(`Zu groß (über 50 MB): ${zuGross.map((d) => d.name).join(", ")}`);
}

function anhangWaehlen(quelleId = null) {
  const wahl = $("#anhangwahl");
  wahl.onchange = () => { const dateien = [...wahl.files]; wahl.value = ""; anhaengen(dateien, quelleId); };
  wahl.click();
}

/** Abspieler für Aufnahmen; die Zeitmarken springen zur passenden Stelle. */
function tonspieler(m) {
  const s = `ton${m.id}`;
  if (!adressen.has(s)) adressen.set(s, URL.createObjectURL(new Blob([z.baum.mediumBytes(m.id)], { type: m.typ.startsWith("audio/") ? m.typ : "audio/mpeg" })));
  const marken = markenVon(z.baum, m.id);
  return `<div class="sb-ton"><audio controls preload="metadata" src="${adressen.get(s)}"></audio>${marken.length ? `<ol class="sb-marken">${marken.map((x) => `<li><button class="sb-link" data-sprung="${x.s}">${uhr(x.s)}</button>${esc(x.text)}</li>`).join("")}</ol>` : ""}<button class="sb-knopf" data-mtun="marke">Marke an dieser Stelle setzen</button></div>`;
}
/** Aufnahmen aus dem Browser kennen ihre Länge nicht; einmal ans Ende springen, dann stimmt die Zeitleiste. */
dialog.addEventListener("loadedmetadata", (e) => {
  const t = e.target;
  if (t.tagName !== "AUDIO" || t.duration !== Infinity) return;
  t.addEventListener("durationchange", () => { t.currentTime = 0; }, { once: true });
  t.currentTime = 1e7;
}, true);
dialog.addEventListener("click", (e) => {
  const b = e.target.closest("[data-sprung]");
  if (!b) return;
  const t = $("audio", dialog);
  t.currentTime = Number(b.dataset.sprung);
  t.play().catch(() => { /* dann drückt man selbst auf Abspielen */ });
});

function mediumZeigen(id) {
  const m = z.baum.medien.get(id);
  if (!m) return;
  const bild = bildadresse(id, "daten");
  const andere = [...z.baum.personen.values()].filter((p) => !m.personen.includes(p.id));
  const quellen = z.baum.q(`SELECT id, titel, fundstelle FROM quelle WHERE person_id IN (${m.personen.map(Number).join(",") || 0}) ORDER BY id`);
  dialog.classList.add("ist-breit");
  dialog.innerHTML = `<div class="sb-medium" data-id="${id}">
    <div class="sb-medium__bild">${bild ? `<img src="${bild}" alt="${esc(mediumTitel(m))}">` : istTon(m) ? tonspieler(m) : `<span class="sb-dateiart">${esc(dateiart(m))}</span>`}</div>
    <div><h2 id="dialogTitel">${esc(mediumTitel(m))}</h2><p class="sb-leise">${esc(m.dateiname)}, ${groesse(m.groesse)}</p>
      <label class="sb-feld">Titel<input data-m="titel" value="${esc(m.titel)}"></label>
      <label class="sb-feld">Datum<input data-m="datum" value="${esc(m.datum)}" placeholder="z. B. um 1910"></label>
      <label class="sb-feld">Beschreibung<textarea data-m="beschreibung" placeholder="Wer, wo, zu welchem Anlass?">${esc(m.beschreibung)}</textarea></label>
      ${quellen.length ? `<label class="sb-feld">Gehört zur Quelle<select data-m="quelle_id"><option value="">Keine</option>${quellen.map((q) => `<option value="${q.id}"${q.id === m.quelle_id ? " selected" : ""}>${esc([q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "))}</option>`).join("")}</select></label>` : ""}
      <p class="sb-feld" style="margin-top:14px;color:var(--leise)">Zugeordnete Personen</p>
      ${m.personen.map((p) => `<div class="sb-zeile"><span>${esc(vollname(person(p)))}</span><span>${m.hat_vorschau ? `<button class="sb-loesen" data-portraet="${p}">${z.baum.portraetVon.get(p) === id ? "Porträt entfernen" : "Als Porträt"}</button>` : ""}${m.personen.length > 1 ? `<button class="sb-loesen" data-ab="${p}">Entfernen</button>` : ""}</span></div>`).join("")}
      ${andere.length ? `<label class="sb-feld">Weitere Person zuordnen<input data-m="person" list="medienpersonen" autocomplete="off" placeholder="Namen eintippen und auswählen"></label><datalist id="medienpersonen">${andere.slice(0, 3000).map((p) => `<option value="${esc(listenname(p))}">`).join("")}</datalist>` : ""}
      <p class="sb-feld" style="margin-top:14px;color:var(--leise)">Metadaten</p>${metablock("medium", id)}
      <div class="sb-dialog__fuss"><button class="sb-knopf sb-knopf--gefahr" data-mtun="weg">Löschen</button>${bild || m.typ === "application/pdf" ? '<button class="sb-knopf" data-mtun="lesen">Am Lesepult abschreiben</button>' : ""}${m.typ === "application/pdf" ? '<button class="sb-knopf" data-mtun="ansehen">In neuem Tab öffnen</button>' : ""}<button class="sb-knopf" data-mtun="laden">Herunterladen</button><button class="sb-knopf sb-knopf--haupt" data-mtun="zu">Fertig</button></div>
    </div></div>`;
  dialog.onclose = null;
  if (!dialog.open) dialog.showModal();
}

// Schnelleingabe: verteilt den Freitext beim Tippen auf die Felder.
dialog.addEventListener("input", (ereignis) => {
  if (ereignis.target.name !== "schnell") return;
  const feld = ereignis.target.form.elements;
  const p = freitextVerstehen(ereignis.target.value);
  for (const f of ["vorname", "nachname", "ehename", "geburt_datum", "geburt_ort", "taufe_datum", "taufe_ort", "tod_datum", "tod_ort", "begraebnis_datum", "begraebnis_ort", "beruf", "verstorben"]) feld[f].value = p[f] ?? "";
  const mehr = [["geboren in", p.geburt_ort], ["getauft", [p.taufe_datum, p.taufe_ort]], ["gestorben", [p.tod_datum, p.tod_ort]], ["begraben", [p.begraebnis_datum, p.begraebnis_ort]], ["Beruf", p.beruf]]
    .map(([t, w]) => [t, [w].flat().filter(Boolean).join(" ")]).filter(([, w]) => w).map(([t, w]) => `${t} ${w}`);
  $(".sb-erkannt", dialog).textContent = mehr.length ? `Außerdem erkannt: ${mehr.join(", ")}` : "";
});

dialog.addEventListener("change", (ereignis) => {
  const feld = ereignis.target;
  const id = Number(feld.closest(".sb-medium")?.dataset.id);
  if (id && feld.dataset.tabelle === "metadatum") { z.baum.setzen("metadatum", Number(feld.dataset.id), feld.dataset.feld, feld.value.trim()); geaendert(); return; }
  if (!id || !feld.dataset.m) return;
  if (feld.dataset.m === "person") {
    const nr = nummerAusListe(feld.value);
    if (!nr) return;
    z.baum.mediumVerknuepfen(id, nr);
    geaendert({ blatt: true });
    mediumZeigen(id);
    return;
  }
  z.baum.setzen("medium", id, feld.dataset.m, feld.dataset.m === "quelle_id" ? Number(feld.value) || null : feld.value.trim());
  geaendert({ blatt: true });
  $("#dialogTitel").textContent = mediumTitel(z.baum.medien.get(id));
});

dialog.addEventListener("click", (ereignis) => {
  const knopf = ereignis.target.closest("button");
  const id = Number(knopf?.closest(".sb-medium")?.dataset.id);
  if (!id) return;
  const m = z.baum.medien.get(id);
  const d = knopf.dataset;
  if (metaKlick(d)) return;
  if (d.portraet) { z.baum.portraetSetzen(Number(d.portraet), z.baum.portraetVon.get(Number(d.portraet)) === id ? null : id); geaendert({ blatt: true }); mediumZeigen(id); }
  else if (d.ab) { z.baum.mediumLoesen(id, Number(d.ab)); geaendert({ blatt: true }); mediumZeigen(id); }
  else if (d.mtun === "zu") dialog.close();
  else if (d.mtun === "marke") {
    const stelle = $("audio", dialog).currentTime;
    z.baum.einfuegen("metadatum", { objekt: "medium", objekt_id: id, feld: `Zeitmarke ${uhr(stelle)}`, wert: "Neue Marke" });
    geaendert({ blatt: true });
    mediumZeigen(id);
    $("audio", dialog).addEventListener("canplay", (e) => { if (e.target.duration !== Infinity) e.target.currentTime = stelle; }, { once: true });
    melden("Marke gesetzt. Den Text dazu änderst du unten bei den Metadaten.");
  }
  else if (d.mtun === "laden") herunterladen(z.baum.mediumBytes(id), m.dateiname, "application/octet-stream");
  else if (d.mtun === "lesen") { dialog.close(); pult.oeffnen(id); }
  else if (d.mtun === "ansehen") {
    const adresse = URL.createObjectURL(new Blob([z.baum.mediumBytes(id)], { type: "application/pdf" }));
    window.open(adresse, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(adresse), 60000);
  }
  else if (d.mtun === "weg") { dialog.close(); mitRueckweg(`„${mediumTitel(m)}“ gelöscht.`, () => z.baum.loeschen("medium", id)); }
});

function zeigeMedien() {
  const flaeche = $("#ansicht");
  const oben = $(".sb-liste", flaeche)?.scrollTop || 0;
  const alle = [...z.baum.medien.values()];
  const summe = alle.reduce((n, m) => n + m.groesse, 0);
  flaeche.innerHTML = `<div class="sb-liste"><h2>${alle.length ? `${mehrzahl(alle.length, "Anhang", "Anhänge")}, ${groesse(summe)}` : "Noch keine Bilder oder Dokumente"}</h2>
    <p>Fotos, Urkunden, Briefe und PDFs liegen direkt in deiner Stammbaum-Datei. Neue Dateien ordnet die Seite der gewählten Person zu${z.gewaehlt ? `, gerade ${esc(vollname(person(z.gewaehlt)))}` : ""}.</p>
    ${summe > 200 * 1048576 ? "<p>Die Datei ist inzwischen groß. Auf dem Handy kann das Öffnen lange dauern.</p>" : ""}
    ${z.gewaehlt ? '<div class="sb-knoepfe"><button class="sb-knopf" data-tun="anhang">Bild oder Dokument hinzufügen</button></div>' : ""}
    <div class="sb-kacheln sb-kacheln--gross">${alle.map((m) => kachel(m.id)).join("")}</div></div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
}

/* ---------- Listen ---------- */

function zeigePersonen() {
  const flaeche = $("#ansicht");
  const spalten = { name: "Name", geburt: "Geburt", tod: "Tod", quellen: "Quellen" };
  const wert = {
    name: (p) => `${p.nachname}\u0000${p.vorname}`, geburt: (p) => z.baum.geburtsjahr(p.id) ?? 9999,
    tod: (p) => z.baum.todesjahr(p.id) ?? 9999, quellen: (p) => z.baum.quellenzahl.get(p.id) || 0
  }[z.sortierung];
  const vergleich = new Intl.Collator("de").compare;
  const alle = [...z.baum.personen.values()].map((p) => [wert(p), p]).sort(([a], [b]) => (typeof a === "string" ? vergleich(a, b) : a - b)).map(([, p]) => p);
  const oben = $(".sb-liste", flaeche)?.scrollTop || 0;
  flaeche.innerHTML = `<div class="sb-liste"><h2>${mehrzahl(alle.length, "Person", "Personen")}</h2>
    <div class="sb-knoepfe"><button class="sb-knopf" data-tun="erste">Person ohne Verbindung anlegen</button></div>
    <table><thead><tr>${Object.entries(spalten).map(([s, text]) => `<th scope="col"${s === z.sortierung ? ' aria-sort="ascending"' : ""}><button data-sortiere="${s}">${text}</button></th>`).join("")}</tr></thead><tbody>
    ${alle.slice(0, 1000).map((p) => `<tr><td><button class="sb-link" data-person="${p.id}">${esc([p.nachname, p.vorname].filter(Boolean).join(", ") || "Unbekannter Name")}</button>${p.ehename && p.ehename !== p.nachname ? ` <span class="sb-leise">verh. ${esc(p.ehename)}</span>` : ""}</td><td>${esc([p.geburt_datum, p.geburt_ort].filter(Boolean).join(", "))}</td><td>${esc([p.tod_datum, p.tod_ort].filter(Boolean).join(", "))}</td><td>${z.baum.quellenzahl.get(p.id) || 0}</td></tr>`).join("")}
    </tbody></table>${alle.length > 1000 ? "<p>Angezeigt werden die ersten 1000. Alle anderen findest du über die Suche.</p>" : ""}</div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
}

function zeigeWeiter() {
  const flaeche = $("#ansicht");
  const zeile = (id, text) => `<li><button class="sb-link" data-person="${id}">${esc(vollname(person(id)))}</button> <span class="sb-leise">${esc(lebenszeit(person(id)))}</span>${text ? `<div>${esc(text)}</div>` : ""}</li>`;
  const fragenListe = z.baum.q("SELECT * FROM frage WHERE erledigt = 0 ORDER BY id");

  // Spitzenahnen: Vorfahren der Ausgangsperson, bei denen ein Elternteil fehlt.
  const vorfahren = [...vorfahrenAbstand(z.baum, z.mitte).keys()];
  const spitzen = vorfahren.map((id) => [id, ...z.baum.elternplaetze(id)]).filter(([, v, m]) => !v || !m).map(([id, v, m]) => [id, !v && !m ? "Beide Eltern fehlen" : v ? "Mutter fehlt" : "Vater fehlt"]);
  const auffaellig = [...z.baum.personen.keys()].map((id) => [id, z.baum.auffaelligkeiten(id)]).filter(([, h]) => h.length);
  const unbelegt = vorfahren.filter((id) => !z.baum.quellenzahl.get(id));
  const oben = $(".sb-liste", flaeche)?.scrollTop || 0;
  const kuerzen = (liste, bauen) => `<ul>${liste.slice(0, 200).map(bauen).join("")}</ul>${liste.length > 200 ? `<p>und ${liste.length - 200} weitere</p>` : ""}`;
  const abgelehnt = new Set(ablehnungen());
  const doppelt = doppelungen(z.baum, abgelehnt);
  const notiert = new Set(z.baum.q("SELECT person_id, text FROM frage").map((f) => `${f.person_id}|${f.text}`));
  if (z.vorschlagFuer === "person" && !z.gewaehlt) z.vorschlagFuer = "alle";
  z.vorschlagsliste = (z.vorschlagFuer === "person" ? fragenZu(z.baum, z.gewaehlt) : fragenVorschlagen(z.baum, z.mitte)).filter((f) => !abgelehnt.has(f.schluessel) && !notiert.has(`${f.person_id}|${f.text}`));
  const vorschlaege = z.vorschlagsliste.slice(0, z.vorschlaege);
  flaeche.innerHTML = `<div class="sb-liste">
    <h2>Forschungsfragen formulieren lassen</h2><p>Die Seite leitet Fragen aus den Lücken in deinem Stammbaum ab und schlägt vor, wo du suchen kannst. Was du übernimmst, landet bei den offenen Fragen.</p>
    <div class="sb-knoepfe"><label class="sb-inline">Vorschläge für <select id="vorschlagFuer"><option value="alle"${z.vorschlagFuer === "alle" ? " selected" : ""}>alle Vorfahren</option>${z.gewaehlt ? `<option value="person"${z.vorschlagFuer === "person" ? " selected" : ""}>nur ${esc(textKuerzen(vollname(person(z.gewaehlt)), 30))}</option>` : ""}</select></label><button class="sb-knopf" data-tun="ki">Mit einer KI weiterdenken</button></div>
    ${vorschlaege.length ? `<ul>${vorschlaege.map((f, i) => `<li class="sb-vorschlag"><p>${esc(f.text)}</p><p class="sb-leise">${esc(f.hinweis)}</p><div class="sb-knoepfe"><button class="sb-knopf" data-uebernehme="${i}">Übernehmen</button><button class="sb-loesen" data-lehneab="${i}">Passt nicht</button></div></li>`).join("")}</ul>` : "<p>Keine weiteren Vorschläge. Neue entstehen, sobald du Daten ergänzt.</p>"}
    <div class="sb-knoepfe">${z.vorschlagsliste.length > z.vorschlaege ? `<button class="sb-link" data-tun="mehr-vorschlaege">Weitere zeigen (${z.vorschlagsliste.length - z.vorschlaege})</button>` : ""}${abgelehnt.size ? `<button class="sb-link" data-tun="ablehnung-zurueck">Abgelehnte wieder zeigen (${abgelehnt.size})</button>` : ""}</div>
    ${werk.protokollblock()}
    <h2>Offene Fragen</h2>${fragenListe.length ? `<ul>${fragenListe.map((f) => `<li>${fragezeile(f)}<button class="sb-link" data-person="${f.person_id}">${esc(vollname(person(f.person_id)))}</button></li>`).join("")}</ul>` : "<p>Keine offenen Fragen. Du notierst sie im Personenblatt, damit du beim nächsten Mal weißt, wo du weitermachen wolltest.</p>"}
    ${doppelt.length ? `<h2>Vielleicht doppelt eingetragen</h2><p>Beim Zusammenführen bleiben Quellen, Fotos und Verwandte erhalten. Abweichende Angaben kommen in die Notiz.</p>${kuerzen(doppelt, (d) => `<li><div><button class="sb-link" data-person="${d.a}">${esc(langname(person(d.a)))}</button> <span class="sb-leise">${esc(lebenszeit(person(d.a)))}</span></div><div><button class="sb-link" data-person="${d.b}">${esc(langname(person(d.b)))}</button> <span class="sb-leise">${esc(lebenszeit(person(d.b)))}</span></div><p class="sb-leise">${esc(d.gruende.join(", "))}</p><div class="sb-knoepfe"><button class="sb-knopf" data-vereine="${d.a}-${d.b}">Zusammenführen</button><button class="sb-loesen" data-verschieden="${d.schluessel}">Verschiedene Personen</button></div></li>`)}` : ""}
    <h2>Hier endet die Linie</h2><p>Vorfahren von ${esc(z.mitte ? vollname(person(z.mitte)) : "niemandem")}, bei denen mindestens ein Elternteil fehlt.</p>${kuerzen(spitzen, ([id, text]) => zeile(id, text))}
    <h2>Widersprüche in den Daten</h2>${auffaellig.length ? kuerzen(auffaellig, ([id, h]) => zeile(id, h.join(" "))) : "<p>Keine gefunden. Geprüft werden Lebensdauer und Alter der Eltern, jeweils auf das Jahr genau.</p>"}
    <h2>Ohne Quelle</h2>${unbelegt.length ? `<p>${mehrzahl(unbelegt.length, "Vorfahre ist", "Vorfahren sind")} noch nicht belegt.</p>${kuerzen(unbelegt, (id) => zeile(id))}` : "<p>Alle Vorfahren haben mindestens eine Quelle.</p>"}
  </div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
}

const fragezeile = (f) => `<div class="sb-frageblock"><div class="sb-frage${f.erledigt ? " ist-erledigt" : ""}"><input type="checkbox" id="frage${f.id}-${z.fragenNr = (z.fragenNr || 0) + 1}" data-frage="${f.id}"${f.erledigt ? " checked" : ""}><label for="frage${f.id}-${z.fragenNr}">${esc(f.text)}</label>${f.erledigt ? `<button class="sb-loesen" data-weg="frage" data-id="${f.id}">Löschen</button>` : ""}</div>${f.hinweis ? `<p class="sb-leise">${esc(f.hinweis)}</p>` : ""}${f.erledigt ? eingabe("frage", f.id, "ergebnis", "Ergebnis", f.ergebnis, 'placeholder="Was hast du herausgefunden?"') : ""}</div>`;

const ablehnungen = () => { try { const l = JSON.parse(z.baum.info("abgelehnt") || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };

function kopierknopf() {
  $("#kiKopieren").addEventListener("click", async (e) => {
    const feld = $("#kiText");
    try { await navigator.clipboard.writeText(feld.value); e.target.textContent = "Kopiert"; } catch { feld.select(); e.target.textContent = "Markiert, bitte mit Strg+C kopieren"; }
  });
}

async function kiDialog() {
  const alle = [...vorfahrenAbstand(z.baum, z.mitte).keys()];
  const nurPerson = z.vorschlagFuer === "person";
  const nahe = nurPerson ? [z.gewaehlt, ...(z.baum.elternVon.get(z.gewaehlt) || []).map((e) => e.id), ...(z.baum.kinderVon.get(z.gewaehlt) || []).map((e) => e.id), ...(z.baum.partnerVon.get(z.gewaehlt) || []).map((e) => e.partner)] : alle.slice(0, 60);
  const auftrag = kiAuftrag(z.baum, [...new Set(nahe)]);
  if (!auftrag.anzahl) { melden("Dafür fehlen verstorbene Personen. Möglicherweise Lebende gibt die Seite nicht in den Text."); return; }
  const warten = fragen({
    titel: "Mit einer KI weiterdenken", knopf: "Fragen übernehmen", breit: true,
    inhalt: `<p>Kopiere den Text in ein KI-Programm deiner Wahl und füge die Antwort unten ein. Die Seite selbst sendet nichts.</p>
      <label class="sb-feld">1. Auftrag, du kannst ihn vorher anpassen<textarea id="kiText" rows="9">${esc(auftrag.text)}</textarea></label>
      <p class="sb-leise">${mehrzahl(auftrag.anzahl, "Person", "Personen")} enthalten.${auftrag.ausgelassen ? ` ${mehrzahl(auftrag.ausgelassen, "möglicherweise lebende Person fehlt", "möglicherweise lebende Personen fehlen")} absichtlich.` : ""} Prüfe deine eigenen Notizen darin auf Privates.</p>
      <div class="sb-knoepfe"><button type="button" class="sb-knopf" id="kiKopieren">Auftrag kopieren</button></div>
      <label class="sb-feld">2. Antwort der KI<textarea name="antwort" rows="6" placeholder="Nr. 12 | Frage | Wo ich suchen kann"></textarea></label>
      <p class="sb-leise">KI-Antworten können falsche Archive oder Bestände nennen. Prüfe die Hinweise, bevor du dich darauf verlässt.</p>`,
    senden: ({ antwort }) => {
      const liste = kiAntwortLesen(z.baum, antwort, nurPerson ? z.gewaehlt : z.mitte);
      if (!liste.length) throw new Error("Darin war keine Frage zu erkennen. Erwartet wird eine Frage je Zeile.");
      return liste;
    }
  });
  kopierknopf();
  const liste = await warten;
  if (!liste) return;
  z.baum.transaktion(() => liste.forEach((f) => z.baum.einfuegen("frage", f)));
  geaendert({ blatt: true });
  melden(`${mehrzahl(liste.length, "Frage", "Fragen")} übernommen.`);
}

/* ---------- Personenblatt ---------- */

const BEZUEGE = ["", "Name", "Geburt", "Taufe", "Heirat", "Tod", "Begräbnis", "Beruf", "Abstammung"];
const EINGABEHILFE = { nachname: "nachnamen", ehename: "nachnamen", beruf: "berufe", ort: "orte" };
const eingabe = (tabelle, id, feld, text, wert, mehr = "") => {
  const liste = EINGABEHILFE[feld] || (feld.endsWith("_ort") ? "orte" : "");
  return `<label class="sb-feld">${text}<input data-tabelle="${tabelle}" data-id="${id}" data-feld="${feld}" value="${esc(wert)}" autocomplete="off"${liste ? ` list="${liste}"` : ""} ${mehr}></label>`;
};
const auswahl = (tabelle, id, feld, text, wert, moeglich) => `<label class="sb-feld">${text}<select data-tabelle="${tabelle}" data-id="${id}" data-feld="${feld}">${(moeglich.some(([w]) => w === wert) ? moeglich : [...moeglich, [wert, wert]]).map(([w, t]) => `<option value="${esc(w)}"${w === wert ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
const warnkasten = (id) => z.baum.auffaelligkeiten(id).map((h) => `<p>${esc(h)}</p>`).join("");

function quellenblock(q) {
  const adresse = /^https?:\/\//i.test(q.url) ? `<a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">Digitalisat öffnen</a>` : "";
  const scans = [...z.baum.medien.values()].filter((m) => m.quelle_id === q.id);
  return `<details class="sb-quelle" data-quelle="${q.id}"><summary>${esc(q.titel || "Neue Quelle")}${q.fundstelle ? `, ${esc(q.fundstelle)}` : ""}${q.bezug ? ` <span class="sb-leise">(${esc(q.bezug)})</span>` : ""}</summary>
    ${eingabe("quelle", q.id, "titel", "Titel, z. B. Kirchenbuch oder Archivbestand", q.titel)}
    <div class="sb-paar">${eingabe("quelle", q.id, "fundstelle", "Signatur, Seite, Nr.", q.fundstelle)}${auswahl("quelle", q.id, "bezug", "Belegt", q.bezug, BEZUEGE.map((b) => [b, b || "Allgemein"]))}</div>
    ${eingabe("quelle", q.id, "url", "Internetadresse", q.url, 'type="url" placeholder="https://"')}
    <label class="sb-feld">Wortlaut oder Abschrift<textarea data-tabelle="quelle" data-id="${q.id}" data-feld="wortlaut">${esc(q.wortlaut)}</textarea></label>
    <details class="sb-weitere"><summary>Weitere Metadaten</summary>${metablock("quelle", q.id)}</details>
    ${scans.length ? `<div class="sb-kacheln">${scans.map((m) => kachel(m.id)).join("")}</div>` : ""}
    <div class="sb-knoepfe"><button class="sb-knopf" data-scan="${q.id}">Scan hinzufügen</button></div>
    <div class="sb-zeile">${adresse || "<span></span>"}<button class="sb-loesen" data-weg="quelle" data-id="${q.id}">Quelle löschen</button></div></details>`;
}

const ENDEN = [["", "Kein Ende eingetragen"], ["geschieden", "Geschieden"], ["getrennt", "Getrennt"], ["annulliert", "Annulliert"], ["verwitwet", "Durch Tod beendet"]];

/** Eine Beziehung mit ihren Kindern. Bei mehreren Ehen wird gezählt. */
function familienblock(id, f, nummer, ehen) {
  const kinder = f.kinder.map((k) => `<div class="sb-zeile"><span><button class="sb-link" data-person="${k.id}">${esc(langname(person(k.id)))}</button> <span class="sb-leise">${esc([z.baum.geburtsjahr(k.id), k.art === "leiblich" ? "" : k.art].filter(Boolean).join(", "))}</span></span><button class="sb-loesen" data-loese="${k.id}-${id}">Verbindung lösen</button></div>`).join("");
  const name = f.partner ? `<button class="sb-link" data-person="${f.partner}">${esc(langname(person(f.partner)))}</button>` : "Anderer Elternteil unbekannt";
  const e = f.ehe;
  if (!e) return `<div class="sb-familie"><h4>${f.partner ? "Gemeinsame Kinder, keine Beziehung eingetragen" : "Weitere Kinder"}</h4><div class="sb-zeile"><span>${name}</span>${f.partner ? `<button class="sb-loesen" data-beziehung="${id}-${f.partner}">Beziehung eintragen</button>` : ""}</div>${kinder}</div>`;
  const ende = { geschieden: "Scheidung", getrennt: "Trennung", annulliert: "Annullierung", verwitwet: "Ende" }[e.ende_art];
  return `<div class="sb-familie"><h4>${e.art === "Ehe" && ehen > 1 ? `${nummer}. Ehe` : esc(e.art)}</h4>
    <div class="sb-zeile"><span>${name}</span><button class="sb-loesen" data-weg="partnerschaft" data-id="${e.id}">Eintrag löschen</button></div>
    <div class="sb-paar">${auswahl("partnerschaft", e.id, "art", "Art", e.art, [["Ehe", "Ehe"], ["Partnerschaft", "Partnerschaft"], ["Verlobung", "Verlobung"]])}${auswahl("partnerschaft", e.id, "ende_art", "Ende", e.ende_art, ENDEN)}</div>
    <div class="sb-paar sb-paar--ort">${eingabe("partnerschaft", e.id, "datum", e.art === "Ehe" ? "Heirat" : "Beginn", e.datum)}${eingabe("partnerschaft", e.id, "ort", "Ort", e.ort)}</div>
    ${ende || e.ende_datum ? `<div class="sb-paar sb-paar--ort">${eingabe("partnerschaft", e.id, "ende_datum", ende || "Ende", e.ende_datum)}<span></span></div>` : ""}
    ${kinder ? `<p class="sb-leise">Kinder</p>${kinder}` : ""}</div>`;
}

function zeigeBlatt() {
  const blatt = $("#blatt");
  if (!blatt) return;
  const p = z.gewaehlt && person(z.gewaehlt);
  if (!p) { blatt.innerHTML = '<p class="sb-leise">Wähle eine Person im Stammbaum.</p>'; return; }
  const offeneQuellen = new Set([...blatt.querySelectorAll("details[data-quelle][open]")].map((d) => Number(d.dataset.quelle)));
  const gleichePerson = blatt.dataset.person === String(p.id);
  const oben = gleichePerson && blatt.dataset.art === String(z.bearbeiten) ? blatt.scrollTop : 0;
  blatt.dataset.person = p.id;
  blatt.dataset.art = z.bearbeiten;
  if (!z.bearbeiten) {
    blatt.innerHTML = lesansicht(hilfen, p);
    blatt.scrollTop = oben;
    vorschlagslisten();
    return;
  }
  const link = (id, zusatz = "") => `<button class="sb-link" data-person="${id}">${esc(langname(person(id)))}</button>${zusatz}`;
  const eltern = z.baum.elternVon.get(p.id) || [];
  const familien = z.baum.familien(p.id);
  const medien = z.baum.medienVon.get(p.id) || [];
  const bild = portraet(p.id);
  const geschwister = z.baum.geschwister(p.id);
  const artText = (art) => (art === "leiblich" ? "" : ` <span class="sb-leise">(${esc(art)})</span>`);
  const quellen = z.baum.q("SELECT * FROM quelle WHERE person_id = ? ORDER BY id", [p.id]);
  const fragenListe = z.baum.q("SELECT * FROM frage WHERE person_id = ? ORDER BY erledigt, id", [p.id]);
  const datumOrt = (feld, text) => `<div class="sb-paar sb-paar--ort">${eingabe("person", p.id, `${feld}_datum`, text, p[`${feld}_datum`])}${eingabe("person", p.id, `${feld}_ort`, "Ort", p[`${feld}_ort`])}</div>`;
  const warnung = warnkasten(p.id);
  const plaetze = z.baum.elternplaetze(p.id);
  const bio = [...z.baum.artikel.values()].find((a) => a.person_id === p.id);
  const erwaehnt = [...z.baum.artikel.values()].filter((a) => a.person_id !== p.id && verweise(a.text, "Person").includes(p.id));
  const bezug = z.mitte && z.mitte !== p.id ? verwandtschaft(z.baum, z.mitte, p.id) : null;
  const schaetzung = geburtSchaetzen(z.baum, p.id);

  blatt.innerHTML = `
    <div class="sb-blatt__kopf">${bild ? `<button class="sb-portraet" data-medium="${z.baum.portraetVon.get(p.id)}" aria-label="Porträt ansehen"><img src="${bild}" alt="Porträt von ${esc(vollname(p))}"></button>` : ""}<h2 id="blattname">${esc(langname(p))}</h2><button class="sb-knopf sb-knopf--haupt" data-tun="fertig">Fertig</button></div>
    <p class="sb-bezug">${p.id === z.mitte ? "Ausgangsperson dieses Stammbaums" : bezug ? `${esc(bezug.wort)} <span class="sb-leise">aus Sicht von ${esc(vollname(person(z.mitte)))}</span>` : `<span class="sb-leise">Keine Verbindung zu ${esc(vollname(person(z.mitte)))} bekannt</span>`}</p>
    <div class="sb-warnung" id="warnung"${warnung ? "" : " hidden"}>${warnung}</div>
    <h3>Lebensdaten</h3>
    <div class="sb-paar">${eingabe("person", p.id, "vorname", "Vornamen", p.vorname)}${eingabe("person", p.id, "nachname", "Geburtsname (Mädchenname)", p.nachname)}</div>
    <div class="sb-paar">${eingabe("person", p.id, "ehename", "Ehename, falls anders", p.ehename)}${auswahl("person", p.id, "geschlecht", "Geschlecht", p.geschlecht, [["", "Unbekannt"], ["w", "Weiblich"], ["m", "Männlich"], ["d", "Divers"]])}</div>
    ${schaetzung ? `<div class="sb-tipp"><p>Vermutlich zwischen ${schaetzung.von} und ${schaetzung.bis} geboren, abgeleitet aus: ${schaetzung.gruende.join(", ")}.</p><button class="sb-link" data-schaetzung="zwischen ${schaetzung.von} und ${schaetzung.bis}">Als Geburtsangabe eintragen</button></div>` : ""}
    ${datumOrt("geburt", "Geboren")}${datumOrt("taufe", "Getauft")}${datumOrt("tod", "Gestorben")}${datumOrt("begraebnis", "Begraben")}
    <label class="sb-haken"><input type="checkbox" data-tabelle="person" data-id="${p.id}" data-feld="verstorben"${p.verstorben ? " checked" : ""}>Verstorben, auch wenn das Datum fehlt</label>
    <p class="sb-leise" style="margin-top:8px;font-size:.86rem">Ungenaue Angaben sind erlaubt: „um 1780“, „vor 1802“, „zwischen 1810 und 1815“.</p>
    <div style="margin-top:10px">${eingabe("person", p.id, "beruf", "Beruf, Stand", p.beruf)}</div>
    <h3>Widersprüchliche Angaben</h3>${aussagenblock(p)}
    <h3>Ereignisse</h3>
    ${(z.baum.ereignisseVon.get(p.id) || []).map(({ ereignis: e, rolle }) => `<div><button class="sb-link" data-zum-ereignis="${e.id}">${esc([e.datum, rolle === "Hauptperson" ? e.art : `${rolle} bei ${e.art}`].filter(Boolean).join(" "))}</button></div>`).join("")}
    <div class="sb-knoepfe"><button class="sb-knopf" data-tun="ereignis-neu">Ereignis ergänzen</button></div>
    <h3>Biographie</h3>
    ${bio ? `<p>${esc(kurzfassung(z.baum, bio, 220)) || '<span class="sb-leise">Noch kein Text.</span>'}</p><div class="sb-knoepfe"><button class="sb-knopf" data-artikel="${bio.id}">Lesen</button><button class="sb-knopf" data-biographie="${p.id}">Bearbeiten</button></div>` : `<div class="sb-knoepfe"><button class="sb-knopf" data-biographie="${p.id}">Biographie schreiben</button></div>`}
    ${erwaehnt.length ? `<p class="sb-leise" style="margin-top:10px">Kommt vor in</p>${erwaehnt.map((a) => `<div><button class="sb-link" data-artikel="${a.id}">${esc(a.titel || "Ohne Titel")}</button></div>`).join("")}` : ""}
    <h3>Weitere Angaben</h3>${metablock("person", p.id)}
    <h3>Familie</h3>
    <dl class="sb-verwandt">
      ${eltern.length ? `<dt>Eltern</dt>${eltern.map((e) => `<dd class="sb-zeile"><span>${link(e.id, artText(e.art))}</span><button class="sb-loesen" data-loese="${p.id}-${e.id}">Verbindung lösen</button></dd>`).join("")}` : ""}
    </dl>
    ${familien.map((f, i) => familienblock(p.id, f, familien.slice(0, i + 1).filter((g) => g.ehe?.art === "Ehe").length, familien.filter((g) => g.ehe?.art === "Ehe").length)).join("")}
    <dl class="sb-verwandt">
      ${geschwister.length ? `<dt>Geschwister und Halbgeschwister</dt>${geschwister.map((g) => `<dd>${link(g)}</dd>`).join("")}` : ""}
    </dl>
    <div class="sb-knoepfe">${plaetze[0] ? "" : `<button class="sb-knopf" data-ergaenze="vater" data-id="${p.id}">Vater ergänzen</button>`}${plaetze[1] ? "" : `<button class="sb-knopf" data-ergaenze="mutter" data-id="${p.id}">Mutter ergänzen</button>`}<button class="sb-knopf" data-ergaenze="partner" data-id="${p.id}">${familien.some((f) => f.ehe) ? "Weitere Ehe oder Beziehung" : "Ehe oder Beziehung ergänzen"}</button><button class="sb-knopf" data-ergaenze="kind" data-id="${p.id}">Kind ergänzen</button></div>
    ${z.baum.personen.size > 2 ? `<label class="sb-feld" style="margin-top:14px">Wie verwandt mit …<input id="verwandtMit" list="alleNamen" autocomplete="off" placeholder="Namen eintippen und auswählen"></label><p id="verwandtAntwort" role="status"></p>` : ""}
    <h3>Bilder und Dokumente</h3>
    ${medien.length ? `<div class="sb-kacheln">${medien.map(kachel).join("")}</div>` : '<p class="sb-leise">Fotos, Urkunden, Briefe oder PDFs. Du kannst sie auch einfach ins Fenster ziehen.</p>'}
    <div class="sb-knoepfe"><button class="sb-knopf" data-tun="anhang">Bild oder Dokument hinzufügen</button></div>
    <h3>Quellen</h3>
    ${quellen.map(quellenblock).join("") || '<p class="sb-leise">Noch nichts belegt.</p>'}
    <div class="sb-knoepfe"><button class="sb-knopf" data-tun="quelle-neu">Quelle ergänzen</button></div>
    <h3>Offene Fragen</h3>
    ${fragenListe.map(fragezeile).join("")}
    <form class="sb-frageform" data-form="frage"><input name="text" aria-label="Neue Frage" placeholder="Was willst du noch klären?" autocomplete="off"><button class="sb-knopf">Notieren</button></form>
    <h3>Notizen</h3>
    <label class="sb-feld">Alles, was sonst wichtig ist<textarea data-tabelle="person" data-id="${p.id}" data-feld="notiz">${esc(p.notiz)}</textarea></label>
    ${p.geaendert ? `<p class="sb-leise" style="margin-top:18px;font-size:.84rem">Angelegt am ${new Date(`${(p.angelegt || p.geaendert).replace(" ", "T")}Z`).toLocaleDateString("de-DE")}, zuletzt geändert am ${new Date(`${p.geaendert.replace(" ", "T")}Z`).toLocaleDateString("de-DE")}</p>` : ""}
    <div class="sb-knoepfe" style="margin-top:28px"><button class="sb-knopf sb-knopf--gefahr" data-tun="person-weg">Person löschen</button></div>`;
  blatt.querySelectorAll("details[data-quelle]").forEach((d) => { d.open = offeneQuellen.has(Number(d.dataset.quelle)); });
  blatt.scrollTop = oben;
  vorschlagslisten();
}

/** Bereits benutzte Orte, Namen und Berufe als Eingabehilfe, häufigste zuerst. */
function vorschlagslisten() {
  const zaehlen = (felder) => {
    const n = new Map();
    for (const p of z.baum.personen.values()) for (const f of felder) if (p[f]) n.set(p[f], (n.get(p[f]) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 400).map(([w]) => `<option value="${esc(w)}">`).join("");
  };
  let kasten = $("#vorschlagslisten");
  if (!kasten) { kasten = document.createElement("div"); kasten.id = "vorschlagslisten"; kasten.hidden = true; document.body.append(kasten); }
  kasten.innerHTML = `<datalist id="orte">${zaehlen(["geburt_ort", "taufe_ort", "tod_ort", "begraebnis_ort"])}</datalist><datalist id="nachnamen">${zaehlen(["nachname", "ehename"])}</datalist><datalist id="berufe">${zaehlen(["beruf"])}</datalist><datalist id="alleNamen">${[...z.baum.personen.values()].slice(0, 3000).map((a) => `<option value="${esc(listenname(a))}">`).join("")}</datalist>`;
}

/** Merkt sich die angesehenen Personen zum Vor- und Zurückblättern. */
function verlaufMerken(id) {
  if (!id || z.verlauf[z.verlaufsort] === id) return;
  z.verlauf = [...z.verlauf.slice(0, z.verlaufsort + 1), id].slice(-60);
  z.verlaufsort = z.verlauf.length - 1;
}
function blaettern(richtung) {
  let ort = z.verlaufsort + richtung;
  while (z.verlauf[ort] && !z.baum.personen.has(z.verlauf[ort])) ort += richtung;
  if (!z.verlauf[ort]) return;
  z.verlaufsort = ort;
  waehlen(z.verlauf[ort], { zeigen: true });
}
const lesezeichen = () => { try { const l = JSON.parse(z.baum.info("lesezeichen") || "[]"); return Array.isArray(l) ? l.filter((id) => z.baum.personen.has(id)) : []; } catch { return []; } };

function waehlen(id, { zeigen = false } = {}) {
  if (!z.baum.personen.has(id)) return;
  if (z.gewaehlt !== id) z.bearbeiten = immerBearbeiten();
  z.gewaehlt = id;
  verlaufMerken(id);
  zeigeBlatt();
  document.body.classList.add("blatt-offen");
  if (z.ansicht === "erzaehlen") erzaehler.gewaehlt();
  if (z.ansicht === "medien" || z.ansicht === "ereignisse" || (z.ansicht === "artikel" && !z.artikel) || (z.ansicht === "weiter" && z.vorschlagFuer === "person")) zeigeAnsicht();
  if (z.ansicht !== "baum") return;
  document.querySelectorAll(".sb-baum [data-person]").forEach((k) => k.classList.toggle("ist-gewaehlt", Number(k.dataset.person) === id));
  if (zeigen) $(`.sb-baum [data-person="${id}"]`)?.scrollIntoView({ block: "center", inline: "center" });
}

/* ---------- Ergänzen und Löschen ---------- */

function namensfelder({ nachname = "", geschlecht = "" } = {}) {
  return `<label class="sb-feld">Schnelleingabe, füllt die Felder darunter<input name="schnell" autocomplete="off" placeholder="Anna Muster geb. Probst, * 1872 Freyburg, † 1935"></label>
    <p class="sb-erkannt sb-leise" role="status"></p>${["geburt_ort", "taufe_datum", "taufe_ort", "tod_datum", "tod_ort", "begraebnis_datum", "begraebnis_ort", "beruf", "verstorben"].map((f) => `<input type="hidden" name="${f}">`).join("")}
    <div class="sb-paar" style="margin-top:14px"><label class="sb-feld">Vornamen<input name="vorname" autocomplete="off" autofocus></label><label class="sb-feld">Geburtsname (Mädchenname)<input name="nachname" list="nachnamen" autocomplete="off" value="${esc(nachname)}"></label></div>
    <label class="sb-feld" style="margin-bottom:12px">Ehename, falls anders<input name="ehename" list="nachnamen" autocomplete="off"></label>
    <div class="sb-paar"><label class="sb-feld">Geboren<input name="geburt_datum" autocomplete="off" placeholder="z. B. um 1850"></label><label class="sb-feld">Geschlecht<select name="geschlecht">${[["", "Unbekannt"], ["w", "Weiblich"], ["m", "Männlich"], ["d", "Divers"]].map(([w, t]) => `<option value="${w}"${w === geschlecht ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>`;
}

function personPruefen(w) {
  const text = (f) => (w[f] || "").trim();
  if (!text("vorname") && !text("nachname") && !text("ehename")) throw new Error("Trage mindestens einen Namen ein.");
  const felder = ["vorname", "nachname", "ehename", "geschlecht", "geburt_datum", "geburt_ort", "taufe_datum", "taufe_ort", "tod_datum", "tod_ort", "begraebnis_datum", "begraebnis_ort", "beruf"];
  return { ...Object.fromEntries(felder.map((f) => [f, text(f)])), verstorben: w.verstorben ? 1 : 0 };
}

const listenname = (a) => `${langname(a)}${lebenszeit(a) ? `, ${lebenszeit(a)}` : ""} (Nr. ${a.id})`;
const nummerAusListe = (text) => { const nr = Number(text.match(/\(Nr\. (\d+)\)\s*$/)?.[1]); return z.baum.personen.has(nr) ? nr : null; };

/** Verbindet eine neue oder vorhandene Person mit `id`. */
async function ergaenzen(rolle, id) {
  const p = person(id);
  const partner = z.baum.partnerVon.get(id) || [];
  const vorgabe = {
    vater: { nachname: p.nachname, geschlecht: "m" }, mutter: { geschlecht: "w" },
    partner: { geschlecht: { m: "w", w: "m" }[p.geschlecht] || "" }, kind: { nachname: p.geschlecht === "w" ? p.ehename || person(partner[0]?.partner)?.nachname || p.nachname : p.nachname }
  }[rolle];
  const titel = { vater: "Vater", mutter: "Mutter", partner: "Ehe oder Beziehung", kind: "Kind" }[rolle];
  const abstammung = rolle !== "partner";
  const andere = [...z.baum.personen.values()].filter((a) => a.id !== id);

  const ergebnis = await fragen({
    titel: `${titel} von ${vollname(p)} ergänzen`, knopf: "Ergänzen",
    inhalt: `${namensfelder(vorgabe)}
      ${abstammung ? `<label class="sb-feld">Verhältnis<select name="art"><option value="leiblich">Leiblich</option><option value="adoptiert">Adoptiert</option><option value="Pflegekind">Pflegekind</option></select></label>` : ""}
      ${rolle === "partner" ? `<div class="sb-paar" style="margin-top:12px"><label class="sb-feld">Art<select name="beziehung"><option>Ehe</option><option>Partnerschaft</option><option>Verlobung</option></select></label><label class="sb-feld">Heirat oder Beginn<input name="datum" autocomplete="off"></label></div>
        <label class="sb-feld">Ort<input name="ort" autocomplete="off"></label>
        <div class="sb-paar" style="margin-top:12px"><label class="sb-feld">Ende<select name="ende_art">${ENDEN.map(([w, t]) => `<option value="${w}">${t}</option>`).join("")}</select></label><label class="sb-feld">Ende am<input name="ende_datum" autocomplete="off"></label></div>` : ""}
      ${rolle === "kind" && partner.length ? `<label class="sb-feld">Anderer Elternteil<select name="zweiter">${[...new Set(partner.map((e) => e.partner))].map((n) => `<option value="${n}">${esc(vollname(person(n)))}</option>`).join("")}<option value="">Unbekannt</option></select></label>` : ""}
      ${andere.length ? `<div class="sb-oder"><label class="sb-feld">Oder eine Person aus diesem Stammbaum<input name="vorhanden" list="personenliste" autocomplete="off" placeholder="Namen eintippen und auswählen"></label><datalist id="personenliste">${andere.slice(0, 3000).map((a) => `<option value="${esc(listenname(a))}">`).join("")}</datalist></div>` : ""}`,
    senden: (werte) => {
      let ziel = null;
      if (werte.vorhanden?.trim()) {
        const nr = nummerAusListe(werte.vorhanden);
        if (!nr || nr === id) throw new Error("Wähle die vorhandene Person aus der Vorschlagsliste aus oder leere das Feld.");
        ziel = nr;
      }
      const neu = ziel ? null : personPruefen(werte);
      return z.baum.transaktion(() => {
        ziel ??= z.baum.einfuegen("person", neu);
        z.baum.laden();
        const zweiter = Number(werte.zweiter) || null;
        if (rolle === "kind") {
          z.baum.elternteilVerbinden(ziel, id, werte.art);
          if (zweiter && !(z.baum.elternVon.get(ziel) || []).some((e) => e.id === zweiter)) z.baum.elternteilVerbinden(ziel, zweiter, werte.art);
        } else if (rolle === "partner") {
          if (partner.some((e) => e.partner === ziel && !e.ende_art)) throw new Error("Diese beiden sind bereits verbunden. Trage zuerst das Ende der bisherigen Beziehung ein, wenn sie erneut geheiratet haben.");
          z.baum.einfuegen("partnerschaft", { person_a: id, person_b: ziel, art: werte.beziehung, datum: werte.datum.trim(), ort: werte.ort.trim(), ende_art: werte.ende_art, ende_datum: werte.ende_datum.trim() });
        } else {
          z.baum.elternteilVerbinden(id, ziel, werte.art);
        }
        return { id: ziel };
      });
    }
  });
  if (!ergebnis) return;
  z.gewaehlt = ergebnis.id;
  z.bearbeiten = true;
  geaendert({ blatt: true });
  waehlen(ergebnis.id, { zeigen: true });
}

async function ersteAnlegen() {
  const werte = await fragen({ titel: "Person anlegen", knopf: "Anlegen", inhalt: namensfelder(), senden: personPruefen });
  if (!werte) return;
  const id = z.baum.einfuegen("person", werte);
  if (!z.mitte) { z.mitte = id; z.baum.setInfo("mittelpunkt", id); }
  geaendert();
  waehlen(id);
  z.bearbeiten = true;
  zeigeBlatt();
}

/** Führt eine Löschung aus und bietet an, den Zustand davor zurückzuholen. */
function mitRueckweg(text, aufgabe) {
  aufgabe();
  bilderLeeren();
  geaendert({ blatt: true });
  const { baum } = z;
  const schritt = baum.schritte[baum.schritte.length - 1];
  melden(text, {
    text: "Rückgängig",
    tun: () => {
      if (z.baum === baum && baum.schritte[baum.schritte.length - 1] === schritt) zurueckOderVor("rueckgaengig");
      else melden("Seitdem hat sich etwas geändert. Mit Strg+Z gehst du Schritt für Schritt zurück.");
    }
  });
}

/** Geht im Verlauf einen Schritt zurück oder wieder vor. */
function zurueckOderVor(richtung) {
  textMerken();
  let schritt;
  try { schritt = z.baum[richtung](); } catch (fehler) { melden(`Das hat nicht geklappt: ${fehler.message}`); return; }
  if (!schritt) { melden(richtung === "rueckgaengig" ? "Es gibt nichts rückgängig zu machen." : "Es gibt nichts zu wiederholen."); return; }
  bilderLeeren();
  const gemerkt = Number(z.baum.info("mittelpunkt"));
  z.mitte = z.baum.personen.has(gemerkt) ? gemerkt : [...z.baum.personen.keys()][0] ?? null;
  if (!z.baum.personen.has(z.gewaehlt)) z.gewaehlt = z.mitte;
  Object.assign(z, aussehenLesen(z.baum));
  const feld = $("#artikeltext");
  const a = feld && z.baum.artikel.get(Number(feld.dataset.id));
  if (feld && a) feld.value = a.text;
  geaendert({ blatt: true });
  melden(`${richtung === "rueckgaengig" ? "Rückgängig gemacht" : "Wiederholt"}: ${schritt.text}`);
}

function vereinen(a, b) {
  try {
    const name = langname(person(a));
    mitRueckweg(`Zusammengeführt zu ${name}.`, () => {
      zusammenfuehren(z.baum, a, b);
      if (z.mitte === b) { z.mitte = a; z.baum.setInfo("mittelpunkt", a); }
      if (z.teil === b) z.teil = a;
      z.gewaehlt = a;
    });
  } catch (fehler) { melden(fehler.message); }
}

function personLoeschen() {
  const id = z.gewaehlt;
  mitRueckweg(`${vollname(person(id))} wurde gelöscht, samt Quellen und Fragen.`, () => {
    const verwandt = [...(z.baum.kinderVon.get(id) || []).map((k) => k.id), ...(z.baum.partnerVon.get(id) || []).map((e) => e.partner), ...(z.baum.elternVon.get(id) || []).map((e) => e.id)];
    z.baum.loeschen("person", id);
    const ersatz = verwandt[0] ?? [...z.baum.personen.keys()].find((k) => k !== id) ?? null;
    if (z.mitte === id) { z.mitte = ersatz; z.baum.setInfo("mittelpunkt", ersatz ?? ""); }
    z.gewaehlt = ersatz;
    z.bearbeiten = immerBearbeiten();
  });
}

/* ---------- Ereignisse ---------- */

function teilZeigen() {
  z.ansicht = "baum";
  z.zoom = 1;
  zeigeAnsicht({ zentrieren: true });
  zeigeBlatt();
  document.body.classList.remove("blatt-offen");
}

/* ---------- Anbindung von Leseansicht und Werkstatt ---------- */

async function ausgeben(bauen, { format, schutz }) {
  melden("Der Bericht wird erstellt …");
  await new Promise((ok) => setTimeout(ok, 30));
  let kopie;
  try {
    kopie = exportkopie(await sqlBereit(), z.baum, { lebendeSchuetzen: Boolean(schutz) });
    const { titel, inhalt } = bauen(kopie);
    const datei = titel.toLowerCase().replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "") || "bericht";
    const meta = z.baum.stammdaten();
    if (format === "pdf") {
      const { bytes, seiten } = await alsPdf(kopie, z, { stil: "papier", titel, meta, inhalt });
      herunterladen(bytes, `${datei}.pdf`, "application/pdf");
      melden(`PDF erstellt, ${mehrzahl(seiten, "Seite", "Seiten")}.`);
    } else {
      herunterladen(await textAlsHtml({ inhalt, titel, meta, stil: "papier" }), `${datei}.html`, "text/html;charset=utf-8");
      melden("HTML-Seite erstellt.");
    }
  } catch (fehler) {
    console.error(fehler);
    melden(`Bericht nicht möglich: ${fehler.message}`);
  } finally { kopie?.schliessen(); }
}

/** Lässt eine zweite Datei wählen und liest sie, ohne den offenen Stammbaum anzurühren. */
function zweiteDatei(weiter) {
  const wahl = document.createElement("input");
  wahl.type = "file";
  wahl.id = "zweitdatei";
  wahl.hidden = true;
  wahl.accept = dateiwahl.accept;
  document.body.append(wahl);
  wahl.addEventListener("cancel", () => wahl.remove());
  wahl.addEventListener("change", async () => {
    const datei = wahl.files[0];
    wahl.remove();
    if (!datei) return;
    let zweiter;
    try {
      const bytes = await entsperren(new Uint8Array(await datei.arrayBuffer()));
      if (!bytes) return;
      const sql = await sqlBereit();
      if (new TextDecoder("latin1").decode(bytes.slice(0, 15)) === "SQLite format 3") zweiter = new Stammbaum(sql, bytes);
      else { zweiter = new Stammbaum(sql); gedcomEinlesen(zweiter, gedcomText(bytes)); }
      weiter(zweiter, datei.name);
    } catch (fehler) {
      zweiter?.schliessen();
      await fragen({ titel: "Datei nicht gelesen", knopf: "Verstanden", inhalt: `<p>${esc(fehler.message)}</p>` });
    }
  });
  wahl.click();
}

/** Fügt eine zweite Datei in den offenen Stammbaum ein. */
function dazuholen() {
  zweiteDatei(async (zweiter, name) => {
    try {
      const ja = await fragen({ titel: "Stammbaum dazuholen", knopf: "Einfügen", inhalt: `<p>„${esc(name)}“ enthält ${mehrzahl(zweiter.personen.size, "Person", "Personen")}. Sie kommen zu den ${mehrzahl(z.baum.personen.size, "vorhandenen Person", "vorhandenen Personen")} hinzu, nichts wird überschrieben.</p><p class="sb-leise">Wer in beiden Dateien steht, ist danach doppelt da. Willst du das vermeiden, nimm stattdessen „Vergleichen“.</p>`, senden: () => true });
      if (!ja) return;
      let n;
      mitRueckweg("Der zweite Stammbaum ist eingefügt.", () => { n = uebernehmen(z.baum, zweiter); });
      reiterWaehlen("weiter");
      melden(`${mehrzahl(n, "Person", "Personen")} eingefügt. Mögliche Doppelungen stehen weiter unten auf dieser Seite.`);
    } catch (fehler) { melden(fehler.message); } finally { zweiter.schliessen(); }
  });
}

/** Fragt bei verschlüsselten Dateien nach dem Passwort. Liefert null, wenn abgebrochen wurde. */
async function entsperren(bytes) {
  if (!istTresor(bytes)) return bytes;
  return fragen({
    titel: "Diese Datei ist mit einem Passwort geschützt", knopf: "Öffnen",
    inhalt: '<label class="sb-feld">Passwort<input name="passwort" type="password" autocomplete="off" autofocus></label>',
    senden: (w) => aufschliessen(bytes, w.passwort)
  });
}

async function tresorErstellen() {
  const aus = await fragen({
    titel: "Kopie mit Passwort erstellen", knopf: "Kopie erstellen",
    inhalt: `<p>Ohne das Passwort lässt sich die Kopie nicht mehr öffnen, und niemand kann es zurücksetzen. Schreib es dir auf. Deine normale Datei bleibt, wie sie ist.</p>
      <label class="sb-feld">Passwort, mindestens 10 Zeichen<input name="a" type="password" autocomplete="new-password" autofocus></label><label class="sb-feld">Noch einmal<input name="b" type="password" autocomplete="new-password"></label>`,
    senden: (w) => { if (w.a.length < 10) throw new Error("Nimm mindestens 10 Zeichen, zum Beispiel drei zufällige Wörter."); if (w.a !== w.b) throw new Error("Die beiden Eingaben sind verschieden."); return abschliessen(z.baum.bytes(), w.a); }
  });
  if (!aus) return;
  herunterladen(aus, z.name.replace(/\.[^.]+$/, "") + ".stammbaum", "application/octet-stream");
  melden("Verschlüsselte Kopie erstellt. Öffnen kannst du sie hier wie jede andere Datei.");
}

const personenzeilen = (ids) => alsCsv(["Nr.", "Vorname", "Geburtsname", "Ehename", "Geburt", "Geburtsort", "Tod", "Todesort", "Beruf"], ids.map(person).map((p) => [p.id, p.vorname, p.nachname, p.ehename, p.geburt_datum, p.geburt_ort, p.tod_datum, p.tod_ort, p.beruf]));
const hilfen = {
  z, $, app, person, fragen, melden, geaendert, herunterladen, reiterWaehlen, zeichen, kachel, bildadresse, warnkasten, fragezeile, lesezeichen, listenname, nummerAusListe, ausgeben, dazuholen,
  /** Landkarte an, solange man sie nicht abgewählt hat. */
  kartenwunsch: (an) => { if (an !== undefined) merken("stammbaum-karte", an ? "" : "aus"); try { return localStorage.getItem("stammbaum-karte") !== "aus"; } catch { return true; } },
  personenCsv: () => herunterladen(personenzeilen([...z.baum.personen.keys()]), "personen.csv", "text/csv;charset=utf-8")
};
const werk = werkstatt(hilfen);
Object.assign(hilfen, {
  mitRueckweg, waehlen, ablehnungen, protokollieren: (vorgabe) => werk.protokollieren(null, vorgabe),
  ablehnen: (schluessel) => z.baum.setInfo("abgelehnt", JSON.stringify([...ablehnungen(), schluessel])),
  hinweiseZu: (id) => helfer.zuPerson(id),
  verbindungZeigen: (a, b) => { Object.assign(z, { teil: a === z.mitte ? null : a, ziel: b, form: "verbindung", zoom: 1 }); sucheSchliessen(); reiterWaehlen("baum"); lesbarEinpassen(); }
});
const helfer = assistent(hilfen);
Object.assign(hilfen, {
  merker, groesse, auslesen: (text, medium) => helfer.auslesen(text, medium),
  dateiadresse: (id) => { const m = z.baum.medien.get(id), s = `datei${id}`; if (!adressen.has(s)) adressen.set(s, URL.createObjectURL(new Blob([z.baum.mediumBytes(id)], { type: m.typ === "application/pdf" ? m.typ : "application/octet-stream" }))); return adressen.get(s); },
  fassungOeffnen: async (bytes, name) => {
    if (!(await darfErsetzen())) return;
    try { baumEinsetzen(new Stammbaum(await sqlBereit(), bytes), { name, offen: true }); melden("Die frühere Fassung ist geöffnet. Deine bisherige Datei bleibt unverändert, bis du etwas speicherst."); } catch (fehler) { melden(fehler.message); }
  }
});
const pult = lesepult(hilfen);
const archiv = fassungen(hilfen);
Object.assign(hilfen, {
  karten: werk.karten, pdfLaden,
  eigeneDatei: async (pfad) => { const a = await fetch(new URL(pfad, import.meta.url)); if (!a.ok) throw new Error("Eine Schriftdatei konnte nicht geladen werden."); return a.arrayBuffer(); }
});
Object.assign(hilfen, { zweiteDatei, kopieren: async (schutz) => exportkopie(await sqlBereit(), z.baum, { lebendeSchuetzen: schutz }) });
const erzaehler = erzaehlen(hilfen);
const vergleicher = abgleich(hilfen);

const AKTIONEN = {
  bearbeiten: () => { z.bearbeiten = true; zeigeBlatt(); $("#blatt input")?.focus({ preventScroll: true }); },
  fertig: () => { document.activeElement?.blur?.(); z.bearbeiten = false; zeigeBlatt(); },
  zurueckblaettern: () => blaettern(-1), vorblaettern: () => blaettern(1),
  merken: () => { const l = lesezeichen(); z.baum.setInfo("lesezeichen", JSON.stringify(l.includes(z.gewaehlt) ? l.filter((id) => id !== z.gewaehlt) : [...l, z.gewaehlt])); geaendert({ blatt: true }); },
  tresor: tresorErstellen, fassungen: () => archiv.zeigen(), online: () => werk.onlineSuchen(), "bericht-person": () => werk.berichtErstellen(),
  "thema-system": () => { themaSetzen(null); merken("stammbaum-thema", ""); },
  "immer-bearbeiten": () => { const an = !immerBearbeiten(); merken("stammbaum-bearbeiten", an ? "immer" : ""); z.bearbeiten = an; zeigeBlatt(); melden(an ? "Personen öffnen sich jetzt immer zum Bearbeiten." : "Personen öffnen sich jetzt in der Leseansicht."); },
  rueckgaengig: () => zurueckOderVor("rueckgaengig"), wiederholen: () => zurueckOderVor("wiederholen"), thema: themaWechseln,
  "ereignis-neu": ereignisNeu, "aussage-neu": aussageNeu,
  "treffer-weg": () => { z.treffer = null; zeigeBaum(); },
  "regel-neu": () => { z.abfrage.regeln.push({ feld: "geburtsjahr", vergleich: "min", wert: "" }); zeigeAbfragen(); },
  "abfrage-zeigen": () => { z.treffer = new Set(z.ergebnis); z.form = VERSCHIEBBAR.has(z.form) ? z.form : "familie"; reiterWaehlen("baum"); },
  "abfrage-merken": async () => {
    const w = await fragen({ titel: "Abfrage speichern", knopf: "Speichern", inhalt: '<label class="sb-feld">Name<input name="name" autocomplete="off" autofocus></label>', senden: (x) => { if (!x.name.trim()) throw new Error("Gib der Abfrage einen Namen."); return x; } });
    if (w) { z.baum.setInfo("abfragen", JSON.stringify([...gespeicherteAbfragen().filter((a) => a.name !== w.name.trim()), { name: w.name.trim(), ...z.abfrage }])); geaendert(); }
  },
  "abfrage-csv": () => herunterladen(personenzeilen(z.ergebnis), "abfrage.csv", "text/csv;charset=utf-8"),
  sql: () => { z.sql = Object.values(SQL_BEISPIELE)[0]; zeigeAbfragen(); }, "sql-los": sqlAusfuehren,
  "sql-ende": () => { z.sql = null; zeigeAbfragen(); },
  "sql-csv": () => { sqlAusfuehren(); if (z.sqlErgebnis) herunterladen(alsCsv(z.sqlErgebnis.spalten, z.sqlErgebnis.zeilen), "abfrage.csv", "text/csv;charset=utf-8"); },
  oeffnen, neu: neuerBaum, beispiel: () => beispiel(), "beispiel-gross": () => beispiel(true), schliessen, erste: ersteAnlegen,
  letzte: letzteOeffnen, "letzte-weg": async () => { await merker.weg("letzte"); zeigeStart(); },
  entwurf: entwurfOeffnen, "entwurf-weg": async () => { await merker.weg("entwurf"); zeigeStart(); },
  speichern: () => speichern(), "speichern-unter": () => speichern(true),
  "ged-alle": () => gedcomExport(false), "ged-schutz": () => gedcomExport(true),
  kleiner: () => zoomen(0.8), groesser: () => zoomen(1.25), einpassen: () => zoomen(0),
  "blatt-zu": () => document.body.classList.remove("blatt-offen"),
  mitte: () => {
    z.mitte = z.gewaehlt;
    z.baum.setInfo("mittelpunkt", z.mitte);
    z.ansicht = "baum";
    z.teil = null;
    z.zu.clear();
    geaendert({ blatt: true });
    zeigeAnsicht({ zentrieren: true });
    document.body.classList.remove("blatt-offen");
  },
  "quelle-neu": () => {
    const id = z.baum.einfuegen("quelle", { person_id: z.gewaehlt });
    geaendert({ blatt: true });
    const block = $(`[data-quelle="${id}"]`);
    block.open = true;
    $("input", block).focus();
  },
  "person-weg": personLoeschen,
  export: exportieren,
  stammdaten: stammdatenBearbeiten, familienbuch: () => textExport("buch"), "artikel-export": () => textExport("artikel"), "artikel-neu": artikelNeu,
  "artikel-liste": () => artikelOeffnen(null), "artikel-schreiben": () => artikelOeffnen(z.artikel, true), "artikel-lesen": () => artikelOeffnen(z.artikel),
  "artikel-weg": () => { const id = z.artikel; const name = z.baum.artikel.get(id).titel || "Der Artikel"; textMerken(); Object.assign(z, { artikel: null, schreibt: false }); mitRueckweg(`„${name}“ gelöscht.`, () => z.baum.loeschen("artikel", id)); },
  "artikel-entwurf": () => { const a = z.baum.artikel.get(z.artikel); textErsetzen(entwurf(z.baum, a.person_id), "Der Entwurf ersetzt den bisherigen Text."); },
  "artikel-zeit": () => {
    const text = zeitgeschichte(z.baum, z.baum.artikel.get(z.artikel).person_id);
    if (!text) melden("Dafür fehlt ein Geburtsjahr, oder in die Lebenszeit fällt keines der hinterlegten Ereignisse.");
    else textSetzen(`${$("#artikeltext").value.trimEnd()}\n\n${text}`);
  },
  "artikel-namen": () => { const { text, anzahl } = namenVerknuepfen(z.baum, $("#artikeltext").value, z.baum.artikel.get(z.artikel).person_id); if (anzahl) textSetzen(text); melden(anzahl ? `${mehrzahl(anzahl, "Name", "Namen")} verlinkt.` : "Keine weiteren eindeutigen Namen gefunden."); },
  "artikel-ki": kiText,
  teil: () => { z.teil = z.gewaehlt; z.zu.clear(); teilZeigen(); },
  "teil-ende": () => { z.teil = null; teilZeigen(); },
  "anordnung-weg": () => mitRueckweg("Die automatische Anordnung ist wiederhergestellt.", () => z.baum.db.run("DELETE FROM info WHERE schluessel = ?", [anordnungsname()])),
  anhang: () => anhangWaehlen(),
  ki: kiDialog,
  "mehr-vorschlaege": () => { z.vorschlaege += 12; zeigeWeiter(); },
  "ablehnung-zurueck": () => { z.baum.setInfo("abgelehnt", "[]"); geaendert(); }
};

let geradeGezogen = false;
app.addEventListener("click", (ereignis) => {
  if (geradeGezogen) return;
  const ziel = ereignis.target.closest("button, .sb-sektor, img[data-medium]");
  if (!ziel) return;
  const d = ziel.dataset;
  if (ziel.closest(".sb-menue")) ziel.closest(".sb-menue").open = false;
  if (metaKlick(d)) return;
  if (werk.klick(d)) return;
  if (d.assi || d.beispielfrage) { if (ziel.closest("#treffer")) sucheSchliessen(); }
  if (helfer.klick(d)) return;
  if (pult.klick(d, ziel)) return;
  if (erzaehler.klick(d) || vergleicher.klick(d)) return;
  if (d.tun) AKTIONEN[d.tun]();
  else if (d.format) textwerkzeug(d.format);
  else if (d.biographie) biographieSchreiben(Number(d.biographie));
  else if (d.artikel) { if (ziel.closest("#treffer")) { $("#treffer").hidden = true; $("#suche").value = ""; } artikelOeffnen(Number(d.artikel)); }
  else if (d.schlagwort) { z.schlagwort = z.schlagwort === d.schlagwort ? "" : d.schlagwort; zeigeArtikel(); }
  else if (d.reiter) reiterWaehlen(d.reiter);
  else if (d.befehl) { sucheSchliessen(); BEFEHLE[d.befehl][1](); }
  else if (d.schnellabfrage) { z.abfrage = { alle: true, regeln: [{ feld: d.schnellabfrage, vergleich: "ist", wert: d.wert }] }; if (d.schnellabfrage === "ort") z.abfrage.regeln[0].vergleich = "enthaelt"; z.sql = null; reiterWaehlen("abfragen"); }
  else if (d.ereignisart) { z.ereignisArt = z.ereignisArt === d.ereignisart ? "" : d.ereignisart; zeigeEreignisse(); }
  else if (d.beteiligtWeg) { const [e, p] = d.beteiligtWeg.split("-").map(Number); mitRueckweg("Beteiligung entfernt.", () => { z.baum.db.run("DELETE FROM ereignis_person WHERE ereignis_id = ? AND person_id = ? AND rolle = ?", [e, p, d.rolle]); z.baum.ereignisseAufraeumen(); }); }
  else if (d.zumEreignis) { z.offenesEreignis = Number(d.zumEreignis); z.ereignisArt = ""; reiterWaehlen("ereignisse"); $(`[data-ereignis="${d.zumEreignis}"]`)?.scrollIntoView({ block: "center" }); }
  else if (d.uebernimm) { z.baum.setzen("person", z.gewaehlt, d.uebernimm, d.wert); geaendert({ blatt: true }); }
  else if (d.regelWeg) { z.abfrage.regeln.splice(Number(d.regelWeg), 1); if (!z.abfrage.regeln.length) z.abfrage.regeln.push({ feld: "nachname", vergleich: "enthaelt", wert: "" }); zeigeAbfragen(); }
  else if (d.abfrageLaden) { const a = gespeicherteAbfragen()[d.abfrageLaden]; z.abfrage = { alle: a.alle !== false, regeln: a.regeln.filter((x) => ABFRAGEFELDER[x.feld]).map((x) => ({ ...x })) }; zeigeAbfragen(); }
  else if (d.abfrageWeg) { z.baum.setInfo("abfragen", JSON.stringify(gespeicherteAbfragen().filter((_, i) => i !== Number(d.abfrageWeg)))); geaendert(); }
  else if (d.sqlbeispiel) { $("#sqltext").value = SQL_BEISPIELE[d.sqlbeispiel]; sqlAusfuehren(); }
  else if (d.formWahl) { if (d.formWahl === "verbindung" && !z.ziel) z.ziel = z.gewaehlt; z.form = d.formWahl; z.zoom = 1; z.baum.setInfo("darstellung", z.form); geaendert(); zeigeBaum(true); if (["faecher", "kreis", "sanduhr", "klassisch", "familie", "orte", "netz", "verbindung"].includes(z.form)) lesbarEinpassen(); }
  else if (d.falt) { z.zu.has(d.falt) ? z.zu.delete(d.falt) : z.zu.add(d.falt); zeigeBaum(); }
  else if (d.vereine) vereinen(...d.vereine.split("-").map(Number));
  else if (d.verschieden) { z.baum.setInfo("abgelehnt", JSON.stringify([...ablehnungen(), d.verschieden])); geaendert(); }
  else if (d.schaetzung) { z.baum.setzen("person", z.gewaehlt, "geburt_datum", d.schaetzung); geaendert({ blatt: true }); }
  else if (d.medium) mediumZeigen(Number(d.medium));
  else if (d.scan) anhangWaehlen(Number(d.scan));
  else if (d.beziehung) {
    const [a, b] = d.beziehung.split("-").map(Number);
    z.baum.einfuegen("partnerschaft", { person_a: a, person_b: b, art: "Partnerschaft" });
    geaendert({ blatt: true });
  }
  else if (d.uebernehme) {
    const f = z.vorschlagsliste[d.uebernehme];
    z.baum.einfuegen("frage", { person_id: f.person_id, text: f.text, hinweis: f.hinweis });
    geaendert({ blatt: true });
  }
  else if (d.lehneab) { z.baum.setInfo("abgelehnt", JSON.stringify([...ablehnungen(), z.vorschlagsliste[d.lehneab].schluessel])); geaendert(); }
  else if (d.ergaenze) ergaenzen(d.ergaenze, Number(d.id));
  else if (d.person) {
    const ausSuche = ziel.closest("#treffer");
    if (ausSuche) { ausSuche.hidden = true; $("#suche").value = ""; }
    waehlen(Number(d.person), { zeigen: !ziel.closest(".sb-baum") });
  }
  else if (d.sortiere) { z.sortierung = d.sortiere; zeigePersonen(); }
  else if (d.loese) {
    const [kind, elternteil] = d.loese.split("-").map(Number);
    mitRueckweg("Verbindung gelöst. Beide Personen bleiben erhalten.", () => z.baum.elternteilLoesen(kind, elternteil));
  }
  else if (d.weg) mitRueckweg({ quelle: "Quelle gelöscht.", frage: "Frage gelöscht.", ereignis: "Ereignis gelöscht.", aussage: "Angabe gelöscht.", protokoll: "Eintrag gelöscht.", partnerschaft: "Beziehung gelöscht. Beide Personen bleiben erhalten." }[d.weg], () => z.baum.loeschen(d.weg, Number(d.id)));
});

app.addEventListener("change", (ereignis) => {
  const feld = ereignis.target;
  const d = feld.dataset;
  if (helfer.geaendertesFeld(feld) || erzaehler.geaendertesFeld(feld)) return;
  if (d.aussehen) {
    z[d.aussehen] = feld.value;
    z.baum.setInfo("aussehen", JSON.stringify({ stil: z.stil, linien: z.linien, farben: z.farben }));
    geaendert();
    return;
  }
  if (feld.id === "verwandtMit") {
    const nr = nummerAusListe(feld.value);
    const v = nr && verwandtschaft(z.baum, z.gewaehlt, nr);
    $("#verwandtAntwort").textContent = !feld.value ? "" : !nr ? "Wähle eine Person aus der Vorschlagsliste." : v ? `${vollname(person(nr))} ist: ${v.wort}.${v.gemeinsam.length && !v.gemeinsam.includes(nr) && !v.gemeinsam.includes(z.gewaehlt) ? ` Gemeinsame Vorfahren: ${v.gemeinsam.map((g) => vollname(person(g))).join(" und ")}.` : ""}` : "Keine Verbindung bekannt.";
    return;
  }
  if (feld.id === "ziel") { const nr = nummerAusListe(feld.value); if (nr) { z.ziel = nr; zeigeBaum(true); lesbarEinpassen(); } else if (feld.value) melden("Wähle eine Person aus der Vorschlagsliste."); return; }
  if (feld.id === "abfrageAlle") { z.abfrage.alle = feld.value === "ja"; zeigeAbfragen(); return; }
  if (feld.id === "sqltext") { z.sql = feld.value; return; }
  if (d.r) {
    const r = z.abfrage.regeln[feld.closest("[data-regel]").dataset.regel];
    r[d.r] = feld.value;
    const moeglich = VERGLEICHE[ABFRAGEFELDER[r.feld][1]];
    if (!moeglich[r.vergleich]) Object.assign(r, { vergleich: Object.keys(moeglich)[0], wert: "" });
    setTimeout(() => { if (z.ansicht === "abfragen") zeigeAbfragen(); }, 0);
    return;
  }
  if (feld.id === "tiefe") { z.tiefe = Number(feld.value); zeigeAnsicht({ zentrieren: true }); return; }
  if (feld.id === "vorschlagFuer") { z.vorschlagFuer = feld.value; z.vorschlaege = 8; zeigeWeiter(); return; }
  if (d.frage) { z.baum.setzen("frage", Number(d.frage), "erledigt", feld.checked ? 1 : 0); geaendert({ blatt: true }); return; }
  if (!d.feld) return;
  if (feld.id === "artikeltext") { textMerken(); return; }
  const wert = feld.type === "checkbox" ? (feld.checked ? 1 : 0) : d.feld === "quelle_id" ? Number(feld.value) || null : d.feld === "gewicht" ? Number(feld.value) : feld.value.trim();
  z.baum.setzen(d.tabelle, Number(d.id), d.feld, wert);
  // Art und Ende einer Beziehung ändern, welche Felder das Blatt zeigt.
  geaendert({ blatt: ["ereignis", "aussage"].includes(d.tabelle) || (d.tabelle === "partnerschaft" && feld.tagName === "SELECT") });
  const p = z.gewaehlt && person(z.gewaehlt);
  if (!p) return;
  if ($("#blatt").dataset.person !== String(p.id)) return;
  $("#blattname").textContent = langname(p);
  const warnung = warnkasten(p.id);
  $("#warnung").innerHTML = warnung;
  $("#warnung").hidden = !warnung;
});

app.addEventListener("submit", (ereignis) => {
  if (["webseite", "quiz"].includes(ereignis.target.dataset.form)) { ereignis.preventDefault(); erzaehler.absenden(ereignis.target); return; }
  if (ereignis.target.dataset.form === "abgleich") { ereignis.preventDefault(); vergleicher.absenden(ereignis.target); return; }
  if (["frage-stellen", "eintrag"].includes(ereignis.target.dataset.form)) { ereignis.preventDefault(); helfer.absenden(ereignis.target); return; }
  if (ereignis.target.dataset.form === "beteiligen") {
    ereignis.preventDefault();
    const w = Object.fromEntries(new FormData(ereignis.target));
    const nr = nummerAusListe(w.wer);
    if (!nr) { melden("Wähle eine Person aus der Vorschlagsliste."); return; }
    const id = Number(ereignis.target.dataset.id);
    z.offenesEreignis = id;
    z.baum.beteiligen(id, nr, w.rolle.trim() || "Beteiligt");
    geaendert({ blatt: true });
    return;
  }
  if (ereignis.target.dataset.form !== "frage") return;
  ereignis.preventDefault();
  const text = new FormData(ereignis.target).get("text").trim();
  if (!text) return;
  z.baum.einfuegen("frage", { person_id: z.gewaehlt, text });
  geaendert({ blatt: true });
  $("[data-form=frage] input").focus();
});

app.addEventListener("input", (ereignis) => {
  if (erzaehler.eingabe(ereignis.target)) return;
  if (z.baum && (werk.eingabe(ereignis.target) || pult.eingabe(ereignis.target))) return;
  if (ereignis.target.id === "artikeltext") { vorschau(); clearTimeout(textUhr); textUhr = setTimeout(textMerken, 600); return; }
  if (ereignis.target.id !== "suche") return;
  const worte = ereignis.target.value.toLowerCase().split(/\s+/).filter(Boolean);
  const liste = $("#treffer");
  if (!worte.length) { suchvorschlaege(); return; }
  liste.hidden = false;
  ereignis.target.setAttribute("aria-expanded", "true");
  const befehle = BEFEHLE.map(([t, , g], i) => [t, g, i]).filter(([t]) => worte.every((w) => t.toLowerCase().includes(w)));
  const treffer = [...z.baum.personen.values()].filter((p) => {
    const text = `${p.vorname} ${p.nachname} ${p.ehename} ${p.geburt_datum} ${p.geburt_ort} ${p.tod_datum} ${p.tod_ort} ${p.beruf} ${z.baum.metadaten("person", p.id).map((m) => m.wert).join(" ")}`.toLowerCase();
    return worte.every((w) => text.includes(w));
  });
  const artikel = [...z.baum.artikel.values()].filter((a) => { const text = `${a.titel} ${a.schlagworte} ${a.text}`.toLowerCase(); return worte.every((w) => text.includes(w)); });
  const antwort = worte.length > 1 && treffer.length < 3 ? helfer.antworten(ereignis.target.value) : "";
  liste.innerHTML = antwort + [...treffer.slice(0, 30).map((p) => `<button data-person="${p.id}">${esc(langname(p))}<small>${esc([lebenszeit(p), p.geburt_ort].filter(Boolean).join(", "))}</small></button>`), ...artikel.slice(0, 12).map((a) => `<button data-artikel="${a.id}">${esc(a.titel || "Ohne Titel")}<small>${esc(a.art)}</small></button>`), ...befehle.slice(0, 8).map(([t, g, i]) => `<button data-befehl="${i}">${esc(t)}<small>${esc(g)}</small></button>`)].join("") || "<p>Nichts gefunden. Gesucht wird in Namen, Orten, Daten, Berufen, Metadaten und Artikeln.</p>";
});

/** Leeres Suchfeld: Lesezeichen und zuletzt angesehene Personen. */
function suchvorschlaege() {
  const liste = $("#treffer");
  const gemerkt = lesezeichen().slice(0, 12);
  const zuletzt = [...new Set([...z.verlauf].reverse())].filter((id) => id !== z.gewaehlt && !gemerkt.includes(id) && z.baum.personen.has(id)).slice(0, 8);
  const zeile = (grund) => (id) => `<button data-person="${id}">${esc(langname(person(id)))}<small>${grund}</small></button>`;
  liste.innerHTML = [...gemerkt.map(zeile("Lesezeichen")), ...zuletzt.map(zeile("Zuletzt angesehen"))].join("");
  liste.hidden = !liste.innerHTML;
  $("#suche").setAttribute("aria-expanded", String(!liste.hidden));
}
app.addEventListener("focusin", (e) => { if (e.target.id === "suche" && !e.target.value.trim()) suchvorschlaege(); });
document.addEventListener("pointerdown", (e) => { const l = $("#treffer"); if (l && !l.hidden && !e.target.closest(".sb-suche")) l.hidden = true; });

function sucheSchliessen() {
  $("#treffer").hidden = true;
  $("#treffer").replaceChildren();
  $("#suche").value = "";
  $("#suche").setAttribute("aria-expanded", "false");
}

document.addEventListener("keydown", (ereignis) => {
  const taste = ereignis.key.toLowerCase();
  const strg = ereignis.ctrlKey || ereignis.metaKey;
  if (strg && taste === "k" && z.baum && !dialog.open) { ereignis.preventDefault(); $("#suche").focus(); $("#suche").select(); return; }
  const inSuche = ereignis.target.closest?.(".sb-suche");
  if (inSuche && ["ArrowDown", "ArrowUp"].includes(ereignis.key)) {
    const knoepfe = [...$("#treffer").querySelectorAll("button")];
    const i = knoepfe.indexOf(document.activeElement) + (ereignis.key === "ArrowDown" ? 1 : -1);
    ereignis.preventDefault();
    (knoepfe[i] || (i < 0 ? $("#suche") : knoepfe[knoepfe.length - 1]))?.focus();
    return;
  }
  if (inSuche && ereignis.key === "Enter" && ereignis.target.id === "suche") {
    ereignis.preventDefault();
    if ($("#treffer .sb-antwort")) { sucheSchliessen(); z.assistent = "fragen"; reiterWaehlen("assistent"); } else $("#treffer button")?.click();
    return;
  }
  if (ereignis.target.id === "sqltext" && strg && ereignis.key === "Enter") { ereignis.preventDefault(); sqlAusfuehren(); return; }
  // In Textfeldern gehört Strg+Z dem Browser.
  const tippt = ereignis.target.matches?.("input:not([type=checkbox]):not([type=radio]), textarea");
  if (strg && z.baum && !dialog.open && !tippt && (taste === "z" || taste === "y")) { ereignis.preventDefault(); zurueckOderVor(taste === "y" || ereignis.shiftKey ? "wiederholen" : "rueckgaengig"); return; }
  if ((ereignis.ctrlKey || ereignis.metaKey) && ereignis.key.toLowerCase() === "s" && z.baum) { ereignis.preventDefault(); if (!dialog.open) speichern(); }
  if (ereignis.key === "Escape" && !dialog.open) {
    if ($("#treffer")) $("#treffer").hidden = true;
    if ($(".sb-menue")) $(".sb-menue").open = false;
  }
});
app.addEventListener("keydown", (ereignis) => {
  if (ereignis.target.id === "artikeltext" && (ereignis.ctrlKey || ereignis.metaKey) && ["b", "i"].includes(ereignis.key.toLowerCase())) { ereignis.preventDefault(); textwerkzeug(ereignis.key.toLowerCase() === "b" ? "fett" : "kursiv"); return; }
  const sektor = ereignis.target.closest(".sb-sektor");
  if (sektor && (ereignis.key === "Enter" || ereignis.key === " ")) { ereignis.preventDefault(); sektor.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
});
document.addEventListener("click", (ereignis) => {
  if (!ereignis.target.closest(".sb-suche") && $("#treffer")) $("#treffer").hidden = true;
  if (!ereignis.target.closest(".sb-menue") && $(".sb-menue")) $(".sb-menue").open = false;
  if (!ereignis.target.closest(".sb-aussehen") && $(".sb-aussehen")) $(".sb-aussehen").open = false;
});

/* ---------- Verschieben: Fläche oder einzelne Knoten ---------- */

/** Alles, was hinter einem Knoten hängt, also sein Zweig. */
function zweigVon(knoten) {
  const zweig = new Set([knoten]);
  const offen = [knoten];
  while (offen.length) { const k = offen.pop(); for (const l of z.plan.linien) if (l.von === k && !zweig.has(l.nach)) { zweig.add(l.nach); offen.push(l.nach); } }
  return [...zweig];
}

/** Merkt sich die Verschiebung in der Datei; ohne Abweichung verschwindet der Eintrag. */
function anordnungMerken(knoten, dx, dy) {
  for (const k of knoten) {
    const alt = z.anordnung[k.schluessel] || [0, 0];
    const neu = [Math.round(alt[0] + dx), Math.round(alt[1] + dy)];
    if (neu[0] || neu[1]) z.anordnung[k.schluessel] = neu; else delete z.anordnung[k.schluessel];
  }
  if (Object.keys(z.anordnung).length) z.baum.setInfo(anordnungsname(), JSON.stringify(z.anordnung));
  else z.baum.db.run("DELETE FROM info WHERE schluessel = ?", [anordnungsname()]);
}

/** Zeichnet neu und hält dabei den Knoten an derselben Stelle auf dem Bildschirm. */
function neuZeichnenUm(schluessel) {
  const suche = () => $(`[data-knoten="${CSS.escape(schluessel)}"]`);
  const vorher = suche()?.getBoundingClientRect();
  geaendert();
  const el = suche();
  const nachher = el?.getBoundingClientRect();
  const rolle = $(".sb-rolle");
  if (vorher && nachher) { rolle.scrollLeft += nachher.left - vorher.left; rolle.scrollTop += nachher.top - vorher.top; }
  return el;
}

let zug = null;
let halteUhr = null;

function knotenGreifen(e, el) {
  const knoten = z.plan.knoten?.find((k) => k.schluessel === el.dataset.knoten);
  if (!knoten) return null;
  const teile = e.shiftKey ? zweigVon(knoten) : [knoten];
  const menge = new Set(teile);
  return {
    art: "knoten", x: e.clientX, y: e.clientY, dx: 0, dy: 0, knoten,
    teile: teile.map((k) => ({ k, x: k.x, y: k.y, els: [...document.querySelectorAll(`[data-knoten="${CSS.escape(k.schluessel)}"], [data-an="${CSS.escape(k.schluessel)}"]`)].map((n) => ({ n, x: parseFloat(n.style.left), y: parseFloat(n.style.top) })) })),
    linien: z.plan.linien.map((l, i) => [l, i]).filter(([l]) => menge.has(l.von) || menge.has(l.nach)).map(([l, i]) => [l, $(`path[data-linie="${i}"]`)]),
    andere: z.plan.knoten.filter((k) => !menge.has(k))
  };
}

function knotenZiehen(e) {
  let [dx, dy] = [(e.clientX - zug.x) / z.zoom, (e.clientY - zug.y) / z.zoom];
  // Rastet leicht an der Achse anderer Knoten ein.
  const start = zug.teile[0];
  const fang = 7 / z.zoom;
  const [mx, my] = [start.x + zug.knoten.b / 2 + dx, start.y + zug.knoten.h / 2 + dy];
  let [bx, by] = [fang, fang];
  for (const k of zug.andere) {
    const [ax, ay] = [k.x + k.b / 2 - mx, k.y + k.h / 2 - my];
    if (Math.abs(ax) < Math.abs(bx)) bx = ax;
    if (Math.abs(ay) < Math.abs(by)) by = ay;
  }
  if (Math.abs(bx) < fang) dx += bx;
  if (Math.abs(by) < fang) dy += by;
  [zug.dx, zug.dy] = [dx, dy];
  for (const t of zug.teile) {
    t.k.x = t.x + dx;
    t.k.y = t.y + dy;
    for (const el of t.els) { el.n.style.left = `${el.x + dx}px`; el.n.style.top = `${el.y + dy}px`; }
  }
  for (const [l, pfad] of zug.linien) pfad?.setAttribute("d", linienpfad(l.von, l.nach, z.plan.linienart || z.linien, z.plan.hoch));
}

let halteStart = null;
app.addEventListener("pointerdown", (e) => {
  geradeGezogen = false;
  const rolle = e.target.closest(".sb-rolle");
  if (!rolle || e.button !== 0) return;
  const el = e.target.closest(".ist-beweglich [data-knoten]");
  if (e.pointerType !== "touch") {
    zug = (el && knotenGreifen(e, el)) || { art: "flaeche", rolle, x: e.clientX, y: e.clientY, links: rolle.scrollLeft, oben: rolle.scrollTop };
  } else if (el && e.isPrimary) {
    // Auf Touchgeräten scrollt ein Wisch; erst kurzes Halten greift den Knoten.
    halteStart = { clientX: e.clientX, clientY: e.clientY };
    halteUhr = setTimeout(() => {
      halteUhr = null;
      zug = knotenGreifen(halteStart, el);
      if (!zug) return;
      zug.touch = true;
      geradeGezogen = true;
      el.classList.add("wird-gezogen");
      navigator.vibrate?.(15);
    }, 350);
  }
});
addEventListener("pointermove", (e) => {
  if (halteUhr && Math.hypot(e.clientX - halteStart.clientX, e.clientY - halteStart.clientY) > 8) { clearTimeout(halteUhr); halteUhr = null; }
  if (!zug) return;
  if (!geradeGezogen && Math.hypot(e.clientX - zug.x, e.clientY - zug.y) < 5) return;
  geradeGezogen = true;
  if (zug.art === "knoten") { zug.teile[0].els[0]?.n.classList.add("wird-gezogen"); knotenZiehen(e); return; }
  zug.rolle.classList.add("ist-gezogen");
  zug.rolle.scrollLeft = zug.links - (e.clientX - zug.x);
  zug.rolle.scrollTop = zug.oben - (e.clientY - zug.y);
});
// Während ein Knoten per Finger gezogen wird, darf die Seite nicht scrollen.
document.addEventListener("touchmove", (e) => { if (zug?.touch) e.preventDefault(); }, { passive: false });
function zugEnde() {
  clearTimeout(halteUhr);
  halteUhr = null;
  const fertig = zug;
  zug = null;
  fertig?.rolle?.classList.remove("ist-gezogen");
  setTimeout(() => {
    geradeGezogen = false;
    if (fertig?.art !== "knoten") return;
    document.querySelectorAll(".wird-gezogen").forEach((n) => n.classList.remove("wird-gezogen"));
    if (!fertig.dx && !fertig.dy) return;
    anordnungMerken(fertig.teile.map((t) => t.k), fertig.dx, fertig.dy);
    neuZeichnenUm(fertig.knoten.schluessel);
  });
}
addEventListener("pointerup", zugEnde);
addEventListener("pointercancel", zugEnde);
app.addEventListener("contextmenu", (e) => { if (zug?.touch || (halteUhr && e.target.closest("[data-knoten]"))) e.preventDefault(); });
app.addEventListener("dragstart", (e) => { if (e.target.closest(".sb-baum")) e.preventDefault(); });
app.addEventListener("wheel", (e) => {
  const rolle = e.target.closest(".sb-rolle");
  if (!rolle || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const r = rolle.getBoundingClientRect();
  zoomen(Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
// Dasselbe mit der Tastatur: Alt und Pfeiltasten.
app.addEventListener("keydown", (e) => {
  const el = e.target.closest?.(".ist-beweglich [data-knoten]");
  const weg = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
  if (!el || !weg || !e.altKey) return;
  e.preventDefault();
  const k = z.plan.knoten.find((n) => n.schluessel === el.dataset.knoten);
  anordnungMerken(e.shiftKey ? zweigVon(k) : [k], ...weg);
  neuZeichnenUm(k.schluessel)?.focus();
});

app.addEventListener("toggle", (e) => { if (e.target.matches?.("[data-ereignis]")) { const id = Number(e.target.dataset.ereignis); if (e.target.open) z.offenesEreignis = id; else if (z.offenesEreignis === id) z.offenesEreignis = null; } }, true);
dateiwahl.addEventListener("change", () => {
  const [datei] = dateiwahl.files;
  dateiwahl.value = "";
  if (datei) dateiLaden(datei);
});

const hatDatei = (e) => e.dataTransfer?.types.includes("Files");
addEventListener("dragover", (e) => {
  if (!hatDatei(e)) return;
  e.preventDefault();
  $("#ablage").textContent = z.baum && z.gewaehlt ? `Loslassen: Bilder und Dokumente kommen zu ${vollname(person(z.gewaehlt))}` : "Datei loslassen, um sie zu öffnen";
  $("#ablage").hidden = false;
});
addEventListener("dragleave", (e) => { if (!e.relatedTarget) $("#ablage").hidden = true; });
addEventListener("drop", async (e) => {
  if (!hatDatei(e)) return;
  e.preventDefault();
  $("#ablage").hidden = true;
  const eintrag = e.dataTransfer.items[0];
  const dateien = [...e.dataTransfer.files];
  const datei = dateien[0];
  if (z.baum && datei && !/\.(sqlite3?|db|ged|gedcom|stammbaum)$/i.test(datei.name)) { if (!dialog.open) anhaengen(dateien); return; }
  const handle = await eintrag?.getAsFileSystemHandle?.().catch(() => null);
  if (datei && !dialog.open) dateiLaden(datei, handle?.kind === "file" ? handle : null);
});

addEventListener("beforeunload", (e) => { if ((z.offen && !z.probe) || erzaehler.aufnahme()) e.preventDefault(); });

zeigeStart();

/* ---------- Ohne Internet ---------- */

// Nach dem ersten Besuch liegt das Programm im Browser bereit, etwa für den Lesesaal ohne WLAN.
if ("serviceWorker" in navigator && isSecureContext) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => { /* geht auch ohne */ }));
