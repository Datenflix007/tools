/* Gemeinsame Textbausteine für Oberfläche und Darstellungen. */
export const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const vollname = (p) => [p.vorname, p.nachname].filter(Boolean).join(" ") || "Unbekannter Name";
export const lebenszeit = (p) => {
  const geboren = p.geburt_datum ? `* ${p.geburt_datum}` : p.taufe_datum ? `~ ${p.taufe_datum}` : "";
  const tot = p.tod_datum ? `† ${p.tod_datum}` : p.begraebnis_datum ? `▭ ${p.begraebnis_datum}` : p.verstorben ? "†" : "";
  return [geboren, tot].filter(Boolean).join("  ");
};
export const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
export const kuerzen = (text, laenge) => (text.length > laenge ? `${text.slice(0, Math.max(1, laenge - 1)).trimEnd()}…` : text);
/** ⚭ verheiratet, ⚮ geschieden oder getrennt, ⚯ ohne Trauschein. */
export const paarzeichen = (e) => (["geschieden", "getrennt", "annulliert"].includes(e.ende_art) ? "⚮" : e.art === "Ehe" ? "⚭" : "⚯");
