/*
 * Großer Beispielstammbaum: frei erfundene Familie aus der Gegend um Naumburg. Kein Eintrag beschreibt eine echte Person.
 * Ein Zufallsgenerator mit festem Startwert erzeugt immer genau denselben Stammbaum.
 */
import { entwurf, zeitgeschichte } from "./artikel.js";

const HEUTE = 2024;
const NAMEN = {
  1: { m: "Hans Georg|Andreas|Christoph|Martin|Michael|Tobias|Johann Christian|Johann Gottfried|Caspar|Balthasar|Johann Adam|Christian", w: "Anna Maria|Dorothea|Magdalena|Anna Rosina|Sabina|Maria Elisabeth|Christina|Regina|Eva Maria|Johanna Sophia|Barbara|Susanna" },
  2: { m: "Gottfried|Carl Gottlob|Johann Friedrich|August|Christian Gottlieb|Wilhelm|Ferdinand|Traugott|Ernst|Heinrich|Leberecht|Eduard", w: "Friederike|Christiane|Wilhelmine|Caroline|Johanne|Amalie|Henriette|Rosine|Auguste|Louise|Ernestine|Juliane" },
  3: { m: "Hermann|Otto|Paul|Richard|Franz|Emil|Max|Oskar|Gustav|Albert|Robert|Bruno|Arthur|Curt", w: "Emma|Martha|Anna|Minna|Bertha|Helene|Selma|Clara|Ida|Hedwig|Elsa|Frieda|Olga|Margarethe" },
  4: { m: "Werner|Heinz|Kurt|Gerhard|Helmut|Rudolf|Walter|Günther|Siegfried|Horst|Karl-Heinz|Manfred", w: "Gertrud|Ilse|Hildegard|Erika|Ursula|Lieselotte|Gerda|Käthe|Edith|Ruth|Waltraud|Christa" },
  5: { m: "Klaus|Jürgen|Bernd|Frank|Uwe|Andreas|Steffen|Torsten|Matthias|Jens|Holger|Ralf", w: "Monika|Sabine|Petra|Karin|Martina|Birgit|Kerstin|Heike|Angelika|Renate|Ines|Silke" },
  6: { m: "Stefan|Martin|Christian|Sebastian|Felix|Tobias|Paul|Jonas|Anton|Oskar", w: "Katharina|Franziska|Julia|Anne|Lena|Marie|Sophie|Clara|Frieda|Mathilda" }
};
const FAMILIEN = "Rebenstock|Salzbrück|Domgasser|Kirschhang|Unstrutmann|Steinmetzler|Mühlgrabe|Finkenherd|Ziegelroth|Lindenhayn|Kaltwasser|Hopfgarth|Schieferdach|Brückenthal|Wiesengrün|Torwächter|Feldkeller|Glockengut|Ackersleb|Lerchenau|Hammerschlag|Rosengart|Fährmannsdorf|Hainbuchner|Zinngräber|Sonnenleite|Korbmachert|Haselbach|Wetterzeube|Klosterhof|Silbergrund|Pflaumbaum|Rohrteich|Butterweck|Sternickel|Grasmücker|Wollenwebel|Hufnagler|Quellmalzer|Trockenbrodt".split("|");
const ORTE = { "Naumburg": 9, "Freyburg (Unstrut)": 5, "Bad Kösen": 3, "Laucha": 3, "Weißenfels": 3, "Schulpforte": 2, "Roßbach": 2, "Nebra": 2, "Zeitz": 2, "Eckartsberga": 1, "Bad Bibra": 1, "Goseck": 1 };
const FERN = ["Leipzig", "Jena", "Halle", "Erfurt", "Berlin"];
const BERUFE = {
  1: "Winzer|Hintersättler|Leineweber|Müller|Hufschmied|Böttcher|Schäfer|Fischer|Zimmermann|Schulmeister",
  2: "Winzer|Tuchmacher|Böttchermeister|Steinmetz|Handarbeiter|Müller|Schuhmachermeister|Gastwirt|Saalflößer|Küster",
  3: "Schlosser|Eisenbahner|Maurer|Winzer|Kaufmann|Sektküfer|Schuhfabrikarbeiter|Tischlermeister|Postschaffner|Gerichtsschreiber",
  4: "Kraftfahrer|Dreher|Lehrer|Elektriker|Bäckermeister|Reichsbahner|Buchhalter|Winzer|Maschinenschlosser|Landwirt",
  5: "Ingenieur|Lehrer|Agrotechniker|Koch|Elektromonteur|Tierarzt|Kellermeister|Bauleiter|Musiker|Zerspaner",
  6: "Informatiker|Winzer|Lehrer|Krankenpfleger|Architekt|Tischler|Biologe|Fotograf"
};
const FRAUENBERUFE = {
  1: "", 2: "Magd|Näherin|Hebamme", 3: "Dienstmädchen|Näherin|Verkäuferin|Plätterin|Hebamme", 4: "Stenotypistin|Verkäuferin|Krankenschwester|Schneiderin|Lehrerin",
  5: "Lehrerin|Kindergärtnerin|Ökonomin|Laborantin|Apothekerin|Köchin", 6: "Restauratorin|Ärztin|Winzerin|Lehrerin|Grafikerin|Ingenieurin"
};

export function grossesBeispiel(baum) {
  let zustand = 20260;
  const zufall = () => { zustand = (zustand + 0x6d2b79f5) | 0; let t = Math.imul(zustand ^ (zustand >>> 15), 1 | zustand); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const chance = (w) => zufall() < w;
  const zahl = (a, b) => a + Math.floor(zufall() * (b - a + 1));
  const aus = (l) => l[Math.floor(zufall() * l.length)];
  const epoche = (j) => (j < 1770 ? 1 : j < 1845 ? 2 : j < 1905 ? 3 : j < 1945 ? 4 : j < 1975 ? 5 : 6);
  const ortsliste = Object.entries(ORTE).flatMap(([o, n]) => Array(n).fill(o));
  const familien = [...FAMILIEN];
  const familienname = () => (familien.length ? familien.splice(Math.floor(zufall() * familien.length), 1)[0] : aus(FAMILIEN));

  const leute = new Map(); // id -> { id, g, vorname, name, jahr, tod, ort, … }
  const paare = [];
  const plus = (tag, monat, jahr, n) => { const d = new Date(Date.UTC(jahr, monat - 1, tag + n)); return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`; };
  // Je älter, desto lückenhafter: vor 1720 oft nur geschätzt.
  const datum = (j, sicher = 0) => { const genau = j > 1875 ? 0.97 : j > 1780 ? 0.86 : j > 1720 ? 0.66 : 0.25; return chance(genau + sicher) ? [zahl(1, 28), zahl(1, 12)] : null; };
  const ungefaehr = (j) => (j < 1780 && chance(0.6) ? `um ${j}` : String(j));

  function person(g, jahr, name, ort, { kindTod = false, mindestens = 0, verwandt = null, vorname = "", beruf = null, tod = undefined } = {}) {
    const e = epoche(jahr);
    const vergeben = new Set((verwandt?.kinder || []).map((id) => leute.get(id).vorname));
    let vn = vorname;
    for (let i = 0; !vn || (i < 12 && !vorname && vergeben.has(vn)); i++) vn = aus(NAMEN[e][g].split("|"));
    let ende = tod;
    if (ende === undefined) {
      if (kindTod) ende = jahr + aus([0, 0, 1, 1, 2, 3, 5, 9]);
      else {
        ende = jahr + (jahr < 1850 ? zahl(38, 84) : jahr < 1910 ? zahl(46, 90) : zahl(62, 96));
        if (g === "m" && jahr >= 1882 && jahr <= 1899 && chance(0.2)) ende = zahl(1914, 1918);
        if (g === "m" && jahr >= 1908 && jahr <= 1926 && chance(0.28)) ende = zahl(1941, 1945);
        ende = Math.max(ende, mindestens);
      }
      if (ende > HEUTE) ende = null;
    }
    const w = { vorname: vn, nachname: name, geschlecht: g, geburt_ort: ort, verstorben: ende ? 1 : 0 };
    const t = datum(jahr);
    if (t) {
      w.geburt_datum = plus(...t, jahr, 0);
      if (jahr < 1946 && chance(jahr < 1876 ? 0.8 : 0.35)) { w.taufe_datum = plus(...t, jahr, jahr < 1850 ? zahl(1, 3) : zahl(9, 40)); w.taufe_ort = ort; }
    } else w.geburt_datum = ungefaehr(jahr);
    if (!kindTod && (ende === null || ende - jahr > 17)) w.beruf = beruf ?? (g === "m" ? aus(BERUFE[e].split("|")) : FRAUENBERUFE[e] && chance(e > 3 ? 0.8 : 0.22) ? aus(FRAUENBERUFE[e].split("|")) : "");
    const gefallen = g === "m" && ((ende >= 1914 && ende <= 1918) || (ende >= 1941 && ende <= 1945)) && ende - jahr >= 18 && ende - jahr < 40;
    if (ende) {
      // Tod nie vor der Geburt, auch wenn beides in dasselbe Jahr fällt.
      const s = ende === jahr ? null : datum(ende);
      if (s) { w.tod_datum = plus(...s, ende, 0); if (!gefallen && chance(ende < 1876 ? 0.7 : 0.2)) { w.begraebnis_datum = plus(...s, ende, 3); w.begraebnis_ort = ort; } } else w.tod_datum = String(ende);
      w.tod_ort = gefallen ? aus(ende < 1920 ? ["Flandern", "Verdun", "Galizien"] : ["bei Smolensk", "Kurland", "bei Charkow"]) : kindTod || chance(0.75) ? ort : aus(jahr > 1850 ? [...FERN, ...ortsliste] : ortsliste);
    }
    const id = baum.einfuegen("person", w);
    leute.set(id, { id, g, vorname: vn, name, jahr, tod: ende, ort, beruf: w.beruf || "", kindTod, gefallen, taufe: w.taufe_datum || "", todtext: w.tod_datum || "" });
    return id;
  }
  const kindVon = (kind, vater, mutter, art = "leiblich") => [vater, mutter].filter(Boolean).forEach((e) => baum.db.run("INSERT INTO elternschaft VALUES (?, ?, ?)", [kind, e, art]));

  function paar(vater, mutter, jahr, mehr = {}) {
    const [v, m] = [leute.get(vater), leute.get(mutter)];
    const t = datum(jahr);
    const id = baum.einfuegen("partnerschaft", { person_a: vater, person_b: mutter, art: "Ehe", datum: t ? plus(...t, jahr, 0) : ungefaehr(jahr), ort: m.ort, ...mehr });
    if (!mehr.ende_art && (mehr.art ?? "Ehe") === "Ehe" && (jahr < 1970 || chance(0.8))) baum.db.run("UPDATE person SET ehename = ? WHERE id = ?", [v.name, mutter]);
    const f = { id, vater, mutter, jahr, kinder: [], jahre: [] };
    paare.push(f);
    return f;
  }
  const aufnehmen = (f, kind) => { kindVon(kind, f.vater, f.mutter); f.kinder.push(kind); f.jahre.push(leute.get(kind).jahr); };

  /** Weitere Kinder eines Paares. Liefert die, die erwachsen wurden. */
  function geschwister(f, hoechstens) {
    const [v, m] = [leute.get(f.vater), leute.get(f.mutter)];
    const schluss = Math.min(m.jahr + 42, m.tod ?? 9999, v.tod ?? 9999, 2018);
    const gross = [];
    for (let j = f.jahr + 1, n = 0; j <= schluss && n < hoechstens; j += zahl(2, 4)) {
      if (f.jahre.some((x) => Math.abs(x - j) < 2)) continue;
      const frueh = chance(j < 1880 ? 0.3 : j < 1920 ? 0.16 : 0.01);
      const id = person(chance(0.5) ? "m" : "w", j, v.name, f.ort || v.ort, { kindTod: frueh, verwandt: f });
      aufnehmen(f, id);
      n++;
      if (!frueh) gross.push(id);
    }
    return gross;
  }

  /** Nachkommen von Geschwistern der Vorfahren, damit auch Seitenlinien entstehen. */
  function seitenlinie(id, tiefe) {
    const x = leute.get(id);
    const heirat = x.jahr + (x.g === "m" ? zahl(24, 31) : zahl(20, 27));
    if (tiefe < 1 || heirat > 2012 || (x.tod && x.tod < heirat + 2)) return;
    const frau = x.g === "w";
    const partner = person(frau ? "m" : "w", x.jahr + (frau ? -zahl(1, 6) : zahl(0, 5)), aus(FAMILIEN), aus(ortsliste), { mindestens: heirat + 3 });
    const f = frau ? paar(partner, id, heirat) : paar(id, partner, heirat);
    if (heirat > 1955 && chance(0.3)) baum.db.run("UPDATE partnerschaft SET ende_art = 'geschieden', ende_datum = ? WHERE id = ?", [String(Math.min(heirat + zahl(6, 14), 2020)), f.id]);
    for (const k of geschwister(f, heirat > 1930 ? 2 : 3)) if (chance(0.62)) seitenlinie(k, tiefe - 1);
  }

  const mauern = []; // Vorfahren ohne bekannte Eltern
  let vettern = null; // Eltern zweier Brüder, deren Kinder einander heiraten: Ahnenschwund
  function eltern(kind, stufe, vorgabe = null) {
    const k = leute.get(kind);
    if (stufe > 9 || k.jahr < 1660) return;
    const bekannt = stufe <= 4 ? 1 : stufe === 5 ? 0.93 : stufe === 6 ? 0.8 : stufe === 7 ? 0.62 : 0.5;
    if (!vorgabe && !chance(bekannt)) { mauern.push(kind); return; }
    if (vorgabe) { aufnehmen(vorgabe, kind); return; }
    const nurMutter = stufe === 4 && k.g === "w" && !eltern.unehelich && chance(0.5);
    const mj = k.jahr - zahl(21, 35);
    const mutterOrt = aus(ortsliste);
    if (nurMutter) {
      eltern.unehelich = kind;
      const m = person("w", k.jahr - 22, k.name, mutterOrt, { mindestens: k.jahr + 9, beruf: "Dienstmagd" });
      kindVon(kind, null, m);
      eltern(m, stufe + 1);
      return;
    }
    const vj = mj - zahl(-1, 7);
    const heirat = Math.min(k.jahr - 1, Math.max(vj + 22, mj + 19) + zahl(0, 3));
    const v = person("m", vj, k.name, chance(0.7) ? k.ort : aus(ortsliste), { mindestens: k.jahr + zahl(1, 24) });
    const fruehTot = k.jahr < 1890 && chance(0.2);
    const m = person("w", mj, familienname(), mutterOrt, { mindestens: k.jahr + zahl(2, 26), ...(fruehTot ? { tod: k.jahr + zahl(1, 4) } : {}) });
    const f = paar(v, m, heirat);
    f.ort = k.ort;
    aufnehmen(f, kind);
    for (const s of geschwister(f, stufe <= 1 ? 1 : stufe < 6 ? 3 : 2)) if (chance(stufe < 3 ? 0.9 : stufe < 6 ? 0.42 : 0.15)) seitenlinie(s, stufe <= 2 ? 3 : 2);
    // Witwer mit Kindern heirateten meist bald wieder.
    if (fruehTot && leute.get(v).tod > leute.get(m).tod + 3) {
      const j = leute.get(m).tod + 1;
      const zweite = person("w", j - zahl(22, 32), aus(FAMILIEN), aus(ortsliste), { mindestens: j + 6 });
      const g = paar(v, zweite, j);
      g.ort = k.ort;
      geschwister(g, 2);
    }
    // Einmal heiraten Vetter und Base: Die Mutter ist dann die Tochter eines Bruders des Großvaters.
    if (stufe === 4 && !vettern) {
      eltern(v, stufe + 1);
      const grossvater = baum.q("SELECT elternteil_id AS id FROM elternschaft e JOIN person p ON p.id = e.elternteil_id WHERE kind_id = ? AND p.geschlecht = 'm'", [v])[0]?.id;
      const urpaar = grossvater && paare.find((x) => x.kinder.includes(grossvater));
      const g = urpaar && leute.get(grossvater);
      const platz = urpaar && [2, 3, 4, 5, -2, -3, 6].map((n) => g.jahr + n).find((j) => j > urpaar.jahr && !urpaar.jahre.some((x) => Math.abs(x - j) < 2) && j <= leute.get(urpaar.mutter).jahr + 43 && j <= (leute.get(urpaar.mutter).tod ?? 9999) && mj - j >= 21);
      if (platz) {
        const onkel = person("m", platz, g.name, g.ort, { mindestens: mj + 12, verwandt: urpaar });
        aufnehmen(urpaar, onkel);
        const tante = person("w", mj - zahl(20, 28), familienname(), aus(ortsliste), { mindestens: mj + 10 });
        const h = paar(onkel, tante, mj - 1);
        aufnehmen(h, m);
        baum.db.run("UPDATE person SET nachname = ? WHERE id = ?", [g.name, m]);
        leute.get(m).name = g.name;
        vettern = { v, m, urpaar };
        eltern(tante, stufe + 2);
        return;
      }
    } else eltern(v, stufe + 1);
    eltern(m, stufe + 1);
  }

  return baum.transaktion(() => {
    const ich = person("w", 1982, "Rebenstock", "Naumburg", { vorname: "Katharina", beruf: "Restauratorin", tod: null });
    familien.splice(familien.indexOf("Rebenstock"), 1);
    eltern(ich, 1);
    // Eigene Familie der Ausgangsperson
    const erster = person("m", 1979, "Auenwald", "Leipzig", { vorname: "Stefan", beruf: "Architekt", tod: null });
    const f1 = paar(erster, ich, 2007);
    baum.db.run("UPDATE partnerschaft SET ende_art = 'geschieden', ende_datum = '2014' WHERE id = ?", [f1.id]);
    baum.db.run("UPDATE person SET ehename = '' WHERE id = ?", [ich]);
    aufnehmen(f1, person("w", 2009, "Auenwald", "Leipzig", { vorname: "Frieda", tod: null, beruf: "" }));
    const zweiter = person("m", 1980, "Lerchental", "Jena", { vorname: "Martin", beruf: "Biologe", tod: null });
    const f2 = paar(zweiter, ich, 2016, { art: "Partnerschaft" });
    aufnehmen(f2, person("m", 2017, "Lerchental", "Naumburg", { vorname: "Anton", tod: null, beruf: "" }));
    const pflege = person("m", 2012, "Kleeberger", "Halle", { vorname: "Jonas", tod: null, beruf: "" });
    kindVon(pflege, zweiter, ich, "Pflegekind");
    baum.setInfo("mittelpunkt", ich);
    baum.laden();

    const alle = [...leute.values()];
    const name = (id) => { const l = leute.get(id); return `${l.vorname} ${l.name}`; };
    const v = (id, text = name(id)) => `[[Person ${id}|${text}]]`;
    const ahnen = new Map([[ich, 0]]);
    for (const [id, s] of ahnen) for (const e of baum.elternVon.get(id) || []) if (!ahnen.has(e.id)) ahnen.set(e.id, s + 1);
    const ahnenliste = [...ahnen].filter(([, s]) => s).map(([id, s]) => ({ ...leute.get(id), stufe: s }));

    // Quellen: ab Oktober 1874 Standesamt, davor Kirchenbuch
    const quelleVon = new Map();
    for (const l of alle) {
      const kern = l.ort.replace(/ \(.*/, "");
      if (!chance(ahnen.has(l.id) ? 0.78 : 0.3) || l.jahr > 1950) continue;
      const amt = l.jahr > 1874;
      quelleVon.set(l.id, baum.einfuegen("quelle", { person_id: l.id, bezug: amt ? "Geburt" : "Taufe", titel: `${amt ? "Geburtsregister" : "Taufbuch"} ${kern} (erfunden)`, fundstelle: amt ? `Nr. ${zahl(3, 340)}/${l.jahr}` : `Jg. ${l.jahr}, S. ${zahl(4, 320)}, Nr. ${zahl(1, 60)}` }));
      if (l.tod && chance(0.35)) baum.einfuegen("quelle", { person_id: l.id, bezug: "Tod", titel: `${l.tod > 1874 ? "Sterberegister" : "Begräbnisbuch"} ${kern} (erfunden)`, fundstelle: l.tod > 1874 ? `Nr. ${zahl(3, 290)}/${l.tod}` : `S. ${zahl(4, 260)}` });
    }

    // Ereignisse mit Paten, Meistern und Nachbarn
    const ereignis = (art, datum, ort, beschreibung, ...leute2) => { const e = baum.einfuegen("ereignis", { art, datum, ort, beschreibung }); leute2.forEach(([id, rolle]) => baum.beteiligen(e, id, rolle)); return e; };
    const erwachsen = (jahr, ausser, g) => alle.filter((l) => l.id !== ausser && (!g || l.g === g) && jahr - l.jahr >= 18 && jahr - l.jahr <= 60 && (!l.tod || l.tod > jahr));
    const pfarrer = new Map();
    for (const l of ahnenliste) {
      if (l.taufe && l.jahr < 1935 && chance(0.7)) {
        const nah = erwachsen(l.jahr, l.id).filter((x) => !(baum.elternVon.get(l.id) || []).some((e) => e.id === x.id));
        const verwandte = nah.filter((x) => x.name === l.name || x.ort === l.ort);
        const paten = new Set();
        for (let i = 0; i < zahl(1, 3) && nah.length; i++) paten.add(aus(verwandte.length ? verwandte : nah).id);
        const geistlich = pfarrer.get(`${l.ort}${Math.floor(l.jahr / 30)}`) || person("m", l.jahr - zahl(32, 50), aus(["Kanzler", "Psalmbach", "Chorherr", "Betglock"]), l.ort, { beruf: "Pfarrer", mindestens: l.jahr + 20 });
        pfarrer.set(`${l.ort}${Math.floor(l.jahr / 30)}`, geistlich);
        ereignis("Taufe", l.taufe, l.ort, "", [l.id, "Hauptperson"], ...[...paten].map((id) => [id, leute.get(id).g === "m" ? "Pate" : "Patin"]), [geistlich, "Geistlicher"]);
      }
      if (l.g === "m" && l.jahr > 1770 && l.jahr < 1935 && chance(0.4) && l.beruf) ereignis("Ausbildung", String(l.jahr + 14), l.ort, `Beginn der Lehrzeit, später ${l.beruf}`, [l.id, "Hauptperson"]);
      if (l.g === "m" && l.jahr >= 1872 && l.jahr <= 1899) ereignis("Militärdienst", String(zahl(1914, Math.min(1917, l.tod ?? 1917))), "", "Einberufen, Einheit unbekannt", [l.id, "Hauptperson"]);
      if (l.jahr > 1800 && (!l.tod || l.tod > l.jahr + 40) && chance(0.3)) ereignis("Umzug", String(l.jahr + zahl(26, 38)), aus(ortsliste), aus(["Übernahme eines Hauses", "Neue Arbeitsstelle", "Umzug zu den Schwiegereltern", ""]), [l.id, "Hauptperson"]);
    }
    // Auswanderung eines ganzen Haushalts
    const auszug = paare.find((f) => f.jahr > 1838 && f.jahr < 1880 && f.kinder.length > 1 && !ahnen.has(f.vater) && (leute.get(f.vater).tod ?? 9999) > f.jahr + 12 && (leute.get(f.mutter).tod ?? 9999) > f.jahr + 12);
    const reisejahr = auszug && auszug.jahr + 11;
    if (auszug) {
      const dabei = auszug.kinder.filter((id) => leute.get(id).jahr < reisejahr && (leute.get(id).tod ?? 9999) > reisejahr);
      ereignis("Auswanderung", `04.05.${reisejahr}`, "Bremerhaven", "Überfahrt nach New York, Ziel Wisconsin", [auszug.vater, "Hauptperson"], [auszug.mutter, "Hauptperson"], ...dabei.map((id) => [id, "Mitreisend"]));
      for (const id of [auszug.vater, auszug.mutter]) baum.db.run("UPDATE person SET tod_ort = 'Milwaukee (USA)', begraebnis_ort = '', begraebnis_datum = '' WHERE id = ?", [id]);
    }

    // Forschungsfragen an den Stellen, an denen es nicht weitergeht
    mauern.slice(0, 14).forEach((id) => baum.einfuegen("frage", { person_id: id, text: `Wer waren die Eltern von ${name(id)}?`, hinweis: `Heiratseintrag und Taufbuch ${leute.get(id).ort.replace(/ \(.*/, "")} prüfen. Heiratseinträge nennen meist den Brautvater.` }));
    const unehelich = eltern.unehelich;
    if (unehelich) baum.einfuegen("frage", { person_id: unehelich, text: `Wer war der Vater von ${name(unehelich)}?`, hinweis: "Vormundschaftsakten beim Amtsgericht und Randvermerke im Taufbuch." });

    [["12.03.2024", "Stadtarchiv Naumburg", "Bürgerbuch 1780 bis 1830", "gefunden", "Zwei Einträge, Fotos bestellt"], ["02.05.2024", "Archion", "Taufbuch Laucha 1740 bis 1765", "nichts", "Jahrgang 1752 fehlt im Digitalisat"], ["18.09.2024", "Landesarchiv, Abteilung Merseburg", "Vormundschaftsakten", "offen", "Anfrage läuft"]]
      .forEach(([datum, archiv, bestand, ergebnis, notiz], i) => mauern[i] && baum.einfuegen("protokoll", { person_id: mauern[i], datum, archiv, bestand, gesucht: `Eltern von ${name(mauern[i])}`, ergebnis, notiz }));

    // Widersprüchliche Quellen
    const strittig = ahnenliste.filter((l) => l.stufe >= 3 && l.stufe <= 6 && quelleVon.has(l.id) && l.tod).slice(0, 6);
    for (const [i, l] of strittig.entries()) {
      const richtig = baum.q("SELECT geburt_datum FROM person WHERE id = ?", [l.id])[0].geburt_datum;
      const grab = baum.einfuegen("quelle", { person_id: l.id, bezug: "Tod", titel: `Grabstein ${l.ort.replace(/ \(.*/, "")} (erfunden)`, fundstelle: "Foto aus Familienbesitz" });
      const falsch = String(l.jahr + aus([-2, -1, 1, 2]));
      baum.einfuegen("aussage", { person_id: l.id, feld: "geburt_datum", wert: richtig, quelle_id: quelleVon.get(l.id), gewicht: 3, begruendung: "Zeitnah eingetragen" });
      baum.einfuegen("aussage", { person_id: l.id, feld: "geburt_datum", wert: falsch, quelle_id: grab, gewicht: 1, begruendung: "Jahrzehnte später gesetzt" });
      if (i < 2) baum.db.run("UPDATE person SET geburt_datum = ? WHERE id = ?", [falsch, l.id]); // hier steht noch die schwächere Angabe
    }

    for (const l of ahnenliste) {
      if (l.stufe > 6) continue;
      if (l.jahr < 1935) baum.einfuegen("metadatum", { objekt: "person", objekt_id: l.id, feld: "Konfession", wert: "evangelisch" });
      if (chance(0.3)) baum.einfuegen("metadatum", { objekt: "person", objekt_id: l.id, feld: "Wohnort", wert: `${l.ort.replace(/ \(.*/, "")}, ${aus(["Am Rebhang", "Hinter der Mauer", "Fährgasse", "Lange Zeile", "Mühlweg"])} ${zahl(1, 48)}` });
    }

    // Eine Person steckt versehentlich doppelt in der Datei, so wie es nach dem Zusammenlegen zweier Stammbäume passiert.
    const doppelt = ahnenliste.find((l) => l.stufe === 4 && l.g === "m" && /^\d\d\./.test(baum.personen.get(l.id).geburt_datum) && !strittig.some((s) => s.id === l.id));
    if (doppelt) baum.einfuegen("person", { vorname: doppelt.vorname, nachname: doppelt.name, geschlecht: "m", geburt_datum: String(doppelt.jahr), geburt_ort: doppelt.ort, verstorben: 1, notiz: "Aus einem zweiten Stammbaum übernommen, vermutlich derselbe Mann." });

    baum.laden();
    const helden = [3, 4, 5].flatMap((s) => ahnenliste.filter((l) => l.stufe === s && l.beruf && l.tod && (baum.kinderVon.get(l.id) || []).length > 1).slice(0, 2));
    for (const l of helden) baum.einfuegen("artikel", { person_id: l.id, art: "Biographie", titel: `${name(l.id)}${l.beruf ? `, ${l.beruf}` : ""}`, stand: l.stufe < 5 ? "Fertig" : "Entwurf", schlagworte: `${l.beruf}, ${l.ort.replace(/ \(.*/, "")}`, text: `${entwurf(baum, l.id)}\n\n${zeitgeschichte(baum, l.id)}`.trim() });
    if (auszug) baum.einfuegen("artikel", { art: "Geschichte", titel: "Nach Wisconsin", schlagworte: "Auswanderung", text: `Im Mai ${reisejahr} verließen ${v(auszug.vater)} und ${v(auszug.mutter)} mit ihren Kindern die Heimat und gingen in Bremerhaven an Bord.\n\n## Offene Punkte\n\n- Auf welchem Schiff reisten sie? Die Passagierlisten von New York sind für diese Zeit erhalten.\n- Gab es Briefe an die Verwandten?\n- Leben Nachkommen in Milwaukee?\n\nFamilie, Reise und Daten sind frei erfunden.` });
    const winzer = ahnenliste.filter((l) => l.beruf === "Winzer").slice(0, 5);
    if (winzer.length) baum.einfuegen("artikel", { art: "Ort", titel: "Die Winzer in der Familie", schlagworte: "Weinbau", text: `Der Weinbau zieht sich durch mehrere Generationen dieser erfundenen Familie:\n\n${winzer.map((l) => `- ${v(l.id)}, geboren ${baum.personen.get(l.id).geburt_datum} in ${l.ort}`).join("\n")}\n\nIn den 1880er Jahren erreichte die Reblaus das Gebiet an Saale und Unstrut. Viele Weinberge wurden aufgegeben.` });
    baum.einfuegen("artikel", { art: "Artikel", titel: "Was es hier zu entdecken gibt", schlagworte: "Rundgang", stand: "Fertig", text: `Diese Familie ist frei erfunden. Sie ist groß genug, um alle Funktionen auszuprobieren.\n\n${[
      vettern && `- **Ahnenschwund:** ${v(vettern.v)} und ${v(vettern.m)} waren Vetter und Base. Im Fächer tauchen ihre gemeinsamen Vorfahren doppelt auf.`,
      auszug && `- **Auswanderung:** ${v(auszug.vater)} ging ${reisejahr} mit der Familie nach Wisconsin.`,
      strittig[0] && `- **Widerspruch:** Bei ${v(strittig[0].id)} nennen Taufeintrag und Grabstein verschiedene Geburtsjahre. Wäge sie ab und übernimm die bessere Angabe.`,
      doppelt && `- **Doppelung:** ${v(doppelt.id)} steht zweimal in der Datei. Unter „Forschen“ kannst du die Einträge zusammenführen.`,
      unehelich && `- **Unbekannter Vater:** Bei ${v(unehelich)} ist nur die Mutter überliefert.`,
      `- **Patchwork:** ${v(ich)} hat ein Kind aus erster Ehe, eines aus der zweiten Beziehung und ein Pflegekind.`,
      "- **Netzwerk:** Taufpaten und Pfarrer verbinden Familien, die sonst nichts miteinander zu tun haben."
    ].filter(Boolean).join("\n")}` });
    baum.setInfo("stammdaten", JSON.stringify({ titel: "Familie Rebenstock (erfundenes Beispiel)", bearbeitung: "Erika Beispiel", beschreibung: "Frei erfundener Stammbaum zum Ausprobieren. Ähnlichkeiten mit echten Personen sind Zufall." }));
    return ich;
  });
}
