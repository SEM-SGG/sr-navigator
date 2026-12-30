# Arbeitsanleitung für Agenten

Diese Datei gilt für Codex, Claude Code und andere Agenten, die im Repository `SEM-SGG/sr-navigator` arbeiten.

Der SR-Navigator zeigt Änderungen an Erlassen der Systematischen Rechtssammlung je Bestimmung. Er ist eine einzelne HTML-Datei, die auch über einen Link auf GitHub Pages läuft. Nutzende und Pflegende sind Fachpersonen der Sektion Grundlagen Grenze (SGG) im Staatssekretariat für Migration (SEM). Sie arbeiten nur im Browser, ohne Kommandozeile und ohne lokale Installation. Sie geben dir einen der Aufträge aus dem Abschnitt «Abläufe» und prüfen danach deinen Pull Request. Schreibe deshalb jede Beschreibung so, dass eine Person ohne GitHub-Erfahrung sie versteht.

Weitere Quellen: [`README.md`](README.md) (Aufbau, Befehle, Netzzugriff, Datenregel), [`MAINTAINING.md`](MAINTAINING.md) (Weg der Fachperson im Browser), [`SPEC.md`](SPEC.md) (Entscheide), [`CHANGELOG.md`](CHANGELOG.md), [`docs/ABFRAGEN.md`](docs/ABFRAGEN.md) (Abfragen an Fedlex).

## Grundregeln

- **Sprache:** Schweizer Hochdeutsch ohne «ß», mit echten Umlauten, in Code-Kommentaren, Commits, Pull Requests und Dokumentation. Die Oberfläche gibt es in Deutsch, Französisch und Italienisch: Jeder Text in `src/app/i18n/de.js` hat dieselben Schlüssel und Platzhalter in `fr.js` und `it.js` (ein Test prüft das). Projektseite und Produktdokumentation sind ebenfalls dreisprachig.
- **Zweig:** Lege jeden Zweig ab `origin/main` an (`git fetch origin` und `git switch -c <zweig> origin/main`). Prüfe vorher mit `git status`, dass nichts Fremdes im Arbeitsbereich liegt.
- **Pull Request:** Eröffne einen Pull Request gegen `main`. Pushe nie direkt auf `main`, nutze nie `--force`, führe nie selbst zusammen. Eröffne keinen Pull Request auf einem anderen Pull Request; die Basis ist immer `main`.
- **Zweig des Workflows:** Den Zweig `fassungen/einbau` schreibt nur der Workflow «Fassungen». Pushe nicht darauf: Ein fremder Commit hält den Workflow an, bis eine Fachperson den Pull Request zusammenführt oder den Zweig löscht.
- **Keine Personendaten:** keine Personennamen, keine privaten E-Mail-Adressen, keine lokalen Pfade in Dateien, Commits oder Pull Requests. Die Funktionsadresse `sektion-grenze@sem.admin.ch` ist erlaubt.
- **Auftrag:** Ändere nur, was der Auftrag verlangt. Was dir sonst auffällt, nennst du im Pull Request unter «Von der prüfenden Person zu kontrollieren» oder als offene Frage.
- **Wortlaut von Erlassen:** Er stammt ausschliesslich von Fedlex, geladen über die Skripte (`scripts/fetch-raw.mjs`, `scripts/fetch-meta.mjs`, `scripts/build-data.mjs`, `scripts/apply-fassungen.mjs`, für die Testdaten `npm run fixtures`). Bearbeite `data/library.json`, `raw/`, `test/fixtures/fedlex/` und Wortlaut nie von Hand. Schwäche keine Prüfung ab, damit sie besteht.
- **Datenregel:** Issues und Pull Requests sind öffentlich. Übernimm keine Inhalte mit dem Vermerk INTERN, VERTRAULICH oder GEHEIM, keine besonders schützenswerten Personendaten und keine Falldaten aus Verfahren in Dateien, Commits oder Pull Requests (README, Abschnitt «Datenregel»). Enthält ein Issue solche Inhalte, zitiere sie nicht und weise im Pull Request darauf hin.
- **Netzzugriff des Navigators:** Der Navigator ruft nur `fedlex.data.admin.ch` und die Versionsangabe auf `sem-sgg.github.io` ab; die Content-Security-Policy in `build.mjs` lässt nichts anderes zu. Füge keine Abrufe hinzu. Ein Link, den die Person anklickt, ist kein Abruf und ist erlaubt.
- **Produktdokumentation:** Jede Änderung an Funktion, Oberfläche oder Bedienweg zieht die Produktdokumentation `docs/sr-navigator-dokumentation.html` in allen drei Sprachen nach, dazu je nach Änderung die Anleitung im Werkzeug (`guide.*` in `src/app/i18n/`), `README.md`, die Projektseite (`site/index.template.html`) und `MAINTAINING.md`. Die Bilder liegen einzeln in `docs/dokumentation/` und stehen im Text als `"dokumentation/<name>.webp"`. Lass die Platzhalter in doppelten geschweiften Klammern stehen und bette keine Dateien in den Text ein; `scripts/build-site.mjs` setzt daraus eine einzige Datei zusammen. Datenstand, Zahl der Fassungen, Einheiten und Verweise sowie die Tabelle der eingebetteten Erlasse berechnet der Bau aus `data/library.json` (`scripts/lib/dokumentation-daten.mjs`); schreibe diese Angaben nie von Hand. Die Dokumentation erscheint auf der Projektseite unter `https://sem-sgg.github.io/sr-navigator/dokumentation.html`.
- **Version und Changelog:** Die Version steht nur im obersten Abschnitt von `CHANGELOG.md`. Bau, Projektseite, Produktdokumentation und Tests lesen sie dort (`scripts/lib/changelog.mjs`). `package.json` und `package-lock.json` haben kein Feld `version`; führe kein `npm version` aus. Ein Merge auf `main` mit einem neuen obersten Abschnitt veröffentlicht automatisch eine Release und die Projektseite (Workflow «Release»). Lege eine neue Version an, sobald sich der Navigator, die Projektseite oder die eingebetteten Daten ändern:

  | Änderung | Stufe | Beispiel |
  | --- | --- | --- |
  | Korrektur, neue Fassung eines eingebetteten Erlasses, Text der Oberfläche | Patch | `1.4.1` wird `1.4.2` |
  | Neue Funktion oder neuer eingebetteter Erlass | Minor | `1.4.1` wird `1.5.0` |
  | Umbau, nach dem alte Projektdateien nicht mehr laden | Major | `1.4.1` wird `2.0.0` |

  Füge dazu zuoberst in `CHANGELOG.md` einen Abschnitt `## <version> (<Tag>. <Monat> <Jahr>)` ein, zum Beispiel `## 1.4.2 (2. Dezember 2026)`, mit je einer Zeile `- ` pro Änderung, verständlich für Nutzende. Der Abschnitt wird zum Text der Release. Mehr ist nicht zu tun. Verlangt ein älterer Auftrag, die Version in der Produktdokumentation oder in `package-lock.json` nachzusetzen, änderst du nichts und antwortest der Fachperson, dass der Bau das übernimmt. Änderungen nur an `MAINTAINING.md`, `AGENTS.md`, Tests oder Workflows brauchen keine neue Version. Eine Änderung an der Produktdokumentation (`docs/sr-navigator-dokumentation.html`, `docs/dokumentation/`) oder an `site/` ohne neue Version stellt die Projektseite nach dem Merge neu bereit.

## Prüfbefehle

Diese Befehle laufen vor jedem Pull Request, in dieser Reihenfolge, im Wurzelverzeichnis. Sie entsprechen dem Workflow «CI» (`.github/workflows/ci.yml`). Vorausgesetzt ist Node.js 22.

| Befehl | Erwartetes Ergebnis |
| --- | --- |
| `npm ci` | endet ohne Fehler |
| `node scripts/release-info.mjs` | `Version <x>: Abschnitt in CHANGELOG.md vorhanden, Datei sr-navigator.html.` |
| `node scripts/check-dokumentation.mjs` | `docs/sr-navigator-dokumentation.html: 11 Stellen mit {{VERSION}}, 21 Bilder, alles vorhanden.` |
| `node scripts/check-version.mjs` | `Version <x>: Navigator und eingebettete Daten unverändert, keine neue Version nötig.` oder `Version <alt> -> <neu>: Änderung am Navigator mit neuer Version.` |
| `SR_NO_NET=1 npm run test:core` | `fail 0`; ohne Ordner `raw/` zwei übersprungen |
| `npm run test:release` | `fail 0`, `skipped 0` |
| `npm run test:app:unit` | `fail 0`, `skipped 0` |
| `npm run build` | `dist/sr-navigator.html: … MB \| Daten: data/library.json (…)`, ohne `WARNUNG` |
| `npm run site` | `dist/site: index.html, version.json, dokumentation.html (…), app/index.html (…)` |
| `NO_NET=1 npx playwright test -c test/app/playwright.config.mjs --project=chrome` | `0 failed`, `1 skipped` (echter Abruf von Fedlex) |

«CI» verteilt diese Befehle auf mehrere Jobs, die gleichzeitig laufen; die Browsertests laufen dort in den Gruppen aus `test/app/browser-groups.mjs`. Ein neuer Test gelangt von selbst in eine Gruppe. Eine einzelne Gruppe startest du mit `BROWSER_GROUP=<gruppe>` vor dem Befehl. Alle Browsertests laufen gleichzeitig, auch jene derselben Datei: Jeder Test schreibt nur eigene Dateien und setzt keinen anderen voraus. Warte nach einem Wechsel der Ansicht mit `gotoHash` (`test/app/helpers.mjs`), nicht mit einer festen Pause.

Die Browsertests erwarten Google Chrome unter `/usr/bin/google-chrome`. Fehlt Chrome in deiner Umgebung, schreibe das im Pull Request unter «Testing»; der Lauf «CI» führt sie aus.

Die Tests lesen Dateien von Fedlex aus `test/fixtures/fedlex/` (eingefroren). Änderst du eine Abfrage in `src/core/fedlex.js`, fehlt dort die Antwort, und Tests zur EESV werden rot. Lade die Testdaten dann mit `npm run fixtures` neu. Eine neue Fassung auf Fedlex verlangt das nicht.

Wenn du Daten oder Code in `src/core/` änderst, lädst du zusätzlich die Rohdaten (rund 110 MB, Befehle im README, Abschnitt «Lokal bauen und testen») und führst `npm run test:core` ohne `SR_NO_NET` aus. Erwartet: `fail 0`, `skipped 0`. Ist `fedlex.data.admin.ch` aus deiner Umgebung nicht erreichbar, schreibe das im Pull Request.

Nach dem Eröffnen wartest du den Lauf «CI / Tests and build» im Pull Request ab und behebst, was rot ist. Dieser Job fasst alle anderen zusammen und ist die Pflichtprüfung auf `main`; sein Name bleibt. Ist er rot, steht der Fehler im roten Job daneben.

## Abläufe

Jeder Ablauf beginnt mit dem Auftrag, den eine Fachperson kopiert und dir gibt. Dabei ersetzt sie `…` durch die Nummer des Pull Requests, die Nummer des Issues oder die SR-Nummer.

### Gescheiterter Einbau neuer Fassungen

```
Der Einbau der neuen Fassungen ist gescheitert. Pull Request #… im Repository SEM-SGG/sr-navigator ist ein Entwurf: Bring ihn in Ordnung. Halte dich an AGENTS.md, Ablauf «Gescheiterter Einbau neuer Fassungen».
```

Hintergrund: Der Workflow «Fassungen» (`.github/workflows/fassungen.yml`) prüft jeden Montag Fedlex, eröffnet das Issue «Neue Fassungen auf Fedlex», baut mit `scripts/apply-fassungen.mjs` ein und eröffnet mit `scripts/fassungen-pr.mjs` einen Pull Request auf dem Zweig `fassungen/einbau`. Scheitert der Einbau, eine Prüfung oder ein Test, ist der Pull Request ein Entwurf mit dem Vermerk «Nicht zusammenführen».

Du behebst nur die Ursache. Die neuen Fassungen baut der Workflow danach selbst ein. So prüft jeder Pull Request genau eine Sache, und die Daten stammen immer aus demselben Ablauf.

1. Lies den Entwurf: die Gründe im Kasten am Anfang, dann «Befund», «Was sich ändert», «Prüfberichte», «Übrige Erlasse und Stände» und «Tests». Im Abschnitt «Tests» steht jeder rote Test mit Datei, Zeile und Fehlermeldung. Der Kasten verlinkt das Protokoll des Laufs. Falls vorhanden, lies auch das Artefakt «einbau» des Laufs mit `einbau.json`, `tests.json` und `pr.md`.
2. Liegt die Ursache bei Fedlex oder im Netz (zum Beispiel `fetch failed`, `SPARQL 503`, Zeitüberschreitung), änderst du nichts. Antworte der Fachperson, dass sie den Workflow unter **Actions** über **Run workflow** neu startet (`MAINTAINING.md`, Abschnitt «Wenn der Pull Request ein Entwurf ist», Schritt 3).
3. Sonst legst du einen Zweig ab `origin/main` an, zum Beispiel `agent/fassungen-2026-12-07`, und führst `npm ci` aus.
4. Stelle den Fehler nach:
   - Ist `fedlex.data.admin.ch` aus deiner Umgebung erreichbar, führst du `node scripts/apply-fassungen.mjs --out <ordner>` aus. Das Skript lädt die Rohdaten, baut die Bibliothek und erzeugt die Prüfberichte. Das Ergebnis steht in `<ordner>/einbau.json`.
   - Sonst nimmst du die Daten des Entwurfs: `git fetch origin fassungen/einbau` und `git checkout FETCH_HEAD -- data/`. Damit laufen die Tests ohne Rohdaten. Einen Fehler beim Laden oder Bauen kannst du so nicht nachstellen; schreibe das im Pull Request.
5. Suche die Ursache im Code: Parser `src/core/parser.js`, Datenmodell `src/core/model.js`, Abruf `src/core/fedlex.js`, Prüfskripte `scripts/validate.mjs` und `scripts/validate-refs.mjs`, Tests in `test/`. Achte auf Schritte, die scheitern, auf Prüfungen mit `validation.passed` gleich `false` und auf `foreign` (inhaltliche Änderung an einem nicht betroffenen Erlass). Behebe die Ursache dort und belege die Korrektur mit einem Test in `test/core/` oder `test/release/`. Erwartet ein Test einen Wortlaut, den Fedlex berichtigt hat, änderst du den Test so, dass er mit dem bisherigen und dem neuen Stand besteht.
6. Prüfe die Korrektur mit den neuen Daten aus Schritt 4. Setze danach alles zurück, was der Einbau geändert hat: `git checkout origin/main -- data/ CHANGELOG.md`. Diese Änderungen gehören nicht in deinen Pull Request.
7. Betrifft deine Korrektur `src/`, legst du in `CHANGELOG.md` eine neue Version an, eine Patch-Stufe höher (Abschnitt «Grundregeln»). Der Workflow erhöht die Version beim Einbau nochmals.
8. Führe die Prüfbefehle auf dem Stand deines Zweigs aus, bei einer Änderung in `src/core/` auch `npm run test:core` mit Rohdaten und ohne `SR_NO_NET`.
9. Eröffne den Pull Request gegen `main`. «Ausgangslage» nennt den Entwurf und die Ursache. «Testing» trennt die Ergebnisse mit den bisherigen und mit den neuen Daten. Unter «Von der prüfenden Person zu kontrollieren» steht der Weg nach dem Zusammenführen: «Lass den Entwurf #… offen. Starte unter **Actions** den Workflow «Fassungen» über **Run workflow**. Er baut die Fassungen neu ein und aktualisiert den Entwurf. Prüfe ihn danach und führe ihn zusammen.» Schreibe kein `Closes #…` für das Issue «Neue Fassungen auf Fedlex»: Der Pull Request des Workflows schliesst es.

### Erlass fest einbetten

```
Bette den Erlass SR … fest in den SR-Navigator ein. Halte dich an AGENTS.md, Ablauf «Erlass fest einbetten».
```

Fest eingebettet heisst: Der Erlass ist in der Datei enthalten, ohne dass Nutzende ihn von Fedlex laden. Die Liste steht in `EMBEDDED` in `scripts/build-data.mjs`.

1. Bestimme das Werk auf Fedlex: Die Adresse hat die Form `https://www.fedlex.admin.ch/eli/cc/<jahr>/<nummer>/de`, die ID im Repository die Form `cc-<jahr>-<nummer>`. Die Suche nach SR-Nummer steht in `docs/ABFRAGEN.md`. Prüfe, dass Fedlex Fassungen mit Text im Format XML in Deutsch, Französisch und Italienisch führt. Ist das nicht so, brich ab und nenne den Grund.
2. Lege einen Zweig ab `origin/main` an.
3. Ergänze die ID in `EMBEDDED` in `scripts/build-data.mjs`. Die Reihenfolge der Liste ist die Reihenfolge in der Bibliothek.
4. Lade die Rohdaten aller eingebetteten Erlasse, auch des neuen: `node scripts/fetch-raw.mjs cc/<jahr>/<nummer> …` und `node scripts/fetch-meta.mjs cc-<jahr>-<nummer> …`. `fetch-meta.mjs` meldet «abweichende Datei-URLs: 0».
5. Baue und prüfe: `node scripts/build-data.mjs`, `node scripts/validate.mjs`, `node scripts/validate-refs.mjs`. Lies `data/VALIDATION.md` und `data/VALIDATION_REFS.md` mit den Kriterien aus `MAINTAINING.md`. `npm run build` warnt, wenn die Datei grösser als 8 MB wird; nenne die neue Grösse im Pull Request.
6. Führe alle Stellen nach, die die eingebetteten Erlasse aufzählen oder zählen: `README.md` («Funktionen» und Befehle für die Rohdaten), `site/index.template.html` (DE, FR, IT), `guide.zweck` in `src/app/i18n/de.js`, `fr.js` und `it.js`, `docs/sr-navigator-dokumentation.html` (Aufzählung der Erlasse, «fünf», «5 Erlasse», DE, FR, IT; die übrigen Zahlen und die Tabelle berechnet der Bau) und `MAINTAINING.md`. Suche mit `grep -rn "EESV" --exclude-dir=node_modules --exclude-dir=raw .`. Passe Tests an, die die Liste oder die Zahl der eingebetteten Erlasse prüfen.
7. Lege in `CHANGELOG.md` eine neue Version an, eine Minor-Stufe höher (Abschnitt «Grundregeln»).
8. Führe die Prüfbefehle aus, dazu `npm run test:core` mit Rohdaten und ohne `SR_NO_NET`.
9. Eröffne den Pull Request. Unter «Von der prüfenden Person zu kontrollieren» nennst du Erlass, SR-Nummer, Zahl der Fassungen mit Wortlaut, Ergebnis der Prüfberichte und die neue Dateigrösse. Der Workflow «Fassungen» prüft den Erlass ab dem nächsten Montag mit.

### Fehler aus einem Issue beheben

```
Behebe den Fehler aus Issue #… im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «Fehler aus einem Issue beheben».
```

1. Lies das Issue mit allen Kommentaren (`gh issue view <nummer> --comments`). Beachte die Datenregel: Enthält das Issue klassifizierte Inhalte oder Personendaten, zitiere sie nicht und weise im Pull Request darauf hin.
2. Lege einen Zweig ab `origin/main` an.
3. Stelle den Fehler nach: Version, Browser, Erlass, Bestimmung und Fassung stehen im Issue. Baue mit `npm run build` und öffne `dist/sr-navigator.html` mit der Adresse aus dem Issue (der Teil ab `#/`).
4. Betrifft der Fehler den Wortlaut, vergleiche mit der XML-Datei von Fedlex. Steht der Fehler schon bei Fedlex, änderst du keinen Wortlaut; erkläre das im Pull Request oder in deiner Antwort an die Fachperson.
5. Schreibe zuerst einen Test, der den Fehler zeigt: `test/core/` für Parser, Modell und Abruf, `test/app/unit.test.mjs` für reine Funktionen der Oberfläche, `test/app/*.spec.mjs` für das Verhalten im Browser. Behebe dann den Fehler.
6. Ändert sich ein Text der Oberfläche, änderst du ihn in Deutsch, Französisch und Italienisch. Ändert sich ein Bedienweg, ziehst du die Produktdokumentation und die Anleitung nach.
7. Lege in `CHANGELOG.md` eine neue Version an, eine Patch-Stufe höher.
8. Führe die Prüfbefehle aus und eröffne den Pull Request mit `Closes #<nummer>`.

### BETA-Kennzeichnung entfernen

```
Entferne die BETA-Kennzeichnung aus dem SR-Navigator im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «BETA-Kennzeichnung entfernen».
```

Hintergrund: Während der Erprobung zeigt die Kopfzeile neben dem Produktnamen das Etikett «BETA» («BÊTA» in Französisch). Der Schalter ist das Feld `beta` in `release.config.json`. Das Käfer-Symbol daneben (Fehler melden oder Änderung vorschlagen) hängt nicht am Schalter und bleibt.

1. Lege einen Zweig ab `origin/main` an.
2. Setze in `release.config.json` das Feld `"beta"` auf `false`. Lösche weder das Feld noch den Code und die Texte des Etiketts; die Tests prüfen beide Stellungen des Schalters.
3. Streiche in `docs/sr-navigator-dokumentation.html`, Kasten «Integrierte Anleitung, Fehlermeldung & Rückmeldung», in Deutsch, Französisch und Italienisch nur den Satzteil zur Erprobung und zum Etikett. Der Satz zum Käfer-Symbol bleibt.
4. Lege in `CHANGELOG.md` eine neue Version an, eine Patch-Stufe höher, zum Beispiel mit «Die Erprobung ist abgeschlossen: Die Kopfzeile zeigt das Etikett BETA nicht mehr.» (Abschnitt «Grundregeln»).
5. Führe die Prüfbefehle aus und eröffne den Pull Request. Unter «Von der prüfenden Person zu kontrollieren» nennst du, dass die Kopfzeile nach dem Zusammenführen und der Release kein Etikett mehr zeigt und das Käfer-Symbol bleibt.

### Sicherheitsmeldung zu einem Paket

```
Prüfe die Sicherheitsmeldung zum Paket … im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «Sicherheitsmeldung zu einem Paket».
```

Hintergrund: GitHub meldet bekannte Lücken in npm-Paketen, sobald die Einstellung **Dependabot alerts** eingeschaltet ist (`MAINTAINING.md`, Abschnitt «Sicherheitsmeldungen»). Korrekturen für npm-Pakete schlägt Dependabot nicht selbst vor: `.github/dependabot.yml` nennt nur die GitHub Actions, und die automatischen Sicherheitsupdates sind ausgeschaltet. Ein Update kann die gebaute Datei verändern. Lass beides so.

1. Lege einen Zweig ab `origin/main` an und führe `npm ci` und `npm audit` aus. `npm ls <paket>` zeigt, wer das Paket verwendet.
2. Stelle fest, ob das Paket in `dist/sr-navigator.html` steckt: Laufzeitpakete stehen in `package.json` unter `dependencies`, Werkzeuge für Bau und Tests unter `devDependencies`. `build.mjs` schliesst `html2canvas`, `dompurify`, `canvg` und `core-js` aus der Datei aus.
3. Behebe die Lücke mit `npm audit fix`, nie mit `--force`. Gibt es keine Korrektur ohne `--force`, änderst du nichts und antwortest der Fachperson, was das Paket tut, woher seine Eingaben kommen und ob Nutzende betroffen sind.
4. Ändert sich ein Laufzeitpaket, verlangt `scripts/check-version.mjs` eine neue Version, eine Patch-Stufe höher.
5. Führe die Prüfbefehle aus und eröffne den Pull Request.

### Pull Request von Dependabot bearbeiten

```
Bearbeite den Pull Request von Dependabot #… im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «Pull Request von Dependabot bearbeiten».
```

Hintergrund: Dependabot sucht einmal im Monat neue Versionen der GitHub Actions und schlägt sie in einem gemeinsamen Pull Request vor (`.github/dependabot.yml`). Die Workflows nennen nur die Hauptversion, zum Beispiel `@v7`. Ein Pull Request enthält deshalb immer neue Hauptversionen, und diese können Eingaben ändern. Die Fachperson führt einen grünen Pull Request selbst zusammen. Diesen Auftrag gibt sie, wenn ein Lauf rot ist oder sie unsicher ist.

1. Lies den Pull Request und die Versionshinweise der aktualisierten Actions (Links im Text von Dependabot). Achte auf geänderte Eingaben, entfallene Optionen und eine neue Mindestversion von Node.js. Vergleiche sie mit den Eingaben in `.github/workflows/`.
2. Ist alles grün und unbedenklich, änderst du nichts. Antworte der Fachperson, dass sie den Pull Request zusammenführen kann, mit einem Satz zum Inhalt.
3. Braucht das Update eine Anpassung, lege einen Zweig ab `origin/main` an, übernimm die Versionen aus dem Pull Request, passe die Workflows an und eröffne einen eigenen Pull Request. Pushe nicht auf den Zweig von Dependabot. Schreibe: «Ersetzt #…; nach dem Zusammenführen #… mit **Close pull request** schliessen.» Ist der Pull Request von Dependabot schon zusammengeführt und danach «Release» oder «Fassungen» rot, gehst du gleich vor: Lies das Protokoll des roten Laufs und passe die Workflows auf deinem Zweig an.
4. «CI» verwendet nur `checkout`, `setup-node` und `upload-artifact`. Die Actions für die Projektseite laufen erst in «Release», jene für den Zwischenspeicher erst in «Fassungen». Schreibe deshalb unter «Von der prüfenden Person zu kontrollieren», dass sie nach dem Zusammenführen «Release» von Hand startet (`MAINTAINING.md`, Abschnitt «Pull Requests von Dependabot», Schritt 3).

## Beschreibung des Pull Requests

Die prüfende Person ist eine Fachperson ohne GitHub-Erfahrung. Sie liest die Beschreibung im Browser und entscheidet danach über das Zusammenführen. Die Vorlage `.github/pull_request_template.md` gibt die Abschnitte vor:

1. **Ausgangslage:** Welches Problem gab es, für wen, und wer hat den Auftrag gegeben (Issue, Entwurf)? Ohne Fachjargon.
2. **Änderungen:** Was sich für Nutzende und für die pflegende Person ändert, in ganzen Sätzen. Nenne Dateinamen nur, wo sie beim Prüfen helfen.
3. **Von der prüfenden Person zu kontrollieren:** Was die Person im Browser ansehen oder entscheiden soll, als nummerierte Schritte mit den Namen der Knöpfe, zum Beispiel «Öffne **Files changed** und lies `CHANGELOG.md`». Nenne ausserdem, was nach dem Zusammenführen geschieht (zum Beispiel neue Release, Aktualisierung der Projektseite).
4. **Testing:** Welche Prüfbefehle mit welchem Ergebnis gelaufen sind und was du nicht prüfen konntest (zum Beispiel Firefox und Edge, die Projektseite auf GitHub Pages).
5. **Risiko:** Was schlimmstenfalls passiert und woran die Person es merkt.
6. **Rückgängig machen:** Wie sich die Änderung zurücknehmen lässt, meist: den zusammengeführten Pull Request auf GitHub über **Revert** rückgängig machen und danach eine neue Version veröffentlichen.

Am Ende steht genau eine dieser Zeilen:

- `Produktdokumentation: nachgeführt`
- `Produktdokumentation: nicht betroffen, weil …` (mit Grund, zum Beispiel «nur Tests geändert»)
