# Automatenlabor

Ein statisches Lernwerkzeug für formale Sprachen. Es läuft vollständig im Browser und erhält den bestehenden JSON-Workflow für DFA, NFA, PDA und Turingmaschinen. Zusätzlich kann es aus klar begrenzten formalen Eingaben nachvollziehbar Automaten konstruieren.

Die Konstruktion und Prüfung benutzen ausschließlich Parser und deterministische Algorithmen. Es gibt keine generative KI, keinen Account und kein Backend.

## Starten und veröffentlichen

Lokal genügt ein statischer Webserver, weil die Anwendung ES-Module verwendet:

~~~powershell
python -m http.server 8000
~~~

Danach ist die Anwendung unter http://localhost:8000/ erreichbar. Für die Logiktests:

~~~powershell
npm test
~~~

Für GitHub Pages alle Dateien dieses Ordners beibehalten, committen und in das gewünschte Pages-Repository pushen. Bei einem Projekt-Repository ist die Adresse beispielsweise:

~~~text
https://<BENUTZER>.github.io/<REPOSITORY>/tools/automatenlabor/
~~~

Unter Settings → Pages muss der passende Branch bzw. Ordner als Quelle aktiviert sein. Ein Server oder ein API-Schlüssel ist nicht erforderlich.

## Eingabemodi

### JSON

Der ursprüngliche Modus bleibt unverändert verfügbar. Die Validierung akzeptiert folgende gemeinsamen Felder:

~~~json
{
  "type": "dfa",
  "states": ["q0", "q1"],
  "alphabet": ["a", "b"],
  "start": "q0",
  "accept": ["q1"],
  "transitions": [
    {"from":"q0", "read":"a", "to":"q1"}
  ]
}
~~~

- DFA: für jedes Paar aus Zustand und Alphabetsymbol genau eine Kante, niemals ε.
- NFA: mehrere Kanten und ε-Kanten sind erlaubt.
- PDA: zusätzlich initialStack, acceptance und Übergänge mit read, pop und push. Die push-Liste steht von oben nach unten.
- TM: zusätzlich blank, reject und Übergänge mit read, write und move (L, R oder S).

JSON kann importiert und exportiert werden. Ungültige Beschreibungen werden vor der Simulation mit einer konkreten Fehlermeldung abgelehnt.

### LaTeX / mathematische Sprachbeschreibung

KaTeX rendert die eingegebene Formel unmittelbar. Die Darstellung wird **getrennt** von ihrer Bedeutung verarbeitet: Das Programm versucht nicht, beliebiges LaTeX oder freie deutsche Sätze zu erraten.

Die aktuell dokumentierte semantische Teilgrammatik umfasst nur diese Formen:

| Form | Beispiel | erzeugter Automat |
| --- | --- | --- |
| Endungsbedingung | L = { w ∈ {a,b}* \| w endet auf ab } | DFA (auf Wunsch als NFA interpretierbar) |
| gerade Anzahl | L = { w ∈ {a,b}* \| #_a(w) ≡ 0 mod 2 } | DFA über Restklassen |
| gleich viele a und b | L = { a^n b^n \| n ≥ 0 } | NPDA aus CFG |
| gleich viele a, b und c | L = { a^n b^n c^n \| n ≥ 0 } | geprüfte TM-Vorlage |

Erlaubte Darstellungsvarianten sind insbesondere LaTeX-Kommandos wie \in, \mid, \text{…}, \geq, \equiv, \pmod, \{…\}, ^{n} und \varepsilon, soweit sie eine der obigen Formen darstellen. Die Semantik verlangt weiterhin ein eindeutiges Alphabet, einzelne Zeichen als Terminalsymbole und bei den Potenzvorlagen die Bedingung n ≥ 0.

Bei einer unvollständigen, mehrdeutigen oder nicht dokumentierten Beschreibung zeigt das Labor „nicht unterstützt“. Es erzeugt dann keinen Automaten. Eine Behauptung wie „genau doppelt so viele a wie b“ wird bewusst nicht aus freiem Text abgeleitet.

### Formale reguläre Ausdrücke

Dies ist **nicht** die JavaScript-RegEx-Syntax. Leerzeichen werden ignoriert; Literale sind einzelne Unicode-Zeichen, ausgenommen Steuerzeichen. Die Grammatik lautet:

~~~text
Ausdruck       := Alternative
Alternative    := Konkatenation ("|" Konkatenation)*
Konkatenation  := Wiederholung+
Wiederholung   := Atom ("*" | "+" | "?")*
Atom           := Literal | ε | ∅ | "(" Ausdruck ")"
~~~

Unterstützt sind damit Konkatenation, Alternative, Kleene-Stern, Plus, Optionalität, Klammern, ε und ∅. Zeichenklassen, Punkt, Backslashes, Look-arounds und andere JavaScript-RegEx-Funktionen sind absichtlich nicht Teil dieser Grammatik.

Die Konstruktion ist einsehbar:

~~~text
RegEx → Syntaxbaum → Thompson-ε-NFA → vollständiger DFA → minimaler DFA
~~~

Der Zieltyp kann zwischen ε-NFA, DFA und minimalem DFA gewählt werden. Für einen aus RegEx gebauten Automaten bleibt der Thompson-NFA als unabhängiger Referenzprüfer verfügbar.

### Bild / Screenshot

Akzeptiert werden PNG, JPG/JPEG und WebP – per Dateiauswahl, Drag-and-drop oder eingefügtem Screenshot (Strg+V). Das Bild wird mit File/Canvas-APIs ausschließlich lokal angezeigt und optional zugeschnitten.

Vor einer OCR muss die Person ausdrücklich auswählen, ob das Bild Text bzw. eine Sprachformel oder ein Zustandsdiagramm zeigt. Ein als Diagramm markiertes Bild wird nicht als Formel behandelt.

- Lokale Text-OCR: erst nach Klick wird Tesseract.js als öffentliche Bibliothek nachgeladen; die Bilddaten selbst bleiben im Browser.
- Mathematische OCR: Tesseract ist dafür nicht zuverlässig. Deshalb gibt es eine klar markierte optionale Schnittstelle für eine **lokal bereitgestellte** Komponente unter window.AutomatenlaborMathOcr.recognize(canvas). Ohne sie wird keine Formel-OCR vorgetäuscht.
- Rohtext und eventuelles LaTeX bleiben editierbar. Eine Übernahme in das LaTeX-Feld startet noch keine Konstruktion: erst „Erkennen und prüfen“ bzw. „Automaten konstruieren“ bestätigt die Interpretation.

Es werden keine Bilddaten, Formeln oder API-Schlüssel an einen Dienst übertragen. KaTeX und die optionale Text-OCR laden lediglich öffentliche Programmbibliotheken von jsDelivr; für vollständig offline genutzte Seiten können diese Bibliotheken lokal vendort werden.

## Konstruktionsverfahren

### Endliche Automaten

Der RegEx-Parser baut einen Syntaxbaum. Thompson-Konstruktion erzeugt daraus einen ε-NFA im bestehenden JSON-Schema. Die Potenzmengenkonstruktion erzeugt einen vollständigen DFA einschließlich Fangzustand für die leere Zustandsmenge. Die Minimierung verwendet Partitionen von akzeptierenden und nicht akzeptierenden Zuständen.

Die JSON-Validierung prüft bei DFA:

1. genau einen Startzustand,
2. genau eine ausgehende Kante für jedes Alphabetsymbol je Zustand,
3. keine ε-Kante,
4. nur existierende Zustände als Ziele.

Für Endungsbedingungen wird ein Präfix-/Suffix-DFA konstruiert; für die Paritätsbedingung ein Restklassen-DFA.

### CFG zu PDA

Der zusätzliche CFG-Eingang ist bewusst klein und dokumentiert:

~~~text
S -> aSb | ε
S → aSb | ε
~~~

Jede linke Seite ist genau eine Variable A–Z. Eine Zeile definiert eine Variable; Alternativen stehen mit | rechts davon. Rechte Seiten bestehen aus einzelnen Unicode-Zeichen, wobei alle definierten Großbuchstaben Nichtterminale und die übrigen Zeichen Terminals sind.

Die Standardkonstruktion erzeugt einen NPDA mit Start-, Arbeits- und Akzeptanzzustand:

1. Bodensymbol und Startvariable auf den Keller legen,
2. oberste Variable per ε-Schritt durch eine Produktion ersetzen,
3. oberstes Terminal mit dem passenden Eingabezeichen vergleichen,
4. bei vollständig gelesenem Wort und Bodensymbol akzeptieren.

Die Kellerinhaltsanzeige in der Simulation zeigt den tatsächlich berechneten Pfad.

### Turingmaschine

Die Anwendung enthält keine allgemeine TM-Synthese. Sie bietet eine ausdrücklich prüfbare Vorlage für a^n b^n c^n:

1. ein a als X markieren,
2. ein folgendes b als Y markieren,
3. ein folgendes c als Z markieren,
4. zum Anfang zurückkehren,
5. nach dem letzten a prüfen, dass nur Y*Z* übrig ist.

Die vollständige Übergangsfunktion steht in constructions.js und wird als Tabelle, JSON und Diagramm angezeigt. ε wird akzeptiert.

## Anzeige, Simulation und Exporte

Für jeden übernommenen oder erzeugten Automaten zeigt die Anwendung:

- SVG-Zustandsdiagramm mit Startpfeil, Doppelkreis, gerichteten Kanten, Selbstschleifen und gruppierten Mehrfachkanten,
- radiales, horizontales oder vertikales automatisches Layout sowie Drag-and-drop einzelner Zustände,
- Zoom und Verschieben des gesamten Diagramms; Rücksetzen auf das automatische Layout,
- Übergangstabelle und JSON,
- SVG-, PNG- und CSV-Export,
- Start, Einzelschritt, Zurück, automatische Wiedergabe und Zurücksetzen für den berechneten Pfad.

Die manuell verschobenen Positionen sind rein visuelle Metadaten. Beim JSON-Export werden sie optional als **diagramLayout** gespeichert; die formale Automatenlogik bleibt unverändert. Während der Simulation markiert Orange den jüngsten Pfadübergang, Hellgrün bereits besuchte Zustände und die Auswahl „besuchte Konfigurationen“ verhindert bei NFA/PDA/TM den falschen Eindruck, es gebe stets nur einen aktiven Pfad.

Die Simulation nutzt BFS oder DFS über echte Konfigurationen. PDA-Konfigurationen enthalten Zustand, Eingabeposition und Keller; TM-Konfigurationen Zustand, Bandinhalt und Kopfposition. Konfigurations-, Tiefen-, Keller- und Bandgrenzen verhindern das Hängen der Seite.

Die Resultate sind:

- Akzeptiert: ein akzeptierender Pfad wurde gefunden.
- Abgelehnt: der endliche erreichbare Konfigurationsgraph wurde ohne akzeptierenden Pfad vollständig durchsucht.
- Unbekannt / Grenze erreicht: keine Ablehnung; mindestens eine Grenze wurde erreicht.
- Ungültig: die JSON-Beschreibung oder Eingabe wurde vor der Simulation verworfen.

## Sprachprüfung und Äquivalenz

Die Sprachprüfung erzeugt Wörter in Shortlex-Reihenfolge bis zur gewählten Länge und Wortgrenze. Sie protokolliert Referenzentscheidung, Automatenergebnis, unbekannte Fälle und Gegenbeispiele; das Resultat ist als JSON oder CSV exportierbar.

Ein Worttest bis Länge n ist eine endliche Stichprobe. Kein Gegenbeispiel innerhalb dieser Menge ist **kein** allgemeiner Beweis.

Für zwei DFA/NFA bietet die Anwendung zusätzlich eine echte, getrennte Äquivalenzentscheidung:

1. NFA bei Bedarf determinisieren,
2. über dem Vereinigungsalphabet vervollständigen,
3. Produktautomat der symmetrischen Differenz per BFS durchsuchen,
4. bei Unterschied das kürzeste Gegenbeispiel melden.

Allgemeine Äquivalenz für PDA oder Turingmaschinen wird nicht behauptet.

## Vollständige Beispiele

| Beispiel | gültige Wörter | ungültige Wörter | Akzeptanzidee |
| --- | --- | --- | --- |
| DFA: endet auf ab | ab, aab | ε, aba | Zustand speichert passendes Suffix |
| NFA: endet auf ab | ab, bab | a, abb | nichtdeterministischer Start des Schluss-suffixes |
| DFA: gerade Anzahl a | ε, bb, aab, aba | a, ab | Restklasse der Anzahl von a |
| RegEx: (a\|b)*abb | abb, aabb | ε, abba | Thompson-NFA und determinisierte Varianten |
| PDA: a^n b^n | ε, ab, aabb | aab, abb, abab | Produktion S → aSb \| ε |
| TM: a^n b^n c^n | ε, abc, aabbcc | ab, aabbbcc, acb | X/Y/Z-Markierungen |

## Kopierbare LaTeX-Tupel zum Gegenprüfen

Die folgenden Definitionen sind die Soll-Spezifikation für Simulation, Diagramm und Übergangstabelle. Der LaTeX-Tab interpretiert bewusst nur dokumentierte **Sprachformen**, nicht beliebige Automaten-Tupel. Zum Testen daher die passende Beispielaufgabe im JSON-Tab laden und die genannten Wörter simulieren; die Tupel liefern die mathematische Referenz dazu.

### DFA

**DFA 1 – Wörter über {a,b}, die auf ab enden**

~~~latex
\[
A_{\mathrm{endet\;ab}}=(Q,\Sigma,\delta,q_0,F)
\]
\[
Q=\{q_0,q_1,q_2\},\qquad
\Sigma=\{a,b\},\qquad F=\{q_2\}
\]
\[
\begin{array}{c|cc}
\delta & a & b\\\hline
q_0 & q_1 & q_0\\
q_1 & q_1 & q_2\\
q_2 & q_1 & q_0
\end{array}
\]
~~~

Akzeptiert: **ab, aab, bab**. Abgelehnt: **ε, a, aba, abb**. Im Labor: **DFA · Wörter enden auf ab**.

**DFA 2 – gerade Anzahl von a**

~~~latex
\[
A_{\mathrm{gerade}\;a}=(\{q_{\mathrm{gerade}},q_{\mathrm{ungerade}}\},
\{a,b\},\delta,q_{\mathrm{gerade}},\{q_{\mathrm{gerade}}\})
\]
\[
\begin{array}{c|cc}
\delta & a & b\\\hline
q_{\mathrm{gerade}} & q_{\mathrm{ungerade}} & q_{\mathrm{gerade}}\\
q_{\mathrm{ungerade}} & q_{\mathrm{gerade}} & q_{\mathrm{ungerade}}
\end{array}
\]
~~~

Akzeptiert: **ε, bb, aab, aba**. Abgelehnt: **a, ab, ba**. Im Labor: **DFA · gerade Anzahl von a**.

**DFA 3 – Diagrammprüffall mit W, X, Y und Z**

~~~latex
\[
A_{\mathrm{WXYZ}}=(\{W,X,Y,Z\},\{a,b\},\delta,W,\{W,X,Y\})
\]
\[
\begin{array}{c|cc}
\delta & a & b\\\hline
W & W & X\\
X & Y & Z\\
Y & X & Y\\
Z & Z & Z
\end{array}
\]
~~~

W ist Startzustand. W, X und Y müssen als Doppelkreise erscheinen; Z ist ein einfacher Kreis. Das Beispiel enthält Selbstschleifen und gegenläufige Kanten. Akzeptiert: **ε, a, ab, aba**. Abgelehnt: **bb, abb, bba**. Im Labor: **Diagramm-Test · W, X, Y, Z**.

### NFA

**NFA 1 – Wörter über {a,b}, die auf ab enden**

~~~latex
\[
N_{\mathrm{endet\;ab}}=(Q,\Sigma,\delta,q_0,F)
\]
\[
Q=\{q_0,q_1,q_2\},\qquad \Sigma=\{a,b\},\qquad F=\{q_2\}
\]
\[
\begin{aligned}
\delta(q_0,a)&=\{q_0,q_1\},&
\delta(q_0,b)&=\{q_0\},\\
\delta(q_1,b)&=\{q_2\},&
\delta(q_1,a)&=\varnothing,\\
\delta(q_2,a)&=\delta(q_2,b)=\varnothing
\end{aligned}
\]
~~~

Akzeptiert: **ab, aab, bab**. Abgelehnt: **ε, a, aba, abb**. Der Schritt nach q1 ist die nichtdeterministische Vermutung für den Beginn des Endsuffixes. Im Labor: **NFA · Wörter enden auf ab**.

**NFA 2 – Wörter mit mindestens einem b**

~~~latex
\[
N_{\exists b}=(\{p_0,p_1\},\{a,b\},\delta,p_0,\{p_1\})
\]
\[
\delta(p_0,a)=\{p_0\},\qquad
\delta(p_0,b)=\{p_0,p_1\},\qquad
\delta(p_1,a)=\delta(p_1,b)=\{p_1\}
\]
~~~

Akzeptiert: **b, ab, baa**. Abgelehnt: **ε, a, aaaa**. Diese kleine Definition ist eine gute eigene JSON-Übung.

### PDA

Für die PDA-Tupel gilt die Konvention der Anwendung: Die Push-Folge steht oben zuerst; ε als Pop-Symbol bedeutet, dass kein Kellersymbol entfernt wird.

~~~latex
P=(Q,\Sigma,\Gamma,\delta,q_0,Z_0,F)
~~~

**PDA 1 – L = {a^n b^n | n ≥ 0}**

~~~latex
\[
P_{a^n b^n}=(\{q_0,q_1,q_{\mathrm{acc}}\},\{a,b\},\{Z,A\},
\delta,q_0,Z,\{q_{\mathrm{acc}}\})
\]
\[
\begin{aligned}
\delta(q_0,a,\varepsilon)&=\{(q_0,A)\}\\
\delta(q_0,b,A)&=\{(q_1,\varepsilon)\}\\
\delta(q_1,b,A)&=\{(q_1,\varepsilon)\}\\
\delta(q_0,\varepsilon,Z)&=\{(q_{\mathrm{acc}},\varepsilon)\}\\
\delta(q_1,\varepsilon,Z)&=\{(q_{\mathrm{acc}},\varepsilon)\}
\end{aligned}
\]
~~~

Akzeptiert: **ε, ab, aabb, aaabbb**. Abgelehnt: **a, b, aab, abb, abab**. Im Labor: **PDA · aⁿbⁿ**, auch erzeugbar aus der CFG S → aSb | ε.

**PDA 2 – korrekt geschachtelte Klammern**

~~~latex
\[
P_{\mathrm{Klammern}}=(\{r,r_{\mathrm{acc}}\},\{\mathtt{(},\mathtt{)}\},\{Z,K\},
\delta,r,Z,\{r_{\mathrm{acc}}\})
\]
\[
\delta(r,\mathtt{(},\varepsilon)=\{(r,K)\},\qquad
\delta(r,\mathtt{)},K)=\{(r,\varepsilon)\},\qquad
\delta(r,\varepsilon,Z)=\{(r_{\mathrm{acc}},\varepsilon)\}
\]
~~~

Akzeptiert: **ε, (), (()), ()()**. Abgelehnt: die Zeichenfolgen „(“, „)“, „(()“ und „())(“. Diese Definition eignet sich als eigene JSON-Übung für ε-Übergänge und den Keller.

### Turingmaschinen

Für die TM-Tupel wird die Einband-Konvention verwendet:

~~~latex
M=(Q,\Sigma,\Gamma,\delta,q_0,q_{\mathrm{acc}},q_{\mathrm{rej}})
~~~

Das Leerzeichen ist \square. Eine Anweisung (q',X,R) bedeutet: in Zustand q' wechseln, X schreiben, Kopf nach rechts bewegen.

**TM 1 – Wörter mit mindestens einem b**

~~~latex
\[
M_{\exists b}=(\{q_0,q_{\mathrm{acc}},q_{\mathrm{rej}}\},
\{a,b\},\{a,b,\square\},\delta,q_0,q_{\mathrm{acc}},q_{\mathrm{rej}})
\]
\[
\delta(q_0,a)=(q_0,a,R),\qquad
\delta(q_0,b)=(q_{\mathrm{acc}},b,S),\qquad
\delta(q_0,\square)=(q_{\mathrm{rej}},\square,S)
\]
~~~

Akzeptiert: **b, ab, aaab**. Abgelehnt: **ε, a, aaaa**. Dieses bisherige TM-Beispiel bleibt verfügbar.

**TM 2 – L = {a^n b^n c^n | n ≥ 0}**

~~~latex
\[
M_{a^n b^n c^n}=(Q,\{a,b,c\},\{a,b,c,X,Y,Z,\square\},
\delta,q_{\mathrm{ScanA}},q_{\mathrm{Accept}},q_{\mathrm{Reject}})
\]
\[
Q=\{q_{\mathrm{ScanA}},q_{\mathrm{FindB}},q_{\mathrm{FindC}},
q_{\mathrm{Return}},q_{\mathrm{CheckY}},q_{\mathrm{CheckZ}},
q_{\mathrm{Accept}},q_{\mathrm{Reject}}\}
\]
\[
\delta(q_{\mathrm{ScanA}},a)=(q_{\mathrm{FindB}},X,R),\qquad
\delta(q_{\mathrm{FindB}},b)=(q_{\mathrm{FindC}},Y,R),\qquad
\delta(q_{\mathrm{FindC}},c)=(q_{\mathrm{Return}},Z,L)
\]
\[
\delta(q_{\mathrm{Return}},\square)=(q_{\mathrm{ScanA}},\square,R)
\]
~~~

Die vollständige Übergangsfunktion steht in constructions.js und erscheint beim Laden als Tabelle und Diagramm. Akzeptiert: **ε, abc, aabbcc, aaabbbccc**. Abgelehnt: **ab, aabbc, aabbbcc, acb**. Im Labor: **TM · aⁿbⁿcⁿ**.

### Testablauf

1. Im JSON-Tab die passende Beispielaufgabe laden.
2. Je ein akzeptiertes und ein abgelehntes Wort aus der jeweiligen Liste ausführen.
3. Prüfen, ob Spur, Zustandsdiagramm und Übergangstabelle zur obigen Funktion passen.
4. Für DFA/NFA zusätzlich die Sprachprüfung oder die formale Äquivalenzprüfung gegen eine zweite JSON-Definition ausführen.
5. Bei PDA/TM kleine Wörter verwenden und „unbekannt“ bei einer Grenze niemals als Ablehnung lesen.

## Dateien und Tests

| Datei | Aufgabe |
| --- | --- |
| simulator.js | JSON-Validierung und DFA/NFA/PDA/TM-Simulation |
| regular.js | formale RegEx, Thompson, Determinisierung, Minimierung, Äquivalenz |
| language-description.js | eng begrenzte LaTeX-Semantik und Referenzprädikate |
| constructions.js | CFG-Parser, CFG→PDA, TM-Vorlage |
| diagram.js | SVG-Renderer, Tabelle und clientseitige Exporte |
| image-import.js | lokaler Bildimport, Zuschnitt, OCR-Sicherheitsgrenzen |
| app.js / index.html / styles.css | zugängliche Browseroberfläche |

Die Node-Test-Suite prüft unter anderem ungültige Eingaben, LaTeX-Teilgrammatik, Thompson-Konstruktion, ε-Übergänge, Potenzmengenkonstruktion, DFA-Minimierung, kürzeste Gegenbeispiele, CFG→PDA, TM-Vorlage, leeres Wort, Zeit-/Suchgrenzen und lokale Bildformat-/Zuschnittlogik.

## Bewusst nicht unterstützt

- allgemeines LaTeX, freie deutsche Sprachbeschreibungen und automatische Einordnung beliebiger Sprachen,
- beliebige mathematische Formel-OCR ohne installierte lokale Spezialkomponente,
- automatische Synthese beliebiger PDA oder Turingmaschinen,
- allgemeine PDA-/TM-Äquivalenz,
- eine Aussage, dass fehlende Gegenbeispiele in einer endlichen Stichprobe Sprachgleichheit beweisen.

## Lizenz

MIT – zur freien Anpassung in Lehr- und Lernprojekten.
