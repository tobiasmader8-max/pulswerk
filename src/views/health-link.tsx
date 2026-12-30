import { ArrowDownToLine, ArrowUpFromLine, ClipboardPaste } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FETCH, FETCH_URL, kgFromText, SEND, sendUrl } from "../lib/apple-health";
import { num } from "../lib/format";
import { IN_APP } from "../platform";
import { secondary, Section, Toggle } from "../ui/parts";
import type { Health } from "../use-health";

const Name = ({ children }: { children: ReactNode }) => <b className="font-medium text-ink">„{children}“</b>;
/** Gewicht in Apple Health: in der App von selbst, sonst über zwei Kurzbefehle. */
export function HealthSection({ health: h, last, fill }: { health: Health; /** Jüngstes Gewicht in kg. */ last: number | null; /** Trägt den Wert ins Feld ein. */ fill: (kg: number) => void }) {
  const [error, setError] = useState(""), shortcuts = !IN_APP || h.state === "fehlt";
  const paste = async () => {
    setError("");
    try {
      const kg = kgFromText(await (IN_APP ? (await import("../native")).pasteText() : navigator.clipboard.readText()));
      if (kg === null) setError("In der Zwischenablage steht kein Gewicht. Tippe zuerst auf „Aus Health holen“."); else fill(kg);
    } catch { setError("Das Einfügen wurde nicht erlaubt. Tippe noch einmal und dann auf „Einsetzen“."); }
  };
  return (
    <Section title="Apple Health">
      <div className="rounded-2xl bg-panel p-4">
        {IN_APP && h.state !== "fehlt" && <div className="-my-2"><Toggle label="Mit Apple Health abgleichen" note="Einträge gehen von selbst hin und kommen von dort hierher" on={h.on} change={h.turn} /></div>}
        {IN_APP && (h.on || h.state === "fehlt") && <p role="status" className={`text-sm ${h.state === "verboten" || h.state === "fehler" ? "mt-3 text-warm" : h.state === "fehlt" ? "mb-3 text-soft" : "mt-3 text-soft"}`}>{h.busy ? "Gleicht ab …" : h.state === "an" ? "Abgeglichen. Kommt aus Health nichts an, erlaube dort unter deinem Profilbild, Apps, Pulswerk auch das Lesen." : h.state === "verboten" ? "Health lässt Pulswerk nicht schreiben. Öffne Health, tippe auf dein Profilbild, dann Apps und Pulswerk, und schalte Gewicht ein." : h.state === "fehler" ? "Der Abgleich hat nicht geklappt. Pulswerk versucht es beim nächsten Öffnen noch einmal." : h.state === "fehlt" ? "Diese Installation darf nicht direkt auf Health zugreifen. Über zwei Kurzbefehle geht es trotzdem." : "Wartet auf deine Einträge"}</p>}
        {shortcuts && (
          <>
            {!IN_APP && <p className="mb-3 text-soft">Eine Website kommt nicht selbst an Health. Über zwei Kurzbefehle geht es mit einem Tipp.</p>}
            <div className="grid gap-2">
              {last !== null && <a className={`${secondary} w-full`} href={sendUrl(last)}><ArrowUpFromLine className="size-4 shrink-0" aria-hidden /><span>{num(last, 1)} kg an Health senden</span></a>}
              <a className={`${secondary} w-full`} href={FETCH_URL}><ArrowDownToLine className="size-4 shrink-0" aria-hidden />Aus Health holen</a>
              <button type="button" className={`${secondary} w-full`} onClick={() => void paste()}><ClipboardPaste className="size-4 shrink-0" aria-hidden />Geholten Wert einfügen</button>
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
            <details className="mt-4 border-t border-line pt-4 text-soft"><summary className="-m-4 cursor-pointer p-4 font-medium text-ink">Kurzbefehle einmal einrichten</summary>
              <p className="mt-3">Öffne die App Kurzbefehle und lege mit dem Plus zwei an. Die Namen müssen genau stimmen.</p>
              <h3 className="mt-4 font-medium text-ink">{SEND}</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5"><li>Suche nach Health und wähle die Aktion, die eine Messung protokolliert.</li><li>Stell als Typ <Name>Gewicht</Name> und als Einheit kg ein.</li><li>Setz als Wert die Variable <Name>Kurzbefehleingabe</Name> ein.</li></ol>
              <h3 className="mt-4 font-medium text-ink">{FETCH}</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5"><li>Suche nach Health und wähle die Aktion, die Messungen sucht.</li><li>Stell als Typ <Name>Gewicht</Name> ein, sortiere nach Startdatum, neueste zuerst, und begrenze auf 1.</li><li>Füg die Aktion <Name>In die Zwischenablage kopieren</Name> an.</li></ol>
              <p className="mt-4 text-sm">Die Aktionen können bei dir etwas anders heißen. Beim ersten Mal fragt das iPhone, ob der Kurzbefehl auf Health zugreifen darf.</p>
            </details>
          </>
        )}
      </div>
    </Section>
  );
}
