import { Stammbaum } from "./daten.js";
import { gedcomEinlesen, gedcomSchreiben, gedcomText } from "./gedcom.js";
import { beispielFuellen } from "./beispiel.js";
import { DARSTELLUNGEN, zeichnen } from "./darstellung.js";
import { fragenVorschlagen, fragenZu, kiAntwortLesen, kiAuftrag, vorfahrenAbstand } from "./fragen.js";
import { esc, langname, vollname, lebenszeit, mehrzahl, kuerzen as textKuerzen } from "./text.js";

const $ = (auswahl, wurzel = document) => wurzel.querySelector(auswahl);
const app = $("#app");
const dialog = $("#dialog");
const dateiwahl = $("#dateiwahl");
const DATEITYP = [{ description: "Stammbaum (SQLite)", accept: { "application/vnd.sqlite3": [".sqlite", ".sqlite3", ".db"] } }];

const z = {
  baum: null, name: "", handle: null, stand: 0, offen: false, gespeichertUm: null,
  mitte: null, gewaehlt: null, ansicht: "baum", form: "vorfahren", tiefe: 5, vorschlaege: 8, vorschlagFuer: "alle", zoom: 1, sortierung: "name"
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
function fragen({ titel, inhalt = "", knopf, senden, gefahr = false, breit = false }) {
  return new Promise((fertig) => {
    dialog.classList.toggle("ist-breit", breit);
    dialog.innerHTML = `<form novalidate><h2 id="dialogTitel">${esc(titel)}</h2>${inhalt}<p class="sb-fehler" role="alert" hidden></p>
      <div class="sb-dialog__fuss"><button type="button" class="sb-knopf" data-abbruch>Abbrechen</button><button class="sb-knopf ${gefahr ? "sb-knopf--gefahr" : "sb-knopf--haupt"}">${esc(knopf)}</button></div></form>`;
    const formular = $("form", dialog);
    let ergebnis = null;
    formular.addEventListener("submit", (ereignis) => {
      ereignis.preventDefault();
      try {
        ergebnis = senden ? senden(Object.fromEntries(new FormData(formular))) ?? true : true;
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
  if (z.baum && !z.offen) return true;
  const name = z.baum ? z.name : (await merker.lesen("entwurf"))?.name;
  if (!name) return true;
  return Boolean(await fragen({
    titel: "Änderungen verwerfen?", gefahr: true, knopf: "Verwerfen",
    inhalt: `<p>In „${esc(name)}“ gibt es Änderungen, die noch nicht in der Datei stehen.</p>`
  }));
}

function baumEinsetzen(baum, { name, handle = null, stand = 0, offen = false, probe = false }) {
  clearTimeout(entwurfsUhr);
  z.baum?.schliessen();
  bilderLeeren();
  Object.assign(z, { baum, name, handle, stand, offen, probe, gespeichertUm: null, ansicht: "baum", form: DARSTELLUNGEN[baum.info("darstellung")] ? baum.info("darstellung") : "vorfahren", zoom: 1, vorschlaege: 8, vorschlagFuer: "alle" });
  const gemerkt = Number(baum.info("mittelpunkt"));
  z.mitte = baum.personen.has(gemerkt) ? gemerkt : [...baum.personen.keys()][0] ?? null;
  z.gewaehlt = z.mitte;
  document.body.classList.remove("blatt-offen");
  zeigeWerk();
}

async function dateiLaden(datei, handle = null) {
  try {
    const sql = await sqlBereit();
    const bytes = new Uint8Array(await datei.arrayBuffer());
    if (!(await darfErsetzen())) return;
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
  document.activeElement?.blur?.(); // laufende Eingabe übernehmen
  speichertGerade = true;
  try {
    let handle = neuerOrt ? null : z.handle;
    if (!handle && window.showSaveFilePicker) handle = await showSaveFilePicker({ suggestedName: z.name, types: DATEITYP });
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
      await strom.write(z.baum.bytes());
      await strom.close();
      const datei = await handle.getFile();
      Object.assign(z, { handle, name: datei.name, stand: datei.lastModified });
      merker.setzen("letzte", { name: datei.name, handle });
    } else {
      herunterladen(z.baum.bytes(), z.name, "application/vnd.sqlite3");
      melden(`„${z.name}“ wurde heruntergeladen. Öffne beim nächsten Mal diese Fassung.`);
    }
    clearTimeout(entwurfsUhr);
    if (!z.probe) await merker.weg("entwurf");
    z.probe = false;
    z.offen = false;
    z.gespeichertUm = new Date();
    zeigeStand();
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
    geaendert();
  } catch (fehler) {
    melden(fehler.message);
  }
}

async function beispiel() {
  try {
    const baum = new Stammbaum(await sqlBereit());
    beispielFuellen(baum);
    baumEinsetzen(baum, { name: "beispiel.sqlite", probe: true });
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
    kaesten.push(`<rect x="${x}" y="${y - 19}" width="104" height="38" rx="3" fill="#111418" stroke="${gen ? "#334155" : "#d3ad6b"}" stroke-width="${gen ? 1 : 2}" opacity="${1 - gen * 0.17}"/><text x="${x + 52}" y="${y + 6}" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-size="16" fill="#d3ad6b" opacity="${1 - gen * 0.2}">${2 ** gen + index[gen]++}</text>`);
    if (gen === 3) return;
    for (const richtung of [-1, 1]) {
      const zielY = y + (richtung * hoehe) / 4;
      linien.push(`<path d="M${x + 104} ${y}h17V${zielY}h17" fill="none" stroke="#d3ad6b" opacity="${0.8 - gen * 0.2}"/>`);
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
        <button class="sb-link" data-tun="beispiel">Erst mit einer Beispielfamilie ausprobieren</button>
      </div>
      ${leereTafel()}
    </section>
    <section class="sb-erklaerung">
      <div><h2>Die Datei gehört dir</h2><p>Der Stammbaum ist eine SQLite-Datenbank auf deinem Gerät. Die Seite lädt sie nirgendwohin hoch. Leg Sicherungskopien an, denn eine zweite Fassung gibt es sonst nicht.</p></div>
      <div><h2>Speichern je nach Browser</h2><p>Chrome und Edge am Computer schreiben direkt in deine Datei zurück. In Firefox, Safari und am Handy lädst du beim Speichern eine neue Fassung herunter und öffnest beim nächsten Mal diese.</p></div>
      <div><h2>Umstieg von anderen Programmen</h2><p>GEDCOM-Dateien (.ged) aus anderen Ahnenprogrammen kannst du direkt öffnen. Exportieren geht ebenso, auf Wunsch ohne die Daten lebender Personen.</p></div>
    </section>`;
}

/* ---------- Arbeitsfläche ---------- */

const REITER = { baum: "Stammbaum", personen: "Personen", medien: "Bilder & Dokumente", weiter: "Weiterforschen" };

function zeigeWerk() {
  document.title = `${z.name} · Ahnenforschung`;
  app.innerHTML = `
    <div class="sb-werk">
      <div class="sb-leiste">
        <div class="sb-datei"><strong id="dateiname"></strong><span id="dateistand"></span></div>
        <nav class="sb-reiter" aria-label="Ansicht">${Object.entries(REITER).map(([schluessel, text]) => `<button data-reiter="${schluessel}">${esc(text)}</button>`).join("")}</nav>
        <div class="sb-suche"><input type="search" id="suche" placeholder="Person suchen" aria-label="Person suchen" autocomplete="off"><div class="sb-treffer" id="treffer" hidden></div></div>
        <button class="sb-knopf sb-knopf--haupt" id="speichern" data-tun="speichern">Speichern</button>
        <details class="sb-menue"><summary class="sb-knopf">Menü</summary><div>
          <button data-tun="speichern-unter">Speichern unter</button>
          <button data-tun="ged-alle">Als GEDCOM exportieren<small>Alle Personen, ohne Bilder und Dokumente</small></button>
          <button data-tun="ged-schutz">GEDCOM zum Weitergeben<small>Möglicherweise Lebende ohne Namen und Daten</small></button>
          <button data-tun="oeffnen">Andere Datei öffnen</button>
          <button data-tun="schliessen">Stammbaum schließen</button>
        </div></details>
      </div>
      <section class="sb-ansicht" id="ansicht" aria-label="Stammbaum"></section>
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
}

function zeigeAnsicht({ zentrieren = false } = {}) {
  document.querySelectorAll("[data-reiter]").forEach((k) => k.setAttribute("aria-pressed", String(k.dataset.reiter === z.ansicht)));
  if (z.ansicht === "baum") zeigeBaum(zentrieren);
  else if (z.ansicht === "medien") zeigeMedien();
  else if (z.ansicht === "personen") zeigePersonen();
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
  const plan = zeichnen(z.baum, z, { portraet });
  flaeche.innerHTML = `<div class="sb-formen" role="group" aria-label="Darstellung">${Object.entries(DARSTELLUNGEN).map(([f, text]) => `<button data-form-wahl="${f}" aria-pressed="${f === z.form}">${text}</button>`).join("")}</div>
    <div class="sb-rolle" tabindex="-1"><div class="sb-huelle${z.form === "faecher" ? " ist-mittig" : ""}" style="width:${plan.breite * z.zoom}px;height:${plan.hoehe * z.zoom}px"><div class="sb-baum" style="width:${plan.breite}px;height:${plan.hoehe}px;transform:scale(${z.zoom})">${plan.html}</div></div></div>
    <div class="sb-werkzeug"><button class="sb-knopf" data-tun="kleiner" aria-label="Verkleinern">−</button><button class="sb-knopf" data-tun="groesser" aria-label="Vergrößern">+</button><button class="sb-knopf" data-tun="einpassen">Einpassen</button>
    <select id="tiefe" aria-label="Angezeigte Generationen">${[3, 4, 5, 7, 10, 99].map((n) => `<option value="${n}"${n === z.tiefe ? " selected" : ""}>${n === 99 ? "Alle Generationen" : `${n} Generationen`}</option>`).join("")}</select></div>`;
  const rolle = $(".sb-rolle", flaeche);
  z.plan = plan;
  if (position) [rolle.scrollLeft, rolle.scrollTop] = position;
  else {
    rolle.scrollTop = plan.mitteY * z.zoom - rolle.clientHeight / 2;
    if (z.form !== "vorfahren" && z.form !== "nachfahren") rolle.scrollLeft = plan.mitteX * z.zoom - rolle.clientWidth / 2;
  }
}

/** Zoomt; ohne Faktor wird alles in die Fläche eingepasst. */
function zoomen(faktor) {
  const rolle = $(".sb-rolle");
  if (!rolle) return;
  z.zoom = faktor ? Math.min(1.6, Math.max(0.25, z.zoom * faktor)) : Math.min(1, Math.max(0.25, Math.min(rolle.clientWidth / z.plan.breite, rolle.clientHeight / z.plan.hoehe)));
  zeigeBaum(true);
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
const dateiart = (m) => (m.typ === "application/pdf" ? "PDF" : (m.dateiname.match(/\.([^.]{1,5})$/)?.[1] || "Datei").toUpperCase());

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
    if (BILDTYPEN.includes(typ)) {
      try {
        const bild = await createImageBitmap(datei);
        if (verkleinern && typ !== "image/gif" && datei.size > 3 * 1048576) {
          const klein = await skalieren(bild, 3000, 0.88);
          if (klein.length < daten.length) { daten = klein; typ = "image/jpeg"; name = name.replace(/\.[^.]+$/, "") + ".jpg"; }
        }
        vorschau = await skalieren(bild, 360, 0.82);
        bild.close();
      } catch { /* Beschädigtes Bild: als Datei behalten, nur ohne Vorschau. */ }
    }
    neu.push({ titel: datei.name.replace(/\.[^.]+$/, ""), dateiname: name, typ, daten, vorschau, quelle_id: quelleId });
  }
  if (z.baum !== baum || !baum.personen.has(personId)) return;
  if (neu.length) {
    const ids = baum.transaktion(() => neu.map((m) => baum.mediumAnlegen(personId, m)));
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

function mediumZeigen(id) {
  const m = z.baum.medien.get(id);
  if (!m) return;
  const bild = bildadresse(id, "daten");
  const andere = [...z.baum.personen.values()].filter((p) => !m.personen.includes(p.id));
  const quellen = z.baum.q(`SELECT id, titel, fundstelle FROM quelle WHERE person_id IN (${m.personen.map(Number).join(",") || 0}) ORDER BY id`);
  dialog.classList.add("ist-breit");
  dialog.innerHTML = `<div class="sb-medium" data-id="${id}">
    <div class="sb-medium__bild">${bild ? `<img src="${bild}" alt="${esc(mediumTitel(m))}">` : `<span class="sb-dateiart">${esc(dateiart(m))}</span>`}</div>
    <div><h2 id="dialogTitel">${esc(mediumTitel(m))}</h2><p class="sb-leise">${esc(m.dateiname)}, ${groesse(m.groesse)}</p>
      <label class="sb-feld">Titel<input data-m="titel" value="${esc(m.titel)}"></label>
      <label class="sb-feld">Datum<input data-m="datum" value="${esc(m.datum)}" placeholder="z. B. um 1910"></label>
      <label class="sb-feld">Beschreibung<textarea data-m="beschreibung" placeholder="Wer, wo, zu welchem Anlass?">${esc(m.beschreibung)}</textarea></label>
      ${quellen.length ? `<label class="sb-feld">Gehört zur Quelle<select data-m="quelle_id"><option value="">Keine</option>${quellen.map((q) => `<option value="${q.id}"${q.id === m.quelle_id ? " selected" : ""}>${esc([q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "))}</option>`).join("")}</select></label>` : ""}
      <p class="sb-feld" style="margin-top:14px;color:var(--leise)">Zugeordnete Personen</p>
      ${m.personen.map((p) => `<div class="sb-zeile"><span>${esc(vollname(person(p)))}</span><span>${m.hat_vorschau ? `<button class="sb-loesen" data-portraet="${p}">${z.baum.portraetVon.get(p) === id ? "Porträt entfernen" : "Als Porträt"}</button>` : ""}${m.personen.length > 1 ? `<button class="sb-loesen" data-ab="${p}">Entfernen</button>` : ""}</span></div>`).join("")}
      ${andere.length ? `<label class="sb-feld">Weitere Person zuordnen<input data-m="person" list="medienpersonen" autocomplete="off" placeholder="Namen eintippen und auswählen"></label><datalist id="medienpersonen">${andere.slice(0, 3000).map((p) => `<option value="${esc(listenname(p))}">`).join("")}</datalist>` : ""}
      <div class="sb-dialog__fuss"><button class="sb-knopf sb-knopf--gefahr" data-mtun="weg">Löschen</button>${m.typ === "application/pdf" ? '<button class="sb-knopf" data-mtun="ansehen">In neuem Tab öffnen</button>' : ""}<button class="sb-knopf" data-mtun="laden">Herunterladen</button><button class="sb-knopf sb-knopf--haupt" data-mtun="zu">Fertig</button></div>
    </div></div>`;
  dialog.onclose = null;
  if (!dialog.open) dialog.showModal();
}

dialog.addEventListener("change", (ereignis) => {
  const feld = ereignis.target;
  const id = Number(feld.closest(".sb-medium")?.dataset.id);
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
  if (d.portraet) { z.baum.portraetSetzen(Number(d.portraet), z.baum.portraetVon.get(Number(d.portraet)) === id ? null : id); geaendert({ blatt: true }); mediumZeigen(id); }
  else if (d.ab) { z.baum.mediumLoesen(id, Number(d.ab)); geaendert({ blatt: true }); mediumZeigen(id); }
  else if (d.mtun === "zu") dialog.close();
  else if (d.mtun === "laden") herunterladen(z.baum.mediumBytes(id), m.dateiname, "application/octet-stream");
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
  const notiert = new Set(z.baum.q("SELECT person_id, text FROM frage").map((f) => `${f.person_id}|${f.text}`));
  if (z.vorschlagFuer === "person" && !z.gewaehlt) z.vorschlagFuer = "alle";
  z.vorschlagsliste = (z.vorschlagFuer === "person" ? fragenZu(z.baum, z.gewaehlt) : fragenVorschlagen(z.baum, z.mitte)).filter((f) => !abgelehnt.has(f.schluessel) && !notiert.has(`${f.person_id}|${f.text}`));
  const vorschlaege = z.vorschlagsliste.slice(0, z.vorschlaege);
  flaeche.innerHTML = `<div class="sb-liste">
    <h2>Forschungsfragen formulieren lassen</h2><p>Die Seite leitet Fragen aus den Lücken in deinem Stammbaum ab und schlägt vor, wo du suchen kannst. Was du übernimmst, landet bei den offenen Fragen.</p>
    <div class="sb-knoepfe"><label class="sb-inline">Vorschläge für <select id="vorschlagFuer"><option value="alle"${z.vorschlagFuer === "alle" ? " selected" : ""}>alle Vorfahren</option>${z.gewaehlt ? `<option value="person"${z.vorschlagFuer === "person" ? " selected" : ""}>nur ${esc(textKuerzen(vollname(person(z.gewaehlt)), 30))}</option>` : ""}</select></label><button class="sb-knopf" data-tun="ki">Mit einer KI weiterdenken</button></div>
    ${vorschlaege.length ? `<ul>${vorschlaege.map((f, i) => `<li class="sb-vorschlag"><p>${esc(f.text)}</p><p class="sb-leise">${esc(f.hinweis)}</p><div class="sb-knoepfe"><button class="sb-knopf" data-uebernehme="${i}">Übernehmen</button><button class="sb-loesen" data-lehneab="${i}">Passt nicht</button></div></li>`).join("")}</ul>` : "<p>Keine weiteren Vorschläge. Neue entstehen, sobald du Daten ergänzt.</p>"}
    <div class="sb-knoepfe">${z.vorschlagsliste.length > z.vorschlaege ? `<button class="sb-link" data-tun="mehr-vorschlaege">Weitere zeigen (${z.vorschlagsliste.length - z.vorschlaege})</button>` : ""}${abgelehnt.size ? `<button class="sb-link" data-tun="ablehnung-zurueck">Abgelehnte wieder zeigen (${abgelehnt.size})</button>` : ""}</div>
    <h2>Offene Fragen</h2>${fragenListe.length ? `<ul>${fragenListe.map((f) => `<li>${fragezeile(f)}<button class="sb-link" data-person="${f.person_id}">${esc(vollname(person(f.person_id)))}</button></li>`).join("")}</ul>` : "<p>Keine offenen Fragen. Du notierst sie im Personenblatt, damit du beim nächsten Mal weißt, wo du weitermachen wolltest.</p>"}
    <h2>Hier endet die Linie</h2><p>Vorfahren von ${esc(z.mitte ? vollname(person(z.mitte)) : "niemandem")}, bei denen mindestens ein Elternteil fehlt.</p>${kuerzen(spitzen, ([id, text]) => zeile(id, text))}
    <h2>Widersprüche in den Daten</h2>${auffaellig.length ? kuerzen(auffaellig, ([id, h]) => zeile(id, h.join(" "))) : "<p>Keine gefunden. Geprüft werden Lebensdauer und Alter der Eltern, jeweils auf das Jahr genau.</p>"}
    <h2>Ohne Quelle</h2>${unbelegt.length ? `<p>${mehrzahl(unbelegt.length, "Vorfahre ist", "Vorfahren sind")} noch nicht belegt.</p>${kuerzen(unbelegt, (id) => zeile(id))}` : "<p>Alle Vorfahren haben mindestens eine Quelle.</p>"}
  </div>`;
  $(".sb-liste", flaeche).scrollTop = oben;
}

const fragezeile = (f) => `<div class="sb-frageblock"><div class="sb-frage${f.erledigt ? " ist-erledigt" : ""}"><input type="checkbox" id="frage${f.id}-${z.fragenNr = (z.fragenNr || 0) + 1}" data-frage="${f.id}"${f.erledigt ? " checked" : ""}><label for="frage${f.id}-${z.fragenNr}">${esc(f.text)}</label>${f.erledigt ? `<button class="sb-loesen" data-weg="frage" data-id="${f.id}">Löschen</button>` : ""}</div>${f.hinweis ? `<p class="sb-leise">${esc(f.hinweis)}</p>` : ""}${f.erledigt ? eingabe("frage", f.id, "ergebnis", "Ergebnis", f.ergebnis, 'placeholder="Was hast du herausgefunden?"') : ""}</div>`;

const ablehnungen = () => { try { const l = JSON.parse(z.baum.info("abgelehnt") || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };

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
  $("#kiKopieren").addEventListener("click", async (e) => {
    const feld = $("#kiText");
    try { await navigator.clipboard.writeText(feld.value); e.target.textContent = "Kopiert"; } catch { feld.select(); e.target.textContent = "Markiert, bitte mit Strg+C kopieren"; }
  });
  const liste = await warten;
  if (!liste) return;
  z.baum.transaktion(() => liste.forEach((f) => z.baum.einfuegen("frage", f)));
  geaendert({ blatt: true });
  melden(`${mehrzahl(liste.length, "Frage", "Fragen")} übernommen.`);
}

/* ---------- Personenblatt ---------- */

const BEZUEGE = ["", "Name", "Geburt", "Taufe", "Heirat", "Tod", "Begräbnis", "Beruf", "Abstammung"];
const eingabe = (tabelle, id, feld, text, wert, mehr = "") => `<label class="sb-feld">${text}<input data-tabelle="${tabelle}" data-id="${id}" data-feld="${feld}" value="${esc(wert)}" autocomplete="off" ${mehr}></label>`;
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
  const oben = gleichePerson ? blatt.scrollTop : 0;
  blatt.dataset.person = p.id;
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

  blatt.innerHTML = `
    <div class="sb-blatt__kopf">${bild ? `<button class="sb-portraet" data-medium="${z.baum.portraetVon.get(p.id)}" aria-label="Porträt ansehen"><img src="${bild}" alt="Porträt von ${esc(vollname(p))}"></button>` : ""}<h2 id="blattname">${esc(langname(p))}</h2><button class="sb-knopf sb-zu" data-tun="blatt-zu">Schließen</button></div>
    <div class="sb-knoepfe">${p.id === z.mitte ? '<span class="sb-leise">Ausgangsperson dieses Stammbaums</span>' : '<button class="sb-knopf" data-tun="mitte">Zur Ausgangsperson machen</button>'}</div>
    <div class="sb-warnung" id="warnung"${warnung ? "" : " hidden"}>${warnung}</div>
    <h3>Lebensdaten</h3>
    <div class="sb-paar">${eingabe("person", p.id, "vorname", "Vornamen", p.vorname)}${eingabe("person", p.id, "nachname", "Geburtsname (Mädchenname)", p.nachname)}</div>
    <div class="sb-paar">${eingabe("person", p.id, "ehename", "Ehename, falls anders", p.ehename)}${auswahl("person", p.id, "geschlecht", "Geschlecht", p.geschlecht, [["", "Unbekannt"], ["w", "Weiblich"], ["m", "Männlich"], ["d", "Divers"]])}</div>
    ${datumOrt("geburt", "Geboren")}${datumOrt("taufe", "Getauft")}${datumOrt("tod", "Gestorben")}${datumOrt("begraebnis", "Begraben")}
    <label class="sb-haken"><input type="checkbox" data-tabelle="person" data-id="${p.id}" data-feld="verstorben"${p.verstorben ? " checked" : ""}>Verstorben, auch wenn das Datum fehlt</label>
    <p class="sb-leise" style="margin-top:8px;font-size:.86rem">Ungenaue Angaben sind erlaubt: „um 1780“, „vor 1802“, „zwischen 1810 und 1815“.</p>
    <div style="margin-top:10px">${eingabe("person", p.id, "beruf", "Beruf, Stand", p.beruf)}</div>
    <h3>Familie</h3>
    <dl class="sb-verwandt">
      ${eltern.length ? `<dt>Eltern</dt>${eltern.map((e) => `<dd class="sb-zeile"><span>${link(e.id, artText(e.art))}</span><button class="sb-loesen" data-loese="${p.id}-${e.id}">Verbindung lösen</button></dd>`).join("")}` : ""}
    </dl>
    ${familien.map((f, i) => familienblock(p.id, f, familien.slice(0, i + 1).filter((g) => g.ehe?.art === "Ehe").length, familien.filter((g) => g.ehe?.art === "Ehe").length)).join("")}
    <dl class="sb-verwandt">
      ${geschwister.length ? `<dt>Geschwister und Halbgeschwister</dt>${geschwister.map((g) => `<dd>${link(g)}</dd>`).join("")}` : ""}
    </dl>
    <div class="sb-knoepfe">${plaetze[0] ? "" : `<button class="sb-knopf" data-ergaenze="vater" data-id="${p.id}">Vater ergänzen</button>`}${plaetze[1] ? "" : `<button class="sb-knopf" data-ergaenze="mutter" data-id="${p.id}">Mutter ergänzen</button>`}<button class="sb-knopf" data-ergaenze="partner" data-id="${p.id}">${familien.some((f) => f.ehe) ? "Weitere Ehe oder Beziehung" : "Ehe oder Beziehung ergänzen"}</button><button class="sb-knopf" data-ergaenze="kind" data-id="${p.id}">Kind ergänzen</button></div>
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
    <div class="sb-knoepfe" style="margin-top:28px"><button class="sb-knopf sb-knopf--gefahr" data-tun="person-weg">Person löschen</button></div>`;
  blatt.querySelectorAll("details[data-quelle]").forEach((d) => { d.open = offeneQuellen.has(Number(d.dataset.quelle)); });
  blatt.scrollTop = oben;
}

function waehlen(id, { zeigen = false } = {}) {
  if (!z.baum.personen.has(id)) return;
  z.gewaehlt = id;
  zeigeBlatt();
  document.body.classList.add("blatt-offen");
  if (z.ansicht === "medien" || (z.ansicht === "weiter" && z.vorschlagFuer === "person")) zeigeAnsicht();
  if (z.ansicht !== "baum") return;
  document.querySelectorAll(".sb-baum [data-person]").forEach((k) => k.classList.toggle("ist-gewaehlt", Number(k.dataset.person) === id));
  if (zeigen) $(`.sb-baum [data-person="${id}"]`)?.scrollIntoView({ block: "center", inline: "center" });
}

/* ---------- Ergänzen und Löschen ---------- */

function namensfelder({ nachname = "", geschlecht = "" } = {}) {
  return `<div class="sb-paar" style="margin-top:14px"><label class="sb-feld">Vornamen<input name="vorname" autocomplete="off" autofocus></label><label class="sb-feld">Geburtsname (Mädchenname)<input name="nachname" autocomplete="off" value="${esc(nachname)}"></label></div>
    <label class="sb-feld" style="margin-bottom:12px">Ehename, falls anders<input name="ehename" autocomplete="off"></label>
    <div class="sb-paar"><label class="sb-feld">Geboren<input name="geburt_datum" autocomplete="off" placeholder="z. B. um 1850"></label><label class="sb-feld">Geschlecht<select name="geschlecht">${[["", "Unbekannt"], ["w", "Weiblich"], ["m", "Männlich"], ["d", "Divers"]].map(([w, t]) => `<option value="${w}"${w === geschlecht ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>`;
}

function personPruefen({ vorname, nachname, ehename, geburt_datum, geschlecht }) {
  if (!vorname.trim() && !nachname.trim() && !ehename.trim()) throw new Error("Trage mindestens einen Namen ein.");
  return { vorname: vorname.trim(), nachname: nachname.trim(), ehename: ehename.trim(), geburt_datum: geburt_datum.trim(), geschlecht };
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
}

/** Führt eine Löschung aus und bietet an, den Zustand davor zurückzuholen. */
function mitRueckweg(text, aufgabe) {
  const davor = z.baum.bytes();
  const baum = z.baum;
  const { mitte, gewaehlt } = z;
  aufgabe();
  bilderLeeren();
  geaendert({ blatt: true });
  melden(text, {
    text: "Rückgängig",
    tun: () => {
      if (z.baum !== baum) return;
      z.baum = new Stammbaum(SQL, davor);
      baum.schliessen();
      bilderLeeren();
      Object.assign(z, { mitte, gewaehlt });
      geaendert({ blatt: true });
    }
  });
}

function personLoeschen() {
  const id = z.gewaehlt;
  mitRueckweg(`${vollname(person(id))} wurde gelöscht, samt Quellen und Fragen.`, () => {
    const verwandt = [...(z.baum.kinderVon.get(id) || []).map((k) => k.id), ...(z.baum.partnerVon.get(id) || []).map((e) => e.partner), ...(z.baum.elternVon.get(id) || []).map((e) => e.id)];
    z.baum.loeschen("person", id);
    const ersatz = verwandt[0] ?? [...z.baum.personen.keys()].find((k) => k !== id) ?? null;
    if (z.mitte === id) { z.mitte = ersatz; z.baum.setInfo("mittelpunkt", ersatz ?? ""); }
    z.gewaehlt = ersatz;
  });
}

/* ---------- Ereignisse ---------- */

const AKTIONEN = {
  oeffnen, neu: neuerBaum, beispiel, schliessen, erste: ersteAnlegen,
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
  anhang: () => anhangWaehlen(),
  ki: kiDialog,
  "mehr-vorschlaege": () => { z.vorschlaege += 12; zeigeWeiter(); },
  "ablehnung-zurueck": () => { z.baum.setInfo("abgelehnt", "[]"); geaendert(); }
};

let geradeGezogen = false;
app.addEventListener("click", (ereignis) => {
  if (geradeGezogen) return;
  const ziel = ereignis.target.closest("button, .sb-sektor");
  if (!ziel) return;
  const d = ziel.dataset;
  if (ziel.closest(".sb-menue")) ziel.closest(".sb-menue").open = false;
  if (d.tun) AKTIONEN[d.tun]();
  else if (d.reiter) { z.ansicht = d.reiter; zeigeAnsicht({ zentrieren: true }); }
  else if (d.formWahl) { z.form = d.formWahl; z.zoom = 1; z.baum.setInfo("darstellung", z.form); zeigeBaum(true); if (z.form === "faecher" || z.form === "sanduhr") zoomen(0); }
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
  else if (d.weg) mitRueckweg({ quelle: "Quelle gelöscht.", frage: "Frage gelöscht.", partnerschaft: "Beziehung gelöscht. Beide Personen bleiben erhalten." }[d.weg], () => z.baum.loeschen(d.weg, Number(d.id)));
});

app.addEventListener("change", (ereignis) => {
  const feld = ereignis.target;
  const d = feld.dataset;
  if (feld.id === "tiefe") { z.tiefe = Number(feld.value); zeigeAnsicht({ zentrieren: true }); return; }
  if (feld.id === "vorschlagFuer") { z.vorschlagFuer = feld.value; z.vorschlaege = 8; zeigeWeiter(); return; }
  if (d.frage) { z.baum.setzen("frage", Number(d.frage), "erledigt", feld.checked ? 1 : 0); geaendert({ blatt: true }); return; }
  if (!d.feld) return;
  const wert = feld.type === "checkbox" ? (feld.checked ? 1 : 0) : feld.value.trim();
  z.baum.setzen(d.tabelle, Number(d.id), d.feld, wert);
  // Art und Ende einer Beziehung ändern, welche Felder das Blatt zeigt.
  geaendert({ blatt: d.tabelle === "partnerschaft" && feld.tagName === "SELECT" });
  const p = z.gewaehlt && person(z.gewaehlt);
  if (!p) return;
  $("#blattname").textContent = langname(p);
  const warnung = warnkasten(p.id);
  $("#warnung").innerHTML = warnung;
  $("#warnung").hidden = !warnung;
});

app.addEventListener("submit", (ereignis) => {
  if (ereignis.target.dataset.form !== "frage") return;
  ereignis.preventDefault();
  const text = new FormData(ereignis.target).get("text").trim();
  if (!text) return;
  z.baum.einfuegen("frage", { person_id: z.gewaehlt, text });
  geaendert({ blatt: true });
  $("[data-form=frage] input").focus();
});

app.addEventListener("input", (ereignis) => {
  if (ereignis.target.id !== "suche") return;
  const worte = ereignis.target.value.toLowerCase().split(/\s+/).filter(Boolean);
  const liste = $("#treffer");
  liste.hidden = !worte.length;
  if (!worte.length) return;
  const treffer = [...z.baum.personen.values()].filter((p) => {
    const text = `${p.vorname} ${p.nachname} ${p.ehename} ${p.geburt_datum} ${p.geburt_ort} ${p.tod_datum} ${p.tod_ort} ${p.beruf}`.toLowerCase();
    return worte.every((w) => text.includes(w));
  });
  liste.innerHTML = treffer.slice(0, 30).map((p) => `<button data-person="${p.id}">${esc(langname(p))}<small>${esc([lebenszeit(p), p.geburt_ort].filter(Boolean).join(", "))}</small></button>`).join("") || "<p>Niemand gefunden. Gesucht wird in Namen, Orten, Daten und Berufen.</p>";
});

document.addEventListener("keydown", (ereignis) => {
  if ((ereignis.ctrlKey || ereignis.metaKey) && ereignis.key.toLowerCase() === "s" && z.baum) { ereignis.preventDefault(); if (!dialog.open) speichern(); }
  if (ereignis.key === "Escape" && !dialog.open) {
    if ($("#treffer")) $("#treffer").hidden = true;
    if ($(".sb-menue")) $(".sb-menue").open = false;
  }
});
app.addEventListener("keydown", (ereignis) => {
  const sektor = ereignis.target.closest(".sb-sektor");
  if (sektor && (ereignis.key === "Enter" || ereignis.key === " ")) { ereignis.preventDefault(); sektor.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
});
document.addEventListener("click", (ereignis) => {
  if (!ereignis.target.closest(".sb-suche") && $("#treffer")) $("#treffer").hidden = true;
  if (!ereignis.target.closest(".sb-menue") && $(".sb-menue")) $(".sb-menue").open = false;
});

// Baum mit der Maus verschieben; Touch nutzt das normale Scrollen.
let zug = null;
app.addEventListener("pointerdown", (e) => {
  const rolle = e.target.closest(".sb-rolle");
  geradeGezogen = false;
  if (rolle && e.pointerType === "mouse" && e.button === 0) zug = { rolle, x: e.clientX, y: e.clientY, links: rolle.scrollLeft, oben: rolle.scrollTop };
});
addEventListener("pointermove", (e) => {
  if (!zug) return;
  const [dx, dy] = [e.clientX - zug.x, e.clientY - zug.y];
  if (!geradeGezogen && Math.hypot(dx, dy) < 5) return;
  geradeGezogen = true;
  zug.rolle.classList.add("ist-gezogen");
  zug.rolle.scrollLeft = zug.links - dx;
  zug.rolle.scrollTop = zug.oben - dy;
});
addEventListener("pointerup", () => {
  zug?.rolle.classList.remove("ist-gezogen");
  zug = null;
  setTimeout(() => { geradeGezogen = false; });
});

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
  if (z.baum && datei && !/\.(sqlite3?|db|ged|gedcom)$/i.test(datei.name)) { if (!dialog.open) anhaengen(dateien); return; }
  const handle = await eintrag?.getAsFileSystemHandle?.().catch(() => null);
  if (datei && !dialog.open) dateiLaden(datei, handle?.kind === "file" ? handle : null);
});

addEventListener("beforeunload", (e) => { if (z.offen && !z.probe) e.preventDefault(); });

zeigeStart();
