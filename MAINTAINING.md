# Pflegeanleitung

Diese Anleitung richtet sich an die Person, die den SR-Navigator pflegt. Ausser dem «Einbau von Hand» verlangt sie nur einen Browser und ein GitHub-Konto mit Schreibrecht im Repository.

Was Programmcode oder Node.js verlangt, erledigt ein Agent (ein KI-Werkzeug wie Claude Code im Browser oder Codex mit angebundenem Repository). Du kopierst einen der Aufträge aus [`AGENTS.md`](AGENTS.md), Abschnitt «Abläufe», gibst ihn dem Agenten und prüfst danach seinen Pull Request (Änderungsvorschlag auf GitHub).

## Neue Version veröffentlichen

GitHub testet, baut und veröffentlicht den Navigator. Du änderst eine einzige Datei: Die Version steht nur im obersten Abschnitt von `CHANGELOG.md`. Der Bau setzt sie im Navigator, auf der Projektseite und in der Produktdokumentation ein.

1. Öffne im Repository die Datei [`CHANGELOG.md`](CHANGELOG.md) und klicke auf den Stift.
2. Füge über dem bisher obersten Abschnitt einen neuen ein. Die Überschrift nennt die neue Version und in Klammern das ausgeschriebene Datum. Darunter steht je Änderung eine Zeile mit `- `:

   ```
   ## 1.3.1 (2. Dezember 2026)

   - Erste Änderung in einem Satz, verständlich für Nutzende.
   - Zweite Änderung.
   ```

   Der Abschnitt wird zum Text der Release. Welche Zahl du erhöhst, zeigt die Tabelle weiter unten.
3. Wähle **Commit changes**, dann **Create a new branch** und **Propose changes**.
4. Eröffne den Pull Request mit **Create pull request**. Der Workflow «CI» (automatischer Ablauf für die Prüfung, kurz für Continuous Integration) prüft die Änderung. Ist im Job «Checks, core tests and build» der Schritt «Check version, changelog and release settings» rot, stimmt der neue Abschnitt nicht. Die Meldung nennt die Zeile und die erwartete Form.
5. Führe den Pull Request zusammen, sobald der Lauf grün ist.

Der Workflow «Release» legt danach die Release `v1.3.1` an und aktualisiert die Projektseite. Ab dann zeigen alle Navigatoren mit älterer Version den Hinweis auf die neue Datei.

Welche Zahl du erhöhst:

| Änderung | Beispiel |
| --- | --- |
| Korrektur oder neue Fassung eines eingebetteten Erlasses | `1.3.0` wird `1.3.1` |
| Neue Funktion oder neuer eingebetteter Erlass | `1.3.0` wird `1.4.0` |
| Umbau, nach dem alte Projektdateien nicht mehr laden | `1.3.0` wird `2.0.0` |

## Prüfen, ob die Veröffentlichung geklappt hat

1. Öffne im Repository **Actions**. Der Lauf «Release» ist grün.
2. Öffne **Releases**. Die neue Version steht zuoberst und trägt die Datei `sr-navigator.html`.
3. Öffne die [Projektseite](https://sem-sgg.github.io/sr-navigator/). Sie nennt die neue Version.
4. Öffne die [Produktdokumentation](https://sem-sgg.github.io/sr-navigator/dokumentation.html). Die Kopfzeile nennt dieselbe Version.

## Produktdokumentation ändern

Text und Bilder der Produktdokumentation liegen getrennt. Der Bau setzt daraus die eine Datei zusammen, die auf der Projektseite steht. Eine neue Version braucht es dafür nicht.

**Text ändern:**

1. Öffne die Datei [`docs/sr-navigator-dokumentation.html`](docs/sr-navigator-dokumentation.html) und klicke auf den Stift.
2. Suche die Stelle mit **Ctrl+F**. Jeder Text steht dreimal: in Deutsch (`lang-de`), Französisch (`lang-fr`) und Italienisch (`lang-it`). Ändere alle drei.
3. Lass die Angaben in doppelten geschweiften Klammern stehen, zum Beispiel `{{VERSION}}`. Der Bau setzt dort die Version aus `CHANGELOG.md`, das Symbol, die Schriften, den Datenstand, die Zahl der Fassungen, Einheiten und Verweise und die Tabelle der eingebetteten Erlasse ein. Diese Angaben stimmen deshalb auch nach einem Einbau neuer Fassungen, ohne dass du etwas änderst.
4. Wähle **Commit changes**, dann **Create a new branch** und **Propose changes**, und eröffne den Pull Request.

**Bild ersetzen:** Öffne den Ordner [`docs/dokumentation/`](docs/dokumentation) und wähle **Add file** → **Upload files**. Das neue Bild trägt genau den Namen des bisherigen, zum Beispiel `overview-de.webp`. Die Endung am Schluss des Namens nennt die Sprache.

**Vorschau vor dem Zusammenführen:** Öffne im Pull Request den Lauf «CI» und lade unten unter **Artifacts** die Datei `sr-navigator` herunter. Entpacke sie und öffne `site/dokumentation.html`.

Nach dem Zusammenführen stellt der Workflow «Release» die Seite neu bereit. Grössere Änderungen gibst du einem Agenten.

## Wenn ein Lauf rot ist

1. Öffne unter **Actions** den roten Lauf und darin den roten Schritt. Die letzten Zeilen nennen den Fehler.
2. Häufige Ursachen:

| Meldung | Ursache | Behebung |
| --- | --- | --- |
| `CHANGELOG.md, Zeile …: Die oberste Überschrift … hat nicht die Form` | Tippfehler in der Überschrift des neuen Abschnitts | Überschrift genau in der Form `## 1.3.1 (2. Dezember 2026)` schreiben |
| `CHANGELOG.md, Zeile …: Die oberste Version … ist nicht höher als` | Die Nummer ist nicht erhöht oder vertippt, oder der neue Abschnitt steht nicht zuoberst | Nummer berichtigen oder den Abschnitt nach oben verschieben |
| `CHANGELOG.md, Zeile …: Der Abschnitt … ist leer` | Unter der Überschrift fehlt der Text | Mindestens eine Zeile mit `- ` ergänzen |
| `docs/sr-navigator-dokumentation.html …` oder `docs/dokumentation/…` | In der Produktdokumentation fehlt ein Bild oder ein Platzhalter, ein Platzhalter ist beschädigt oder eine Version steht fest im Text | Die Meldung nennt Stelle und Behebung. Abschnitt «Produktdokumentation ändern» |
| Fehler im Schritt «Deploy to GitHub Pages (third attempt)» | Projektseite ist nicht eingerichtet, oder GitHub hatte einen vorübergehenden Aussetzer, zum Beispiel `No artifacts named "github-pages" were found` | Der Lauf versucht das Bereitstellen selbst bis zu dreimal. Ist nur ein früherer Versuch rot markiert und der Lauf grün, ist nichts zu tun. Ist der Lauf rot, prüfe den Abschnitt «Einmalige Einrichtung». Ist die Projektseite eingerichtet, starte den Lauf neu: im roten Lauf über **Re-run failed jobs** oder wie in Punkt 3 über **Run workflow**. |
| `Die Version … ist nicht höher als auf main` | Der Pull Request ändert den Navigator oder die eingebetteten Daten, in `CHANGELOG.md` fehlt aber ein Abschnitt mit höherer Version. Ohne ihn veröffentlicht der Workflow «Release» die Änderung nicht. | Abschnitt ergänzen, wie unter «Neue Version veröffentlichen». Bei einem Pull Request, der eine Änderung mit **Revert** zurücknimmt, muss die Nummer höher sein als die zuletzt veröffentlichte. Hat ein Agent den Pull Request eröffnet, gib ihm die Meldung. |
| Ein Test schlägt fehl | Die Änderung hat ein Verhalten verändert | Änderung zurücknehmen oder berichtigen |
| Lauf «Fassungen» rot, Pull Request ist ein Entwurf | Einbau, Prüfung oder Test gescheitert | Abschnitt «Wenn der Pull Request ein Entwurf ist» |
| `Nicht geprüft: …` oder `Kein Erlass liess sich prüfen` | Fedlex hat zu mindestens einem Erlass dreimal nicht oder unvollständig geantwortet. Der Lauf baut dann nichts ein, weil ihm eine neue Fassung entgehen könnte. | Workflow «Fassungen» später über **Run workflow** neu starten |
| `Antwort von Fedlex unvollständig: …` | Die Liste der Fassungen ist leer, oder es fehlt eine bekannte Fassung, deren Datum erreicht ist. Meist ist das ein vorübergehender Aussetzer. Eine künftige Fassung darf fehlen: Fedlex kann sie zurückziehen oder verschieben. | Workflow «Fassungen» später neu starten. Bleibt die Meldung am nächsten Tag, öffne den Erlass auf Fedlex. Führt Fedlex die genannte Fassung dort nicht mehr, gib einem Agenten die Meldung: Die Bibliothek ist dann von Hand neu zu bauen (Unterabschnitt «Einbau von Hand», Einzelschritte 1 bis 6). |
| `Auf dem Zweig fassungen/einbau liegt eine Änderung von Hand` | Jemand hat den Pull Request des Workflows bearbeitet, und Fedlex führt inzwischen weitere Fassungen. Der Workflow überschreibt die Bearbeitung nicht. | Offenen Pull Request prüfen und zusammenführen, danach den Workflow «Fassungen» über **Run workflow** neu starten. Die Meldung nennt das Vorgehen auch für die übrigen Fälle. |
| `… liess sich nicht zuweisen` (Warnung, der Lauf bleibt grün) | Das Konto aus `FASSUNGEN_ZUSTAENDIG` ist falsch geschrieben oder hat keinen Zugriff auf das Repository | Abschnitt «Zeitgesteuerter Lauf: Übergabe, Verspätung, Start von Hand», Schritt 4 der Übergabe |
| Am Montag ist kein Lauf «Fassungen» erschienen | GitHub hat den zeitgesteuerten Lauf verzögert, ausgelassen oder abgeschaltet | Abschnitt «Zeitgesteuerter Lauf: Übergabe, Verspätung, Start von Hand» |
| `Rohdaten von Fedlex nicht geladen` | Fedlex war nicht erreichbar oder hat eine unvollständige oder falsche Datei geliefert. Im zweiten Fall nennt die Meldung die Adresse der Datei und den Grund, zum Beispiel `Datei unvollständig (Ende fehlt)` oder `falsche Sprache (fr statt de)`. Solche Dateien speichert der Lauf nicht. | Workflow «Fassungen» später über **Run workflow** neu starten; er lädt die Datei neu. Bleibt der Fehler bei derselben Datei am nächsten Tag, ist sie auf Fedlex selbst fehlerhaft. Melde das Fedlex mit der Adresse der Datei. |
| `GitHub Actions is not permitted to create or approve pull requests` | Einstellung für Pull Requests fehlt | Abschnitt «Einmalige Einrichtung», Schritte 4 und 5 |
| Im Pull Request des Workflows fehlt **Approve workflows to run**, und kein Lauf «CI» erscheint | GitHub hat zum Pull Request keinen Lauf angelegt | Im Pull Request **Close pull request** und danach **Reopen pull request** wählen. Das startet «CI». |

3. Starte einen abgebrochenen Lauf «Release» unter **Actions** über **Run workflow** neu. Er holt nach, was fehlt, und legt nichts doppelt an.

## Neue Fassung einbauen

Der Workflow «Fassungen» fragt Fedlex jeden Montag ab. Findet er eine neue Fassung oder eine ersetzte Datei eines eingebetteten Erlasses, eröffnet er das Issue «Neue Fassungen auf Fedlex». Danach baut er die Fassung ein und eröffnet einen Pull Request, zum Beispiel «SR-Navigator 1.3.2: VZAE-Fassung vom 1. Oktober 2026 nachgeführt». Du prüfst den Pull Request und führst ihn zusammen. Der Workflow «Release» veröffentlicht danach die neue Version.

Der Workflow weist dir das Issue und den Pull Request zu. GitHub benachrichtigt dich darüber. Bleibt der Pull Request offen, erinnert dich der Lauf am folgenden Montag mit einem Kommentar und danach jede Woche. Wem der Workflow zuweist, steht im Abschnitt «Zeitgesteuerter Lauf: Übergabe, Verspätung, Start von Hand».

Nutzende können neue Fassungen im Navigator selbst über **Aktualisieren** laden. Der feste Einbau erspart ihnen diesen Schritt.

### Pull Request prüfen und zusammenführen

1. Öffne im Repository **Pull requests** und darin den Pull Request des Workflows. Er stammt von `github-actions` und liegt auf dem Zweig `fassungen/einbau`.
2. Lies den Abschnitt «Befund». Er zeigt dieselbe Tabelle wie das Issue.
3. Lies den Abschnitt «Was sich ändert». Er nennt je Erlass den neuen oder ersetzten Stand und je Sprache die geänderten Bestimmungen. «Neu gefasst mit gleichem Wortlaut» heisst: Der Änderungserlass fasst den Teil neu, der Text bleibt gleich. Bei einer ersetzten Datei stehen die bisherige und die neue Datei mit Grösse dabei, darunter der geänderte Wortlaut «bisher» und «neu» mit den geänderten Wörtern in Fettschrift.
4. Prüfe die Abschnitte «Prüfberichte», «Übrige Erlasse und Stände» und «Tests». Woran du einen guten Pull Request erkennst, steht unten.
5. Gib den Lauf «CI» frei: Unten im Pull Request steht «Some checks are waiting for approval». Wähle dort **Approve workflows to run**. Nach einigen Minuten zeigt der Pull Request «CI / Tests and build» mit grünem Haken. Dieser Eintrag fasst alle Teile der Prüfung zusammen; ist er rot, steht der Grund im roten Eintrag daneben. GitHub verlangt diese Freigabe, weil der Pull Request von einem Workflow stammt. Die Freigabe wiederholt die bereits gelaufenen Tests aus dem Abschnitt «Tests» auf dem Stand des Pull Requests (ohne die Tests mit den Rohdaten von Fedlex). Fehlt **Approve workflows to run** und erscheint kein Lauf «CI», wähle unten **Close pull request** und danach **Reopen pull request**. Das startet «CI».
6. Lies den Abschnitt «Text im Changelog». Er wird zum Text der Release. Du darfst ihn verbessern, zum Beispiel um die geänderte Bestimmung: Öffne **Files changed**, bei `CHANGELOG.md` das Menü **…** und **Edit file**. Speichere mit **Commit changes** im selben Zweig. Der Workflow überschreibt deine Änderung nicht. Führe den Pull Request danach bald zusammen: Kommen auf Fedlex weitere Fassungen dazu, wartet der Workflow mit dem Einbau, bis dieser Pull Request erledigt ist.
7. Wähle **Merge pull request** und **Confirm merge**. Der Pull Request schliesst das Issue.
8. Prüfe die Veröffentlichung wie im Abschnitt «Prüfen, ob die Veröffentlichung geklappt hat».

Ein guter Pull Request erfüllt diese Punkte:

- Er ist kein Entwurf und beginnt nicht mit «Nicht zusammenführen».
- Die Version steigt um eins in der letzten Stelle, zum Beispiel von `1.3.1` auf `1.3.2`.
- «Was sich ändert» nennt nur die Erlasse und Stände aus dem Befund.
- Unter «Prüfberichte» zeigt jede Zeile «bestanden» oder «Hinweis». Ein Hinweis heisst: Die Zahl ist gestiegen, und `data/VALIDATION.md` begründet jeden Fall einzeln. Bei einer neuen Fassung kommt das vor.
- Unter «Übrige Erlasse und Stände» steht keine Warnung. Ein Hinweis zu Metadaten, zum Beispiel zu laufenden Vorhaben, ist unbedenklich.
- Unter «Tests» zeigt jede Zeile «bestanden».

Als bestanden gelten diese Prüfungen:

| Prüfung | bestanden, wenn |
| --- | --- |
| Wortlaut vollständig | Abdeckung 100 % in jedem Erlass, Stand und jeder Sprache |
| Fussnoten vollständig | keine fehlende Fussnote |
| Impact-Einträge ohne Änderung | keiner offen |
| Schlüsselwechsel | nicht mehr als vorher |
| Unerlaubtes Markup | keines |
| Laden über Fedlex-Abfragen = Bau | keine Abweichung |

Änderungen ohne Beleg, Sprachausnahmen und der echte Abruf eines nicht eingebetteten Erlasses ergeben höchstens einen Hinweis.

### Wenn der Pull Request ein Entwurf ist

Scheitert der Einbau, eine Prüfung oder ein Test, eröffnet der Workflow den Pull Request als Entwurf. Der Text beginnt mit «Nicht zusammenführen» und nennt die Gründe. Der Lauf «Fassungen» ist rot.

1. Führe den Entwurf nicht zusammen.
2. Lies die Gründe am Anfang des Pull Requests. Bei einem fehlgeschlagenen Test nennt der Abschnitt «Tests» jeden roten Test mit Fehlermeldung. **Protokoll des Laufs** führt zur vollständigen Ausgabe.
3. Liegt die Ursache bei Fedlex oder im Netz, zum Beispiel `fetch failed` oder `SPARQL 503`, starte den Workflow «Fassungen» unter **Actions** über **Run workflow** neu. Er baut den Einbau neu und aktualisiert den Pull Request.
4. Bleibt der Fehler, kopiere diesen Auftrag für einen Agenten und ersetze `…` durch die Nummer des Pull Requests:

   ```
   Der Einbau der neuen Fassungen ist gescheitert. Pull Request #… im Repository SEM-SGG/sr-navigator ist ein Entwurf: Bring ihn in Ordnung. Halte dich an AGENTS.md, Ablauf «Gescheiterter Einbau neuer Fassungen».
   ```

   Der Agent sucht die Ursache, behebt sie und eröffnet dazu einen eigenen Pull Request. Die neuen Fassungen baut er nicht selbst ein. In der Beschreibung nennt er die Ursache und was du kontrollieren sollst.
5. Prüfe den Pull Request des Agenten und führe ihn zusammen. Lass den Entwurf offen.
6. Starte den Workflow «Fassungen» unter **Actions** über **Run workflow** neu. Er baut die Fassungen mit der Korrektur neu ein und macht aus dem Entwurf einen fertigen Pull Request. Prüfe ihn wie im Abschnitt «Pull Request prüfen und zusammenführen». Bleibt er ein Entwurf, beginne wieder bei Schritt 2.
7. Steht kein Agent zur Verfügung, baut eine Person mit Node.js die Fassung von Hand ein (Unterabschnitt «Einbau von Hand»).

Ein offener Pull Request mit demselben Befund bleibt beim nächsten Lauf unverändert. Ein Entwurf nach einem Fehler wird bei jedem Lauf neu gebaut. Führt Fedlex inzwischen weitere Fassungen, baut der Lauf alle ein und überschreibt den Zweig. Hast du den Zweig bearbeitet, überschreibt er ihn nicht: Der Lauf endet rot, und ein Kommentar im Pull Request nennt das Vorgehen.

Eröffnet der Workflow das Issue, aber keinen Pull Request, ist schon das Laden der Rohdaten gescheitert. Starte den Workflow später über **Run workflow** neu. Bleibt der Fehler, hilft die Zeile «Rohdaten von Fedlex nicht geladen» im Abschnitt «Wenn ein Lauf rot ist».

Mit **Run workflow** und dem Schalter **Probelauf** prüfst du den Ablauf, ohne ein Issue zu eröffnen. Der Pull Request ist dann ein Entwurf mit «Probelauf:» im Titel. Schliesse ihn nach der Durchsicht.

### Einbau von Hand

Diesen Weg geht eine Person mit Node.js auf ihrem Gerät, wenn der Workflow die Fassungen nicht einbauen kann. `node scripts/apply-fassungen.mjs` führt die Schritte 2 bis 4 in einem Lauf aus und fügt den Abschnitt mit der neuen Version in `CHANGELOG.md` ein. Die Einzelschritte:

1. Klone das Repository und führe `npm ci` aus.
2. Lade die Rohdaten des Erlasses, hier am Beispiel der VZAE:

   ```
   node scripts/fetch-raw.mjs cc/2007/759
   node scripts/fetch-meta.mjs cc-2007-759
   ```

   Für den vollen Testlauf brauchst du die Rohdaten aller fünf Erlasse. Die Befehle stehen im README.

   Meldet das Issue eine ersetzte Datei, führt Fedlex für einen bekannten Stand eine neue Datei-Adresse, zum Beispiel `…-20261001-it-xml-1.xml` statt `…-20261001-it-xml.xml`. `fetch-raw.mjs` vergleicht dazu jede Adresse bei Fedlex mit der Adresse in `raw/<werk>/versions.json`. Es lädt nur Dateien neu, deren Adresse abweicht oder deren Inhalt unvollständig oder falsch ist. Ersetzte Dateien meldet es mit alter und neuer Adresse und Grösse, zum Beispiel `ersetzt 20261001_it.xml: …-xml.xml (348694 Bytes) -> …-xml-1.xml (348377 Bytes)`. Die übrigen Dateien bleiben liegen. Fehlt `versions.json`, lädt das Skript nur fehlende Dateien und nennt die übrigen unter «ohne Vergleich».

   - Sichere die betroffenen Dateien vor dem Lauf, wenn du alten und neuen Text vergleichen willst. Das Skript überschreibt sie.
   - `fetch-meta.mjs` meldet danach «abweichende Datei-URLs: 0». Eine andere Zahl heisst: Die Rohdaten passen nicht zu den Metadaten. Führe dann beide Befehle erneut aus.
3. Baue die Bibliothek: `node scripts/build-data.mjs`. Nach einer ersetzten Datei vergleichst du die neue `data/library.json` mit der Fassung im Repository (`git show HEAD:data/library.json`). Ändern dürfen sich nur das betroffene Werk und der betroffene Stand, dazu Datumsangaben, Datei-Adressen und die Angabe `generator` des Stands.
4. Erzeuge die Prüfberichte: `node scripts/validate.mjs` und `node scripts/validate-refs.mjs`. Lies `data/VALIDATION.md` und `data/VALIDATION_REFS.md`.
5. Führe `npm run test:core` und `npm run test:app` aus.
6. Füge zuoberst in `CHANGELOG.md` einen Abschnitt mit der neuen Version ein und eröffne einen Pull Request. Hast du `apply-fassungen.mjs` verwendet, steht der Abschnitt schon dort.
7. Schliesse das Issue nach der Release.

## Zeitgesteuerter Lauf: Übergabe, Verspätung, Start von Hand

Der Workflow «Fassungen» startet von selbst am Montagmorgen. GitHub führt ihn auf das Konto der Person aus, die ihn zuletzt eingerichtet oder wieder eingeschaltet hat. Nur diese Person erhält die Fehlermail. Verlässt sie die Organisation, läuft der Workflow weiter, aber die Fehlermails gehen weiter an sie.

**Bei der Übergabe an eine Nachfolge** (am besten vor dem Austritt der bisherigen Person):

1. Die neue zuständige Person meldet sich mit ihrem eigenen Konto bei GitHub an. Sie braucht Schreibrecht auf das Repository `SEM-SGG/sr-navigator`.
2. Unter ihrem Profilbild → **Settings** → **Notifications** → **GitHub Actions** schaltet sie **Email** ein und wählt **Only notify for failed workflows**.
3. Im Repository öffnet sie **Actions** und wählt links den Workflow «Fassungen». Sie klickt rechts auf **…** → **Disable workflow** und gleich danach auf **Enable workflow**. Ab jetzt erhält sie die Fehlermails. Ausserdem weist der Workflow ihr das Issue und den Pull Request zu.
4. Soll eine andere Person als diese die Zuweisungen und Erinnerungen erhalten, legt eine Person mit Admin-Recht eine Variable an: **Settings** → **Secrets and variables** → **Actions** → Reiter **Variables** → **New repository variable**, Name `FASSUNGEN_ZUSTAENDIG`, Wert der Name des GitHub-Kontos ohne `@`. Das Konto braucht Zugriff auf das Repository. Gibt es die Variable schon, passe ihren Wert an.
5. Ist noch ein Issue oder Pull Request offen, ändere die Zuweisung dort rechts unter **Assignees**. Der Workflow ändert eine bestehende Zuweisung nicht.

**Wenn der Lauf ausbleibt:** GitHub startet zeitgesteuerte Läufe oft mehrere Stunden zu spät, an manchen Tagen auch gar nicht. Warte bis Dienstagmorgen. Fehlt der Lauf dann noch, starte ihn von Hand: **Actions** → Workflow «Fassungen» wählen → rechts **Run workflow** → Branch `main` lassen, Schalter **Probelauf** aus lassen → **Run workflow**. Ein Lauf von Hand eröffnet keine doppelten Issues oder Pull Requests: Er aktualisiert das offene Issue «Neue Fassungen auf Fedlex». Einen offenen Pull Request des Workflows lässt er stehen oder baut ihn neu, statt einen zweiten zu eröffnen.

**Wenn GitHub den Workflow abgeschaltet hat:** Bei öffentlichen Repositories schaltet GitHub zeitgesteuerte Workflows nach 60 Tagen ohne Aktivität im Repository ab. Zeigt **Actions** einen entsprechenden Hinweis, wähle den Workflow «Fassungen» und klicke **Enable workflow**. Wer das tut, erhält ab dann die Fehlermails.

## Sicherheitsmeldungen

GitHub kann bekannte Lücken in den verwendeten npm-Paketen melden. Eine Person mit Admin-Recht schaltet das einmal ein: Abschnitt «Einmalige Einrichtung», Schritt 6. Die Meldungen stehen danach unter **Security** und dort unter **Dependabot**.

Die meisten Pakete dienen nur dem Bau und den Tests. Eine Lücke darin betrifft die Datei `sr-navigator.html` nicht und eilt nicht. Kopiere für jede neue Meldung diesen Auftrag für einen Agenten und ersetze `…` durch den Namen des Pakets:

```
Prüfe die Sicherheitsmeldung zum Paket … im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «Sicherheitsmeldung zu einem Paket».
```

Der Agent behebt die Lücke in einem Pull Request oder erklärt, warum es noch keine Korrektur gibt. In diesem Fall kannst du die Meldung mit **Dismiss alert** und dem Grund **Risk is tolerable to this project** schliessen.

**Bekannt seit Dezember 2026:** Zum Paket `domutils` gibt es Meldungen ohne verfügbare Korrektur. Es steckt in `linkedom`, dem Werkzeug, das beim Einbau und in den Tests die Dateien von Fedlex liest. Die Lücken können ein Programm mit absichtlich tief verschachtelten Dokumenten verlangsamen oder abbrechen. Hier liest es nur Dateien von Fedlex, und im Navigator steckt es nicht.

## Pull Requests von Dependabot

Unter **Pull requests** erscheint höchstens einmal im Monat ein automatischer Änderungsvorschlag vom Absender `dependabot`. **Das ist normaler Unterhalt und kein Hinweis auf einen Fehler im SR-Navigator.**

Dependabot ist der Aktualisierungsdienst von GitHub. Er schlägt neue Versionen der verwendeten **GitHub Actions** vor, der Bausteine für die Workflows «CI», «Release» und «Fassungen». GitHub schaltet alte Bausteine irgendwann ab; mit den Updates laufen die Workflows weiter. Gibt es nichts Neues, erscheint kein Pull Request. Am Navigator ändert sich dadurch nichts, und eine neue Version braucht es nicht.

So gehst du vor:

1. Öffne den Pull Request. Sein Titel beginnt mit «GitHub Actions:», der Text darunter ist englisch.
2. Sind alle Prüfungen unten im Pull Request grün, wähle **Merge pull request** und **Confirm merge**.
3. Starte danach unter **Actions** den Workflow «Release» über **Run workflow** und lass Branch `main` stehen. Der Lauf stellt die Projektseite mit den neuen Bausteinen neu bereit und legt keine neue Version an. Dieser Schritt ist nötig, weil «CI» die Bausteine für die Projektseite nicht verwendet.
4. Der Workflow «Fassungen» läuft am nächsten Montag von selbst. Prüfe danach unter **Actions**, ob er grün ist.

Ist eine Prüfung oder einer dieser Läufe rot, oder bist du unsicher, kopiere diesen Auftrag für einen Agenten und ersetze `…` durch die Nummer des Pull Requests ohne `#`. Ist der Pull Request noch offen, führe ihn vorher nicht zusammen. Ein paar Tage Verzug schaden nicht.

```
Bearbeite den Pull Request von Dependabot #… im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «Pull Request von Dependabot bearbeiten».
```

## BETA-Kennzeichnung entfernen

Während der Erprobung zeigt der Navigator in der Kopfzeile neben dem Namen das Etikett «BETA». Ist die Erprobung abgeschlossen, kopiere diesen Auftrag für einen Agenten:

```
Entferne die BETA-Kennzeichnung aus dem SR-Navigator im Repository SEM-SGG/sr-navigator. Halte dich an AGENTS.md, Ablauf «BETA-Kennzeichnung entfernen».
```

Der Agent setzt in `release.config.json` das Feld `beta` auf `false`, passt die Produktdokumentation an, legt in `CHANGELOG.md` eine neue Version an und eröffnet einen Pull Request. Prüfe ihn und führe ihn zusammen. Der Workflow «Release» veröffentlicht danach die neue Version ohne Etikett. Das Käfer-Symbol für Meldungen bleibt.

## Einstellungen

Die Datei `release.config.json` steuert Adressen und Versionsprüfung. Nach einer Änderung braucht es eine neue Version.

| Feld | Bedeutung |
| --- | --- |
| `repoUrl` | Adresse des Repositorys, Form `https://github.com/<besitzer>/<repo>` |
| `asset` | Dateiname in der Release |
| `siteUrl` | Adresse der Projektseite, Form `https://<besitzer>.github.io/<repo>/` |
| `manifest` | Name der Versionsangabe auf der Projektseite |
| `contact` | Funktionsadresse für Rückmeldungen ohne GitHub-Konto (Ansicht **Info** und Projektseite) |
| `beta` | `true` zeigt in der Kopfzeile neben dem Namen das Etikett «BETA» (Erprobung), `false` blendet es aus. Das Käfer-Symbol für Meldungen bleibt in beiden Fällen. Ablauf: «BETA-Kennzeichnung entfernen» |
| `checkEveryHours` | Abstand zwischen zwei Suchen beim Start, in Stunden |
| `snoozeDays` | Tage, um die «Später erinnern» den Hinweis zurückstellt |
| `remindAfterDays` | Alter der Datei in Tagen, ab dem der Navigator ohne erreichbare Versionsangabe erinnert |

Bereits verteilte Dateien behalten die alten Adressen. Nach einer Übertragung des Repositorys leitet GitHub die Adressen unter `github.com` weiter, die Projektseite unter `github.io` nicht. Ältere Navigatoren erinnern dann nach dem Alter der Datei, und ihr Download-Link funktioniert weiter.

## Einmalige Einrichtung

1. Öffne im Repository **Settings**, dann **Pages**.
2. Wähle unter **Build and deployment** bei **Source** den Eintrag **GitHub Actions**.
3. Starte unter **Actions** den Workflow «Release» über **Run workflow**.
4. Öffne **Settings**, dann **Actions** und **General**.
5. Setze unter **Workflow permissions** das Häkchen bei **Allow GitHub Actions to create and approve pull requests** und wähle **Save**. Ohne diese Einstellung eröffnet der Workflow «Fassungen» keinen Pull Request.
6. Öffne **Settings**, dann **Advanced Security** (früher **Code security**), und schalte **Dependabot alerts** ein. Lass **Dependabot security updates** ausgeschaltet. **Dependabot version updates** steuert die Datei `.github/dependabot.yml`; dort stellst du nichts um. Was mit den Meldungen geschieht, steht im Abschnitt «Sicherheitsmeldungen».

Ist das Häkchen in Schritt 5 ausgegraut, sperrt die Organisation die Einstellung. Eine Person mit Admin-Recht in der Organisation setzt dasselbe Häkchen zuerst dort: Organisation **SEM-SGG**, **Settings**, **Actions**, **General**, **Workflow permissions**. Danach lässt es sich im Repository setzen.
