export type Sport = { id: string; name: string; gps: boolean; /** m/s, darüber ist ein Messpunkt falsch */ maxSpeed: number; speed?: "pace" | "kmh" };
export const SPORTS: Sport[] = [
  { id: "run", name: "Laufen", gps: true, maxSpeed: 12, speed: "pace" },
  { id: "walk", name: "Gehen", gps: true, maxSpeed: 5, speed: "pace" },
  { id: "bike", name: "Radfahren", gps: true, maxSpeed: 28, speed: "kmh" },
  { id: "spin", name: "Radfahren indoor", gps: false, maxSpeed: 0, speed: "kmh" },
  { id: "hike", name: "Wandern", gps: true, maxSpeed: 5, speed: "pace" },
  { id: "strength", name: "Krafttraining", gps: false, maxSpeed: 0 },
  { id: "climb", name: "Klettern", gps: false, maxSpeed: 0 },
  { id: "hiit", name: "Intervalle", gps: false, maxSpeed: 0 },
  { id: "treadmill", name: "Laufband", gps: false, maxSpeed: 0 },
  { id: "row", name: "Rudern", gps: false, maxSpeed: 0 },
  { id: "yoga", name: "Yoga", gps: false, maxSpeed: 0 },
  { id: "ball", name: "Ballsport", gps: false, maxSpeed: 0 },
  { id: "swim", name: "Schwimmen", gps: false, maxSpeed: 0 },
  { id: "other", name: "Anderes", gps: false, maxSpeed: 0 },
];
export const sportOf = (id: string) => SPORTS.find((s) => s.id === id) ?? SPORTS[SPORTS.length - 1];

/** Sportarten des Straps: Nummer, unsere Gruppe, Name. „Freies Training“ (5 und 16) ist hier immer Klettern. */
const STRAP: [number, string, string][] = [
  [1, "run", "Laufen"], [2, "treadmill", "Laufband"], [3, "walk", "Gehen"], [4, "bike", "Radfahren"], [5, "climb", "Klettern"], [6, "swim", "Schwimmen im Becken"], [7, "swim", "Freiwasserschwimmen"],
  [8, "spin", "Radfahren indoor"], [9, "other", "Crosstrainer"], [10, "climb", "Klettern"], [11, "run", "Trailrunning"], [12, "other", "Skifahren"], [15, "hike", "Wandern"], [16, "climb", "Klettern"], [17, "ball", "Tennis"], [18, "ball", "Fußball"],
  [21, "hiit", "Seilspringen"], [23, "row", "Rudergerät"], [24, "other", "Fitness drinnen"], [40, "walk", "Gehen drinnen"], [49, "hiit", "HIIT"], [50, "strength", "Rumpftraining"], [51, "other", "Ausdauermix"], [52, "strength", "Krafttraining"],
  [53, "yoga", "Dehnen"], [55, "yoga", "Beweglichkeit"], [57, "other", "Step-Training"], [58, "other", "Stepper"], [60, "yoga", "Yoga"], [61, "yoga", "Pilates"], [70, "climb", "Felsklettern"], [76, "other", "Tanzen"], [83, "other", "Golf"],
  [85, "ball", "Basketball"], [88, "ball", "Volleyball"], [89, "ball", "Tischtennis"], [92, "ball", "Badminton"], [97, "other", "Boxen"], [108, "other", "Treppensteigen"], [109, "other", "Aerobic"], [130, "hiit", "Crosstraining"], [143, "spin", "Spinning"],
  [191, "ball", "Fußball"], [204, "ball", "Pickleball"], [205, "ball", "Padel"], [215, "walk", "Gassi gehen"], [216, "ball", "Padel"], [222, "hiit", "Hyrox"], [223, "other", "Erkannt"], [224, "hike", "Bergwandern"],
  [225, "hike", "Marsch mit Gepäck"], [226, "strength", "Hybridtraining"], [227, "ball", "Pickleball"],
];
export function strapSport(type: number): { sport: string; name: string } {
  const [, sport, name] = STRAP.find((s) => s[0] === type) ?? [type, "other", "Aktivität"];
  return { sport, name };
}
/** Schon gespeicherte Einträge bekommen denselben Namen wie neue. */
export function renamed<T extends { sport: string; name?: string }>(w: T): T {
  if (w.name === "Freies Training") return { ...w, sport: "climb", name: "Klettern" };
  if (w.sport === "bike" && (w.name === "Rad drinnen" || w.name === "Spinning")) return { ...w, sport: "spin", name: w.name === "Spinning" ? w.name : "Radfahren indoor" };
  return w.sport === "other" && (w.name === "Klettern" || w.name === "Felsklettern") ? { ...w, sport: "climb" } : w;
}
export const nameOf = (w: { sport: string; name?: string }) => w.name ?? sportOf(w.sport).name;
