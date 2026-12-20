// send-push: interní vstup pro odeslání oznámení (jen se sdíleným tajemstvím).
// POST { user_ids: string[], title, body?, url?, critical?, kind? }
import { admin, handler, HttpError, isInternal, json } from "../_shared/util.ts";
import { notifyUsers } from "../_shared/push.ts";

Deno.serve(handler(async (req) => {
  if (!isInternal(req)) throw new HttpError(401, "Jen pro interní volání.");
  const b = await req.json();
  if (!Array.isArray(b.user_ids) || typeof b.title !== "string") throw new HttpError(400, "Chybí user_ids nebo title.");
  const res = await notifyUsers(admin(), b.user_ids, {
    kind: b.kind ?? "message", title: b.title, body: b.body, url: b.url, critical: !!b.critical, case_id: b.case_id,
  });
  return json(res);
}));
