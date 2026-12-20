// Offline fronta hlášení: když není síť, hlášení (včetně zpracovaných fotek) uložíme do IndexedDB
// a odešleme, jakmile se telefon připojí.
import { get, set } from "idb-keyval";
import { repo } from "@/data";
import type { ReportInput, ReportResult } from "@/data/types";

const KEY = "hs-report-queue";
const TRACKED = "hs-my-reports";

export interface QueuedReport { id: string; queued_at: string; input: ReportInput }
export interface MyReport { case_id: string; token: string | null; created_at: string }

const listeners = new Set<() => void>();
export const onQueueChange = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const emit = () => listeners.forEach((l) => l());

export const getQueue = async (): Promise<QueuedReport[]> => (await get<QueuedReport[]>(KEY)) ?? [];

export async function enqueue(input: ReportInput): Promise<void> {
  const q = await getQueue();
  // Turnstile token do fronty neukládáme – po připojení by byl prošlý
  q.push({ id: crypto.randomUUID(), queued_at: new Date().toISOString(), input: { ...input, turnstile_token: null } });
  await set(KEY, q);
  emit();
}

/** Moje hlášení na tomto zařízení (nálezce bez účtu se k nim vrací přes sledovací odkaz). */
export function myReports(): MyReport[] {
  try { return JSON.parse(localStorage.getItem(TRACKED) ?? "[]"); } catch { return []; }
}
export function rememberReport(r: ReportResult) {
  const list = myReports().filter((x) => x.case_id !== r.case_id);
  list.unshift({ case_id: r.case_id, token: r.tracking_token, created_at: new Date().toISOString() });
  localStorage.setItem(TRACKED, JSON.stringify(list.slice(0, 30)));
}

let flushing = false;
/** Odešle frontu. Vrací počet odeslaných hlášení. */
export async function flushQueue(): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const item of await getQueue()) {
      try {
        rememberReport(await repo.reportCase(item.input));
        sent++;
      } catch (e) {
        if ((e as { offline?: boolean }).offline) break; // pořád bez sítě – zkusíme příště
        console.warn("Hlášení z fronty server odmítl, zahazuji:", e);
      }
      await set(KEY, (await getQueue()).filter((x) => x.id !== item.id));
      emit();
    }
  } finally {
    flushing = false;
  }
  return sent;
}

export function startQueueSync() {
  window.addEventListener("online", () => void flushQueue());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void flushQueue(); });
  void flushQueue();
}
