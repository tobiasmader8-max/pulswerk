export type Sport = { id: string; name: string; gps: boolean; /** m/s, darüber ist ein Messpunkt falsch */ maxSpeed: number; speed?: "pace" | "kmh" };
export const SPORTS: Sport[] = [
  { id: "run", name: "Laufen", gps: true, maxSpeed: 12, speed: "pace" },
  { id: "walk", name: "Gehen", gps: true, maxSpeed: 5, speed: "pace" },
  { id: "bike", name: "Radfahren", gps: true, maxSpeed: 28, speed: "kmh" },
  { id: "hike", name: "Wandern", gps: true, maxSpeed: 5, speed: "pace" },
  { id: "strength", name: "Krafttraining", gps: false, maxSpeed: 0 },
  { id: "hiit", name: "Intervalle", gps: false, maxSpeed: 0 },
  { id: "treadmill", name: "Laufband", gps: false, maxSpeed: 0 },
  { id: "row", name: "Rudern", gps: false, maxSpeed: 0 },
  { id: "yoga", name: "Yoga", gps: false, maxSpeed: 0 },
  { id: "ball", name: "Ballsport", gps: false, maxSpeed: 0 },
  { id: "swim", name: "Schwimmen", gps: false, maxSpeed: 0 },
  { id: "other", name: "Anderes", gps: false, maxSpeed: 0 },
];
export const sportOf = (id: string) => SPORTS.find((s) => s.id === id) ?? SPORTS[SPORTS.length - 1];
