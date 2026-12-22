/*
 * Datenschicht: Ein Stammbaum ist genau eine SQLite-Datei.
 * Das Schema ist in FORMAT.md beschrieben. SQLite läuft über sql.js im Browser.
 */

const APP_ID = 0x53544d42; // "STMB"
export const SCHEMA_VERSION = 5;

/* Seit Version 2: Medien, Art der Trennung, Hinweise und Ergebnisse zu Fragen. */
const NEU_IN_2 = `
ALTER TABLE partnerschaft ADD COLUMN ende_art TEXT NOT NULL DEFAULT '';
ALTER TABLE frage ADD COLUMN hinweis TEXT NOT NULL DEFAULT '';
ALTER TABLE frage ADD COLUMN ergebnis TEXT NOT NULL DEFAULT '';
CREATE TABLE medium (
  id INTEGER PRIMARY KEY,
  quelle_id INTEGER REFERENCES quelle(id) ON DELETE SET NULL,
  titel TEXT NOT NULL DEFAULT '', datum TEXT NOT NULL DEFAULT '', beschreibung TEXT NOT NULL DEFAULT '',
  dateiname TEXT NOT NULL, typ TEXT NOT NULL DEFAULT '', daten BLOB NOT NULL, vorschau BLOB
);
CREATE TABLE medium_person (
  medium_id INTEGER NOT NULL REFERENCES medium(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  portraet INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (medium_id, person_id)
);
CREATE INDEX medium_person_idx ON medium_person(person_id);
`;

/* Seit Version 3: Biographien und Artikel, freie Metadaten, Zeitstempel. */
const NEU_IN_3 = `
ALTER TABLE person ADD COLUMN angelegt TEXT NOT NULL DEFAULT '';
ALTER TABLE person ADD COLUMN geaendert TEXT NOT NULL DEFAULT '';
CREATE TABLE artikel (
  id INTEGER PRIMARY KEY,
  person_id INTEGER REFERENCES person(id) ON DELETE CASCADE,
  art TEXT NOT NULL DEFAULT 'Artikel', titel TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
  verfasser TEXT NOT NULL DEFAULT '', datum TEXT NOT NULL DEFAULT '', schlagworte TEXT NOT NULL DEFAULT '',
  stand TEXT NOT NULL DEFAULT 'Entwurf', angelegt TEXT NOT NULL DEFAULT '', geaendert TEXT NOT NULL DEFAULT ''
);
CREATE TABLE metadatum (
  id INTEGER PRIMARY KEY,
  objekt TEXT NOT NULL CHECK (objekt IN ('person', 'medium', 'quelle', 'artikel')),
  objekt_id INTEGER NOT NULL, feld TEXT NOT NULL DEFAULT '', wert TEXT NOT NULL DEFAULT ''
);
CREATE INDEX metadatum_idx ON metadatum(objekt, objekt_id);
CREATE INDEX artikel_idx ON artikel(person_id);
${["person", "medium", "quelle", "artikel"].map((t) => `CREATE TRIGGER ${t}_metadaten AFTER DELETE ON ${t} BEGIN DELETE FROM metadatum WHERE objekt = '${t}' AND objekt_id = OLD.id; END;`).join("\n")}
`;

/* Seit Version 4: Ereignisse mit Beteiligten und konkurrierende Aussagen. */
const NEU_IN_4 = `
CREATE TABLE ereignis (
  id INTEGER PRIMARY KEY,
  art TEXT NOT NULL DEFAULT 'Sonstiges', datum TEXT NOT NULL DEFAULT '', ort TEXT NOT NULL DEFAULT '',
  beschreibung TEXT NOT NULL DEFAULT '', quelle_id INTEGER REFERENCES quelle(id) ON DELETE SET NULL
);
CREATE TABLE ereignis_person (
  ereignis_id INTEGER NOT NULL REFERENCES ereignis(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  rolle TEXT NOT NULL DEFAULT 'Hauptperson',
  PRIMARY KEY (ereignis_id, person_id, rolle)
);
CREATE TABLE aussage (
  id INTEGER PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  feld TEXT NOT NULL, wert TEXT NOT NULL DEFAULT '',
  quelle_id INTEGER REFERENCES quelle(id) ON DELETE SET NULL,
  gewicht INTEGER NOT NULL DEFAULT 2, begruendung TEXT NOT NULL DEFAULT ''
);
CREATE INDEX ereignis_person_idx ON ereignis_person(person_id);
CREATE INDEX aussage_idx ON aussage(person_id);
`;

/* Seit Version 5: Lage und frühere Namen von Orten, Forschungsprotokoll. */
const NEU_IN_5 = `
CREATE TABLE ort (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
  breite REAL, laenge REAL, frueher TEXT NOT NULL DEFAULT '', notiz TEXT NOT NULL DEFAULT ''
);
CREATE TABLE protokoll (
  id INTEGER PRIMARY KEY,
  person_id INTEGER REFERENCES person(id) ON DELETE SET NULL,
  datum TEXT NOT NULL DEFAULT '', archiv TEXT NOT NULL DEFAULT '', bestand TEXT NOT NULL DEFAULT '',
  gesucht TEXT NOT NULL DEFAULT '', ergebnis TEXT NOT NULL DEFAULT 'offen', notiz TEXT NOT NULL DEFAULT ''
);
CREATE INDEX protokoll_idx ON protokoll(person_id);
`;

const SCHEMA = `
CREATE TABLE info (schluessel TEXT PRIMARY KEY, wert TEXT);
CREATE TABLE person (
  id INTEGER PRIMARY KEY,
  vorname TEXT NOT NULL DEFAULT '', nachname TEXT NOT NULL DEFAULT '', ehename TEXT NOT NULL DEFAULT '',
  geschlecht TEXT NOT NULL DEFAULT '' CHECK (geschlecht IN ('', 'm', 'w', 'd')),
  geburt_datum TEXT NOT NULL DEFAULT '', geburt_ort TEXT NOT NULL DEFAULT '',
  taufe_datum TEXT NOT NULL DEFAULT '', taufe_ort TEXT NOT NULL DEFAULT '',
  tod_datum TEXT NOT NULL DEFAULT '', tod_ort TEXT NOT NULL DEFAULT '',
  begraebnis_datum TEXT NOT NULL DEFAULT '', begraebnis_ort TEXT NOT NULL DEFAULT '',
  verstorben INTEGER NOT NULL DEFAULT 0,
  beruf TEXT NOT NULL DEFAULT '', notiz TEXT NOT NULL DEFAULT ''
);
CREATE TABLE elternschaft (
  kind_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  elternteil_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  art TEXT NOT NULL DEFAULT 'leiblich',
  PRIMARY KEY (kind_id, elternteil_id), CHECK (kind_id <> elternteil_id)
);
CREATE TABLE partnerschaft (
  id INTEGER PRIMARY KEY,
  person_a INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  person_b INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  art TEXT NOT NULL DEFAULT 'Ehe',
  datum TEXT NOT NULL DEFAULT '', ort TEXT NOT NULL DEFAULT '', ende_datum TEXT NOT NULL DEFAULT ''
);
CREATE TABLE quelle (
  id INTEGER PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  bezug TEXT NOT NULL DEFAULT '', titel TEXT NOT NULL DEFAULT '', fundstelle TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '', wortlaut TEXT NOT NULL DEFAULT ''
);
CREATE TABLE frage (
  id INTEGER PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  text TEXT NOT NULL, erledigt INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX eltern_idx ON elternschaft(elternteil_id);
CREATE INDEX quelle_idx ON quelle(person_id);
CREATE INDEX frage_idx ON frage(person_id);
${NEU_IN_2}
${NEU_IN_3}
${NEU_IN_4}
${NEU_IN_5}
PRAGMA application_id = ${APP_ID};
PRAGMA user_version = ${SCHEMA_VERSION};
`;

export const FELDER = {
  person: ["vorname", "nachname", "ehename", "geschlecht", "geburt_datum", "geburt_ort", "taufe_datum", "taufe_ort", "tod_datum", "tod_ort", "begraebnis_datum", "begraebnis_ort", "verstorben", "beruf", "notiz"],
  partnerschaft: ["art", "datum", "ort", "ende_datum", "ende_art"],
  quelle: ["bezug", "titel", "fundstelle", "url", "wortlaut"],
  frage: ["text", "erledigt", "hinweis", "ergebnis"],
  medium: ["quelle_id", "titel", "datum", "beschreibung", "dateiname", "typ", "daten", "vorschau"],
  artikel: ["art", "titel", "text", "verfasser", "datum", "schlagworte", "stand"],
  metadatum: ["objekt", "objekt_id", "feld", "wert"],
  ereignis: ["art", "datum", "ort", "beschreibung", "quelle_id"],
  aussage: ["feld", "wert", "quelle_id", "gewicht", "begruendung"],
  ort: ["name", "breite", "laenge", "frueher", "notiz"],
  protokoll: ["person_id", "datum", "archiv", "bestand", "gesucht", "ergebnis", "notiz"]
};

/** Erste Jahreszahl aus einer frei formulierten Datumsangabe ("um 1780", "12.03.1784"). */
export function jahr(text) {
  const treffer = String(text || "").match(/(?<!\d)(\d{4})(?!\d)/) || String(text || "").match(/(?<!\d)(\d{3})(?!\d)/);
  return treffer ? Number(treffer[1]) : null;
}

/** Frühestes und spätestes mögliches Jahr, damit „nach 1935“ nicht wie „1935“ behandelt wird. */
export function zeitraum(text) {
  const t = String(text || "").trim().toLowerCase();
  const j = jahr(t);
  if (j === null) return null;
  if (t.startsWith("vor ")) return [-Infinity, j];
  if (t.startsWith("nach ")) return [j, Infinity];
  if (/^(um|ca|circa|etwa|ungefähr|geschätzt|errechnet)\b/.test(t)) return [j - 5, j + 5];
  const jahre = (t.match(/(?<!\d)\d{4}(?!\d)/g) || [j]).map(Number);
  return [Math.min(...jahre), Math.max(...jahre)];
}

/** Kurze Beschriftung eines Schritts, abgeleitet aus den betroffenen Tabellen. */
function beschreiben(zeilen) {
  const namen = { person: "Person", elternschaft: "Eltern-Kind-Verbindung", partnerschaft: "Beziehung", quelle: "Quelle", frage: "Frage", medium: "Bild oder Dokument", medium_person: "Bildzuordnung", artikel: "Artikel", metadatum: "Metadaten", ereignis: "Ereignis", ereignis_person: "Beteiligung", aussage: "Aussage", ort: "Ort", protokoll: "Suche im Protokoll", info: "Einstellung" };
  const taten = { neu: "angelegt", anders: "geändert", weg: "gelöscht" };
  const rang = Object.keys(namen);
  const wichtig = [...zeilen].sort((a, b) => (a.art === "anders") - (b.art === "anders") || rang.indexOf(a.tabelle) - rang.indexOf(b.tabelle))[0];
  const gleich = new Set(zeilen.filter((r) => r.tabelle === wichtig.tabelle && r.art === wichtig.art).map((r) => r.befehl)).size;
  return `${namen[wichtig.tabelle] || wichtig.tabelle} ${taten[wichtig.art]}${gleich > 1 ? ` (${gleich})` : ""}`;
}

const jetzt = () => new Date().toISOString().slice(0, 16).replace("T", " ");

export class Stammbaum {
  constructor(SQL, bytes) {
    this.SQL = SQL;
    this.db = bytes ? new SQL.Database(bytes) : new SQL.Database();
    try {
      if (bytes) this.pruefen();
      else this.db.exec(SCHEMA);
      this.db.run("PRAGMA foreign_keys = ON");
      this.laden();
      this.schritte = [];
      this.spaeter = [];
    } catch (fehler) {
      this.db.close();
      throw fehler;
    }
  }

  pruefen() {
    let tabellen;
    try {
      tabellen = this.q("SELECT name FROM sqlite_master WHERE type = 'table'").map((z) => z.name);
    } catch {
      throw new Error("Die Datei ist keine lesbare SQLite-Datenbank oder sie ist beschädigt.");
    }
    if (!["person", "elternschaft", "partnerschaft", "quelle", "frage", "info"].every((t) => tabellen.includes(t))) {
      throw new Error("Das ist zwar eine SQLite-Datenbank, aber kein Stammbaum aus diesem Werkzeug.");
    }
    if (this.q("PRAGMA user_version")[0].user_version > SCHEMA_VERSION) {
      throw new Error("Die Datei stammt aus einer neueren Version dieses Werkzeugs. Lade die Seite neu und versuche es noch einmal.");
    }
    if (this.q("PRAGMA quick_check")[0].quick_check !== "ok") {
      throw new Error("Die Datenbankdatei ist beschädigt. Öffne am besten eine ältere Sicherungskopie.");
    }
    if (this.q("PRAGMA user_version")[0].user_version < 2) {
      this.db.exec(`BEGIN; ${NEU_IN_2}
        UPDATE partnerschaft SET ende_art = CASE art WHEN 'Ehe' THEN 'geschieden' ELSE 'getrennt' END WHERE ende_datum <> '';
        PRAGMA user_version = 2; COMMIT;`);
      this.umgestellt = true;
    }
    if (this.q("PRAGMA user_version")[0].user_version < 3) {
      this.db.exec(`BEGIN; ${NEU_IN_3} PRAGMA user_version = 3; COMMIT;`);
      this.umgestellt = true;
    }
    if (this.q("PRAGMA user_version")[0].user_version < 4) {
      this.db.exec(`BEGIN; ${NEU_IN_4} PRAGMA user_version = 4; COMMIT;`);
      this.umgestellt = true;
    }
    if (this.q("PRAGMA user_version")[0].user_version < 5) {
      this.db.exec(`BEGIN; ${NEU_IN_5} PRAGMA user_version = 5; COMMIT;`);
      this.umgestellt = true;
    }
  }

  q(sql, werte = []) {
    const abfrage = this.db.prepare(sql);
    try {
      abfrage.bind(werte);
      const zeilen = [];
      while (abfrage.step()) zeilen.push(abfrage.getAsObject());
      return zeilen;
    } finally {
      abfrage.free();
    }
  }

  /** Baut den Zwischenspeicher für Verwandtschaft und Suche neu auf. */
  laden() {
    this.personen = new Map(this.q("SELECT * FROM person ORDER BY id").map((p) => [p.id, p]));
    this.elternVon = new Map();
    this.kinderVon = new Map();
    const ablegen = (karte, schluessel, wert) => {
      if (!karte.has(schluessel)) karte.set(schluessel, []);
      karte.get(schluessel).push(wert);
    };
    for (const e of this.q("SELECT * FROM elternschaft ORDER BY rowid")) {
      if (!this.personen.has(e.kind_id) || !this.personen.has(e.elternteil_id)) continue;
      ablegen(this.elternVon, e.kind_id, { id: e.elternteil_id, art: e.art });
      ablegen(this.kinderVon, e.elternteil_id, { id: e.kind_id, art: e.art });
    }
    for (const liste of this.kinderVon.values()) liste.sort((a, b) => (this.geburtsjahr(a.id) ?? 9999) - (this.geburtsjahr(b.id) ?? 9999));
    this.partnerVon = new Map();
    for (const p of this.q("SELECT * FROM partnerschaft ORDER BY id")) {
      p.beginn = jahr(p.datum);
      if (!this.personen.has(p.person_a) || !this.personen.has(p.person_b)) continue;
      ablegen(this.partnerVon, p.person_a, { ...p, partner: p.person_b });
      ablegen(this.partnerVon, p.person_b, { ...p, partner: p.person_a });
    }
    for (const liste of this.partnerVon.values()) liste.sort((a, b) => (a.beginn ?? 9999) - (b.beginn ?? 9999) || a.id - b.id);
    this.medien = new Map(this.q("SELECT id, quelle_id, titel, datum, beschreibung, dateiname, typ, LENGTH(daten) AS groesse, vorschau IS NOT NULL AS hat_vorschau FROM medium ORDER BY id").map((m) => [m.id, { ...m, personen: [] }]));
    this.medienVon = new Map();
    this.portraetVon = new Map();
    for (const v of this.q("SELECT * FROM medium_person ORDER BY rowid")) {
      if (!this.medien.has(v.medium_id) || !this.personen.has(v.person_id)) continue;
      this.medien.get(v.medium_id).personen.push(v.person_id);
      ablegen(this.medienVon, v.person_id, v.medium_id);
      if (v.portraet) this.portraetVon.set(v.person_id, v.medium_id);
    }
    this.quellen = new Map(this.q("SELECT * FROM quelle ORDER BY id").map((q) => [q.id, q]));
    this.artikel = new Map(this.q("SELECT * FROM artikel ORDER BY id").map((a) => [a.id, a]));
    this.ereignisse = new Map(this.q("SELECT * FROM ereignis ORDER BY id").map((e) => [e.id, { ...e, beteiligte: [] }]));
    this.ereignisseVon = new Map();
    for (const b of this.q("SELECT * FROM ereignis_person ORDER BY rowid")) {
      if (!this.ereignisse.has(b.ereignis_id) || !this.personen.has(b.person_id)) continue;
      this.ereignisse.get(b.ereignis_id).beteiligte.push({ id: b.person_id, rolle: b.rolle });
      ablegen(this.ereignisseVon, b.person_id, { ereignis: this.ereignisse.get(b.ereignis_id), rolle: b.rolle });
    }
    this.orte = new Map(this.q("SELECT * FROM ort").map((o) => [o.name, o]));
    this.aussagenVon = new Map();
    for (const a of this.q("SELECT * FROM aussage ORDER BY id")) ablegen(this.aussagenVon, a.person_id, a);
    this.metaVon = new Map();
    for (const m of this.q("SELECT * FROM metadatum ORDER BY id")) ablegen(this.metaVon, `${m.objekt}${m.objekt_id}`, m);
    this.quellenzahl = new Map(this.q("SELECT person_id, COUNT(*) AS n FROM quelle GROUP BY person_id").map((z) => [z.person_id, z.n]));
  }

  metadaten(objekt, id) {
    return this.metaVon.get(`${objekt}${id}`) || [];
  }

  /** Angaben zum Stammbaum als Ganzes. */
  stammdaten() {
    try { const m = JSON.parse(this.info("stammdaten") || "{}"); return m && typeof m === "object" ? m : {}; } catch { return {}; }
  }

  geburtsjahr(id) {
    const p = this.personen.get(id);
    return p ? jahr(p.geburt_datum) ?? jahr(p.taufe_datum) : null;
  }

  todesjahr(id) {
    const p = this.personen.get(id);
    return p ? jahr(p.tod_datum) ?? jahr(p.begraebnis_datum) : null;
  }

  /**
   * Familien einer Person: je Partnerschaft ein Eintrag mit den gemeinsamen Kindern,
   * danach Kinder mit Partnern ohne eingetragene Beziehung und mit unbekanntem Elternteil.
   */
  familien(id) {
    const familien = (this.partnerVon.get(id) || []).map((ehe) => ({ ehe, partner: ehe.partner, kinder: [] }));
    for (const k of this.kinderVon.get(id) || []) {
      const anderer = (this.elternVon.get(k.id) || []).find((e) => e.id !== id)?.id ?? null;
      const passend = familien.filter((f) => f.partner === anderer);
      const geboren = this.geburtsjahr(k.id);
      // Hat dasselbe Paar zweimal geheiratet, entscheidet das Geburtsjahr.
      let familie = passend.findLast((f) => geboren !== null && f.ehe?.beginn && f.ehe.beginn <= geboren) || passend[0];
      if (!familie) familien.push(familie = { ehe: null, partner: anderer, kinder: [] });
      familie.kinder.push(k);
    }
    return familien;
  }

  /** [Vater-Platz, Mutter-Platz]. Fehlt das Geschlecht, wird der freie Platz genutzt. */
  elternplaetze(id) {
    const eltern = (this.elternVon.get(id) || []).map((e) => e.id);
    const plaetze = [null, null];
    const rest = [];
    for (const e of eltern) {
      const platz = { m: 0, w: 1 }[this.personen.get(e).geschlecht];
      if (platz !== undefined && plaetze[platz] === null) plaetze[platz] = e;
      else rest.push(e);
    }
    for (const e of rest) {
      const frei = plaetze.indexOf(null);
      if (frei >= 0) plaetze[frei] = e;
    }
    return plaetze;
  }

  geschwister(id) {
    const ids = new Set();
    for (const e of this.elternVon.get(id) || []) for (const k of this.kinderVon.get(e.id) || []) if (k.id !== id) ids.add(k.id);
    return [...ids];
  }

  istVorfahre(vorfahr, person) {
    const gesehen = new Set();
    const offen = [person];
    while (offen.length) {
      const aktuell = offen.pop();
      if (aktuell === vorfahr) return true;
      if (gesehen.has(aktuell)) continue;
      gesehen.add(aktuell);
      for (const e of this.elternVon.get(aktuell) || []) offen.push(e.id);
    }
    return false;
  }

  info(schluessel) {
    return this.q("SELECT wert FROM info WHERE schluessel = ?", [schluessel])[0]?.wert ?? null;
  }

  setInfo(schluessel, wert) {
    this.db.run("INSERT INTO info VALUES (?, ?) ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert", [schluessel, String(wert)]);
  }

  einfuegen(tabelle, werte) {
    if (tabelle === "person" || tabelle === "artikel") werte = { ...werte, angelegt: jetzt(), geaendert: jetzt() };
    const spalten = Object.keys(werte);
    const erlaubt = [...FELDER[tabelle], "person_id", "person_a", "person_b", "angelegt", "geaendert"];
    if (!spalten.every((s) => erlaubt.includes(s))) throw new Error("Unbekanntes Feld");
    this.db.run(`INSERT INTO ${tabelle} (${spalten.join(", ")}) VALUES (${spalten.map(() => "?").join(", ")})`, Object.values(werte));
    return this.q("SELECT last_insert_rowid() AS id")[0].id;
  }

  setzen(tabelle, id, feld, wert) {
    if (!FELDER[tabelle]?.includes(feld)) throw new Error("Unbekanntes Feld");
    this.db.run(`UPDATE ${tabelle} SET ${feld} = ?${tabelle === "person" || tabelle === "artikel" ? ", geaendert = " + `'${jetzt()}'` : ""} WHERE id = ?`, [wert, id]);
  }

  loeschen(tabelle, id) {
    if (!FELDER[tabelle]) throw new Error("Unbekannte Tabelle");
    this.db.run(`DELETE FROM ${tabelle} WHERE id = ?`, [id]);
    if (tabelle === "person") { this.medienAufraeumen(); this.ereignisseAufraeumen(); }
    if (tabelle === "medium") this.lueckenhaft = true;
  }

  elternteilVerbinden(kind, elternteil, art = "leiblich") {
    if (kind === elternteil) throw new Error("Eine Person kann nicht ihr eigener Elternteil sein.");
    const vorhanden = this.elternVon.get(kind) || [];
    if (vorhanden.some((e) => e.id === elternteil)) throw new Error("Diese beiden sind bereits als Elternteil und Kind verbunden.");
    if (vorhanden.length >= 2) throw new Error("Hier sind schon zwei Elternteile eingetragen. Löse zuerst eine Verbindung.");
    if (this.istVorfahre(kind, elternteil)) throw new Error("Das ergäbe einen Kreis: Das Kind ist selbst ein Vorfahre dieses Elternteils.");
    this.db.run("INSERT INTO elternschaft VALUES (?, ?, ?)", [kind, elternteil, art]);
    this.laden();
  }

  elternteilLoesen(kind, elternteil) {
    this.db.run("DELETE FROM elternschaft WHERE kind_id = ? AND elternteil_id = ?", [kind, elternteil]);
  }

  /** Lebt die Person möglicherweise noch? Im Zweifel ja, damit beim Export nichts durchrutscht. */
  moeglicherweiseLebend(id) {
    const p = this.personen.get(id);
    if (p.verstorben || p.tod_datum || p.tod_ort || p.begraebnis_datum || p.begraebnis_ort) return false;
    const heute = new Date().getFullYear();
    const geboren = zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
    if (geboren) return heute - geboren[1] <= 110;
    const gesehen = new Set([id]);
    let ebene = [id];
    for (let abstand = 1; ebene.length; abstand++) {
      ebene = ebene.flatMap((e) => (this.kinderVon.get(e) || []).map((k) => k.id)).filter((k) => !gesehen.has(k) && gesehen.add(k));
      if (ebene.some((k) => this.geburtsjahr(k) !== null && heute - this.geburtsjahr(k) + abstand * 15 > 110)) return false;
    }
    return true;
  }

  /** Sichere Widersprüche in den Lebensdaten, jahresgenau und mit Spielraum bei „um“, „vor“ und „nach“. */
  auffaelligkeiten(id) {
    const hinweise = [];
    const spanne = (p) => ({ g: zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum), t: zeitraum(p.tod_datum) ?? zeitraum(p.begraebnis_datum) });
    const kind = spanne(this.personen.get(id));
    if (kind.g && kind.t) {
      if (kind.t[1] < kind.g[0]) hinweise.push("Der Tod liegt vor der Geburt.");
      else if (kind.t[0] - kind.g[1] > 110) hinweise.push(`Ein Alter von mindestens ${kind.t[0] - kind.g[1]} Jahren ist ungewöhnlich hoch.`);
    }
    for (const e of this.elternVon.get(id) || []) {
      if (e.art !== "leiblich" || !kind.g) continue;
      const elternteil = this.personen.get(e.id);
      const { g, t } = spanne(elternteil);
      const name = [elternteil.vorname, elternteil.nachname].join(" ").trim() || "Ein Elternteil";
      if (g) {
        const hoechstens = kind.g[1] - g[0];
        const mindestens = kind.g[0] - g[1];
        if (hoechstens < 0) hinweise.push(`${name} wurde erst nach diesem Kind geboren.`);
        else if (hoechstens < 13) hinweise.push(`${name} wäre bei der Geburt höchstens ${hoechstens} Jahre alt gewesen.`);
        else if (elternteil.geschlecht === "w" && mindestens > 52) hinweise.push(`${name} wäre bei der Geburt mindestens ${mindestens} Jahre alt gewesen.`);
      }
      // Ein Vater kann vor der Geburt gestorben sein, eine Mutter nicht.
      if (t && kind.g[0] > t[1] + (elternteil.geschlecht === "w" ? 0 : 1)) hinweise.push(`${name} war bei der Geburt schon tot.`);
    }
    const ehen = (this.partnerVon.get(id) || []).filter((e) => e.art === "Ehe");
    const anderer = (e) => [this.personen.get(e.partner).vorname, this.personen.get(e.partner).nachname].join(" ").trim() || "unbekannt";
    for (const e of ehen) {
      const beginn = zeitraum(e.datum);
      if (!beginn) continue;
      if (kind.t && beginn[0] > kind.t[1]) hinweise.push(`Die Heirat mit ${anderer(e)} liegt nach dem Tod.`);
      if (kind.g && beginn[1] - kind.g[0] < 14) hinweise.push(`Bei der Heirat mit ${anderer(e)} ergäbe sich ein Alter von höchstens ${Math.max(0, beginn[1] - kind.g[0])} Jahren.`);
      const ende = zeitraum(e.ende_datum) ?? spanne(this.personen.get(e.partner)).t;
      for (const f of ehen) {
        const naechste = zeitraum(f.datum);
        if (f === e || !ende || !naechste || naechste[0] < beginn[0]) continue;
        if (naechste[1] < ende[0]) hinweise.push(`Die Ehe mit ${anderer(f)} beginnt, bevor die mit ${anderer(e)} endet.`);
      }
    }
    return hinweise;
  }

  /* ---------- Medien ---------- */

  mediumAnlegen(person, werte) {
    const id = this.einfuegen("medium", werte);
    this.mediumVerknuepfen(id, person);
    return id;
  }

  mediumVerknuepfen(medium, person) {
    this.db.run("INSERT OR IGNORE INTO medium_person (medium_id, person_id) VALUES (?, ?)", [medium, person]);
  }

  /** Löst die Zuordnung; ein Medium ohne Person wird gelöscht, damit nichts Unsichtbares in der Datei bleibt. */
  mediumLoesen(medium, person) {
    this.db.run("DELETE FROM medium_person WHERE medium_id = ? AND person_id = ?", [medium, person]);
    this.medienAufraeumen();
  }

  /** Ein Ereignis ohne Beteiligte wäre nirgends mehr zu finden. */
  ereignisseAufraeumen() {
    this.db.run("DELETE FROM ereignis WHERE id NOT IN (SELECT ereignis_id FROM ereignis_person)");
  }

  beteiligen(ereignis, person, rolle = "Hauptperson") {
    this.db.run("INSERT OR IGNORE INTO ereignis_person VALUES (?, ?, ?)", [ereignis, person, rolle]);
  }

  /** Benennt einen Ort überall um und merkt sich Lage und Notizen. Gibt es den neuen Namen schon, verschmelzen beide. */
  ortSetzen(alt, { name, breite = null, laenge = null, frueher = "", notiz = "" }) {
    this.transaktion(() => {
      if (name !== alt) {
        for (const f of ["geburt", "taufe", "tod", "begraebnis"]) this.db.run(`UPDATE person SET ${f}_ort = ? WHERE ${f}_ort = ?`, [name, alt]);
        for (const t of ["partnerschaft", "ereignis"]) this.db.run(`UPDATE ${t} SET ort = ? WHERE ort = ?`, [name, alt]);
        this.db.run("UPDATE aussage SET wert = ? WHERE wert = ? AND feld LIKE '%\\_ort' ESCAPE '\\'", [name, alt]);
      }
      const bisher = name !== alt && this.orte.get(name);
      if (bisher) { if (breite === null) [breite, laenge] = [bisher.breite, bisher.laenge]; frueher ||= bisher.frueher; notiz ||= bisher.notiz; }
      this.db.run("DELETE FROM ort WHERE name IN (?, ?)", [alt, name]);
      if (breite !== null || frueher || notiz) this.einfuegen("ort", { name, breite, laenge, frueher, notiz });
    });
  }

  medienAufraeumen() {
    this.lueckenhaft = true;
    this.db.run("DELETE FROM medium WHERE id NOT IN (SELECT medium_id FROM medium_person)");
  }

  portraetSetzen(person, medium) {
    this.db.run("UPDATE medium_person SET portraet = (medium_id = ?) WHERE person_id = ?", [medium ?? -1, person]);
  }

  mediumBytes(id, spalte = "daten") {
    return this.q(`SELECT ${spalte === "vorschau" ? "vorschau" : "daten"} AS b FROM medium WHERE id = ?`, [id])[0]?.b ?? null;
  }

  bytes() {
    if (this.mitschnitt) this.schrittAbschliessen();
    if (this.lueckenhaft) { this.db.run("VACUUM"); this.lueckenhaft = false; } // gelöschte Anhänge freigeben
    const daten = this.db.export();
    this.db.run("PRAGMA foreign_keys = ON"); // export() öffnet die Verbindung neu
    if (this.mitschnitt) this.mitschneiden(); // je nach sql.js-Fassung gehen dabei die temporären Trigger verloren
    return daten;
  }

  /* ---------- Rückgängig und Wiederholen ---------- */

  /**
   * Temporäre Trigger schreiben zu jeder Änderung den passenden Umkehrbefehl mit. Sie liegen nur im
   * Arbeitsspeicher und kommen nie in die gespeicherte Datei.
   */
  mitschneiden() {
    this.mitschnitt = true;
    const tabellen = this.q("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name);
    const text = (t) => `'${t.replaceAll("'", "''")}'`;
    let sql = "CREATE TEMP TABLE IF NOT EXISTS rueck (nr INTEGER PRIMARY KEY, tabelle TEXT, art TEXT, befehl TEXT);";
    for (const t of tabellen) {
      const spalten = this.q(`PRAGMA table_info("${t}")`);
      const pk = spalten.filter((s) => s.pk).map((s) => s.name);
      const wo = (welche) => pk.map((s, i) => `${text(`${i ? " AND " : ""}"${s}" IS `)} || quote(${welche}."${s}")`).join(" || ");
      const wann = t === "info" ? { NEW: "WHEN NEW.schluessel <> 'darstellung'", OLD: "WHEN OLD.schluessel <> 'darstellung'" } : { NEW: "", OLD: "" };
      // Dateiinhalte ändern sich nie nachträglich; sie bei jeder Titeländerung mitzuschreiben wäre teuer.
      const aenderbar = spalten.map((s) => s.name).filter((s) => !(t === "medium" && (s === "daten" || s === "vorschau")));
      sql += `
CREATE TEMP TRIGGER IF NOT EXISTS "rueck_${t}_i" AFTER INSERT ON main."${t}" ${wann.NEW} BEGIN
  INSERT INTO rueck (tabelle, art, befehl) VALUES (${text(t)}, 'neu', ${text(`DELETE FROM "${t}" WHERE `)} || ${wo("NEW")}); END;
CREATE TEMP TRIGGER IF NOT EXISTS "rueck_${t}_u" AFTER UPDATE ON main."${t}" ${wann.OLD} BEGIN
  INSERT INTO rueck (tabelle, art, befehl) VALUES (${text(t)}, 'anders', ${text(`UPDATE "${t}" SET `)} || ${aenderbar.map((s, i) => `${text(`${i ? ", " : ""}"${s}" = `)} || quote(OLD."${s}")`).join(" || ")} || ' WHERE ' || ${wo("NEW")}); END;
CREATE TEMP TRIGGER IF NOT EXISTS "rueck_${t}_d" AFTER DELETE ON main."${t}" ${wann.OLD} BEGIN
  INSERT INTO rueck (tabelle, art, befehl) VALUES (${text(t)}, 'weg', ${text(`INSERT OR REPLACE INTO "${t}" (${spalten.map((s) => `"${s.name}"`).join(", ")}) VALUES (`)} || ${spalten.map((s, i) => `${i ? "', ' || " : ""}quote(OLD."${s.name}")`).join(" || ")} || ')'); END;`;
    }
    this.db.exec(sql);
  }

  /** Holt die seit dem letzten Aufruf mitgeschriebenen Befehle ab. */
  abholen() {
    if (!this.mitschnitt) return [];
    const zeilen = this.q("SELECT tabelle, art, befehl FROM temp.rueck ORDER BY nr DESC");
    if (zeilen.length) this.db.run("DELETE FROM temp.rueck");
    return zeilen;
  }

  /** Fasst alles seit dem letzten Mal zu einem Schritt zusammen. Liefert true, wenn es etwas gab. */
  schrittAbschliessen() {
    const zeilen = this.abholen();
    if (!zeilen.length) return false;
    const schritt = { zeilen, zeit: Date.now(), text: beschreiben(zeilen), groesse: zeilen.reduce((n, r) => n + r.befehl.length, 0) };
    this.spaeter = [];
    const letzter = this.schritte[this.schritte.length - 1];
    // Fortlaufendes Tippen im selben Artikel zählt als ein Schritt.
    const nurText = (s) => s.zeilen.length === 1 && s.zeilen[0].tabelle === "artikel" && s.zeilen[0].art === "anders";
    if (letzter && nurText(letzter) && nurText(schritt) && schritt.zeit - (letzter.zuletzt ?? letzter.zeit) < 4000 && letzter.zeilen[0].befehl.slice(-30) === zeilen[0].befehl.slice(-30)) { letzter.zuletzt = schritt.zeit; return true; }
    this.schritte.push(schritt);
    let summe = this.schritte.reduce((n, s) => n + s.groesse, 0);
    while (this.schritte.length > 300 || (summe > 150e6 && this.schritte.length > 1)) summe -= this.schritte.shift().groesse;
    return true;
  }

  umkehren(von, nach) {
    const schritt = von.pop();
    if (!schritt) return null;
    this.db.run("PRAGMA foreign_keys = OFF"); // die Reihenfolge der Umkehrung darf Verweise kurz offenlassen
    try {
      this.db.run("BEGIN");
      for (const r of schritt.zeilen) this.db.run(r.befehl);
      this.db.run("COMMIT");
    } catch (fehler) {
      this.db.run("ROLLBACK");
      this.abholen();
      throw fehler;
    } finally { this.db.run("PRAGMA foreign_keys = ON"); }
    nach.push({ ...schritt, zeilen: this.abholen() });
    this.laden();
    return schritt;
  }

  rueckgaengig() { return this.umkehren(this.schritte, this.spaeter); }
  wiederholen() { return this.umkehren(this.spaeter, this.schritte); }

  transaktion(aufgabe) {
    if (this.mittendrin) return aufgabe(); // gehört zur umgebenden Transaktion
    this.mittendrin = true;
    this.db.run("BEGIN");
    try {
      const ergebnis = aufgabe();
      this.db.run("COMMIT");
      this.laden();
      return ergebnis;
    } catch (fehler) {
      this.db.run("ROLLBACK");
      this.laden();
      throw fehler;
    } finally {
      this.mittendrin = false;
    }
  }

  schliessen() {
    this.db.close();
  }
}
