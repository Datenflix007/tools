/* Ansicht „Assistent“: Hinweise prüfen, Archivbesuch planen, Einträge auslesen, Fragen stellen. */
import { HINWEISARTEN, archivplan, hinweise, verstehen } from "./verstand.js";
import { BEISPIEL, ROLLENTEXT, eintragLesen, eintragUebernehmen, passende } from "./urkunde.js";
import { esc, langname, lebenszeit, mehrzahl, vollname } from "./text.js";

const TEILE = { hinweise: "Hinweise", archiv: "Archivplan", auslesen: "Eintrag auslesen", fragen: "Fragen stellen" };
const ARTTEXT = { taufe: "Taufe oder Geburt", heirat: "Heirat", tod: "Tod oder Begräbnis" };

export function assistent(k) {
  const { z, $, melden, geaendert, mitRueckweg } = k;
  Object.assign(z, { assistent: "hinweise", hinweisart: "", mehrHinweise: {}, eintragstext: "", eintragsmedium: null, eintrag: null, letzteFrage: "" });
  let liste = [];
  let stand = null;
  let standMitte = null;
  let fuer = null;
  let antwortStand = null;
  const knopf = (id) => `<button class="sb-link" data-person="${id}">${esc(langname(k.person(id)))}</button>`;

  /** Neu rechnen nur nach Änderungen; bei großen Stammbäumen dauert es spürbar. */
  function rechnen() {
    if (stand !== z.baum.personen || standMitte !== z.mitte) { liste = hinweise(z.baum, z.mitte); [stand, standMitte] = [z.baum.personen, z.mitte]; }
    const weg = new Set(k.ablehnungen());
    return liste.filter((h) => !weg.has(h.schluessel));
  }

  const hinweisblock = (h) => `<li class="sb-hinweis"><p>${esc(h.text)}</p>${h.personen.length ? `<p class="sb-hinweispersonen">${h.personen.slice(0, 6).map(knopf).join(" ")}${h.personen.length > 6 ? ` <span class="sb-leise">und ${h.personen.length - 6} weitere</span>` : ""}</p>` : ""}
    <div class="sb-knoepfe">${h.taten.map((t, i) => `<button class="sb-knopf" data-tat="${i}" data-hinweis="${esc(h.schluessel)}">${esc(t.text)}</button>`).join("")}<button class="sb-loesen" data-hinweis-weg="${esc(h.schluessel)}">${{ schreibweise: "Ist verschieden", verbindung: "Passt nicht", ergaenzen: "Nicht nötig" }[h.art] || "Stimmt so"}</button></div></li>`;

  function hinweisteil() {
    const alle = rechnen();
    if (!alle.length) return "<p>Keine Auffälligkeiten. Sobald du etwas änderst, wird neu geprüft.</p>";
    const arten = Object.entries(HINWEISARTEN).map(([a, t]) => [a, t, alle.filter((h) => h.art === a)]).filter(([, , l]) => l.length);
    return `<p>${mehrzahl(alle.length, "Hinweis", "Hinweise")} nach festen Regeln aus deinen eigenen Daten. Nichts davon wird ohne dich geändert, und alles lässt sich mit Strg+Z zurücknehmen.</p>
      ${arten.map(([a, [titel, text], l]) => { const n = z.mehrHinweise[a] || 5; return `<section class="sb-hinweisgruppe"><h3>${titel} <span class="sb-leise">${l.length}</span></h3><p class="sb-leise">${text}</p><ul>${l.slice(0, n).map(hinweisblock).join("")}</ul>${l.length > n ? `<button class="sb-link" data-mehr-hinweise="${a}">Weitere zeigen (${l.length - n})</button>` : ""}</section>`; }).join("")}`;
  }

  function archivteil() {
    const plan = archivplan(z.baum, z.mitte);
    if (!plan.length) return "<p>Für die Vorfahren der Ausgangsperson ist alles belegt, oder es fehlen Orte und Jahre für eine Suche.</p>";
    const zeit = (e) => (e.von === e.bis ? e.von : `${e.von} bis ${e.bis}`);
    return `<p>So viel wie möglich mit einem Band erledigen: Der Plan sammelt alle Lücken bei den Vorfahren von ${esc(vollname(k.person(z.mitte)))} und ordnet sie nach Ort und Buch. Oben steht, was am meisten bringt.</p>
      <div class="sb-knoepfe"><button class="sb-knopf" data-assi="plan-drucken">Plan zum Mitnehmen</button></div>
      ${plan.slice(0, z.mehrHinweise.archiv || 12).map((g, i) => `<details class="sb-quellgruppe"${i < 2 ? " open" : ""}><summary><b>${esc(g.ort)}, ${g.buch} ${g.von === g.bis ? g.von : `${g.von} bis ${g.bis}`}</b> <span class="sb-leise">${mehrzahl(g.eintraege.length, "Eintrag", "Einträge")}</span></summary>
        <p class="sb-leise">${g.amt ? (g.gesperrt ? "Noch in der Schutzfrist: Das Standesamt gibt vor allem direkten Nachkommen Auskunft." : "Nach Ablauf der Schutzfrist liegen die Bände meist im Stadt- oder Kreisarchiv.") : "Kirchenbuch. Digitalisate gibt es oft bei Archion (evangelisch) oder Matricula (katholisch), sonst im Kirchenarchiv."}</p>
        <ul>${g.eintraege.map((e) => `<li><b>${zeit(e)}</b> ${knopf(e.id)} <span class="sb-leise">${esc([e.wozu.join(", "), e.vermutet && "Ort vermutet", e.gesperrt && !g.gesperrt && "Schutzfrist"].filter(Boolean).join("; "))}</span>${e.schon.length ? `<br><span class="sb-leise">Schon gesucht: ${esc(e.schon.join("; "))}</span>` : ""}
          <button class="sb-loesen" data-assi="gesucht" data-wert="${e.id}" data-bestand="${esc(`${g.buch} ${g.ort} ${zeit(e)}`)}">Suche eintragen</button></li>`).join("")}</ul></details>`).join("")}
      ${plan.length > (z.mehrHinweise.archiv || 12) ? `<button class="sb-link" data-mehr-hinweise="archiv">Weitere Bücher zeigen (${plan.length - (z.mehrHinweise.archiv || 12)})</button>` : ""}`;
  }

  /* ---------- Eintrag auslesen ---------- */

  function auslesteil() {
    const e = z.eintrag;
    return `<p>Füge die Abschrift eines Tauf-, Heirats- oder Sterbeeintrags ein. Ich erkenne Tag, Ort, Personen und Paten und gleiche sie mit deinem Stammbaum ab. Du prüfst, bevor etwas gespeichert wird.</p>
      <label class="sb-feld">Abschrift<textarea id="eintragstext" class="sb-abschrift" placeholder="Den 14. März 1842 ist dem Winzer …">${esc(z.eintragstext)}</textarea></label>
      <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-assi="lesen">Auslesen</button><button class="sb-knopf" data-assi="beispieltext">Beispiel einsetzen</button><button class="sb-knopf" data-reiter="lesepult">Scan danebenlegen</button></div>
      ${e ? `<form class="sb-eintrag" data-form="eintrag"><h3>Das habe ich erkannt</h3>${e.hinweise.map((h) => `<p class="sb-tipp">${esc(h)}</p>`).join("")}
        <div class="sb-paar"><label class="sb-feld">Art<select data-e="art">${Object.entries(ARTTEXT).map(([w, t]) => `<option value="${w}"${w === e.art ? " selected" : ""}>${t}</option>`).join("")}</select></label><label class="sb-feld">Ort<input data-e="ort" list="orte" value="${esc(e.ort)}" autocomplete="off"></label></div>
        <div class="sb-paar">${e.art === "heirat" ? "" : `<label class="sb-feld">Geboren<input data-e="geburt" value="${esc(e.geburt || "")}" autocomplete="off"></label>`}<label class="sb-feld">${{ taufe: "Getauft", heirat: "Getraut", tod: "Gestorben" }[e.art]}<input data-e="datum" value="${esc(e.datum || "")}" autocomplete="off"></label>${e.art === "tod" ? `<label class="sb-feld">Begraben<input data-e="begraebnis" value="${esc(e.begraebnis || "")}" autocomplete="off"></label>` : ""}</div>
        ${e.leute.map((p, i) => `<fieldset class="sb-erkanntperson"><legend>${ROLLENTEXT[p.rolle]}</legend>
          <div class="sb-erkanntfelder"><label class="sb-feld">Vornamen<input data-e="vorname" data-i="${i}" value="${esc(p.vorname)}" autocomplete="off"></label><label class="sb-feld">Geburtsname<input data-e="nachname" data-i="${i}" value="${esc(p.nachname)}" autocomplete="off"></label><label class="sb-feld">Beruf<input data-e="beruf" data-i="${i}" value="${esc(p.beruf)}" autocomplete="off"></label>
          <label class="sb-feld">Im Stammbaum<select data-e="person" data-i="${i}"><option value="">Neu anlegen</option>${p.kandidaten.map((c) => `<option value="${c.id}"${c.id === p.person ? " selected" : ""}>${esc([langname(k.person(c.id)), lebenszeit(k.person(c.id))].filter(Boolean).join(", "))}</option>`).join("")}</select></label></div>
          <button type="button" class="sb-loesen" data-assi="person-weg" data-wert="${i}">Weglassen</button></fieldset>`).join("")}
        <div class="sb-knoepfe"><button type="button" class="sb-knopf" data-assi="person-dazu">${e.art === "taufe" ? "Paten ergänzen" : "Zeugen ergänzen"}</button></div>
        ${e.art === "taufe" && e.leute.some((p) => p.rolle === "vater") && e.leute.some((p) => p.rolle === "mutter") ? `<label class="sb-haken"><input type="checkbox" data-e="eheleute"${e.eheleute ? " checked" : ""}>Die Eltern sind verheiratet</label>` : ""}
        <h3>Quelle</h3><div class="sb-paar"><label class="sb-feld">Titel<input data-e="titel" list="quellentitel" value="${esc(e.titel ?? "")}" placeholder="Taufbuch Freyburg" autocomplete="off"></label><label class="sb-feld">Fundstelle<input data-e="fundstelle" value="${esc(e.fundstelle ?? "")}" placeholder="S. 88, Nr. 31" autocomplete="off"></label></div>
        <datalist id="quellentitel">${[...new Set([...z.baum.quellen.values()].map((q) => q.titel))].slice(0, 300).map((t) => `<option value="${esc(t)}">`).join("")}</datalist>
        <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt">In den Stammbaum übernehmen</button><button type="button" class="sb-knopf" data-assi="verwerfen">Verwerfen</button></div></form>` : ""}`;
  }
  function lesen() {
    if ($("#eintragstext").value !== z.eintragstext) z.eintragsmedium = null; // anderer Text als am Lesepult
    z.eintragstext = $("#eintragstext").value;
    if (z.eintragstext.trim().length < 12) { melden("Füge zuerst die Abschrift ein."); return; }
    z.eintrag = eintragLesen(z.baum, z.eintragstext);
    const quelle = z.baum.quellen.get(z.baum.medien.get(z.eintragsmedium)?.quelle_id);
    if (quelle) Object.assign(z.eintrag, { titel: quelle.titel, fundstelle: quelle.fundstelle });
    zeigen();
    $(".sb-eintrag").scrollIntoView({ block: "start" });
  }
  function feldGeaendert(f) {
    const e = z.eintrag;
    const wert = f.type === "checkbox" ? f.checked : f.value.trim();
    if (f.dataset.i === undefined) { e[f.dataset.e] = wert; if (f.dataset.e === "art") umstellen(); return; }
    const p = e.leute[f.dataset.i];
    if (f.dataset.e === "person") { p.person = Number(wert) || null; return; }
    p[f.dataset.e] = wert;
    if (f.dataset.e === "beruf") return;
    const jahr = Number((e.datum || e.geburt || "").match(/\d{4}/)?.[0]) || null;
    p.kandidaten = passende(z.baum, p, jahr);
    p.person = p.kandidaten[0]?.sicher ? p.kandidaten[0].id : null;
    zeigenBald();
  }
  /** Falsche Art erkannt: noch einmal lesen, aber mit den passenden Rollen. */
  function umstellen() {
    const e = z.eintrag;
    const rollen = { taufe: ["kind", "vater", "mutter"], heirat: ["mann", "frau", "vaterMann", "vaterFrau"], tod: ["tot"] }[e.art];
    const haupt = e.leute.filter((p) => !["pate", "zeuge"].includes(p.rolle)).slice(0, rollen.length);
    haupt.forEach((p, i) => { p.rolle = rollen[i]; });
    e.leute = [...haupt, ...e.leute.filter((p) => ["pate", "zeuge"].includes(p.rolle)).map((p) => ({ ...p, rolle: e.art === "taufe" ? "pate" : "zeuge" }))];
    zeigenBald();
  }
  const zeigenBald = () => setTimeout(() => { if (z.ansicht === "assistent" && z.eintrag) { const da = document.activeElement?.dataset; const [feld, i] = [da?.e, da?.i]; zeigen(); if (feld) $(`[data-e="${feld}"]${i === undefined ? "" : `[data-i="${i}"]`}`)?.focus(); } }, 0);
  /** Kam der Text vom Lesepult, gehört der Scan ab jetzt zur neuen Quelle und zur Hauptperson. */
  function scanVerbinden(person) {
    const m = z.eintragsmedium && z.baum.medien.get(z.eintragsmedium);
    if (!m) return;
    z.baum.mediumVerknuepfen(m.id, person);
    if (m.quelle_id) return;
    const quelle = z.baum.q("SELECT MAX(id) AS id FROM quelle WHERE person_id = ?", [person])[0].id;
    z.baum.setzen("medium", m.id, "quelle_id", quelle);
    for (const x of z.baum.metadaten("medium", m.id)) if (x.feld === "Abschrift") z.baum.loeschen("metadatum", x.id); // steht jetzt bei der Quelle
  }
  function uebernehmen() {
    const e = z.eintrag;
    const haupt = e.leute.find((p) => ["kind", "mann", "frau", "tot"].includes(p.rolle));
    if (!haupt?.vorname && !haupt?.nachname) { melden("Es fehlt die Hauptperson. Trage mindestens einen Vornamen ein."); return; }
    try {
      let id;
      const neu = e.leute.filter((p) => !p.person && (p.vorname || p.nachname)).length;
      mitRueckweg(`Eintrag übernommen: ${mehrzahl(neu, "neue Person", "neue Personen")}, ${mehrzahl(e.leute.length - neu, "bekannte", "bekannte")}.`, () => { id = eintragUebernehmen(z.baum, e, { titel: e.titel || `${{ taufe: "Taufbuch", heirat: "Traubuch", tod: "Begräbnisbuch" }[e.art]}${e.ort ? ` ${e.ort.split(/[,(]/)[0].trim()}` : ""}`, fundstelle: e.fundstelle || "" }); scanVerbinden(id); });
      Object.assign(z, { eintrag: null, eintragstext: "", eintragsmedium: null });
      k.waehlen(id);
      zeigen();
    } catch (fehler) { melden(`Nicht übernommen: ${fehler.message}`); }
  }

  /* ---------- Fragen ---------- */

  const VORSCHLAEGE = () => {
    const a = z.mitte && k.person(z.mitte);
    const orte = [...z.baum.personen.values()].map((p) => p.geburt_ort).filter(Boolean);
    const ort = orte.sort((x, y) => orte.filter((o) => o === y).length - orte.filter((o) => o === x).length)[0]?.split(/[,(]/)[0].trim();
    const berufe = new Map();
    for (const p of z.baum.personen.values()) if (p.geschlecht === "m" && /^\p{L}+er$/u.test(p.beruf)) berufe.set(p.beruf, (berufe.get(p.beruf) || 0) + 1);
    const beruf = [...berufe].sort((x, y) => y[1] - x[1])[0]?.[0];
    return [a && `Wer waren die Urgroßeltern von ${vollname(a)}?`, ort && `Wer wurde vor 1800 in ${ort} geboren?`, ort && `Wie viele Frauen starben im 19. Jahrhundert in ${ort}?`, beruf && `Welche ${beruf} gab es nach 1850?`, "Wer hatte die meisten Kinder?", "Wer wurde am ältesten?", "Welche Vorfahren sind ohne Quelle?"].filter(Boolean);
  };
  const antwortHtml = (a, hoechstens = 24) => `<div class="sb-antwort"><p><strong>${esc(a.satz)}</strong></p>${a.verstanden?.length ? `<p class="sb-leise">Verstanden: ${esc(a.verstanden.join(", "))}</p>` : ""}
    ${a.ids.length ? `<p class="sb-antwortpersonen">${a.ids.slice(0, hoechstens).map((id) => `${knopf(id)} <span class="sb-leise">${esc(lebenszeit(k.person(id)))}</span>`).join("<br>")}${a.ids.length > hoechstens ? `<br><span class="sb-leise">und ${a.ids.length - hoechstens} weitere</span>` : ""}</p>` : ""}
    <div class="sb-knoepfe">${a.abfrage ? '<button class="sb-knopf" data-assi="als-abfrage">Als Abfrage öffnen</button>' : ""}${a.verbindung ? '<button class="sb-knopf" data-assi="als-verbindung">Weg im Stammbaum zeigen</button>' : ""}</div>
    ${a.auch?.length ? `<p class="sb-leise">Gleicher Name, vielleicht gemeint: ${a.auch.map((id) => `${knopf(id)} ${esc(lebenszeit(k.person(id)))}`).join(", ")}</p>` : ""}</div>`;
  let antwort = null;
  function fragenteil() {
    return `<p>Frag in normalem Deutsch. Das geht auch direkt im Suchfeld oben. Verstanden werden Verwandtschaft, Lebensdaten, Orte, Jahre, Berufe und Familiennamen.</p>
      <form data-form="frage-stellen" class="sb-frageform"><input id="fragetext" name="text" value="${esc(z.letzteFrage)}" autocomplete="off" aria-label="Deine Frage" placeholder="Wer wurde vor 1800 in Naumburg geboren?"><button class="sb-knopf sb-knopf--haupt">Fragen</button></form>
      <div aria-live="polite">${antwort ? antwortHtml(antwort) : z.letzteFrage ? '<p class="sb-antwort">Das habe ich nicht verstanden. Versuche es mit einem Namen, einem Ort oder einem Jahr.</p>' : ""}</div>
      <h3>Zum Beispiel</h3><div class="sb-beispielfragen">${VORSCHLAEGE().map((f) => `<button class="sb-link" data-beispielfrage="${esc(f)}">${esc(f)}</button>`).join("")}</div>`;
  }
  function fragen(text) { z.letzteFrage = text.trim(); antwortStand = null; zeigen(); }

  /* ---------- Rahmen ---------- */

  /** Antworten und erkannte Personen gelten nur für den Stand, aus dem sie stammen. */
  function abgleichen() {
    if (fuer !== z.baum) { fuer = z.baum; Object.assign(z, { eintrag: null, letzteFrage: z.letzteFrage && antwortStand === z.baum.personen ? z.letzteFrage : "", mehrHinweise: {} }); if (!z.letzteFrage) antwort = null; }
    if (antwortStand !== z.baum.personen) { antwortStand = z.baum.personen; antwort = z.letzteFrage ? verstehen(z.baum, z.mitte, z.letzteFrage) : null; }
    for (const p of z.eintrag?.leute || []) { p.kandidaten = p.kandidaten.filter((c) => k.person(c.id)); if (p.person && !k.person(p.person)) p.person = null; }
  }

  function zeigen() {
    abgleichen();
    const f = $("#ansicht");
    const oben = $(".sb-liste", f)?.scrollTop || 0;
    if (z.assistent === "auslesen" && $("#eintragstext")) z.eintragstext = $("#eintragstext").value;
    f.innerHTML = `<div class="sb-liste"><h2>Assistent</h2><div class="sb-knoepfe" role="group" aria-label="Bereich des Assistenten">${Object.entries(TEILE).map(([w, t]) => `<button class="sb-wort" data-assistent="${w}" aria-pressed="${w === z.assistent}">${t}</button>`).join("")}</div>
      <div class="sb-werkzeuginhalt">${{ hinweise: hinweisteil, archiv: archivteil, auslesen: auslesteil, fragen: fragenteil }[z.assistent]()}</div></div>`;
    $(".sb-liste", f).scrollTop = oben;
  }

  function planDrucken() {
    k.ausgeben((baum) => {
      const name = (id) => { const p = baum.personen.get(id); return [langname(p), lebenszeit(p)].filter(Boolean).join(", "); };
      const plan = archivplan(baum, z.mitte).slice(0, 12);
      return { titel: "Archivplan", inhalt: `<article class="sb-text sb-buch"><h2>Archivplan</h2><p class="sb-leise">Vorfahren von ${esc(vollname(baum.personen.get(z.mitte)))}, Stand ${new Date().toLocaleDateString("de-DE")}</p>${plan.map((g) => `<h3>${esc(g.ort)}, ${g.buch} ${g.von === g.bis ? g.von : `${g.von} bis ${g.bis}`}</h3><table class="sb-bericht"><thead><tr><th>Jahr</th><th>Person</th><th>Wozu</th><th>Fundstelle</th></tr></thead><tbody>${g.eintraege.map((e) => `<tr><td>${e.von === e.bis ? e.von : `${e.von}–${e.bis}`}</td><td>${esc(name(e.id))}</td><td>${esc(e.wozu.join(", "))}</td><td></td></tr>`).join("")}</tbody></table>`).join("")}</article>` };
    }, { format: "pdf" });
  }

  const ASSI = {
    lesen, beispieltext: () => { $("#eintragstext").value = BEISPIEL; lesen(); }, "plan-drucken": planDrucken,
    verwerfen: () => { z.eintrag = null; zeigen(); },
    "person-weg": (d) => { z.eintrag.leute.splice(Number(d.wert), 1); zeigen(); },
    "person-dazu": () => { z.eintrag.leute.push({ rolle: z.eintrag.art === "taufe" ? "pate" : "zeuge", vorname: "", nachname: "", ehename: "", beruf: "", geschlecht: "", kandidaten: [], person: null }); zeigen(); },
    gesucht: (d) => k.protokollieren({ person_id: Number(d.wert), bestand: d.bestand }),
    "als-abfrage": () => { z.abfrage = antwort.abfrage; z.sql = null; k.reiterWaehlen("abfragen"); },
    "als-verbindung": () => k.verbindungZeigen(...antwort.verbindung)
  };

  return {
    zeigen,
    auslesen(text, medium) { Object.assign(z, { assistent: "auslesen", eintragstext: text, eintragsmedium: medium, eintrag: null }); k.reiterWaehlen("assistent"); lesen(); },
    /** Die wichtigsten Schritte für den Überblick. */
    schritte() {
      const h = rechnen().filter((x) => x.gewicht >= 2).slice(0, 2);
      const [g] = z.mitte ? archivplan(z.baum, z.mitte).filter((x) => x.ort !== "Ort unbekannt" && !x.gesperrt) : [];
      if (!h.length && !g) return "";
      return `<section class="ist-breit sb-schritte-vorschlag"><h3>Was als Nächstes?</h3><ul>${g ? `<li>Lohnt sich am meisten: <button class="sb-link" data-assistent="archiv">${esc(g.ort)}, ${g.buch} ${g.von === g.bis ? g.von : `${g.von} bis ${g.bis}`}</button> mit ${mehrzahl(g.eintraege.length, "gesuchtem Eintrag", "gesuchten Einträgen")}.</li>` : ""}${h.map((x) => `<li>${esc(x.text)} <button class="sb-link" data-assistent="hinweise">Ansehen</button></li>`).join("")}</ul></section>`;
    },
    /** Hinweise zu einer einzelnen Person für die Leseansicht; rechnet nicht neu, wenn der Stand veraltet ist. */
    zuPerson(id) {
      const l = rechnen().filter((h) => h.personen[0] === id && h.taten.length < 40 && !/^h:(geschlecht|verstorben|ehename)$/.test(h.schluessel)).slice(0, 3);
      return l.length ? `<h3>Dazu fällt mir auf</h3><ul class="sb-personhinweise">${l.map(hinweisblock).join("")}</ul>` : "";
    },
    antworten: (text) => { const a = verstehen(z.baum, z.mitte, text); if (a) { antwort = a; antwortStand = z.baum.personen; z.letzteFrage = text.trim(); } return a ? antwortHtml(a, 5) : ""; },
    klick(d) {
      if (d.assistent) { z.assistent = d.assistent; if (z.ansicht === "assistent") { zeigen(); $(".sb-liste").scrollTop = 0; } else k.reiterWaehlen("assistent"); }
      else if (d.tat !== undefined) { const h = rechnen().find((x) => x.schluessel === d.hinweis); if (!h) return true; try { mitRueckweg(`${h.taten[d.tat].text}: erledigt.`, () => { z.baum.transaktion(() => h.taten[d.tat].los(z.baum)); if (/Frage notieren/.test(h.taten[d.tat].text)) k.ablehnen(h.schluessel); }); } catch (f) { melden(`Das ging nicht: ${f.message}`); } }
      else if (d.hinweisWeg) { mitRueckweg("Hinweis ausgeblendet.", () => k.ablehnen(d.hinweisWeg)); }
      else if (d.mehrHinweise) { z.mehrHinweise[d.mehrHinweise] = (z.mehrHinweise[d.mehrHinweise] || (d.mehrHinweise === "archiv" ? 12 : 5)) + 15; zeigen(); }
      else if (d.beispielfrage) fragen(d.beispielfrage);
      else if (d.assi) ASSI[d.assi](d);
      else return false;
      return true;
    },
    absenden(form) {
      if (form.dataset.form === "frage-stellen") fragen(new FormData(form).get("text"));
      else if (form.dataset.form === "eintrag") uebernehmen();
      else return false;
      return true;
    },
    geaendertesFeld(f) { if (!f.dataset.e || !z.eintrag) return false; feldGeaendert(f); return true; }
  };
}
