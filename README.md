# Pulswerk

Liest den Amazfit Helio Strap direkt per Bluetooth im Browser aus. Zurzeit eine Testseite: Sie prüft Verbindung, Anmeldung, Akku, Live-Puls und den Abruf der letzten Nacht.

## Benutzen

1. Auf dem iPhone [Bluefy](https://apps.apple.com/de/app/id1492822055) laden, Safari kann kein Web Bluetooth.
2. Den Schlüssel des Straps am Computer auslesen, siehe [Gadgetbridge](https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/#on-a-computer). Den Strap in Zepp nicht entkoppeln, sonst wird der Schlüssel ungültig.
3. Zepp ganz beenden, <https://tobiasmader8-max.github.io/pulswerk/> in Bluefy öffnen, Schlüssel eintragen, verbinden.

Der Schlüssel bleibt im Browser. Die veröffentlichte Seite darf per Content-Security-Policy mit keinem Server sprechen. Am Strap wird nichts verstellt oder gelöscht.

## Entwickeln

```bash
npm ci
npm run dev
npm run lint && npm run typecheck && npm test && npm run build
```

`src/strap/` enthält das Protokoll, `src/test/sim-strap.ts` einen nachgebauten Strap für die Tests. Kein medizinisches Produkt, keine Verbindung zu Zepp Health oder Amazfit.

Das Protokoll stammt aus [unstrap](https://github.com/sayed0am/unstrap), siehe [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
