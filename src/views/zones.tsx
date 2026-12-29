import { Pencil } from "lucide-react";
import { useState } from "react";
import { zoneBounds, zoneRange } from "../lib/metrics";
import type { Profile } from "../lib/model";
import { validZones } from "../lib/profile";
import { primary, quiet, secondary, Section } from "../ui/parts";

const zoneColor = (z: number) => `var(--color-zone${z})`;

/** Abschnitt in den Einstellungen: zeigt die geltenden Zonen und lässt sie ändern. */
export function ZoneSettings({ profile, setProfile }: { profile: Profile; setProfile: (p: Profile) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <Section title="Pulszonen">
      {editing ? <ZoneForm profile={profile} close={() => setEditing(false)} save={(zones) => { setProfile({ ...profile, zones }); setEditing(false); }} /> : (
        <>
          <ul className="divide-y divide-line rounded-2xl bg-panel px-4 py-1">{[1, 2, 3, 4, 5].map((z) => { const [lo, hi] = zoneRange(z, profile); return <li key={z} className="flex items-center gap-3 py-3"><span className="size-4 rounded-xs" style={{ background: zoneColor(z) }} aria-hidden /><span className="flex-1 font-medium">Zone {z}</span><span className="figure text-lg">{lo}–{hi}</span></li>; })}</ul>
          <button type="button" className={`${secondary} mt-3 w-full`} onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden />Zonen bearbeiten</button>
        </>
      )}
    </Section>
  );
}

/** Untergrenzen der Zonen. Die Obergrenze ergibt sich aus der nächsten Zone. */
function ZoneForm({ profile, save, close }: { profile: Profile; save: (zones: number[] | null) => void; close: () => void }) {
  const [text, setText] = useState(() => zoneBounds(profile).map(String)), [shown, setShown] = useState(false);
  const values = text.map((t) => (/^\d+$/.test(t.trim()) ? Number(t) : NaN)), ok = validZones(values);
  return (
    <form className="rounded-2xl bg-panel p-4" onSubmit={(e) => { e.preventDefault(); if (ok) save(values); else setShown(true); }}>
      <p className="text-soft">Trag ein, ab welchem Puls jede Zone beginnt.</p>
      <ul className="mt-3 space-y-2">
        {[5, 4, 3, 2, 1].map((z) => (
          <li key={z}><label className="flex items-center gap-3"><span className="size-4 shrink-0 rounded-xs" style={{ background: zoneColor(z) }} aria-hidden /><span className="w-16 font-medium">Zone {z}</span><span className="text-soft">ab</span>
            <input inputMode="numeric" className="figure min-h-12 w-20 rounded-xl border border-field bg-ground px-3 text-lg" value={text[z - 1]} onChange={(e) => setText(text.map((t, i) => (i === z - 1 ? e.target.value : t)))} />
            <span className="text-soft tabular-nums">{z === 5 ? "und mehr" : values[z] > values[z - 1] ? `bis ${values[z] - 1}` : ""}</span></label></li>
        ))}
      </ul>
      {shown && !ok && <p role="alert" className="mt-3 text-bad">Jede Zone muss höher beginnen als die davor, alle Werte zwischen 40 und 230.</p>}
      <div className="mt-4 flex flex-wrap gap-2"><button type="submit" className={primary}>Speichern</button><button type="button" className={secondary} onClick={close}>Abbrechen</button></div>
      {profile.zones && <button type="button" className={`${quiet} mt-2 text-sm`} onClick={() => save(null)}>Wieder aus dem Höchstpuls berechnen</button>}
      <p className="mt-2 text-sm text-soft">Gilt für alle Tage und Aktivitäten. Der Belastungswert selbst ändert sich dadurch nicht, er folgt direkt deinem Puls.</p>
    </form>
  );
}
