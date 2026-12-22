/* Kalenderrechnung für Kirchenbücher: Julianisch, Gregorianisch, Französische Republik, Festtage, Alter. */

export const WOCHENTAGE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
export const REVOLUTIONSMONATE = ["Vendémiaire", "Brumaire", "Frimaire", "Nivôse", "Pluviôse", "Ventôse", "Germinal", "Floréal", "Prairial", "Messidor", "Thermidor", "Fructidor", "Ergänzungstage"];
const zwei = (n) => String(n).padStart(2, "0");
export const alsText = ([t, m, j]) => `${zwei(t)}.${zwei(m)}.${j}`;

/** Fortlaufende Tageszahl (Julianisches Datum) eines Kalendertags. */
export function tageszahl([t, m, j], julianisch = false) {
  const a = Math.floor((14 - m) / 12), y = j + 4800 - a, n = m + 12 * a - 3;
  const basis = t + Math.floor((153 * n + 2) / 5) + 365 * y + Math.floor(y / 4);
  return julianisch ? basis - 32083 : basis - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}
export function ausTageszahl(zahl, julianisch = false) {
  let c = zahl + 32082, b = 0;
  if (!julianisch) { const a = zahl + 32044; b = Math.floor((4 * a + 3) / 146097); c = a - Math.floor((146097 * b) / 4); }
  const d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor((1461 * d) / 4), m = Math.floor((5 * e + 2) / 153);
  return [e - Math.floor((153 * m + 2) / 5) + 1, m + 3 - 12 * Math.floor(m / 10), 100 * b + d - 4800 + Math.floor(m / 10)];
}
export const wochentag = (zahl) => WOCHENTAGE[((zahl % 7) + 7) % 7];

/** Liest „12.3.1784“ und prüft, ob es den Tag gibt. */
export function tagLesen(text, julianisch = false) {
  const m = String(text).trim().match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{3,4})$/);
  if (!m) return null;
  const tag = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (tag[1] < 1 || tag[1] > 12) return null;
  const zurueck = ausTageszahl(tageszahl(tag, julianisch), julianisch);
  return zurueck.every((x, i) => x === tag[i]) ? tag : null;
}

/* Republikanischer Kalender: Jahre I bis XIV, Schaltjahre III, VII und XI. */
const REVOLUTION = 2375840;
const roemisch = (n) => ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV"][n] || String(n);
const jahresbeginn = (j) => REVOLUTION + 365 * (j - 1) + Math.floor(j / 4);
export function revolutionZuTag(t, m, j) {
  if (j < 1 || j > 14 || m < 1 || m > 13 || t < 1 || t > (m === 13 ? (j % 4 === 3 ? 6 : 5) : 30)) return null;
  return jahresbeginn(j) + 30 * (m - 1) + t - 1;
}
export function tagZuRevolution(zahl) {
  if (zahl < REVOLUTION || zahl > tageszahl([31, 12, 1805])) return "";
  let j = 1;
  while (j < 14 && zahl >= jahresbeginn(j + 1)) j++;
  const n = zahl - jahresbeginn(j), m = Math.floor(n / 30);
  return `${(n % 30) + 1}. ${m === 12 ? "Ergänzungstag" : REVOLUTIONSMONATE[m]} ${roemisch(j)}`;
}

export function ostern(jahr, julianisch = false) {
  if (julianisch) {
    const d = (19 * (jahr % 19) + 15) % 30, e = (2 * (jahr % 4) + 4 * (jahr % 7) - d + 34) % 7, n = d + e + 114;
    return tageszahl([(n % 31) + 1, Math.floor(n / 31), jahr], true);
  }
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return tageszahl([(n % 31) + 1, Math.floor(n / 31), jahr]);
}

const BEWEGLICH = [["Septuagesimä", -63], ["Sexagesimä", -56], ["Estomihi (Quinquagesimä)", -49], ["Aschermittwoch", -46], ["Invokavit", -42], ["Reminiszere", -35], ["Okuli", -28], ["Lätare", -21], ["Judika", -14], ["Palmarum", -7], ["Gründonnerstag", -3], ["Karfreitag", -2], ["Ostersonntag", 0], ["Ostermontag", 1], ["Quasimodogeniti", 7], ["Misericordias Domini", 14], ["Jubilate", 21], ["Kantate", 28], ["Rogate", 35], ["Christi Himmelfahrt", 39], ["Exaudi", 42], ["Pfingstsonntag", 49], ["Pfingstmontag", 50], ["Trinitatis", 56], ["Fronleichnam", 60]];
const FEST = [["Neujahr, Beschneidung Christi", 1, 1], ["Epiphanias, Dreikönige", 6, 1], ["Mariä Lichtmess", 2, 2], ["Mariä Verkündigung", 25, 3], ["Georgi", 23, 4], ["Walpurgis", 1, 5], ["Johannis", 24, 6], ["Peter und Paul", 29, 6], ["Mariä Heimsuchung", 2, 7], ["Jakobi", 25, 7], ["Laurentii", 10, 8], ["Mariä Himmelfahrt", 15, 8], ["Bartholomäi", 24, 8], ["Michaelis", 29, 9], ["Reformationstag", 31, 10], ["Allerheiligen", 1, 11], ["Allerseelen", 2, 11], ["Martini", 11, 11], ["Andreas", 30, 11], ["Nikolai", 6, 12], ["Thomas", 21, 12], ["Weihnachten", 25, 12], ["Stephanus", 26, 12], ["Johannes Evangelist", 27, 12], ["Unschuldige Kindlein", 28, 12]];

/** Alle Fest- und Sonntage eines Jahres in zeitlicher Folge: [Name, Tageszahl]. */
export function festtage(jahr, julianisch = false) {
  const o = ostern(jahr, julianisch);
  const am = (t, m) => tageszahl([t, m, jahr], julianisch);
  const liste = [...BEWEGLICH.map(([n, d]) => [n, o + d]), ...FEST.map(([n, t, m]) => [n, am(t, m)])];
  const weihnacht = am(25, 12);
  const vierter = weihnacht - 1 - (((weihnacht - 1) % 7) + 1) % 7; // letzter Sonntag vor Weihnachten
  for (let i = 1; i <= 4; i++) liste.push([`${i}. Advent`, vierter - 7 * (4 - i)]);
  for (let i = 1, s = o + 63; s < vierter - 21; i++, s += 7) liste.push([`${i}. Sonntag nach Trinitatis`, s]);
  const epiphanias = am(6, 1);
  for (let i = 1, s = epiphanias + 1 + (6 - ((epiphanias + 1) % 7)); s < o - 63; i++, s += 7) liste.push([`${i}. Sonntag nach Epiphanias`, s]);
  return liste.sort((a, b) => a[1] - b[1]);
}

/** Alter zwischen zwei Tagen desselben Kalenders als Jahre, Monate, Tage. */
export function alterZwischen(von, bis) {
  if (tageszahl(bis) < tageszahl(von)) return null;
  let [t, m, j] = [bis[0] - von[0], bis[1] - von[1], bis[2] - von[2]];
  if (t < 0) { m--; const vormonat = bis[1] === 1 ? [12, bis[2] - 1] : [bis[1] - 1, bis[2]]; t += tageImMonat(...vormonat); }
  if (m < 0) { j--; m += 12; }
  return { j, m, t: Math.max(0, t), tage: tageszahl(bis) - tageszahl(von) };
}
const tageImMonat = (m, j) => tageszahl(m === 12 ? [1, 1, j + 1] : [1, m + 1, j]) - tageszahl([1, m, j]);

/** „alt 67 Jahre 3 Monate 4 Tage“: rechnet vom Todestag zurück auf den Geburtstag. */
export function geburtAusAlter(tod, jahre, monate, tage) {
  let [m, j] = [tod[1] - monate, tod[2] - jahre];
  while (m < 1) { m += 12; j--; }
  return ausTageszahl(tageszahl([Math.min(tod[0], tageImMonat(m, j)), m, j]) - tage);
}

export const UMSTELLUNG = [
  ["Katholische Gebiete im Reich", "meist 1583 bis 1585", "je nach Landesherr, zehn Tage übersprungen"],
  ["Frankreich", "09.12.1582", "danach 20.12.1582"],
  ["Herzogtum Preußen", "22.08.1610", "danach 02.09.1610"],
  ["Evangelische Gebiete im Reich, auch Kursachsen", "18.02.1700", "danach 01.03.1700"],
  ["Großbritannien und Kolonien", "02.09.1752", "danach 14.09.1752"],
  ["Schweden", "17.02.1753", "danach 01.03.1753"],
  ["Russland", "31.01.1918", "danach 14.02.1918"]
];

/** Kalenderdatei mit jährlich wiederkehrenden Terminen: [{ tag, monat, text, uid }]. */
export function alsKalender(termine, jahr = new Date().getFullYear()) {
  const text = (t) => t.replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  // Zeilen dürfen höchstens 75 Byte lang sein; 36 Zeichen passen auch mit Umlauten sicher.
  const falten = (z) => z.match(/.{1,36}/gsu).join("\r\n ");
  const stempel = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  return `${["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Datenflix007//Ahnenforschung//DE", ...termine.flatMap((t) => {
    const schalt = t.tag === 29 && t.monat === 2;
    return ["BEGIN:VEVENT", `UID:${t.uid}@stammbaum`, `DTSTAMP:${stempel}`, `DTSTART;VALUE=DATE:${jahr}${zwei(t.monat)}${zwei(schalt ? 28 : t.tag)}`, `RRULE:FREQ=YEARLY${schalt ? ";BYMONTH=2;BYMONTHDAY=-1" : ""}`, `SUMMARY:${text(t.text)}`, "TRANSP:TRANSPARENT", "END:VEVENT"];
  }), "END:VCALENDAR"].map(falten).join("\r\n")}\r\n`;
}
