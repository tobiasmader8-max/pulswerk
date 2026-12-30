import { ClipboardPaste, FileUp } from "lucide-react";
import { useState } from "react";
import { addFit, FitError, fitFromText, readFit } from "../lib/fit";
import type { Workout } from "../lib/model";
import { IN_APP } from "../platform";
import { secondary } from "../ui/parts";

/** Die App liest auch kopierte Dateien, der Browser gibt nur Text heraus. */
const clipboard = async (): Promise<ArrayBuffer | null> => (IN_APP ? (await import("../native")).pasteFit() : fitFromText(await navigator.clipboard.readText()));

export function FitImport({ workout: w, change }: { workout: Workout; change: (w: Workout) => Promise<void> }) {
  const [error, setError] = useState(""), [help, setHelp] = useState(false), [busy, setBusy] = useState(false);
  const add = async (from: () => Promise<ArrayBuffer | null>, pasted = false) => {
    if (busy) return;
    setError(""); setHelp(false); setBusy(true);
    try {
      let file: ArrayBuffer | null;
      try { file = await from(); } catch (e) {
        return setError(!pasted ? "Diese Datei ließ sich nicht öffnen. Lade sie noch einmal aus der Wahoo-App und wähle sie hier." : e instanceof Error && e.name === "NotAllowedError" ? "Das iPhone hat das Einfügen nicht erlaubt. Tippe noch einmal auf Einfügen und dann auf „Einsetzen“." : "Dieser Browser gibt die Zwischenablage nicht heraus. Wähle die Datei stattdessen aus.");
      }
      if (!file) return setHelp(true);
      await change(addFit(w, readFit(file)));
    } catch (e) { setError(e instanceof FitError ? e.message : "Die Datei ließ sich nicht hinzufügen. Versuche es gleich noch einmal."); }
    finally { setBusy(false); }
  };
  return (
    <section className="mt-10">
      <h2 className="text-base font-medium">FIT-Datei hinzufügen</h2>
      <p className="mt-1 text-sm text-soft">Vom Radcomputer, zum Beispiel Wahoo ELEMNT. Strecke, Karte, Tempo und Leistung kommen dann aus der Datei, {w.hr.length ? "der Puls bleibt vom Strap." : "auch der Puls, denn vom Strap gibt es hier keinen."}{IN_APP && " Am schnellsten: Teile die Datei in der Wahoo-App und wähle Pulswerk, sie landet von selbst bei der richtigen Aktivität."}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className={`${secondary} px-2`} disabled={busy} onClick={() => void add(clipboard, true)}><ClipboardPaste className="size-4 shrink-0" aria-hidden />{busy ? "Liest …" : "Einfügen"}</button>
        {/* Ohne die allgemeine Angabe graut iOS Dateien mit unbekannter Endung aus. */}
        <label className={`${secondary} cursor-pointer px-2 focus-within:outline-2 ${busy ? "opacity-50" : ""}`}><FileUp className="size-4 shrink-0" aria-hidden />Datei<input aria-label="FIT-Datei wählen" type="file" disabled={busy} accept=".fit,application/octet-stream" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) void add(() => file.arrayBuffer()); e.target.value = ""; }} /></label>
      </div>
      {error && <p role="alert" className="mt-3 text-bad">{error}</p>}
      {help && (
        <div role="alert" className="mt-3 rounded-2xl bg-panel p-4">
          <p className="font-medium">Keine FIT-Datei in der Zwischenablage</p>
          <p className="mt-1 text-sm text-soft">{IN_APP ? "Teile die FIT-Datei und wähle dort Pulswerk, Kopieren oder deinen Kurzbefehl aus Tagwaage." : "Teile die FIT-Datei und wähle deinen Kurzbefehl aus Tagwaage. Er legt sie als Text in die Zwischenablage, danach tippe hier wieder auf Einfügen. Fragt das iPhone nach, erlaube das Einsetzen."}</p>
        </div>
      )}
    </section>
  );
}
