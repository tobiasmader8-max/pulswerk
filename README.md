# Pulswerk

Liest den Amazfit Helio Strap direkt per Bluetooth aus, im Browser oder als iPhone-App. Zeigt Erholung, Schlaf, Belastung und Vitalwerte und zeichnet Aktivitäten mit dem GPS des Handys auf. Anmeldung, Live-Puls, Akku und Abruf klappen mit einem echten Helio Strap (Firmware 3.22.0.1). Beispieldaten zeigen alles auch ohne Strap.

- **Erholung:** Vergleich der Nacht mit deinem eigenen Üblichen, ab 7 Nächten. HRV, Ruhepuls und Schlaf zählen 60 zu 20 zu 20, Atmung, Temperatur und Sauerstoff ziehen nur ab. An WHOOP angelehnt, dessen Formel nicht öffentlich ist
- **Schlaf:** Phasen, Effizienz, Schlafmangel, Puls in der Nacht
- **Belastung:** 0 bis 21 aus Training und Alltag, logarithmisch, mit Zuschlag für Kraft, Klettern und Intervalle, dazu Pulszonen und Zielbereich
- **Health Monitor und Stress:** Nachtwerte gegen den üblichen Bereich, Stress je Tag von 0 bis 3
- **Schlafplaner:** Bedarf aus Ziel, Belastung und Schlafmangel, dazu eine Bettzeit
- **Tagebuch und Wochenplan:** Gewohnheiten antippen und sehen, wie sie mit der Erholung zusammenhängen, eigene Ziele
- **Körperalter:** Schätzung aus Schlaf, Bewegung und Fitness
- **Bedienung wie eine App:** Wischen vom Rand und zwischen Tagen, Ziehen zum Aktualisieren, Start ohne Netz
- **Coach:** Fragen zu den eigenen Werten an eine KI bei Groq oder wahlweise APInex, freiwillig und mit eigenem API-Schlüssel
- **Einblicke:** kurze Einordnung von Schlaf und Erholung am Morgen und jeder neuen Aktivität durch dieselbe KI, zum Abhaken
- **Nur in der App:** Bedienelemente aus Liquid Glass ab iOS 26, Mitteilungen, Vibration, GPS bei gesperrtem iPhone, Abruf im Hintergrund, wenn iOS es zulässt
- **Radfahren indoor:** Watt, Kilometer und Trittfrequenz direkt vom Rad, für alle Geräte mit FTMS oder Leistungsmesser über Bluetooth
- **FIT-Datei:** zu einer Aktivität, zum Beispiel vom Wahoo ELEMNT. In der App über Teilen (landet von selbst bei der richtigen Aktivität), überall aus der Zwischenablage oder als Datei. Strecke, Karte, Tempo, Leistung und Höhenmeter kommen aus der Datei, der Puls bleibt vom Strap. Umgekehrt lässt sich jede eigene Aktivität über die drei Punkte als FIT-Datei exportieren
- **Was die Erholung bewegt:** vergleicht Schritte, hohen Puls, spätes Training, Schlaf und das Tagebuch mit der Erholung am Morgen danach
- **Aktivitäten:** Überblick vor dem Start, unterwegs frei wählbare Kacheln (Pulsverlauf, Wattverlauf, bisherige Strecke oder nur Daten), starten, pausieren, Strecke, Tempo, Puls, später ansehen. Trainings, die der Strap selbst aufgezeichnet hat, kommen beim Abruf dazu

GPS läuft im Browser nur, solange die Seite sichtbar und der Bildschirm an ist. Der Strap hält Minutenwerte nur etwa 43 Stunden, darum täglich abrufen.

## Im Browser

1. Auf dem iPhone [Bluefy](https://apps.apple.com/de/app/id1492822055) laden, Safari kann kein Web Bluetooth.
2. Den Schlüssel des Straps am Computer auslesen, siehe [Gadgetbridge](https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/#on-a-computer). Den Strap in Zepp nicht entkoppeln, sonst wird der Schlüssel ungültig.
3. Zepp ganz beenden, <https://tobiasmader8-max.github.io/pulswerk/> in Bluefy öffnen, Schlüssel eintragen, verbinden.

## Als iPhone-App

Die App ist nicht signiert. Das übernimmt [Sideloadly](https://sideloadly.io) auf einem Windows-PC oder Mac mit deiner Apple-ID. Mit einer kostenlosen Apple-ID gilt sie 7 Tage, höchstens 3 solche Apps gleichzeitig. Sideloadly erneuert sie von selbst, solange der Computer läuft und das iPhone im selben WLAN oder per Kabel erreicht.

1. In Bluefy unter Einstellungen eine Sicherung speichern. Die App hat einen eigenen Speicher und fängt sonst leer an.
2. Am PC iTunes von der Apple-Seite, Sideloadly und [Pulswerk.ipa](https://github.com/tobiasmader8-max/pulswerk/releases/latest/download/Pulswerk.ipa) laden.
3. iPhone per Kabel anschließen und dem Computer vertrauen. In iTunes beim iPhone unter Übersicht den Abgleich über WLAN einschalten und anwenden.
4. In Sideloadly die Datei hineinziehen, Apple-ID eintragen, das automatische Erneuern einschalten und starten.
5. Am iPhone unter Einstellungen, Allgemein, VPN und Geräteverwaltung der eigenen Apple-ID vertrauen. Unter Datenschutz und Sicherheit den Entwicklermodus einschalten, das iPhone startet neu.
6. Pulswerk öffnen, Bluetooth erlauben, Schlüssel eintragen, verbinden, Sicherung laden.

Während einer Aufnahme zeigt die App Zeit, Puls, Strecke und Tempo auf dem Sperrbildschirm und in der Dynamic Island, ab iOS 16.2. Dafür steckt in der Datei eine Erweiterung. Sideloadly signiert sie mit, sie darf dort nicht entfernt werden.

Zum Erneuern muss der Hintergrunddienst von Sideloadly mit Windows starten. Die App nicht löschen, sonst sind auch ihre Daten weg. Neue Versionen mit derselben Apple-ID einfach darüber installieren.

## Datenschutz

Schlüssel, Messwerte und Strecken bleiben im Browser oder in der App, solange der Online-Abgleich aus ist. Eingeschaltet liegen alle Daten außer den Schlüsseln des Straps und des Coachs Ende zu Ende verschlüsselt bei Netlify (`bruecke/abgleich.mjs`). Gespräche mit dem Coach bleiben immer auf dem Gerät. Das Passwort entsteht auf dem Gerät, der Dienst bekommt es nie. Für gespeicherte Strecken und während einer Aktivität mit GPS lädt die Seite Karten oder Satellitenbilder von Esri. Dabei erfährt Esri den gezeigten Kartenausschnitt und die IP-Adresse, nicht die Strecke selbst. Der Coach ist aus, bis du einen API-Schlüssel einträgst. Dann gehen mit jeder Frage, einmal am Morgen und nach einer Aktivität Profil und Tageswerte der letzten 14 Tage an Groq, ohne Orte und Strecken. Wer Pulswerk mit Tagwaage koppelt, legt Name, Beginn, Dauer und Kalorien der Aktivitäten der letzten 30 Tage und sein Gewicht des letzten Jahres verschlüsselt bei Netlify ab (`bruecke/`). Den Schlüssel kennen nur die beiden Apps. Mit anderen Servern dürfen Website und App per Content-Security-Policy nicht sprechen. Am Strap wird nichts verstellt oder gelöscht.

## Entwickeln

```bash
npm ci
npm run dev
npm run lint && npm run typecheck && npm test && npm run build
```

Die App ist dieselbe Oberfläche in einer Capacitor-Hülle (`ios/`). `npm run build:app` baut ihren Inhalt, `.github/workflows/ios.yml` daraus die `Pulswerk.ipa`. Der Ablauf startet nur von Hand und veröffentlicht nur, wenn `release` gewählt ist. Das Capacitor-Programm braucht Node 24.

`src/strap/` enthält das Protokoll, `src/lib/` Speicher, Abruf und Auswertung, `src/views/` die Ansichten, `src/test/sim-strap.ts` einen nachgebauten Strap für die Tests. Kein medizinisches Produkt, keine Verbindung zu Zepp Health oder Amazfit.

Das Protokoll stammt aus [unstrap](https://github.com/sayed0am/unstrap), siehe [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
