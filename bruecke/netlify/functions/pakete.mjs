import { getStore } from "@netlify/blobs";
import { handle } from "../../handler.mjs";

export default (req, context) => handle(req, context.params.id, getStore({ name: "pakete", region: "eu-central-1", consistency: "strong" }));

export const config = { path: "/v1/:id", rateLimit: { windowSize: 60, windowLimit: 60, aggregateBy: ["ip", "domain"] } };
