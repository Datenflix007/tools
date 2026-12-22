/* Frei erfundene Familie zum Ausprobieren. Namen, Daten und Quellen sind nicht echt. */
import { entwurf, zeitgeschichte } from "./artikel.js";

export function beispielFuellen(baum) {
  return baum.transaktion(() => {
    const p = (vorname, nachname, geschlecht, geburt_datum, geburt_ort, tod_datum = "", tod_ort = "", mehr = {}) =>
      baum.einfuegen("person", { vorname, nachname, geschlecht, geburt_datum, geburt_ort, tod_datum, tod_ort, verstorben: tod_datum ? 1 : 0, ...mehr });
    const kind = (k, ...eltern) => eltern.forEach((e) => baum.db.run("INSERT INTO elternschaft VALUES (?, ?, 'leiblich')", [k, e]));
    const ehe = (person_a, person_b, datum, ort) => baum.einfuegen("partnerschaft", { person_a, person_b, art: "Ehe", datum, ort });

    const clara = p("Clara", "Mustermann", "w", "14.03.1931", "Naumburg", "02.11.2009", "Jena", { beruf: "Lehrerin" });
    const bruder = p("Hans", "Mustermann", "m", "1934", "Naumburg", "1999", "Naumburg");
    const vater = p("Otto", "Mustermann", "m", "09.08.1899", "Naumburg", "1971", "Naumburg", { beruf: "Buchbinder" });
    const mutter = p("Else", "Beispiel", "w", "1904", "Bad Kösen", "17.01.1988", "Naumburg", { ehename: "Mustermann" });
    const gv = p("Friedrich", "Mustermann", "m", "um 1868", "Schulpforte", "1931", "Naumburg", { beruf: "Weinbergsarbeiter" });
    const gm = p("Anna", "Probst", "w", "22.05.1872", "Freyburg (Unstrut)", "nach 1935", "", { ehename: "Mustermann" });
    const mv = p("Karl", "Beispiel", "m", "1870", "Bad Kösen", "1942", "Bad Kösen", { beruf: "Salinenarbeiter" });
    const uv = p("Gottlieb", "Mustermann", "m", "vor 1840", "", "1901", "Schulpforte", { beruf: "Tagelöhner" });
    const uvp = p("Wilhelm", "Probst", "m", "1841", "Freyburg (Unstrut)", "1910", "Freyburg (Unstrut)", { beruf: "Winzer" });
    const ump = p("Henriette", "Vorlage", "w", "1845", "Laucha", "1919", "Freyburg (Unstrut)", { ehename: "Probst" });
    const tochter = p("Marie", "Neumann", "w", "1958", "Jena", "2015", "Jena");
    const mann = p("Rolf", "Neumann", "m", "1929", "Apolda", "1990", "Jena");

    kind(clara, vater, mutter); kind(bruder, vater, mutter); kind(vater, gv, gm); kind(mutter, mv);
    kind(gv, uv); kind(gm, uvp, ump); kind(tochter, mann, clara);
    ehe(vater, mutter, "06.10.1928", "Naumburg"); ehe(gv, gm, "1895", "Freyburg (Unstrut)"); ehe(uvp, ump, "", ""); ehe(mann, clara, "1956", "Jena");

    // Zweite Ehe nach Scheidung, mit Halbbruder
    const zweiterMann = p("Georg", "Vogel", "m", "1926", "Weimar", "2001", "Jena", { beruf: "Optiker" });
    const sohn = p("Thomas", "Vogel", "m", "1964", "Jena", "2019", "Weimar");
    kind(sohn, zweiterMann, clara);
    ehe(clara, zweiterMann, "11.05.1963", "Jena");
    baum.db.run("UPDATE partnerschaft SET ende_art = 'geschieden', ende_datum = '1961' WHERE person_a = ? AND person_b = ?", [mann, clara]);

    baum.einfuegen("quelle", { person_id: vater, bezug: "Geburt", titel: "Geburtsregister Naumburg (erfunden)", fundstelle: "Nr. 214/1899", wortlaut: "Vor dem unterzeichneten Standesbeamten erschien heute …" });
    baum.einfuegen("quelle", { person_id: gm, bezug: "Taufe", titel: "Taufbuch Freyburg (erfunden)", fundstelle: "S. 88, Nr. 31" });
    baum.einfuegen("frage", { person_id: gv, text: "Geburtsjahr nur aus der Altersangabe beim Tod errechnet. Taufeintrag suchen." });
    baum.einfuegen("frage", { person_id: mutter, text: "Wer war die Mutter? Heiratsurkunde von 1928 anfordern." });
    baum.einfuegen("metadatum", { objekt: "person", objekt_id: vater, feld: "Konfession", wert: "evangelisch" });
    baum.einfuegen("metadatum", { objekt: "person", objekt_id: vater, feld: "Wohnort", wert: "Naumburg, Musterstraße 7 (1928)" });
    baum.laden();
    baum.einfuegen("artikel", { person_id: vater, art: "Biographie", titel: "Otto Mustermann, Buchbinder", stand: "Fertig", schlagworte: "Handwerk, Naumburg", text: `${entwurf(baum, vater)}\n\n## Die Werkstatt\n\nDieser Absatz ist frei erfunden und zeigt, wie eigener Text neben den Daten stehen kann. Seine Tochter [[Person ${clara}|Clara]] soll sich später an den Geruch von Leim erinnert haben.\n\n> „Ein gutes Buch hält länger als sein Besitzer.“\n\n${zeitgeschichte(baum, vater)}` });
    baum.einfuegen("artikel", { art: "Ort", titel: "Weinberge an der Unstrut", schlagworte: "Weinbau, Freyburg", text: `Zwei Linien dieser erfundenen Familie hatten mit dem Weinbau zu tun: [[Person ${uvp}|Wilhelm Probst]] als Winzer und [[Person ${gv}|Friedrich Mustermann]] als Arbeiter im Weinberg.\n\n## Offene Punkte\n\n- Wo lagen die Flächen?\n- Gibt es Kaufverträge im Stadtarchiv?` });
    baum.setInfo("stammdaten", JSON.stringify({ titel: "Familie Mustermann (erfundenes Beispiel)", bearbeitung: "Erika Beispiel" }));
    baum.setInfo("mittelpunkt", clara);
    return clara;
  });
}
