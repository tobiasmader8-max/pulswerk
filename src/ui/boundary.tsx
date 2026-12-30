import { Component, type ReactNode } from "react";
import { exportAll } from "../lib/db";
import { handOver } from "../lib/export";
import { dayKey } from "../lib/model";
import { loadProfile } from "../lib/profile";
import { primary, secondary } from "./parts";

/** Fängt Fehler beim Zeichnen ab. Statt eines leeren Bildschirms gibt es eine Erklärung und einen Weg an die eigenen Daten. */
export class Boundary extends Component<{ children: ReactNode; /** Nur eine Seite ist betroffen, die Leiste unten bleibt bedienbar. */ page?: boolean; /** Ändert sich die Adresse, versucht es die Seite neu. */ place?: string }, { error: Error | null; note: string }> {
  state = { error: null as Error | null, note: "" };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(old: { place?: string }) { if (this.state.error && old.place !== this.props.place) this.setState({ error: null, note: "" }); }
  save = async () => {
    try { if (await handOver(new File([await exportAll(loadProfile())], `pulswerk-${dayKey(Date.now() / 1000)}.json`, { type: "application/json" }))) this.setState({ note: "Sicherung gespeichert." }); }
    catch { this.setState({ note: "Die Sicherung ließ sich nicht erstellen." }); }
  };
  render() {
    const { error, note } = this.state;
    if (!error) return this.props.children;
    return (
      <section role="alert" className={`mx-auto max-w-lg px-4 ${this.props.page ? "pt-10" : "pt-[max(5rem,env(safe-area-inset-top))]"}`}>
        <h1 className="text-3xl font-medium">Hier ist etwas schiefgelaufen</h1>
        <p className="mt-3 text-soft">{this.props.page ? "Diese Seite" : "Pulswerk"} ließ sich nicht anzeigen. Deine gespeicherten Werte sind davon nicht betroffen.</p>
        <div className="mt-6 grid gap-3"><button type="button" className={primary} onClick={() => location.reload()}>Neu laden</button>{this.props.page && <button type="button" className={secondary} onClick={() => { location.hash = "#/"; }}>Zur Übersicht</button>}<button type="button" className={secondary} onClick={() => void this.save()}>Sicherung speichern</button></div>
        {note && <p role="status" className="mt-3 text-soft">{note}</p>}
        <p className="mt-6 text-sm break-words text-soft">Meldung für die Fehlersuche: {error.message || error.name}</p>
      </section>
    );
  }
}
