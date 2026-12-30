import { useSyncExternalStore } from "react";

/** Das Profilbild. Es liegt klein gerechnet auf dem Gerät. */
const PLACE = "pulswerk.bild", SIZE = 320;
const read = () => { try { const v = localStorage.getItem(PLACE); return v?.startsWith("data:image/") ? v : null; } catch { return null; } };
let photo = read();
const listeners = new Set<() => void>(), set = (next: string | null) => { photo = next; listeners.forEach((f) => f()); };
export const usePhoto = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => photo);

export const photoNow = () => photo;
/** Das Bild von einem anderen Gerät. */
export function putPhoto(data: string | undefined) {
  if (!data?.startsWith("data:image/")) return dropPhoto();
  try { localStorage.setItem(PLACE, data); set(data); } catch { /* dann ohne Bild */ }
}
export function dropPhoto() { try { localStorage.removeItem(PLACE); } catch { /* war nie gespeichert */ } set(null); }
/** Schneidet die Mitte quadratisch aus. Wirft, wenn sich das Bild nicht lesen oder nicht speichern lässt. */
export async function takePhoto(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }), side = Math.min(image.width, image.height), canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.fillStyle = "#1c2327"; c.fillRect(0, 0, SIZE, SIZE);
  c.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  const data = canvas.toDataURL("image/jpeg", 0.85);
  localStorage.setItem(PLACE, data);
  set(data);
}
