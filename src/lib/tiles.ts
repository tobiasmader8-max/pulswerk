import { sportOf } from "./sports";

/** Was die laufende Aufzeichnung zeigen kann. `wide` nimmt die ganze Breite ein. */
export const TILES = [
  { id: "puls", name: "Puls mit Zone", wide: true },
  { id: "pulsverlauf", name: "Pulsverlauf", wide: true, chart: true },
  { id: "zonen", name: "Zeit in den Zonen", wide: true, chart: true },
  { id: "watt", name: "Leistung", wide: true, bike: true },
  { id: "wattverlauf", name: "Wattverlauf", wide: true, bike: true, chart: true },
  { id: "karte", name: "Bisherige Strecke", wide: true, gps: true, chart: true },
  { id: "strecke", name: "Strecke in Kilometern", way: true },
  { id: "tempo", name: "Tempo gerade", way: true },
  { id: "schnitt", name: "Tempo im Schnitt", way: true },
  { id: "hoehe", name: "Anstieg", gps: true },
  { id: "tritt", name: "Trittfrequenz", bike: true },
  { id: "pulsschnitt", name: "Puls im Schnitt" },
  { id: "pulshoch", name: "Höchster Puls" },
  { id: "belastung", name: "Belastung bisher" },
  { id: "energie", name: "Energie" },
  { id: "uhrzeit", name: "Uhrzeit" },
] as const satisfies readonly { id: string; name: string; wide?: boolean; chart?: boolean; gps?: boolean; bike?: boolean; way?: boolean }[];
export type TileId = (typeof TILES)[number]["id"];
type Tile = { id: TileId; name: string; wide?: boolean; chart?: boolean; gps?: boolean; bike?: boolean; way?: boolean };

/** Nur Kacheln, für die es bei dieser Sportart Werte gibt. */
export function tilesFor(sport: string): Tile[] {
  const { gps } = sportOf(sport), bike = sport === "spin";
  return (TILES as readonly Tile[]).filter((t) => (!t.gps || gps) && (!t.bike || bike) && (!t.way || gps || bike));
}
const pick = (sport: string, ids: TileId[]) => { const can = tilesFor(sport).map((t) => t.id); return ids.filter((id) => can.includes(id)); };
/** Fertige Ansichten. */
export const LOOKS: [string, (sport: string) => TileId[]][] = [
  ["Standard", (s) => pick(s, sportOf(s).gps ? ["puls", "strecke", "tempo", "schnitt", "hoehe", "karte"] : s === "spin" ? ["puls", "watt", "strecke", "tempo", "schnitt", "tritt", "wattverlauf"] : ["puls", "pulsverlauf", "pulsschnitt", "belastung"])],
  ["Nur Daten", (s) => pick(s, ["puls", "watt", "strecke", "tempo", "schnitt", "tritt", "hoehe", "pulsschnitt", "pulshoch", "belastung", "energie"])],
  ["Verläufe", (s) => pick(s, ["puls", "pulsverlauf", "wattverlauf", "karte", "zonen"])],
];
/** Die gewählten Kacheln in ihrer Reihenfolge. Unbekanntes aus einer älteren Fassung fällt weg. */
export function tilesOf(saved: Record<string, string[]>, sport: string): TileId[] {
  const own = saved[sport];
  return own ? pick(sport, own as TileId[]) : LOOKS[0][1](sport);
}

export type Block = { id: string; wide: boolean; /** So viel Höhe braucht die Kachel mindestens. */ height: number };
/** Verteilt die Kacheln auf Seiten, die ohne Scrollen passen. Zwei schmale teilen sich eine Zeile, die Reihenfolge bleibt sonst erhalten. */
export function pagesOf(blocks: Block[], room: number, gap: number): Block[][][] {
  const rows: Block[][] = [];
  let open: Block[] | null = null;
  for (const b of blocks) {
    if (b.wide) rows.push([b]);
    else if (open) { open.push(b); open = null; }
    else rows.push((open = [b]));
  }
  const pages: Block[][][] = [];
  let left = 0;
  for (const row of rows) {
    const h = Math.max(...row.map((b) => b.height));
    if (!pages.length || h > left) { pages.push([]); left = room; }
    pages.at(-1)!.push(row);
    left -= h + gap;
  }
  return pages;
}
