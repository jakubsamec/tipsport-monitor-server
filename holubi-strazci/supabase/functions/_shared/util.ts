// Společné pomůcky Edge Functions.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Db = SupabaseClient;

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-engine-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", ...extra } });

/** Chyba s českou hláškou pro uživatele. */
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Klient se service rolí – obchází RLS. Nikdy ho nevracíme klientovi. */
export const admin = (): Db =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

/** Přihlášený uživatel z hlavičky Authorization (anon klíč = nikdo). */
export async function userFromReq(req: Request, db: Db): Promise<{ id: string } | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data.user ? { id: data.user.id } : null;
}

/** Interní volání (DB trigger přes pg_net, cron, GitHub Actions) se prokazuje sdíleným tajemstvím. */
export function isInternal(req: Request): boolean {
  const secret = Deno.env.get("ENGINE_SECRET");
  return !!secret && req.headers.get("x-engine-secret") === secret;
}

export function handler(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Na serveru se něco pokazilo. Zkuste to prosím za chvíli." }, 500);
    }
  };
}

export const TYPE_LABEL: Record<string, string> = {
  injured: "Zraněný holub", string_foot: "Šňůrkáč", nestling: "Neopeřené mládě", fledgling: "Opeřené mládě",
  trapped: "Uvězněný holub", sick: "Podezření na nemoc", window_strike: "Náraz do skla", cat_attack: "Napadení kočkou", other: "Holub v nouzi",
};
export const STATUS_LABEL: Record<string, string> = {
  new: "Nové", verified: "Ověřeno", claimed: "Převzato", en_route: "Na cestě", secured: "Zabezpečeno v krabici",
  handed_over: "Předáno", in_care: "V péči", in_treatment: "V léčbě", ready_for_release: "Připraveno k vypuštění",
  released: "Vypuštěno", treated_on_site: "Ošetřeno na místě a vypuštěno", not_saved: "Nepodařilo se zachránit", unconfirmed: "Nepotvrzeno",
};
