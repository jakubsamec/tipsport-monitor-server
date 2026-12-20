// health-stats: veřejné statistiky (jen agregace) + keep-alive + hlídání úložiště.
// GitHub Actions ji volá denně, aby se free projekt neuspal; při 80 % úložiště upozorní adminy.
import { admin, handler, json } from "../_shared/util.ts";
import { notifyUsers } from "../_shared/push.ts";

Deno.serve(handler(async () => {
  const db = admin();
  const { data: stats, error } = await db.rpc("public_stats");
  if (error) throw new Error(error.message);

  const limitMb = Number(Deno.env.get("STORAGE_LIMIT_MB") ?? 1024);
  const { data: bytes } = await db.rpc("storage_usage_bytes");
  const usedMb = Math.round(Number(bytes ?? 0) / 1048576);
  const pct = Math.round((usedMb / limitMb) * 100);

  if (pct >= 80) {
    const today = new Date().toISOString().slice(0, 10);
    const { data: last } = await db.from("app_config").select("value").eq("key", "storage_alert_day").maybeSingle();
    if (last?.value !== today) { // nejvýš jedno upozornění denně
      await db.from("app_config").upsert({ key: "storage_alert_day", value: today });
      const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
      await notifyUsers(db, (admins ?? []).map((a: { id: string }) => a.id), {
        kind: "storage", critical: pct >= 95,
        title: `Úložiště fotek je z ${pct} % plné`,
        body: `Využito ${usedMb} z ${limitMb} MB. Promažte staré fotky uzavřených případů nebo přejděte na vyšší tarif.`,
        url: "/statistiky",
      });
    }
  }

  return json({ ok: true, ...stats, storage: { used_mb: usedMb, limit_mb: limitMb, percent: pct } }, 200, { "Cache-Control": "public, max-age=300" });
}));
