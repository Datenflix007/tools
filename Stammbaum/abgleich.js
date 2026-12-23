/* Ansicht zum Vergleich mit einer zweiten Datei. Geändert wird nur, was angehakt ist. */
import { FELDNAMEN, uebernehmenAuswahl, vergleichen } from "./vergleich.js";
import { esc, langname, lebenszeit, mehrzahl, vollname } from "./text.js";

export function abgleich(k) {
  const { z, $, melden } = k;
  let fremd = null, name = "", v = null, stand = null, mehr = {};
  const knopf = (id) => `<button class="sb-link" data-person="${id}">${esc(langname(k.person(id)))}</button>`;
  const schliessen = () => { fremd?.schliessen(); [fremd, v] = [null, null]; };

  function zeigen() {
    const f = $("#ansicht");
    if (!fremd) { f.innerHTML = `<div class="sb-liste"><h2>Stammbäume vergleichen</h2><p>Hat jemand aus der Verwandtschaft auch geforscht, oder hast du auf zwei Geräten gearbeitet? Wähle die andere Datei, dann zeige ich dir, was dort neu oder anders ist.</p><div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-abgleich="waehlen">Datei zum Vergleichen wählen</button></div></div>`; return; }
    if (stand !== z.baum.personen) { v = vergleichen(z.baum, fremd); stand = z.baum.personen; }
    const oben = $(".sb-liste", f)?.scrollTop || 0;
    const fp = (id) => fremd.personen.get(id);
    const teil = (art, liste, zeile) => { const n = mehr[art] || 60; return `${liste.slice(0, n).map(zeile).join("")}${liste.length > n ? `<li><button type="button" class="sb-link" data-abgleich="mehr" data-wert="${art}">Weitere zeigen (${liste.length - n})</button></li>` : ""}`; };
    const alle = (art) => `<button type="button" class="sb-link" data-abgleich="alle" data-wert="${art}">Alle an oder aus</button>`;
    f.innerHTML = `<div class="sb-liste"><h2>Vergleich mit „${esc(name)}“</h2>
      <p>${mehrzahl(v.paare.size, "Person steht", "Personen stehen")} in beiden Dateien${v.verwandt ? ". Es sind zwei Fassungen desselben Stammbaums" : ", erkannt an Namen, Lebensdaten und Verwandten"}. Nur bei dir ${v.nurEigen.length === 1 ? "steht 1 Person" : `stehen ${v.nurEigen.length || "keine"}`}, ${v.personen.length || "keine"} nur in der anderen Datei.</p>
      <p class="sb-leise">Verglichen werden Namen, Lebensdaten, Orte, Berufe und Verwandtschaft. Neue Personen bringen ihre Quellen, Bilder und Ereignisse mit. Artikel sowie neue Bilder und Ereignisse von Personen, die es hier schon gibt, werden nicht verglichen.</p>
      ${v.neu.length + v.anders.length + v.personen.length + v.verbindungen.length ? `<form data-form="abgleich">
        ${v.neu.length ? `<h3>Neue und genauere Angaben <span class="sb-leise">${v.neu.length}</span></h3>${alle("neu")}<ul class="sb-abgleich">${teil("neu", v.neu, (n, i) => `<li><input type="checkbox" name="neu" value="${i}" checked aria-label="Übernehmen"><span>${knopf(n.person)} <span class="sb-leise">${FELDNAMEN[n.feld]}:</span> <b>${esc(n.wert)}</b>${n.bisher ? ` <span class="sb-leise">statt ${esc(n.bisher)}</span>` : ""}</span></li>`)}</ul>` : ""}
        ${v.anders.length ? `<h3>Abweichende Angaben <span class="sb-leise">${v.anders.length}</span></h3><ul class="sb-abgleich">${teil("anders", v.anders, (n, i) => `<li><select name="anders${i}" aria-label="Was tun?"><option value="">Meine behalten</option><option value="beide">Beide festhalten</option><option value="ersetzen">Andere übernehmen</option></select><span>${knopf(n.person)} <span class="sb-leise">${FELDNAMEN[n.feld]}:</span> ${esc(n.bisher)} <span class="sb-leise">dort</span> <b>${esc(n.wert)}</b></span></li>`)}</ul>` : ""}
        ${v.verbindungen.length ? `<h3>Neue Verbindungen <span class="sb-leise">${v.verbindungen.length}</span></h3><ul class="sb-abgleich">${teil("verbindungen", v.verbindungen, (n, i) => `<li><input type="checkbox" name="verbindungen" value="${i}" checked aria-label="Übernehmen"><span>${n.art === "eltern" ? `${knopf(n.elternteil)} ist Elternteil von ${knopf(n.kind)}` : `${knopf(n.a)} und ${knopf(n.b)}: ${esc(n.ehe.art)}`}</span></li>`)}</ul>` : ""}
        ${v.personen.length ? `<h3>Nur in der anderen Datei <span class="sb-leise">${v.personen.length}</span></h3><p class="sb-leise">Direkt mit deinen Leuten verwandte Personen stehen oben und sind vorausgewählt.</p>${alle("personen")}<ul class="sb-abgleich">${teil("personen", v.personen, (n) => `<li><input type="checkbox" name="personen" value="${n.id}"${n.n < Infinity ? " checked" : ""} aria-label="Übernehmen"><span><b>${esc(langname(fp(n.id)))}</b> <span class="sb-leise">${esc(lebenszeit(fp(n.id)))}${n.von ? `, ${n.wie} von ${esc(vollname(fp(n.von)))}` : ", ohne Verbindung"}</span></span></li>`)}</ul>` : ""}
        <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt">Auswahl übernehmen</button><button type="button" class="sb-knopf" data-abgleich="ende">Vergleich beenden</button></div></form>` : '<p><b>Dein Stammbaum enthält schon alles.</b></p><div class="sb-knoepfe"><button class="sb-knopf" data-abgleich="ende">Vergleich beenden</button></div>'}</div>`;
    $(".sb-liste", f).scrollTop = oben;
  }

  function absenden(form) {
    const d = new FormData(form);
    // Was noch nicht aufgeklappt ist, behält seine Voreinstellung.
    const rest = (art, liste, wert, an) => liste.map((x, i) => [x, i]).slice(mehr[art] || 60).filter(([x]) => an(x)).map(([x, i]) => wert(x, i));
    const auswahl = {
      neu: [...d.getAll("neu").map(Number), ...rest("neu", v.neu, (x, i) => i, () => true)],
      verbindungen: [...d.getAll("verbindungen").map(Number), ...rest("verbindungen", v.verbindungen, (x, i) => i, () => true)],
      personen: [...d.getAll("personen").map(Number), ...rest("personen", v.personen, (x) => x.id, (x) => x.n < Infinity)],
      anders: v.anders.map((_, i) => [i, d.get(`anders${i}`)]).filter(([, w]) => w)
    };
    if (!auswahl.neu.length && !auswahl.personen.length && !auswahl.anders.length && !auswahl.verbindungen.length) { melden("Es ist nichts ausgewählt."); return; }
    try {
      let n;
      k.mitRueckweg("Aus der anderen Datei übernommen.", () => { n = uebernehmenAuswahl(z.baum, fremd, v, auswahl, name); });
      melden(`Übernommen: ${mehrzahl(n.angaben, "Angabe", "Angaben")}, ${mehrzahl(n.personen, "Person", "Personen")}, ${mehrzahl(n.verbindungen, "Verbindung", "Verbindungen")}. Strg+Z nimmt alles zurück.`);
    } catch (fehler) { melden(`Nicht übernommen: ${fehler.message}`); }
  }

  return {
    zeigen, absenden, schliessen,
    klick(d) {
      if (!d.abgleich) return false;
      if (d.abgleich === "waehlen") k.zweiteDatei((baum, datei) => { schliessen(); [fremd, name, stand, mehr] = [baum, datei, null, {}]; k.reiterWaehlen("vergleich"); });
      else if (d.abgleich === "ende") { schliessen(); k.reiterWaehlen("werkzeuge"); }
      else if (d.abgleich === "mehr") { mehr[d.wert] = (mehr[d.wert] || 60) + 200; zeigen(); }
      else if (d.abgleich === "alle") { const l = [...document.querySelectorAll(`[data-form=abgleich] [name=${d.wert}]`)]; const an = !l.every((x) => x.checked); l.forEach((x) => { x.checked = an; }); }
      return true;
    }
  };
}
