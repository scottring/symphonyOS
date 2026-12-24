import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { guardedAiFetch } from "../_shared/aiUsage.ts";
import { BRIEF } from "./brief.ts";

const env = (key: string) => Deno.env.get(key) || "";
const url = env("SUPABASE_URL");
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { headers, status });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Restricted RPC only. All list reads use the caller's own session.
async function mailbox(
  op: string,
  turn_id: string | null = null,
  body: unknown = null,
) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(url + "/rest/v1/rpc/packing_exchange", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, turn_id, body }),
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw Error("Mailbox unavailable");
  return r.json();
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({}, 405);
  try {
    const worker = req.headers.get("x-packing-worker");
    const Authorization = req.headers.get("Authorization") || "";
    if (!worker && !Authorization.startsWith("Bearer ")) return json({}, 401);
    const raw = await req.text();
    if (raw.length > 30000) return json({}, 413);
    const input = JSON.parse(raw);
    if (worker) {
      if (worker !== env("PACKING_WORKER_KEY")) return json({}, 403);
      if (input.op === "answer" && input.id) {
        return json(await mailbox("answer", input.id, input.result));
      }
      if (input.op !== "take") return json({}, 400);
      for (let i = 0; i < 12; i++) {
        const job = await mailbox("take");
        if (job) return json(job);
        await pause(1500);
      }
      return json(null);
    }
    const db = createClient(url, env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization } },
    });
    const { data: { user } } = await db.auth.getUser();
    if (!user) return json({}, 401);
    const { listId, question, ...context } = input;
    if (
      typeof listId !== "string" || typeof question !== "string" ||
      !question.trim() || question.length > 600 || !Array.isArray(context.list)
    ) return json({}, 400);
    const { data: list } = await db.from("lists").select(
      "title,hidden_from,user_id",
    ).eq("id", listId).eq("visibility", "family").eq("category", "travel")
      .maybeSingle();
    if (
      !list || list.hidden_from?.length || !(/\bpacking\b/i.test(list.title))
    ) return json({}, 403);
    const prompt = BRIEF +
      JSON.stringify({ ...context, trip: list.title, question });
    if (list.user_id === env("PACKING_OWNER")) {
      let id;
      try {
        id = await mailbox("post", null, prompt);
        for (let i = 0; i < 38; i++) {
          await pause(900);
          const answer = await mailbox("read", id);
          if (answer?.reply) return json({ ...answer, source: "Hermes" });
          if (answer?.failed) break;
          if (i === 4 && !await mailbox("active", id)) break;
        }
      } catch {
        /* hosted fallback */
      } finally {
        if (id) await mailbox("cancel", id).catch(() => {});
      }
    }
    const res = await guardedAiFetch(db, "wall-ask")(
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env("ANTHROPIC_API_KEY"),
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-haiku-4-5",
          max_tokens: 1000,
          system: BRIEF,
          messages: [{ role: "user", content: prompt.slice(BRIEF.length) }],
        }),
      },
    );
    if (!res.ok) return json({}, 502);
    const text = (await res.json()).content[0].text;
    const result = JSON.parse(
      text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1),
    );
    if (typeof result.reply !== "string" || !result.reply.trim()) {
      return json({}, 502);
    }
    return json({
      source: "Symphony",
      reply: result.reply.slice(0, 650),
      changes: result.changes,
    });
  } catch {
    return json({}, 503);
  }
});
