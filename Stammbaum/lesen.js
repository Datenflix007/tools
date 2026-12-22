/* Leseansicht einer Person: aufgebaut wie ein Lexikonartikel, mit Infokasten und Einzelnachweisen. */
import { abwaegen, lebenslauf, verwandtschaft } from "./klug.js";
import { entwurf, textZuHtml, verweise } from "./artikel.js";
import { esc, hatEhename, langname, vollname } from "./text.js";

const ENDE = { geschieden: "geschieden", getrennt: "getrennt", annulliert: "annulliert", verwitwet: "bis zum Tod" };

export function lesansicht(k, p) {
  const { z } = k;
  const { baum } = z;
  const link = (id, name) => `<button class="sb-link" data-person="${id}">${esc(name ?? langname(k.person(id)))}</button>`;
  const lauf = lebenslauf(baum, p.id, (id) => vollname(k.person(id)));
  const alter = lauf.find((l) => l.text === "Tod")?.alter;
  const medien = baum.medienVon.get(p.id) || [];
  const portraet = baum.portraetVon.get(p.id);
  const bild = portraet && (k.bildadresse(portraet, "daten") || k.bildadresse(portraet, "vorschau"));
  const eltern = baum.elternVon.get(p.id) || [];
  const geschwister = baum.geschwister(p.id);
  const strittig = new Set(abwaegen(baum, p.id).filter((f) => f.werte.length > 1).map((f) => f.feld));
  const quellen = [...baum.quellen.values()].filter((q) => q.person_id === p.id);
  const bio = [...baum.artikel.values()].find((a) => a.person_id === p.id && a.text.trim());
  const erwaehnt = [...baum.artikel.values()].filter((a) => a.person_id !== p.id && verweise(a.text, "Person").includes(p.id));
  const fragen = baum.q("SELECT * FROM frage WHERE person_id = ? AND erledigt = 0 ORDER BY id", [p.id]);
  const warnung = k.warnkasten(p.id);
  const bezug = z.mitte && z.mitte !== p.id ? verwandtschaft(baum, z.mitte, p.id) : null;

  // Fußnoten: erst die im Text genannten Quellen, dann alle übrigen zu dieser Person.
  const fussnoten = [];
  const text = textZuHtml(baum, bio ? bio.text : entwurf(baum, p.id).split("\n\nWeitere Stationen:")[0], { bild: (id) => k.bildadresse(id, "vorschau"), fussnoten });
  for (const q of quellen) if (!fussnoten.includes(q.id)) fussnoten.push(q.id);
  const beleg = (bezugsart) => quellen.filter((q) => q.bezug === bezugsart).map((q) => `<sup title="${esc([q.titel, q.fundstelle].filter(Boolean).join(", "))}">${fussnoten.indexOf(q.id) + 1}</sup>`).join("");
  const datumOrt = (feld, bezugsart, zusatz = "") => {
    const [d, o] = [p[`${feld}_datum`], p[`${feld}_ort`]];
    if (!d && !o) return "";
    const streit = strittig.has(`${feld}_datum`) || strittig.has(`${feld}_ort`) ? ' <span class="sb-streitig" title="Quellen widersprechen sich">umstritten</span>' : "";
    return `${esc(d)}${zusatz}${beleg(bezugsart)}${streit}${o ? `${d ? "<br>" : ""}<button class="sb-link sb-link--ruhig" data-ort="${esc(o)}">${esc(o)}</button>` : ""}`;
  };
  const liste = (l) => l.join("<br>");
  const zeilen = [
    hatEhename(p) && p.nachname ? ["Geburtsname", esc(p.nachname)] : null,
    ["Geboren", datumOrt("geburt", "Geburt")], ["Getauft", datumOrt("taufe", "Taufe")],
    ["Gestorben", datumOrt("tod", "Tod", alter ? ` (${alter} Jahre)` : "") || (p.verstorben ? "Datum unbekannt" : "")], ["Begraben", datumOrt("begraebnis", "Begräbnis")],
    ["Beruf", esc(p.beruf) && `${esc(p.beruf)}${beleg("Beruf")}`],
    ["Eltern", liste(eltern.map((e) => `${link(e.id)}${e.art === "leiblich" ? "" : ` (${esc(e.art)})`}`))],
    ["Geschwister", liste(geschwister.slice(0, 12).map((g) => link(g, vollname(k.person(g))))) + (geschwister.length > 12 ? `<br>und ${geschwister.length - 12} weitere` : "")],
    ...baum.familien(p.id).flatMap((f) => [
      f.partner ? [f.ehe ? (f.ehe.art === "Ehe" ? "Verheiratet" : f.ehe.art) : "Kinder mit", `${link(f.partner)}${f.ehe && (f.ehe.datum || f.ehe.ende_art) ? `<br><span class="sb-leise">${esc([f.ehe.datum, ENDE[f.ehe.ende_art] && `${ENDE[f.ehe.ende_art]}${f.ehe.ende_datum ? ` ${f.ehe.ende_datum}` : ""}`].filter(Boolean).join(", "))}</span>` : ""}`] : null,
      f.kinder.length ? [f.kinder.length === 1 ? "Kind" : "Kinder", liste(f.kinder.map((c) => `${link(c.id, vollname(k.person(c.id)))} <span class="sb-leise">${esc([baum.geburtsjahr(c.id), c.art === "leiblich" ? "" : c.art].filter(Boolean).join(", "))}</span>`))] : null
    ]),
    ...baum.metadaten("person", p.id).filter((m) => m.wert).map((m) => [esc(m.feld || "Angabe"), esc(m.wert)])
  ].filter((r) => r && r[1]);
  const gemerkt = k.lesezeichen().includes(p.id);

  return `<div class="sb-lesen">
    <div class="sb-lesekopf">
      <button class="sb-symbol" data-tun="zurueckblaettern" aria-label="Vorige Person" title="Vorige Person"${z.verlaufsort > 0 ? "" : " disabled"}>${k.zeichen("M15 5l-7 7 7 7")}</button><button class="sb-symbol" data-tun="vorblaettern" aria-label="Nächste Person" title="Nächste Person"${z.verlaufsort < z.verlauf.length - 1 ? "" : " disabled"}>${k.zeichen("M9 5l7 7-7 7")}</button>
      <button class="sb-symbol" data-tun="merken" aria-pressed="${gemerkt}" aria-label="Lesezeichen" title="${gemerkt ? "Lesezeichen entfernen" : "Lesezeichen setzen"}">${k.zeichen("M6 3h12v18l-6-4.500L6 21z")}</button>
      <button class="sb-knopf" data-tun="bearbeiten">Bearbeiten</button><button class="sb-knopf sb-zu" data-tun="blatt-zu">Schließen</button></div>
    <h2 id="blattname">${esc(langname(p))}</h2>
    <p class="sb-bezug">${p.id === z.mitte ? "Ausgangsperson dieses Stammbaums" : bezug ? `${esc(bezug.wort)} <span class="sb-leise">aus Sicht von ${esc(vollname(k.person(z.mitte)))}</span>` : `<span class="sb-leise">Keine Verbindung zu ${esc(vollname(k.person(z.mitte)))} bekannt</span>`}</p>
    <div class="sb-warnung" id="warnung"${warnung ? "" : " hidden"}>${warnung}</div>
    ${zeilen.length || bild ? `<div class="sb-infokasten">${bild ? `<button data-medium="${portraet}" aria-label="Porträt ansehen"><img src="${bild}" alt="Porträt von ${esc(vollname(p))}"></button>` : ""}<dl>${zeilen.map(([n, w]) => `<div><dt>${n}</dt><dd>${w}</dd></div>`).join("")}</dl></div>` : ""}
    <div class="sb-lesetext">${text}</div>
    ${bio ? `<p><button class="sb-link" data-artikel="${bio.id}">Ganze Biographie groß lesen</button></p>` : ""}
    ${lauf.length > 2 ? `<h3>Lebenslauf</h3><ol class="sb-lauf">${lauf.map((l) => `<li><span>${esc(l.datum || "?")}${l.alter ? `<small>${l.alter} J.</small>` : ""}</span><div>${l.ereignis ? `<button class="sb-link" data-zum-ereignis="${l.ereignis}">${esc(l.text)}</button>` : l.person ? `<button class="sb-link" data-person="${l.person}">${esc(l.text)}</button>` : esc(l.text)}${l.ort ? `<small>${esc(l.ort)}</small>` : ""}</div></li>`).join("")}</ol>` : ""}
    ${medien.length ? `<h3>Bilder und Dokumente</h3><div class="sb-kacheln">${medien.map(k.kachel).join("")}</div>` : ""}
    ${p.notiz ? `<h3>Notizen</h3>${p.notiz.split(/\n+/).map((t) => `<p>${esc(t)}</p>`).join("")}` : ""}
    ${k.hinweiseZu(p.id)}
    ${fragen.length ? `<h3>Offene Fragen</h3>${fragen.map(k.fragezeile).join("")}` : ""}
    ${erwaehnt.length ? `<h3>Kommt vor in</h3>${erwaehnt.map((a) => `<div><button class="sb-link" data-artikel="${a.id}">${esc(a.titel || "Ohne Titel")}</button></div>`).join("")}` : ""}
    ${fussnoten.length ? `<h3>Einzelnachweise</h3><ol class="sb-fussnoten">${fussnoten.map((id) => { const q = baum.quellen.get(id); return `<li>${esc([q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "))}${q.bezug ? ` <span class="sb-leise">(${esc(q.bezug)})</span>` : ""}${/^https?:\/\//i.test(q.url) ? ` <a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">Digitalisat</a>` : ""}</li>`; }).join("")}</ol>` : ""}
    <h3>Mehr mit dieser Person</h3>
    <div class="sb-knoepfe">${p.id === z.mitte ? "" : '<button class="sb-knopf" data-tun="mitte">Zur Ausgangsperson machen</button>'}${p.id === (z.teil ?? z.mitte) ? "" : '<button class="sb-knopf" data-tun="teil">Teilbaum ab hier zeigen</button>'}<button class="sb-knopf" data-tun="online">Online suchen</button><button class="sb-knopf" data-tun="bericht-person">Bericht erstellen</button></div>
    ${baum.personen.size > 2 ? `<label class="sb-feld" style="margin-top:14px">Wie verwandt mit …<input id="verwandtMit" list="alleNamen" autocomplete="off" placeholder="Namen eintippen und auswählen"></label><p id="verwandtAntwort" role="status"></p>` : ""}
    ${p.geaendert ? `<p class="sb-leise sb-stand">Zuletzt geändert am ${new Date(`${p.geaendert.replace(" ", "T")}Z`).toLocaleDateString("de-DE")}${bio ? "" : ". Der Text entsteht automatisch aus den eingetragenen Daten."}</p>` : ""}</div>`;
}
