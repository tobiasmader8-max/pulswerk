/** Wann eine Frage im Tagebuch steht: am Tag, in der Nacht oder zum Befinden. */
export type When = "tag" | "nacht" | "zustand";
export const WHENS: [When, string][] = [["tag", "Am Tag"], ["nacht", "Am Abend und in der Nacht"], ["zustand", "Befinden"]];
export type Behavior = { id: string; name: string; question: string; group: string; when: When };

/** Je Zeile: Kennung, Name, Frage und, wenn es nicht der Tag ist, die Zeit. Kennungen stehen in gespeicherten Einträgen und bleiben darum gleich. */
type Row = [id: string, name: string, question: string, when?: When];
const LIST: Record<string, Row[]> = {
  "Essen & Trinken": [
    ["essen", "Spätes Essen", "Spät gegessen?", "nacht"], ["fruehstueck", "Frühstück", "Gefrühstückt?"], ["snack", "Snack am Nachmittag", "Nachmittags etwas gesnackt?"], ["zucker", "Zucker", "Viel Zucker gegessen?"], ["fastfood", "Fast Food", "Fast Food gegessen?"], ["scharf", "Scharfes Essen", "Scharf gegessen?"], ["gross", "Üppige Mahlzeit", "Sehr viel auf einmal gegessen?"],
    ["protein", "Viel Protein", "Dein Proteinziel erreicht?"], ["gemuese", "Obst und Gemüse", "Reichlich Obst und Gemüse gegessen?"], ["kohlenhydrate", "Kohlenhydratreich", "Viele Kohlenhydrate gegessen?"], ["lowcarb", "Kohlenhydratarm", "Kohlenhydratarm gegessen?"], ["fleisch", "Fleisch", "Fleisch gegessen?"], ["vegetarisch", "Vegetarisch", "Vegetarisch gegessen?"], ["vegan", "Vegan", "Vegan gegessen?"], ["milch", "Milchprodukte", "Milchprodukte gegessen?"], ["gluten", "Gluten", "Gluten gegessen?"],
    ["fasten", "Intervallfasten", "Intervallfasten gemacht?"], ["defizit", "Kaloriendefizit", "Weniger gegessen als verbraucht?"], ["ueberschuss", "Kalorienüberschuss", "Mehr gegessen als verbraucht?"], ["wasser", "Genug Wasser", "Genug Wasser getrunken?"], ["trinkenspaet", "Viel getrunken am Abend", "Kurz vor dem Schlafen viel getrunken?", "nacht"], ["elektrolyte", "Elektrolyte", "Elektrolyte genommen?"], ["fermentiert", "Fermentiertes", "Fermentiertes gegessen, etwa Joghurt oder Sauerkraut?"],
  ],
  "Genussmittel": [
    ["alkohol", "Alkohol", "Alkohol getrunken?"], ["koffeinfrueh", "Koffein", "Koffein getrunken?"], ["koffein", "Koffein nach 16 Uhr", "Koffein nach 16 Uhr getrunken?"], ["energy", "Energydrink", "Einen Energydrink getrunken?"], ["booster", "Pre-Workout-Booster", "Einen Booster genommen?"], ["nikotin", "Nikotin", "Nikotin genommen?"], ["rauchen", "Zigaretten", "Geraucht?"], ["vape", "Vape", "Gedampft?"], ["snus", "Snus", "Snus genommen?"], ["cannabis", "Cannabis", "Cannabis genommen?"], ["cbd", "CBD", "CBD genommen?"],
  ],
  "Nahrungsergänzung": [
    ["magnesium", "Magnesium", "Magnesium genommen?"], ["kreatin", "Kreatin", "Kreatin genommen?"], ["proteinshake", "Proteinshake", "Einen Proteinshake getrunken?"], ["vitamind", "Vitamin D", "Vitamin D genommen?"], ["vitaminc", "Vitamin C", "Vitamin C genommen?"], ["vitaminb", "Vitamin B12", "Vitamin B12 genommen?"], ["multi", "Multivitamin", "Ein Multivitamin genommen?"], ["omega", "Omega 3", "Omega 3 genommen?"], ["zink", "Zink", "Zink genommen?"], ["eisen", "Eisen", "Eisen genommen?"], ["kollagen", "Kollagen", "Kollagen genommen?"], ["probiotika", "Probiotika", "Probiotika genommen?"], ["ashwagandha", "Ashwagandha", "Ashwagandha genommen?"], ["pilze", "Adaptogene Pilze", "Adaptogene Pilze genommen?"], ["greens", "Grünes Pulver", "Ein grünes Pulver wie AG1 getrunken?"], ["betaalanin", "Beta-Alanin", "Beta-Alanin genommen?"], ["rotebete", "Rote Bete", "Rote-Bete-Saft getrunken?"], ["glycin", "Glycin", "Glycin genommen?", "nacht"], ["theanin", "L-Theanin", "L-Theanin genommen?", "nacht"], ["melatonin", "Melatonin", "Melatonin genommen?", "nacht"],
  ],
  "Medikamente": [
    ["schmerzmittel", "Schmerzmittel", "Ein Schmerzmittel genommen?"], ["antibiotika", "Antibiotika", "Antibiotika genommen?"], ["allergiemittel", "Allergiemittel", "Ein Allergiemittel genommen?"], ["adhs", "ADHS-Medikament", "Ein ADHS-Medikament genommen?"], ["antidepressiva", "Antidepressiva", "Antidepressiva genommen?"], ["blutdruck", "Blutdruckmittel", "Ein Blutdruckmittel genommen?"], ["asthma", "Asthmaspray", "Asthmaspray benutzt?"], ["schlafmittel", "Schlafmittel", "Ein Schlafmittel genommen?", "nacht"], ["impfung", "Impfung", "Geimpft worden?"],
  ],
  "Gesundheit": [
    ["krank", "Krank", "Krank gefühlt?", "zustand"], ["fieber", "Fieber", "Fieber gehabt?", "zustand"], ["erkaeltung", "Erkältung", "Erkältet?", "zustand"], ["kopfschmerz", "Kopfschmerzen", "Kopfschmerzen gehabt?", "zustand"], ["migraene", "Migräne", "Migräne gehabt?", "zustand"], ["allergie", "Allergie", "Allergische Beschwerden gehabt?", "zustand"], ["magen", "Magen und Darm", "Beschwerden mit Magen oder Darm gehabt?", "zustand"], ["blaehbauch", "Blähbauch", "Einen Blähbauch gehabt?", "zustand"], ["muskelkater", "Muskelkater", "Muskelkater gehabt?", "zustand"], ["verletzt", "Verletzung", "Verletzt?", "zustand"], ["ruecken", "Rückenschmerzen", "Rückenschmerzen gehabt?", "zustand"], ["gelenke", "Gelenkschmerzen", "Gelenkschmerzen gehabt?", "zustand"], ["haut", "Unreine Haut", "Unreine Haut gehabt?", "zustand"], ["periode", "Periode", "Periode gehabt?", "zustand"], ["pille", "Pille", "Die Pille genommen?"], ["schwanger", "Schwangerschaft", "Schwanger?", "zustand"],
  ],
  "Schlaf & Abend": [
    ["bildschirm", "Bildschirm im Bett", "Im Bett auf einen Bildschirm geschaut?", "nacht"], ["lesen", "Lesen vor dem Schlafen", "Vor dem Schlafen gelesen?", "nacht"], ["mundpflaster", "Mundpflaster", "Mit Mundpflaster geschlafen?", "nacht"], ["nasenpflaster", "Nasenpflaster", "Mit Nasenpflaster geschlafen?", "nacht"], ["schlafmaske", "Schlafmaske", "Mit Schlafmaske geschlafen?", "nacht"], ["ohrstoepsel", "Ohrstöpsel", "Mit Ohrstöpseln geschlafen?", "nacht"], ["zahnschiene", "Zahnschiene", "Mit Zahnschiene geschlafen?", "nacht"], ["cpap", "CPAP-Gerät", "Mit CPAP-Gerät geschlafen?", "nacht"], ["kuehl", "Kühles Schlafzimmer", "Kühl geschlafen?", "nacht"], ["warm", "Zu warm", "War es nachts zu warm?", "nacht"], ["fenster", "Offenes Fenster", "Bei offenem Fenster geschlafen?", "nacht"], ["dunkel", "Ganz dunkel", "Ganz dunkel geschlafen?", "nacht"], ["laerm", "Lärm", "Von Lärm gestört worden?", "nacht"], ["geraeusche", "Einschlafgeräusche", "Mit Geräuschen oder Musik eingeschlafen?", "nacht"], ["blaufilter", "Blaulichtbrille", "Abends eine Blaulichtbrille getragen?", "nacht"], ["duscheabend", "Warm geduscht am Abend", "Abends warm geduscht oder gebadet?", "nacht"], ["zuzweit", "Bett geteilt", "Das Bett mit jemandem geteilt?", "nacht"], ["haustier", "Haustier im Bett", "Mit Haustier im Bett geschlafen?", "nacht"], ["kind", "Kind war wach", "Wegen eines Kindes aufgestanden?", "nacht"], ["albtraum", "Albtraum", "Schlecht geträumt?", "nacht"], ["fremdbett", "Fremdes Bett", "In einem fremden Bett geschlafen?", "nacht"], ["mittagsschlaf", "Mittagsschlaf", "Mittagsschlaf gemacht?"],
  ],
  "Regeneration": [
    ["gedehnt", "Dehnen oder Meditieren", "Gedehnt oder meditiert?"], ["atmen", "Atemübungen", "Atemübungen gemacht?"], ["yoga", "Yoga", "Yoga gemacht?"], ["sauna", "Sauna", "In der Sauna gewesen?"], ["eisbad", "Eisbad", "Ein Eisbad genommen?"], ["kaltdusche", "Kalt geduscht", "Kalt geduscht?"], ["whirlpool", "Heißes Bad", "Ein heißes Bad genommen?"], ["massage", "Massage", "Eine Massage bekommen?"], ["massagepistole", "Massagepistole", "Eine Massagepistole benutzt?"], ["rolle", "Faszienrolle", "Die Faszienrolle benutzt?"], ["kompression", "Kompression", "Kompressionskleidung oder Stiefel getragen?"], ["physio", "Physiotherapie", "Bei der Physiotherapie gewesen?"], ["akupunktur", "Akupunktur", "Akupunktur bekommen?"], ["rotlicht", "Rotlicht", "Rotlicht benutzt?"],
  ],
  "Training": [
    ["wettkampf", "Wettkampf", "Einen Wettkampf gehabt?"], ["zweimal", "Zwei Einheiten", "Zweimal trainiert?"], ["nuechtern", "Nüchtern trainiert", "Nüchtern trainiert?"], ["versagen", "Bis zum Versagen", "Bis zum Muskelversagen trainiert?"], ["warmup", "Aufgewärmt", "Dich aufgewärmt?"], ["beweglichkeit", "Beweglichkeit", "An deiner Beweglichkeit gearbeitet?"], ["fuel", "Kohlenhydrate im Training", "Beim Training Kohlenhydrate genommen?"], ["draussen", "Draußen trainiert", "Draußen trainiert?"],
  ],
  "Alltag & Kopf": [
    ["stress", "Stress", "Einen stressigen Tag gehabt?", "zustand"], ["angst", "Ängstlich", "Ängstlich gefühlt?", "zustand"], ["traurig", "Niedergeschlagen", "Niedergeschlagen gefühlt?", "zustand"], ["gutelaune", "Gute Laune", "Gute Laune gehabt?", "zustand"], ["energie", "Voller Energie", "Voller Energie gefühlt?", "zustand"], ["konzentriert", "Konzentriert", "Konzentriert gewesen?", "zustand"], ["streit", "Streit", "Streit gehabt?", "zustand"], ["dankbar", "Dankbarkeit", "Aufgeschrieben, wofür du dankbar bist?"], ["langearbeit", "Langer Arbeitstag", "Länger als sonst gearbeitet?"], ["spaetarbeit", "Abends gearbeitet", "Spät am Abend gearbeitet?", "nacht"], ["schicht", "Nachtschicht", "Nachtschicht gehabt?", "nacht"], ["pruefung", "Prüfung oder Termin", "Eine Prüfung oder einen wichtigen Termin gehabt?"], ["koerperlich", "Körperliche Arbeit", "Körperlich gearbeitet?"], ["sitzen", "Viel gesessen", "Den ganzen Tag gesessen?"], ["freunde", "Zeit mit Freunden", "Zeit mit Freunden oder Familie verbracht?"], ["allein", "Zeit für dich", "Zeit für dich gehabt?"], ["feiern", "Feiern", "Feiern gewesen?", "nacht"], ["sex", "Sex", "Sex gehabt?"], ["handy", "Viel am Handy", "Viel am Handy gewesen?"], ["zocken", "Videospiele", "Videospiele gespielt?"], ["musik", "Musik gemacht", "Musik gemacht?"],
  ],
  "Unterwegs & Umwelt": [
    ["flug", "Flugreise", "Geflogen?"], ["zeitzone", "Andere Zeitzone", "In eine andere Zeitzone gereist?"], ["autofahrt", "Lange Autofahrt", "Lange Auto gefahren?"], ["zugfahrt", "Lange Zugfahrt", "Lange Zug gefahren?"], ["urlaub", "Urlaub", "Im Urlaub?"], ["hotel", "Hotel", "Im Hotel geschlafen?", "nacht"], ["camping", "Camping", "Im Zelt oder Camper geschlafen?", "nacht"], ["hoehe", "Höhe", "In großer Höhe gewesen?"], ["sonne", "Sonne am Morgen", "Morgens Tageslicht abbekommen?"], ["natur", "Natur", "Zeit in der Natur verbracht?"], ["sonnenbrand", "Sonnenbrand", "Sonnenbrand bekommen?"], ["hitze", "Hitze", "War es sehr heiß?"], ["kaelte", "Kälte", "War es sehr kalt?"], ["pendeln", "Gependelt", "Zur Arbeit gependelt?"],
  ],
};
export const GROUPS = Object.keys(LIST);
export const BEHAVIORS: Behavior[] = Object.entries(LIST).flatMap(([group, rows]) => rows.map(([id, name, question, when = "tag"]) => ({ id, name, question, group, when }))).sort((a, b) => a.name.localeCompare(b.name, "de"));
const KNOWN = new Map(BEHAVIORS.map((b) => [b.id, b]));

/** Das wird gefragt, solange nichts anderes gewählt ist. Vor der Auswahl gab es genau diese acht. */
export const FIRST = ["alkohol", "koffein", "essen", "bildschirm", "stress", "krank", "gedehnt", "lesen"];

/** Eigenes trägt seinen Namen in der Kennung. So bleibt es in alten Einträgen und in Sicherungen lesbar. */
export const OWN = "Eigene", MAX_NAME = 40;
const own = (id: string) => /^eigen:(tag|nacht|zustand):(.+)$/s.exec(id);
export const ownId = (name: string, when: When) => `eigen:${when}:${name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME)}`;
export function behavior(id: string): Behavior {
  const m = own(id);
  return m ? { id, name: m[2], question: /[?]$/.test(m[2]) ? m[2] : `${m[2]}?`, group: OWN, when: m[1] as When } : KNOWN.get(id) ?? { id, name: id, question: `${id}?`, group: OWN, when: "tag" };
}
export const isBehavior = (id: unknown): id is string => typeof id === "string" && (KNOWN.has(id) || (own(id)?.[2].length ?? 99) <= MAX_NAME);

/**
 * Ein Eintrag nennt, was zutraf, und mit `!` davor, was ausdrücklich nicht zutraf. Ein `!` allein heißt nur: ausgefüllt.
 * Ältere Einträge kennen kein `!`. Bei ihnen gilt jede der acht ersten Fragen, die fehlt, als Nein.
 */
export function answerOf(tags: string[] | undefined, id: string): boolean | null {
  if (!tags) return null;
  if (tags.includes(id)) return true;
  return tags.includes(`!${id}`) || (FIRST.includes(id) && !tags.some((t) => t[0] === "!")) ? false : null;
}
const ILL = ["krank", "fieber", "erkaeltung"];
/** Ob die Person krank ist. Die Antwort von heute gilt, ohne sie die von gestern. */
export const isIll = (today: string[] | undefined, before: string[] | undefined) => ILL.some((id) => answerOf(today, id) ?? answerOf(before, id) ?? false);
/** Null nimmt die Antwort zurück. */
export function withAnswer(tags: string[] | undefined, id: string, value: boolean | null): string[] {
  const old = !tags ? ["!"] : tags.some((t) => t[0] === "!") ? tags : ["!", ...tags, ...FIRST.filter((f) => !tags.includes(f)).map((f) => `!${f}`)];
  return [...old.filter((t) => t !== id && t !== `!${id}`), ...(value === null ? [] : [value ? id : `!${id}`])];
}
/** Minuten Schlaf am Tag stehen als eigene Angabe im Eintrag. So reisen sie mit Abgleich und Sicherung, ohne dass jemand sie als Frage sieht. */
const NAP = "schlafdauer:";
export const NAPS = [10, 20, 30, 45, 60, 90, 120];
/** Was aus einem Eintrag in die Tageswerte eingeht: Krankheit und Schlaf am Tag. Null, wenn nichts davon beantwortet ist. */
export function countingOf(tags: string[] | undefined): string[] | null {
  const out = [...ILL.flatMap((id) => { const a = answerOf(tags, id); return a === null ? [] : [a ? id : `!${id}`]; }), ...(napOf(tags) ? tags!.filter((t) => t.startsWith(NAP)) : [])];
  return out.length ? ["!", ...out] : null;
}
export const napOf = (tags: string[] | undefined) => { const n = Number(tags?.find((t) => t.startsWith(NAP))?.slice(NAP.length)); return n > 0 && n <= 240 ? n : 0; };
/** Null Minuten nimmt die Angabe zurück. */
export function withNap(tags: string[] | undefined, minutes: number): string[] {
  const rest = withAnswer(tags, "mittagsschlaf", minutes ? true : null).filter((t) => !t.startsWith(NAP));
  return minutes ? [...rest, `${NAP}${minutes}`] : rest;
}
export const yesOf = (tags: string[]) => tags.filter((t) => t[0] !== "!" && !t.startsWith(NAP));
/** Alle Fragen, zu denen der Eintrag etwas sagt. */
export const idsOf = (tags: string[]) => tags.filter((t) => !t.startsWith(NAP)).map((t) => t.replace(/^!/, "")).filter(Boolean);
