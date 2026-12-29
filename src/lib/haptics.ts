import { IN_APP } from "../platform";
import { loadApp } from "./notices";

export type Feel = "auswahl" | "leicht" | "mittel" | "erfolg" | "warnung";
/** Kurze Vibration, nur in der App. Safari und Bluefy können das nicht. */
export function feel(kind: Feel) {
  if (!IN_APP || !loadApp().haptics) return;
  void import("@capacitor/haptics").then(({ Haptics, ImpactStyle, NotificationType }) =>
    kind === "auswahl" ? Haptics.selectionStart().then(() => Haptics.selectionChanged()).then(() => Haptics.selectionEnd())
      : kind === "erfolg" ? Haptics.notification({ type: NotificationType.Success })
        : kind === "warnung" ? Haptics.notification({ type: NotificationType.Warning })
          : Haptics.impact({ style: kind === "mittel" ? ImpactStyle.Medium : ImpactStyle.Light })).catch(() => {});
}
