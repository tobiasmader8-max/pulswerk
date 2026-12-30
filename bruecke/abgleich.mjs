/** Verschlüsselter Speicher für den Abgleich zwischen Geräten. Ein Bereich je Passwort, darin einzelne Teile. Der Dienst kennt weder Passwort noch Inhalt. */
const ORIGINS = ["https://tobiasmader8-max.github.io", "capacitor://localhost"];
/** Grenze eines Teils, der Teile je Bereich und der Bereiche. Der Dienst ist für eine Person gedacht. */
export const LARGEST = 4 * 1024 * 1024, PARTS = 600, SPACES = 8;
/** Dieses Teil gibt es in jedem Bereich. Fehlt es, gibt es den Bereich nicht. */
export const HEAD = "k";
const PART = /^(k|w-\d{4}-\d\d|t-\d{4}-\d\d-[123])$/;

export async function handle(req, space, part, store) {
  const origin = req.headers.get("origin");
  if (!origin || !ORIGINS.includes(origin)) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Expose-Headers": "X-Stand", Vary: "Origin", "Cache-Control": "no-store" }, answer = (status, body = null, stand = "") => new Response(body, { status, headers: stand ? { ...headers, "X-Stand": stand } : headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, PUT, DELETE", "Access-Control-Allow-Headers": "Content-Type, X-Stand", "Access-Control-Max-Age": "86400" } });
  if (!/^[0-9a-f]{64}$/.test(space ?? "") || (part !== undefined && !PART.test(part))) return answer(404);
  const all = async () => (await store.list({ prefix: `${space}/` })).blobs;
  if (part === undefined) {
    if (req.method === "GET") return answer(200, JSON.stringify(Object.fromEntries((await all()).map((b) => [b.key.slice(space.length + 1), b.etag]))));
    if (req.method !== "DELETE") return answer(405);
    // Das Kennzeichen zuerst: Andere Geräte sollen einen halb gelöschten Bereich nicht für gültig halten.
    await store.delete(`${space}/${HEAD}`);
    for (const b of await all()) await store.delete(b.key);
    return answer(204);
  }
  const key = `${space}/${part}`;
  if (req.method === "GET") {
    const found = await store.getWithMetadata(key, { type: "arrayBuffer" });
    return found ? answer(200, found.data, found.etag ?? (await all()).find((b) => b.key === key)?.etag) : answer(404);
  }
  if (req.method !== "PUT") return answer(405);
  if (Number(req.headers.get("content-length") ?? 0) > LARGEST) return answer(413);
  const body = await req.arrayBuffer(), stand = req.headers.get("x-stand");
  if (body.byteLength < 28 || body.byteLength > LARGEST) return answer(413);
  if (!stand) return answer(428);
  if (stand === "neu") {
    if (part === HEAD) { if ((await store.list({ directories: true })).directories.length >= SPACES) return answer(507); }
    else if (!(await store.getMetadata(`${space}/${HEAD}`))) return answer(404);
    else if ((await all()).length >= PARTS) return answer(507);
  }
  // Nur wer den letzten Stand kennt, darf ihn ersetzen.
  const { modified, etag } = await store.set(key, body, stand === "neu" ? { onlyIfNew: true } : { onlyIfMatch: stand });
  return modified ? answer(204, null, etag) : answer(412);
}
