/* Frühere Fassungen: Kopien beim Speichern, nur in diesem Browser und nur, wenn man es einschaltet. */
import { esc, mehrzahl } from "./text.js";

const HOECHSTENS = 10;
const PLATZ = 300 * 1048576;

export function fassungen(k) {
  const { z, merker, melden, fragen } = k;
  const an = () => { try { return localStorage.getItem("stammbaum-fassungen") === "an"; } catch { return false; } };
  const schalten = (wert) => { try { localStorage.setItem("stammbaum-fassungen", wert ? "an" : "aus"); } catch { /* privates Fenster */ } };
  const gefragt = () => { try { return localStorage.getItem("stammbaum-fassungen") !== null; } catch { return true; } };
  const liste = async () => (await merker.lesen("fassungen")) || [];

  async function ablegen(bytes) {
    const eintrag = { id: `${Date.now()}`, name: z.name, zeit: Date.now(), groesse: bytes.length, personen: z.baum.personen.size, schritt: z.baum.schritte.at(-1)?.text || "" };
    if (await merker.setzen(`fassung:${eintrag.id}`, bytes) === undefined) return false;
    const alle = [eintrag, ...(await liste())];
    let summe = 0;
    const zahl = new Map();
    const bleibt = alle.filter((e, i) => { zahl.set(e.name, (zahl.get(e.name) || 0) + 1); summe += e.groesse; return i === 0 || (zahl.get(e.name) <= HOECHSTENS && summe <= PLATZ); });
    for (const e of alle) if (!bleibt.includes(e)) await merker.weg(`fassung:${e.id}`);
    await merker.setzen("fassungen", bleibt);
    return true;
  }

  return {
    /** Nach jedem Speichern. Beim ersten Mal wird nur angeboten, nichts angelegt. */
    async nachSpeichern(bytes, heruntergeladen) {
      if (an()) { if (!(await ablegen(bytes))) melden("Gespeichert. Für eine frühere Fassung war in diesem Browser kein Platz."); return; }
      if (gefragt()) return;
      schalten(false);
      melden(`${heruntergeladen ? "Heruntergeladen, öffne beim nächsten Mal diese Datei." : "Gespeichert."} Soll dieser Browser künftig auch frühere Fassungen aufheben?`, { text: "Einschalten", tun: async () => { schalten(true); await ablegen(bytes); melden("Ab jetzt findest du frühere Fassungen im Menü."); } });
    },
    async zeigen() {
      const alle = await liste();
      const w = await fragen({
        titel: "Frühere Fassungen", knopf: alle.length ? "Ausgewählte öffnen" : "Fertig",
        inhalt: `<p>Bei jedem Speichern hebt dieser Browser eine Kopie auf, höchstens ${HOECHSTENS} je Datei. Nutze das nicht an fremden Computern: Die Kopien enthalten alle Daten.</p>
          <label class="sb-haken"><input type="checkbox" name="an"${an() ? " checked" : ""}>Frühere Fassungen auf diesem Gerät aufheben</label>
          ${alle.length ? `<fieldset class="sb-fassungen"><legend>Fassungen</legend>${alle.map((e, i) => `<label><input type="radio" name="id" value="${e.id}"${i === 0 ? " checked" : ""}><span><b>${new Date(e.zeit).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}</b> ${esc(e.name)}<br><span class="sb-leise">${mehrzahl(e.personen, "Person", "Personen")}, ${k.groesse(e.groesse)}${e.schritt ? `, zuletzt: ${esc(e.schritt)}` : ""}</span></span></label>`).join("")}</fieldset><label class="sb-haken"><input type="checkbox" name="leeren">Stattdessen alle Fassungen löschen</label>` : '<p class="sb-leise">Noch keine vorhanden.</p>'}`,
        senden: (x) => x
      });
      if (!w) return;
      schalten(Boolean(w.an));
      if (w.leeren) { for (const e of alle) await merker.weg(`fassung:${e.id}`); await merker.weg("fassungen"); melden("Alle früheren Fassungen sind gelöscht."); return; }
      if (!w.id) return;
      const e = alle.find((x) => x.id === w.id);
      const bytes = await merker.lesen(`fassung:${w.id}`);
      if (!bytes) { melden("Diese Fassung ist nicht mehr vorhanden."); return; }
      const zeit = new Date(e.zeit).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" }).replace(/[ :]/g, "-");
      k.fassungOeffnen(bytes, `${e.name.replace(/\.[^.]+$/, "").replace(/ Fassung [\d-]+$/, "")} Fassung ${zeit}.sqlite`);
    }
  };
}
