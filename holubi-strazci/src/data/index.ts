// Jediné místo, kde se vybírá backend. Pro přesun na Cloudflare Workers + D1 + R2
// stačí napsat createWorkersRepo() se stejným rozhraním a vrátit ho odsud.
import { createSupabaseRepo } from "./supabaseRepo";
import type { Repository } from "./repository";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !key) {
  console.error("Chybí VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY – viz .env.example");
}

export const repo: Repository = createSupabaseRepo(url ?? "http://127.0.0.1:54321", key ?? "missing");
export type { Repository };
export * from "./types";
