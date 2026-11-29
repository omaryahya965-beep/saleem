// SALEEM account — self-service account deletion (PDPL right to erasure).
// POST { action: "delete", confirm: "<the user's email>" } with the user's JWT.
// C5 (D236): the database part is one transaction (public.delete_account_data): organisations the user owned alone are
// erased, an organisation with other members needs an ownership transfer first, personal content is erased, org
// versions the user uploaded stay with the organisation, immutable review rows keep the actor id as a tombstone, and
// the auth user is deleted. Media is removed last, from the folders the transaction returns. Demo personas are refused.
import { serviceClient } from "../_shared/clients.ts";
import { eraseAccount } from "../_shared/erasure.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";

const REFUSALS: Record<string, number> = { transfer_ownership_first: 409, demo_protected: 403, not_found: 404 };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const db = serviceClient();

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing authorization" }, 401);
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: "invalid session" }, 401);

  const body = await req.json().catch(() => ({}));
  if (body.action !== "delete") return json({ error: "unknown action" }, 400);
  if (typeof body.confirm !== "string" || body.confirm.trim().toLowerCase() !== (user.email ?? "").toLowerCase()) {
    return json({ error: "confirmation_mismatch" }, 400);
  }

  try {
    const { removed, orgsErased } = await eraseAccount(db, user.id);
    log("account_deleted", { user_id: user.id, files: removed, orgs_erased: orgsErased });
    return json({ deleted: true });
  } catch (e) {
    const code = /code:([a-z_]+)/.exec((e as Error).message)?.[1] ?? "";
    if (code in REFUSALS) return json({ error: code }, REFUSALS[code]);
    log("account_delete_failed", { user_id: user.id, error: (e as Error).message.slice(0, 200) });
    return json({ error: "delete_failed" }, 500);
  }
});
