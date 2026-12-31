import { DisconnectedError, RadioError } from "./strap/ble";
import { TimeoutError } from "./strap/emitter";
import { HistoryError } from "./strap/history";
import { AuthError, ProtocolError } from "./strap/session";

const RADIO: Record<RadioError["reason"], string> = {
  aus: "Bluetooth ist aus. Schalte es in den iPhone-Einstellungen ein.",
  verboten: "Pulswerk darf Bluetooth nicht verwenden. Erlaube es in den iPhone-Einstellungen unter Apps, Pulswerk.",
  fehlt: "Dieses Gerät hat kein Bluetooth.",
  "nichts gefunden": "Kein Strap gefunden. Beende Zepp ganz, halte den Strap ans iPhone und versuche es noch einmal.",
  abgebrochen: "Kein Strap ausgewählt.",
  "neu wählen": "Dieser Browser verbindet nicht von selbst. Tippe auf Verbinden und wähle den Strap aus.",
};

/** Was schiefging und was jetzt hilft. */
export function errorText(e: unknown): string {
  if (e instanceof AuthError) {
    if (e.status === 0x26) return "Der Strap lehnt den Schlüssel ab. Prüfe, ob er vollständig ist und zu diesem Strap gehört.";
    if (e.status === 7) return "Auf dem Strap liegt kein Schlüssel mehr. Kopple ihn einmal neu in Zepp und lies den Schlüssel danach neu aus.";
    if (e.status === 5) return "Auf dem Strap läuft gerade ein Training. Beende es und versuche es noch einmal.";
    return `Der Strap lehnt die Anmeldung ab (Status 0x${e.status.toString(16)}).`;
  }
  if (e instanceof RadioError) return RADIO[e.reason];
  if (e instanceof DisconnectedError) return "Die Verbindung ist abgebrochen. Halte den Strap ans iPhone, beende Zepp ganz und verbinde neu.";
  if (e instanceof TimeoutError) return "Der Strap antwortet nicht. Beende Zepp ganz und verbinde neu.";
  if (e instanceof HistoryError && e.code === 5) return "Der Strap ist noch mit einem anderen Abruf beschäftigt. Beende Zepp ganz, warte eine Minute und verbinde neu.";
  if (e instanceof HistoryError) return `Der Abruf hat nicht geklappt: ${e.message}.`;
  if (e instanceof ProtocolError) return `${e.message}.`;
  const name = e instanceof Error ? e.name : "";
  if (name === "NotFoundError") return "Kein Strap ausgewählt. Taucht er nicht auf, ist er meist noch mit Zepp verbunden.";
  if (name === "SecurityError" || name === "NotAllowedError") return "Der Browser darf Bluetooth nicht verwenden. Erlaube es in den iPhone-Einstellungen für Bluefy.";
  return "Die Verbindung klappt nicht. Beende Zepp ganz, halte den Strap ans iPhone und versuche es noch einmal.";
}

/** Fürs Protokoll: Fehler aus dem Browser unverändert, sie enthalten keine Schlüssel. */
export const errorDetail = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
