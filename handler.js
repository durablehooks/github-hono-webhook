// Authenticate the original bytes before interpreting the signed payload.
import { createHmac, timingSafeEqual } from "node:crypto";
import { DatabaseSync as Database } from "node:sqlite";

export async function handle(request) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const body = Buffer.from(await request.arrayBuffer());
  let event;
  try {
    const digest = createHmac("sha256", secret).update(body).digest("hex");
    const expected = Buffer.from("sha256=" + digest);
    const actual = Buffer.from(
      request.headers.get("x-hub-signature-256") ?? "",
    );
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      return new Response(null, { status: 401 });
    event = JSON.parse(body.toString("utf8"));
  } catch {
    return new Response(null, { status: 401 });
  }
  if (!event || typeof event !== "object")
    return new Response(null, { status: 400 });
  if (
    request.headers.get("x-github-event") !== "issues" ||
    event.action !== "opened"
  )
    return new Response(null, { status: 204 });
  const id = event.issue?.node_id;
  const value = event.issue?.html_url;
  if (typeof id !== "string" || !id || typeof value !== "string" || !value)
    return new Response(null, { status: 400 });

  // The unique business key makes concurrent retries safe in a single write.
  const db = new Database(process.env.DB_PATH || "local.sqlite");
  let created;
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS triage_queue (issue_id TEXT PRIMARY KEY, issue_url TEXT NOT NULL)",
    );
    created =
      db
        .prepare(
          "INSERT INTO triage_queue (issue_id, issue_url) VALUES (?, ?) ON CONFLICT (issue_id) DO NOTHING",
        )
        .run(id, value).changes === 1;
  } finally {
    db.close();
  }
  return new Response(null, { status: created ? 201 : 200 });
}
