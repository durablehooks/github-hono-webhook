import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { handle } from "./handler.js";
const app = new Hono();
app.post("/webhook", (c) => handle(c.req.raw));
serve({
  fetch: app.fetch,
  hostname: "127.0.0.1",
  port: Number(process.env.PORT || 3000),
});
