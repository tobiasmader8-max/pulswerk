import { getStore } from "@netlify/blobs";
import { handle } from "../../abgleich.mjs";

export default (req, context) => handle(req, context.params.space, context.params.part, getStore({ name: "abgleich", region: "eu-central-1", consistency: "strong" }));

export const config = { path: ["/v2/:space", "/v2/:space/:part"], rateLimit: { windowSize: 60, windowLimit: 240, aggregateBy: ["ip", "domain"] } };
