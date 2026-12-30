/** Zwischenspeicher für ein verschlüsseltes Paket je Kopplung. Was darin steht, kann der Dienst nicht lesen. */
const ORIGINS = ["https://tobiasmader8-max.github.io", "capacitor://localhost"];
/** So groß darf ein Paket sein, und so viele Kopplungen gibt es höchstens. Der Dienst ist für eine Person gedacht. */
export const LARGEST = 48 * 1024, MOST = 20;

export async function handle(req, id, store) {
  const origin = req.headers.get("origin");
  if (!origin || !ORIGINS.includes(origin)) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, Vary: "Origin", "Cache-Control": "no-store" }, answer = (status, body = null) => new Response(body, { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, PUT, DELETE", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
  if (!/^[0-9a-f]{64}$/.test(id ?? "")) return answer(404);
  if (req.method === "GET") {
    const data = await store.get(id, { type: "arrayBuffer" });
    return data ? answer(200, data) : answer(404);
  }
  if (req.method === "DELETE") { await store.delete(id); return answer(204); }
  if (req.method !== "PUT") return answer(405);
  if (Number(req.headers.get("content-length") ?? 0) > LARGEST) return answer(413);
  const body = await req.arrayBuffer();
  if (body.byteLength < 28 || body.byteLength > LARGEST) return answer(413);
  if (!(await store.getMetadata(id)) && (await store.list()).blobs.length >= MOST) return answer(507);
  await store.set(id, body);
  return answer(204);
}
