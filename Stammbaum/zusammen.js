/* Übernimmt einen zweiten Stammbaum in den geöffneten. Alle Nummern werden dabei neu vergeben. */

export function uebernehmen(ziel, quelle) {
  const karten = { person: new Map(), quelle: new Map(), medium: new Map(), artikel: new Map(), ereignis: new Map() };
  const neu = (tabelle, alt) => (alt === null || alt === undefined ? null : karten[tabelle].get(alt) ?? null);
  const einsetzen = (tabelle, zeile, merken) => {
    const spalten = Object.keys(zeile);
    ziel.db.run(`INSERT OR IGNORE INTO ${tabelle} (${spalten.join(", ")}) VALUES (${spalten.map(() => "?").join(", ")})`, Object.values(zeile));
    if (merken !== undefined) karten[tabelle].set(merken, ziel.q("SELECT last_insert_rowid() AS id")[0].id);
  };
  const alle = (tabelle) => quelle.q(`SELECT * FROM ${tabelle}`);
  ziel.transaktion(() => {
    for (const { id, ...p } of alle("person")) einsetzen("person", p, id);
    for (const e of alle("elternschaft")) einsetzen("elternschaft", { ...e, kind_id: neu("person", e.kind_id), elternteil_id: neu("person", e.elternteil_id) });
    for (const { id, ...e } of alle("partnerschaft")) einsetzen("partnerschaft", { ...e, person_a: neu("person", e.person_a), person_b: neu("person", e.person_b) });
    for (const { id, ...q } of alle("quelle")) einsetzen("quelle", { ...q, person_id: neu("person", q.person_id) }, id);
    for (const { id, ...f } of alle("frage")) einsetzen("frage", { ...f, person_id: neu("person", f.person_id) });
    // Dateien einzeln, damit nie alle zugleich im Speicher liegen
    for (const { id } of quelle.q("SELECT id FROM medium")) { const { id: weg, ...m } = quelle.q("SELECT * FROM medium WHERE id = ?", [id])[0]; einsetzen("medium", { ...m, quelle_id: neu("quelle", m.quelle_id) }, id); }
    for (const v of alle("medium_person")) einsetzen("medium_person", { ...v, medium_id: neu("medium", v.medium_id), person_id: neu("person", v.person_id) });
    for (const { id, ...a } of alle("artikel")) einsetzen("artikel", { ...a, person_id: neu("person", a.person_id) }, id);
    const sorten = { Person: "person", Bild: "medium", Quelle: "quelle", Artikel: "artikel" };
    for (const [alt, id] of karten.artikel) {
      const text = quelle.artikel.get(alt).text.replace(/\[\[(Person|Bild|Quelle|Artikel) (\d+)/g, (ganz, sorte, nr) => { const n = neu(sorten[sorte], Number(nr)); return n ? `[[${sorte} ${n}` : ganz; });
      ziel.db.run("UPDATE artikel SET text = ? WHERE id = ?", [text, id]);
    }
    for (const { id, ...m } of alle("metadatum")) { const n = neu(m.objekt, m.objekt_id); if (n) einsetzen("metadatum", { ...m, objekt_id: n }); }
    for (const { id, ...e } of alle("ereignis")) einsetzen("ereignis", { ...e, quelle_id: neu("quelle", e.quelle_id) }, id);
    for (const b of alle("ereignis_person")) einsetzen("ereignis_person", { ...b, ereignis_id: neu("ereignis", b.ereignis_id), person_id: neu("person", b.person_id) });
    for (const { id, ...a } of alle("aussage")) einsetzen("aussage", { ...a, person_id: neu("person", a.person_id), quelle_id: neu("quelle", a.quelle_id) });
    for (const { id, ...o } of alle("ort")) einsetzen("ort", o);
    for (const { id, ...e } of alle("protokoll")) einsetzen("protokoll", { ...e, person_id: neu("person", e.person_id) });
  });
  ziel.laden();
  return karten.person.size;
}
