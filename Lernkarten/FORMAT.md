# Lernkarten – ZIP-Format (`lernkarten/1`)

Ein Kartenset ist eine **ZIP-Datei** mit einer `set.json` und optional Bildern.
Eine reine `.json`-Datei (ohne Bilder) kann ebenfalls importiert werden.

```text
mein-set.zip
├── set.json
└── images/
    ├── modell.png
    └── folie-12.jpg
```

- Die App sucht zuerst nach `set.json` (auch `cards.json` oder `lernkarten.json`), sonst nach der ersten `.json`-Datei. Liegt sie in einem Unterordner, gelten Bildpfade relativ zu diesem Ordner.
- Bildformate: PNG, JPG, GIF, WebP, SVG, AVIF.
- Alles bleibt lokal im Browser (IndexedDB). Nichts wird hochgeladen.
- Wird ein Set mit derselben `id` erneut importiert, wird es **aktualisiert**. Der Lernstand bleibt erhalten, solange die Karten-`id`s gleich bleiben.

## Kopf der `set.json`

| Feld          | Pflicht | Bedeutung |
|---------------|---------|-----------|
| `format`      | nein    | `"lernkarten/1"` |
| `id`          | empfohlen | stabile Kennung des Sets (sonst aus dem Titel gebildet) |
| `title`       | ja      | Titel |
| `description` | nein    | Kurzbeschreibung |
| `author`, `version`, `license` | nein | Angaben zum Set |
| `sources`     | nein    | Quellenverzeichnis, siehe unten |
| `chapters`    | nein    | Liste `{ "id", "title" }` – Themen zum Filtern |
| `cards`       | ja      | Liste der Karten |

### Quellen (`sources`)

Ein Objekt, dessen Schlüssel in den Karten referenziert werden:

```json
"sources": {
  "VL2":     { "course": "DDI A", "title": "VL2 Kompetenzorientierung", "author": "Rücker", "year": "SoSe 2026", "kind": "Folien" },
  "LPInf":   { "title": "Thüringer Lehrplan Informatik Gym 9–12", "short": "LP Informatik 9–12", "kind": "Lehrplan", "url": "https://…" },
  "Weinert": { "title": "Weinert (2001): Concept of Competence", "kind": "Literatur" }
}
```

`short` ersetzt `title` in der Kartenansicht, `course` wird vorangestellt, `url` erzeugt einen Link.

## Felder für alle Karten

| Feld           | Bedeutung |
|----------------|-----------|
| `id`           | stabile Kennung (wichtig für den Lernstand) |
| `type`         | `flip`, `mc`, `truefalse`, `cloze`, `match`, `order` |
| `chapter`      | `id` eines Kapitels |
| `tags`         | Liste von Schlagwörtern (durchsuchbar) |
| `question`     | Fragetext |
| `answer`       | Antwort (bei `flip` Pflicht, sonst optional) |
| `explanation`  | Erklärung, wird nach dem Prüfen gezeigt |
| `note`         | hervorgehobener Hinweis, z. B. Prüfungstipp |
| `image`        | Pfad im ZIP (z. B. `images/modell.png`) oder `https://…` |
| `imageAlt`     | Alternativtext (Barrierefreiheit) |
| `imageCaption` | Bildunterschrift |
| `source`       | Liste von Belegen: `{ "ref": "VL2", "page": 11 }` oder Freitext `{ "text": "…" }` bzw. `"…"` |

Ein Beleg kann außerdem `slide`, `section` und `note` haben, z. B.
`{ "ref": "LPInf", "page": "14–15", "section": "2.2" }` ergibt *LP Informatik 9–12, S. 14–15, 2.2*.

Texte dürfen einfaches Markdown enthalten: `**fett**`, `*kursiv*`, `` `code` ``,
Zeilen mit `- ` als Liste, Leerzeile = neuer Absatz, `->` wird zu →.

## Frageformate

### `flip` – Aufdecken (Selbsteinschätzung)

```json
{ "id": "k1", "type": "flip",
  "question": "Wie definiert Weinert Kompetenz?",
  "answer": "…",
  "keywords": ["Fähigkeiten", "Bereitschaften", "variable Situationen|variablen Situationen"] }
```

Optional kann man vorher eine eigene Antwort tippen. `keywords` werden nach dem Aufdecken angezeigt und grün markiert, wenn sie in der eigenen Antwort vorkommen (Alternativen mit `|`). Danach bewertet man selbst: Nochmal / Schwer / Gut / Leicht.

### `mc` – Multiple Choice

```json
{ "type": "mc", "question": "…",
  "options": [ { "text": "A", "correct": true }, { "text": "B" }, { "text": "C" } ] }
```

Mehrere richtige Optionen ergeben automatisch eine Mehrfachauswahl. `"shuffle": false` behält die Reihenfolge bei. Kurzform: `"options": ["A","B","C"], "correct": 0` (oder `[0, 2]`).

### `truefalse` – Wahr oder falsch

```json
{ "type": "truefalse", "question": "Aussage …", "correct": false, "explanation": "…" }
```

### `cloze` – Lückentext

```json
{ "type": "cloze", "question": "Ergänze.",
  "text": "Kompetenz umfasst {{Wissen}}, {{Fähigkeiten}} und {{Einstellungen|Haltungen}}.",
  "wordBank": true }
```

Jede Lücke steht in `{{…}}`, Alternativen werden mit `|` getrennt (die erste gilt als Musterlösung). Groß-/Kleinschreibung und Satzzeichen werden ignoriert. `wordBank: true` zeigt einen Wortspeicher.

### `match` – Zuordnung

```json
{ "type": "match", "question": "Ordne zu.",
  "pairs": [ { "left": "AFB I", "right": "Reproduktion" }, { "left": "AFB II", "right": "Reorganisation und Transfer" } ],
  "distractors": ["Bewertung"] }
```

Rechte Seiten dürfen sich wiederholen (z. B. Zuordnung zu Kategorien). `distractors` sind zusätzliche falsche Auswahlmöglichkeiten.

### `order` – Reihenfolge

```json
{ "type": "order", "question": "Bringe in die richtige Reihenfolge.",
  "items": ["Kompetenzen", "Ziele", "Evidenz", "Progression"] }
```

`items` werden in der **richtigen** Reihenfolge angegeben und beim Lernen gemischt.

## Lernlogik

Leitner-System mit sechs Kästen (Wiederholung nach 0, 1, 3, 7, 14, 30 Tagen).
Automatisch geprüfte Formate: richtig = ein Kasten weiter, falsch = zurück in Kasten 1
und in derselben Runde noch einmal. Der Lernstand liegt im `localStorage` des Browsers.

## Teilen per Link

Ein gehostetes Set lässt sich direkt öffnen:
`https://datenflix007.github.io/tools/Lernkarten/?set=https://example.org/mein-set.zip`
(der Server muss CORS erlauben; Dateien im selben Repo funktionieren immer, z. B. `?set=sets/demo.zip`).
