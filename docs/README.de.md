<p align="center"><img src="../store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

[English](../README.md) · [Türkçe](README.tr.md) · **Deutsch** · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Polski](README.pl.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [简体中文](README.zh-CN.md)

Free Games Unlocker füllt deine Bibliothek automatisch mit dem, was Epic Games Store, Fab, Steam, GOG, IndieGala, Prime Gaming und itch.io verschenken. Du musst nicht mehr jede Woche sieben Stores durchsehen und jedes Angebot einzeln anklicken.

<p align="center">
  <img src="../store/screenshots/de/1-one-button.png" width="49%" alt="">
  <img src="../store/screenshots/de/2-automatic.png" width="49%" alt="">
  <img src="../store/screenshots/de/4-no-cost.png" width="49%" alt="">
  <img src="../store/screenshots/de/3-settings.png" width="49%" alt="">
</p>

## Was hinzugefügt wird

- **Epic Games Store**: die wöchentlichen und täglichen Gratisspiele, dauerhaft kostenlose Titel und DLCs
- **Fab**, der Asset-Marktplatz für die Unreal Engine und andere Engines: zeitlich begrenzte Angebote und alle weiteren Assets, die nichts kosten
- **Steam**: Spiele und DLCs, die du während einer Aktion kostenlos bekommst und behalten darfst, sowie Free-to-play-Titel
- **GOG**: Aktionen und die Spiele, die immer nichts kosten
- **IndieGala**: die Spiele, die dort verschenkt werden
- **Prime Gaming**: die Spiele, die in einer Amazon-Prime-Mitgliedschaft enthalten sind, wenn du eine hast
- **itch.io**: kostenpflichtige Spiele mit 100 % Rabatt, wenn der Entwickler das Behalten erlaubt

Standardmäßig wird alles hinzugefügt, was nichts kostet. Mit der Zeit können das Tausende Titel werden. Wenn du nur die zeitlich begrenzten Aktionen willst, wähle das in den Einstellungen.

## So funktioniert es

- Die Erweiterung nutzt die Konten, bei denen du in diesem Browser schon angemeldet bist. Sie fragt nie nach deinem Passwort und liest es auch nicht.
- Sie läuft, wenn der Browser geöffnet wird, danach alle paar Stunden und wenn eine neue Aktion beginnt. Nach der Installation erklärt eine Seite, was die Erweiterung verwendet; der erste Lauf startet, wenn du zustimmst.
- Die Stores werden gleichzeitig im Hintergrund abgearbeitet. Tabs öffnen sich nur bei Bedarf, alle in einer Tabgruppe. Eine Schaltfläche startet oder stoppt alles.
- Bei Humble Bundle holt die Erweiterung nichts, sondern sagt dir nur, wenn dort ein Spiel verschenkt wird; holen musst du es selbst. Das ist anfangs ausgeschaltet, weil die Website keine automatischen Werkzeuge erlaubt.

## Installation

1. Lade dieses Repository herunter (**Code → Download ZIP**) und entpacke es in einen Ordner, den du behältst. Der Browser lädt die Erweiterung von dort; verschiebe oder lösche den Ordner danach nicht.
2. Öffne `chrome://extensions` (in Edge `edge://extensions`) und schalte den **Entwicklermodus** ein.
3. Klicke auf **Entpackte Erweiterung laden** und wähle den Ordner, in dem `manifest.json` liegt.
4. Melde dich im selben Browser bei den Stores an, die du nutzt: [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home), [itch.io](https://itch.io/login).
5. Die Einstellungsseite öffnet sich von selbst und erklärt, was die Erweiterung verwendet. Mit **Zustimmen und starten** beginnt der erste Lauf.

Die Erweiterung läuft in Chrome, Edge und anderen Chromium-Browsern ab Version 116. Die Namen der Schaltflächen können je nach Browser etwas abweichen.

Zum Aktualisieren ersetzt du die Dateien im Ordner durch die neuen und klickst auf der Erweiterungsseite auf die Schaltfläche zum Neuladen (↻).

## Bedienung

- Danach läuft alles von selbst. Ein Klick auf das Symbol der Erweiterung zeigt, was gerade gratis ist, was hinzugefügt wurde und wann die nächste Prüfung ansteht.
- **Alle starten** / **Alle stoppen** steuert alle Stores zusammen, **Starten** / **Stoppen** neben einem Store nur diesen. **Pausieren** hält alles an und schaltet die automatischen Läufe ab, **Fortsetzen** macht dort weiter. Beim Anhalten schließen sich auch die Tabs.
- **Im Hintergrund ausführen** lässt sich jederzeit einschalten, auch während eines Laufs: Die Tabs schließen sich, und es geht still weiter.
- In den Einstellungen legst du unter „Was soll geholt werden?“ fest, ob alles Kostenlose oder nur die zeitlich begrenzten Aktionen geholt werden. Dort kannst du auch einzelne Stores abschalten, das Prüfintervall ändern und Grenzen pro Lauf setzen.
- Die Erweiterung gibt es in 44 Sprachen. Sie richtet sich nach der Sprache des Browsers; in den Einstellungen kannst du eine andere wählen.

### Wenn du gebraucht wirst

Die Erweiterung löst keine Captchas und gibt keine Passwörter ein. Sie hält an, zeigt **!** auf ihrem Symbol und schickt eine Benachrichtigung.

| Was ist passiert? | Was ist zu tun? |
|---|---|
| Du bist bei einem Store nicht angemeldet | Melde dich an. Die Erweiterung bemerkt das und macht von selbst weiter. |
| Captcha auf einer Kassenseite | Klicke auf die Benachrichtigung und löse es im Tab. Die Bestellung läuft dort weiter; die Erweiterung wartet 10 Minuten. |
| Lizenzvereinbarung oder Bestätigungsfenster | Stimme im Tab zu oder schalte in den Einstellungen das automatische Annehmen ein (standardmäßig aus). |
| Jugendschutz-PIN | Gib sie im Tab ein. |
| Browserprüfung („Nur einen Moment…“) | Die Erweiterung wartet etwa eine Minute. Kommt die Seite nicht durch, klicke auf die Benachrichtigung und schließe die Prüfung im Tab ab; danach geht es von selbst weiter. |
| Fab lehnt das Hinzufügen ab (401) | Füge auf fab.com einmal einen beliebigen Gratisinhalt von Hand hinzu, um die Bedingungen zu akzeptieren. |
| Ein Prime-Spiel braucht ein verknüpftes Konto | Öffne die Seite des Spiels und verknüpfe dein Konto in diesem Store einmal mit Amazon. Der nächste Lauf holt das Spiel. |
| Ein Prime-Spiel kommt mit einem Code | Das Fenster der Erweiterung zeigt den Code. Klicke auf **Einlösen**, gib ihn in diesem Store ein und klicke dann auf **Erledigt**. |
| Bei Humble Bundle wird ein Spiel verschenkt (falls eingeschaltet) | Öffne die Seite und hol es dir dort; das überlässt die Erweiterung dir. |

### Einstellungen

| Einstellung | Standard | Beschreibung |
|---|---|---|
| Was soll geholt werden? | Jedes Gratisspiel holen | Die Auswahl zählt für Epic, Fab, Steam und GOG. Bei den anderen Stores geht es nur um Gratisaktionen, daher bewirken dort beide Optionen dasselbe. |
| Beim Öffnen des Browsers starten | An | Startet alle Plattformen gemeinsam einige Sekunden, nachdem der Browser (oder sein erstes Fenster) geöffnet wurde. |
| Prüfintervall (Stunden) | 4 | Läuft außerdem von selbst, wenn eine neue Gratisaktion beginnt. Alle Plattformen laufen gleichzeitig. |
| Im Hintergrund ausführen | Aus | Arbeitet möglichst ohne Tabs. Ein Tab, der trotzdem nötig ist, bleibt in der geschlossenen Tabgruppe und kommt nicht nach vorn. |
| Arbeits-Tabs | In einer Tabgruppe | Normalerweise öffnet sich ein Tab nur, wenn es etwas hinzuzufügen gibt, und schließt sich gleich danach wieder. Epic Games, Humble Bundle und die zeitlich begrenzten Gratisinhalte auf Fab brauchen immer einen. Die andere Möglichkeit ist „Ohne Gruppe“. |
| Arbeits-Tabs in den Vordergrund holen | Aus | Sie öffnen sich standardmäßig im Hintergrund. Einschalten, um zuzusehen. |
| Epic: Gratis-DLC und Add-ons | An | Solche, die ein Hauptspiel brauchen, das du nicht besitzt, werden übersprungen und später erneut versucht. |
| Epic: Höchstens so viele Katalogeinträge pro Lauf | 15 | Der Rückstand an dauerhaft kostenlosen Spielen und DLC wird in diesem Tempo abgearbeitet. Hohe Werte können Epic zu Captchas veranlassen. |
| Vereinbarungs- und Bestätigungsfenster automatisch annehmen | Aus | Fenster an der Kasse (Epic und Fab) wie eine Lizenzvereinbarung des Publishers (EULA) oder der EU-Widerrufsverzicht werden für dich angenommen. Wenn aus, hält die Erweiterung an und fragt dich. |
| Fab: Kanal | Alle (jede Engine / jedes Format) | Wähle einen, wenn du nur Gratisinhalte für eine bestimmte Engine bzw. ein bestimmtes Format willst. |
| Steam: Höchstens so viele Lizenzen pro Lauf | 20 | Steam lässt ein Konto etwa 30 Gratislizenzen pro 1,5 Stunden hinzufügen; die Erweiterung bleibt in dieser Zeit bei höchstens 25 und wartet 1 Stunde, wenn sie das Limit erreicht. |
| GOG: Gratisaktionen holen | An | GOG verlangt dafür eine Gegenleistung: Wer eine Gratisaktion abholt, stimmt Marketing-E-Mails von GOG und seinen Partnern zu. Du kannst sie in deinem GOG-Konto abbestellen. |
| itch.io: Assets, Tools, Comics und mehr | Aus | Fügt auch Spiel-Assets, Tools, Comics, Bücher und Soundtracks hinzu. Wenn aus, nur Spiele. |
| Humble Bundle | Aus | Anfangs aus, weil diese Website keine automatischen Werkzeuge erlaubt; das Einschalten ist deine Entscheidung. Die Erweiterung sieht sich dann einmal am Tag die Store-Seite an und sagt dir, wenn ein Spiel gratis ist. Holen musst du es selbst. |

## Sicherheit und Datenschutz

- Die Erweiterung gibt kein Geld aus: Bestellt wird nur, wenn die Kasse eine Summe von 0 anzeigt oder angibt, dass der Artikel nichts kostet.
- Sie schaltet keine kostenpflichtigen Inhalte frei und umgeht keinen Schutz. Sie macht dasselbe wie die Schaltflächen der Stores.
- Auf den Store-Seiten liest sie, ob du angemeldet bist, deinen Kontonamen, was du besitzt, und den Text von Produkt- und Kassenseiten. Das nutzt sie nur, um deine Bibliothek zu füllen und dir das Ergebnis zu zeigen.
- Einstellungen, Verlauf und Protokoll bleiben in diesem Browser. An den Entwickler wird nichts gesendet; die Erweiterung kommuniziert nur mit den Websites der Stores.

Einzelheiten stehen in der [Datenschutzerklärung](../PRIVACY.md) (auf Englisch).

## Gut zu wissen

- Du brauchst ein Konto für jeden Store, den du nutzt. Fab funktioniert mit dem Epic-Games-Konto, Prime Gaming mit einem Amazon-Konto mit Prime. Stores, die du nicht nutzt, lassen sich ausschalten.
- Die Erweiterung arbeitet nur, solange der Browser geöffnet ist.
- Große Kataloge werden nach und nach hinzugefügt, Aktionen immer zuerst. Steam begrenzt, wie viele Lizenzen ein Konto in kurzer Zeit hinzufügen kann.
- Ein DLC wird übersprungen, wenn dir das nötige Hauptspiel fehlt.
- Wer bei GOG eine Aktion abholt, stimmt damit Marketing-E-Mails des Stores und seiner Partner zu. Du kannst die Aktionen abschalten.
- Was auf itch.io dauerhaft gratis ist, lässt sich nur herunterladen, nicht zur Bibliothek hinzufügen.

## Lizenz

[GPL-3.0](../LICENSE)

Dies ist ein unabhängiges Projekt. Es steht in keiner Verbindung zu Epic Games, Valve, GOG, IndieGala, Amazon, itch.io oder Humble Bundle und wird von ihnen nicht unterstützt. Die Nutzungsbedingungen der Stores erlauben automatisches Abholen möglicherweise nicht; du nutzt die Erweiterung auf eigenes Risiko.

Hinweise zur Entwicklung stehen im [englischen README](../README.md#development).
