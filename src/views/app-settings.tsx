import { useEffect, useState } from "react";
import { dayName } from "../lib/format";
import { dayKey } from "../lib/model";
import { KINDS, type AppSettings } from "../lib/notices";
import { primary, quiet, Section, Toggle } from "../ui/parts";

const native = () => import("../native");
/** Fragt iOS um Erlaubnis. Nach einem früheren Nein hilft nur der Weg über die Einstellungen. */
export const allowNotices = () => native().then((n) => n.askNotify()).catch(() => false);

export function AppSection({ app, setApp }: { app: AppSettings; setApp: (a: AppSettings) => void }) {
  const [info, setInfo] = useState<{ refresh: boolean; expires?: number } | null>(null), [denied, setDenied] = useState(false);
  useEffect(() => {
    const look = () => void native().then(async (n) => { setInfo(await n.appInfo()); if (app.notify) setDenied(!(await n.mayNotify())); }).catch(() => {});
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [app.notify]);
  const settings = <button type="button" className={`${quiet} text-sm`} onClick={() => void native().then((n) => n.openSettings())}>iPhone-Einstellungen öffnen</button>;
  return (
    <>
      <Section title="Mitteilungen">
        <div className="divide-y divide-line rounded-2xl bg-panel px-4">
          <Toggle label="Mitteilungen" on={app.notify} change={async (on) => { const ok = !on || (await allowNotices()); setDenied(!ok); setApp({ ...app, notify: on && ok, asked: true }); }} />
          {app.notify && KINDS.map(([id, label, note]) => <Toggle key={id} label={label} note={note} on={app.kinds[id]} change={(on) => setApp({ ...app, kinds: { ...app.kinds, [id]: on } })} />)}
        </div>
        {denied && <div role="alert" className="mt-2 text-sm text-soft"><p>iOS erlaubt Pulswerk keine Mitteilungen.</p>{settings}</div>}
      </Section>
      <Section title="App">
        <div className="divide-y divide-line rounded-2xl bg-panel px-4">
          <Toggle label="Im Hintergrund abrufen" note="Etwa stündlich, wenn iOS es zulässt. Zepp kann sich in der Zeit nicht verbinden." on={app.refresh} change={(on) => { setApp({ ...app, refresh: on }); void native().then((n) => n.setRefresh(on)).catch(() => {}); }} />
          <Toggle label="Vibration" on={app.haptics} change={(on) => setApp({ ...app, haptics: on })} />
          {info?.expires && <p className="flex min-h-15 items-center justify-between gap-4 py-2"><span>Läuft ab</span><span className="text-soft">{dayName(dayKey(info.expires))}</span></p>}
        </div>
        {app.refresh && info && !info.refresh && <div className="mt-2 text-sm text-soft"><p>Die Hintergrundaktualisierung ist in iOS aus, etwa wegen des Stromsparmodus.</p>{settings}</div>}
        <p className="mt-2 text-sm text-soft">Wischst du Pulswerk in der App-Übersicht weg, ruft es nichts mehr ab, bis du es wieder öffnest.</p>
      </Section>
    </>
  );
}

/** Fragt einmal, sobald der Strap das erste Mal abgerufen ist. */
export function NoticeOffer({ app, setApp }: { app: AppSettings; setApp: (a: AppSettings) => void }) {
  return (
    <div className="mt-3 rounded-2xl bg-panel p-4"><p className="font-medium">Soll Pulswerk sich melden?</p><p className="mt-1 text-soft">Morgens mit deiner Erholung, abends zur Schlafenszeit und bevor Werte verloren gehen.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4"><button type="button" className={primary} onClick={async () => { const ok = await allowNotices(); setApp({ ...app, notify: ok, asked: true }); }}>Mitteilungen erlauben</button><button type="button" className={quiet} onClick={() => setApp({ ...app, asked: true })}>Nein danke</button></div></div>
  );
}
