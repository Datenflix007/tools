/*
 * Formuliert Forschungsfragen aus den Lücken im Stammbaum. Alles läuft nach festen Regeln
 * auf dem eigenen Gerät. Für freiere Ideen erzeugt kiAuftrag() einen Text zum Mitnehmen.
 */
import { zeitraum } from "./daten.js";
import { langname, vollname } from "./text.js";

const ungenau = (text) => { const z = zeitraum(text); return !z || z[0] !== z[1] || !/\d{1,2}\.\s*\S+\s*\d{4}|\d{4}-\d\d-\d\d/.test(text); };
const ortKern = (ort) => ort.split(/[,(]/)[0].trim();

/** Wo ein Personenstandsfall zu finden ist. Reichsweite Standesämter gibt es seit 1876, in Preußen seit Oktober 1874. */
function fundort(art, spanne, ort) {
  const wo = ort ? ` in ${ortKern(ort)}` : "";
  const frist = { Geburt: 110, Heirat: 80, Tod: 30 }[art];
  const buch = { Geburt: "Taufbuch", Heirat: "Traubuch", Tod: "Sterbebuch" }[art];
  if (!spanne || !Number.isFinite(spanne[0]) || !Number.isFinite(spanne[1])) return `Ab 1876 (Preußen: Oktober 1874) beim Standesamt${wo}, davor im ${buch} der Kirchengemeinde.`;
  if (spanne[1] < 1874) return `${buch} der Kirchengemeinde${wo}. Digitalisate gibt es oft bei Archion (evangelisch) oder Matricula (katholisch).`;
  if (spanne[0] <= 1876) return `Je nach genauem Datum und Region ${buch} der Kirchengemeinde oder Standesamt${wo}. In Preußen beginnen die Standesämter im Oktober 1874, sonst meist 1876.`;
  return new Date().getFullYear() - spanne[1] > frist
    ? `Standesamtsregister${wo}. Die Schutzfrist von ${frist} Jahren ist abgelaufen, der Band liegt deshalb meist im Stadt- oder Kreisarchiv.`
    : `Standesamt${wo}. Innerhalb der Schutzfrist von ${frist} Jahren bekommen vor allem direkte Nachkommen Auskunft.`;
}

/** Alle Vorfahren der Ausgangsperson mit ihrem Abstand in Generationen. */
export function vorfahrenAbstand(baum, id) {
  const abstand = new Map();
  let ebene = id ? [id] : [];
  for (let n = 0; ebene.length; n++) {
    const naechste = [];
    for (const e of ebene) {
      if (abstand.has(e)) continue;
      abstand.set(e, n);
      naechste.push(...(baum.elternVon.get(e) || []).map((x) => x.id));
    }
    ebene = naechste;
  }
  return abstand;
}

/** Vorschläge zu einer Person, die wichtigsten zuerst. `schluessel` bleibt gleich, solange die Lücke besteht. */
export function fragenZu(baum, id) {
  const p = baum.personen.get(id);
  const name = vollname(p);
  const lebend = baum.moeglicherweiseLebend(id);
  const geboren = zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
  const gestorben = zeitraum(p.tod_datum) ?? zeitraum(p.begraebnis_datum);
  const geburtsort = p.geburt_ort || p.taufe_ort;
  const todesort = p.tod_ort || p.begraebnis_ort;
  const liste = [];
  const frage = (art, rang, text, hinweis) => liste.push({ person_id: id, schluessel: art.startsWith("paar") ? art : `${id}:${art}`, rang, text, hinweis });

  const [vater, mutter] = baum.elternplaetze(id);
  if (!vater && !mutter) frage("eltern", 0, `Wer waren die Eltern von ${name}?`, `Der Geburts- oder Taufeintrag nennt sie meist. ${fundort("Geburt", geboren, geburtsort)}`);
  else if (!vater) frage("vater", 0, `Wer war der Vater von ${name}?`, `Fehlt er im Geburtseintrag, helfen Randvermerke, Heiratseintrag oder Vormundschaftsakten. ${fundort("Geburt", geboren, geburtsort)}`);
  else if (!mutter) frage("mutter", 0, `Wer war die Mutter von ${name}?`, `Ihr Geburtsname steht meist im Geburts- oder Heiratseintrag. ${fundort("Geburt", geboren, geburtsort)}`);

  if (!p.nachname) frage("geburtsname", 0, `Wie lautete der Geburtsname von ${name}?`, "Er steht meist im Heiratseintrag und in den Geburtseinträgen der Kinder, dort als „geborene“.");
  if (!geboren) frage("geburt", 1, `Wann und wo wurde ${name} geboren?`, "Heirats- und Sterbeeinträge nennen oft Alter oder Geburtsort. Damit lässt sich der richtige Band eingrenzen.");
  else if (ungenau(p.geburt_datum || p.taufe_datum)) frage("geburt-genau", 2, `An welchem Tag wurde ${name} geboren? Bisher ist nur „${p.geburt_datum || p.taufe_datum}“ bekannt.`, fundort("Geburt", geboren, geburtsort));
  if (geboren && !geburtsort) frage("geburtsort", 1, `Wo wurde ${name} geboren?`, "Der Heiratseintrag nennt oft den Herkunftsort. Auch Melderegister und Bürgerbücher helfen.");

  if (!lebend && !gestorben) frage("tod", 1, `Wann und wo starb ${name}?`, `Der Sterbeeintrag nennt oft auch Alter, Beruf und Angehörige. ${fundort("Tod", geboren && Number.isFinite(geboren[1]) ? [geboren[0] + 20, geboren[1] + 90] : null, todesort || geburtsort)}`);

  for (const f of baum.familien(id)) {
    if (!f.partner) continue;
    const partner = baum.personen.get(f.partner);
    const pName = vollname(partner);
    // Gemeinsamer Schlüssel, damit ein Paar nicht zweimal gefragt wird.
    const paar = `paar${Math.min(id, f.partner)}-${Math.max(id, f.partner)}:`;
    if (!f.ehe && f.kinder.length) frage(`${paar}beziehung`, 2, `In welcher Beziehung standen ${name} und ${pName}? Waren sie verheiratet?`, "Geburtseinträge der Kinder unterscheiden ehelich und unehelich.");
    else if (f.ehe?.art === "Ehe" && !f.ehe.datum) {
      // Getraut wurde meist in der Gemeinde der Braut.
      const braut = [p, partner].find((x) => x.geschlecht === "w");
      const brautort = braut?.geburt_ort || braut?.taufe_ort || geburtsort;
      const erstes = f.kinder.map((k) => baum.geburtsjahr(k.id)).filter((j) => j !== null).sort((a, b) => a - b)[0];
      frage(`${paar}heirat${f.ehe.id}`, 1, `Wann und wo heirateten ${name} und ${pName}?`, `${erstes ? `Das erste bekannte Kind kam ${erstes} zur Welt; suche zuerst in den Jahren davor. ` : ""}${fundort("Heirat", erstes ? [erstes - 5, erstes] : null, brautort)}`);
    }
    if (["geschieden", "getrennt", "annulliert"].includes(f.ehe?.ende_art)) frage(`${paar}trennung${f.ehe.id}`, 3, `Unter welchen Umständen trennten sich ${name} und ${pName}?`, f.ehe.ende_art === "getrennt" ? "Briefe, Adressbücher und Meldekarten zeigen, ab wann beide getrennt wohnten. Bei Eheleuten kann auch ein Scheidungsvermerk im Heiratsregister stehen." : "Eine Scheidung steht häufig als Randvermerk im Heiratsregister. Scheidungsakten liegen, soweit erhalten, meist bei den Gerichtsbeständen im Staats- oder Landesarchiv.");
    const partnerTod = zeitraum(partner.tod_datum) ?? zeitraum(partner.begraebnis_datum);
    const spaeter = baum.partnerVon.get(id)?.some((e) => e.partner !== f.partner && partnerTod && e.beginn >= partnerTod[0]);
    if (f.ehe?.art === "Ehe" && !spaeter && partnerTod && geboren && partnerTod[1] - geboren[0] < 55 && (!gestorben || gestorben[0] > partnerTod[1] + 1)) {
      frage(`wiederheirat-${f.partner}`, 2, `Heiratete ${name} nach dem Tod von ${pName} noch einmal?`, "Gerade mit kleinen Kindern war eine baldige Wiederheirat üblich. Suche in den Heiratseinträgen der Folgejahre und achte bei Frauen auf den neuen Namen.");
    }
  }

  if ((vater || mutter) && !baum.geschwister(id).length) frage("geschwister", 4, `Hatte ${name} Geschwister?`, "Suche in denselben Registern einige Jahre vor und nach der Geburt nach denselben Eltern. Taufpaten der Geschwister verraten oft weitere Verwandte.");
  if (geburtsort && todesort && ortKern(geburtsort).toLowerCase() !== ortKern(todesort).toLowerCase()) frage("umzug", 3, `Wann und warum zog ${name} von ${ortKern(geburtsort)} nach ${ortKern(todesort)}?`, "Melderegister, Adressbücher und Bürgerbücher zeigen Zuzüge. Geburtsorte der Kinder grenzen den Zeitpunkt ein.");
  if (p.beruf && !lebend) frage("beruf", 4, `Wie lebte und arbeitete ${name} (${p.beruf})${geburtsort || todesort ? ` in ${ortKern(todesort || geburtsort)}` : ""}?`, "Adressbücher, Innungs- und Steuerakten sowie Ortschroniken zeigen Arbeitsverhältnisse und soziale Stellung.");
  if (p.geschlecht === "m" && geboren && geboren[0] >= 1869 && geboren[1] <= 1900 && (!gestorben || gestorben[1] >= 1914)) frage("krieg1", 4, `War ${name} Soldat im Ersten Weltkrieg?`, "Die Verlustlisten 1914 bis 1919 sind bei CompGen online durchsuchbar. Die preußischen Personalunterlagen wurden 1945 größtenteils zerstört.");
  if (p.geschlecht === "m" && geboren && geboren[0] > 1900 && geboren[1] <= 1927 && (!gestorben || gestorben[1] >= 1939)) frage("krieg2", 4, `Welche Rolle spielte ${name} im Zweiten Weltkrieg?`, "Das Bundesarchiv verwahrt die Unterlagen der früheren Wehrmachtauskunftstelle und gibt auf Antrag Auskunft.");
  if (!baum.quellenzahl.get(id)) frage("beleg", 3, `Womit lassen sich die Angaben zu ${name} belegen?`, "Beginne mit Unterlagen in der Familie, etwa Stammbüchern, und ergänze amtliche Einträge.");
  return liste.sort((a, b) => a.rang - b.rang);
}

/** Vorschläge für alle Vorfahren: nahe Generationen und grundlegende Lücken zuerst. */
export function fragenVorschlagen(baum, mitte) {
  const gesehen = new Set();
  return [...vorfahrenAbstand(baum, mitte)].flatMap(([id, abstand]) => fragenZu(baum, id).map((f) => ({ ...f, wert: f.rang * 2 + abstand }))).sort((a, b) => a.wert - b.wert).filter((f) => !gesehen.has(f.schluessel) && gesehen.add(f.schluessel));
}

/** Auftrag für ein beliebiges KI-Programm. Möglicherweise Lebende bleiben draußen. */
export function kiAuftrag(baum, ids) {
  const verwendbar = ids.filter((id) => !baum.moeglicherweiseLebend(id));
  const nr = (id) => `Nr. ${id}`;
  const oeffentlich = (id) => !baum.moeglicherweiseLebend(id);
  const zeilen = verwendbar.map((id) => {
    const p = baum.personen.get(id);
    const ort = (feld, wort) => (p[`${feld}_datum`] || p[`${feld}_ort`] ? `${wort} ${[p[`${feld}_datum`], p[`${feld}_ort`]].filter(Boolean).join(", ")}` : "");
    const eltern = (baum.elternVon.get(id) || []).filter((e) => oeffentlich(e.id)).map((e) => nr(e.id)).join(" und ");
    const ehen = (baum.partnerVon.get(id) || []).filter((e) => oeffentlich(e.partner)).map((e) => `${e.art} mit ${vollname(baum.personen.get(e.partner))}${e.datum ? ` (${e.datum})` : ""}${e.ende_art ? `, ${e.ende_art}${e.ende_datum ? ` ${e.ende_datum}` : ""}` : ""}`);
    const quellen = baum.q("SELECT titel, fundstelle FROM quelle WHERE person_id = ?", [id]).map((q) => [q.titel, q.fundstelle].filter(Boolean).join(", ")).filter(Boolean);
    const fragen = baum.q("SELECT text FROM frage WHERE person_id = ? AND erledigt = 0", [id]).map((f) => f.text);
    return `- ${nr(id)}: ${[langname(p), ort("geburt", "geboren"), ort("taufe", "getauft"), ort("tod", "gestorben"), ort("begraebnis", "begraben"), p.beruf && `Beruf ${p.beruf}`, eltern && `Eltern ${eltern}`, ...ehen, quellen.length && `belegt durch ${quellen.join("; ")}`, fragen.length && `schon notierte Fragen: ${fragen.join(" / ")}`].filter(Boolean).join("; ")}`;
  });
  return { anzahl: verwendbar.length, ausgelassen: ids.length - verwendbar.length, text: `Du hilfst mir bei meiner Ahnenforschung. Formuliere aus den Angaben unten 10 konkrete Forschungsfragen, die ich mit Archivquellen beantworten kann. Denke neben fehlenden Lebensdaten auch an Sozialgeschichte, Ortsgeschichte, Migration, Berufe und Widersprüche.

Regeln:
- Erfinde keine Daten, Personen oder Archivsignaturen. Kennzeichne Vermutungen als solche.
- Wiederhole keine Fragen, die schon notiert sind.
- Schreibe genau eine Frage je Zeile und sonst nichts, in dieser Form:
Nr. 12 | Frage | Wo ich suchen kann

Angaben:
${zeilen.join("\n")}` };
}

/** Liest Zeilen „Nr. 12 | Frage | Hinweis“. Zeilen ohne gültige Nummer gehören zur Ersatzperson. */
export function kiAntwortLesen(baum, text, ersatz) {
  return text.split(/\r?\n/).map((zeile) => {
    const teile = zeile.replace(/^[\s>*•|-]+/, "").replace(/\*\*/g, "").split("|").map((t) => t.trim()).filter(Boolean);
    const nummer = teile[0]?.match(/^(?:\d+[.)]\s+)?Nr\.?\s*(\d+)$/i);
    if (nummer) teile.shift();
    const inhalt = (teile[0] || "").replace(/^\d+[.)]\s+/, "");
    if (inhalt.length < 8 || (!nummer && !inhalt.includes("?"))) return null;
    const id = nummer && baum.personen.has(Number(nummer[1])) ? Number(nummer[1]) : ersatz;
    return id ? { person_id: id, text: inhalt, hinweis: teile.slice(1).join(" | ") } : null;
  }).filter(Boolean);
}
