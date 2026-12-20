// Sdílitelná karta odznaku jako obrázek (PNG přes canvas). Sdílí se přes systémové sdílení, jinak se stáhne.
import { BADGE_GLYPHS } from "./BadgeIcon";

export interface BadgeCardData { name: string; description: string; icon: string; tier: "bronze" | "silver" | "gold" | "platinum"; userName: string; title: string; earnedAt: string }

const TIER_HEX = { bronze: "#a56a43", silver: "#7f8c98", gold: "#b98a1d", platinum: "#5e9c94" } as const;
const TIER_NAME = { bronze: "Bronzové pírko", silver: "Stříbrné pírko", gold: "Zlaté pírko", platinum: "Platinové pírko" } as const;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxWidth && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderBadgeCard(d: BadgeCardData): Promise<Blob> {
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  const font = (w: number, s: number) => `${w} ${s}px ui-rounded, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = "#f7f5f0";
  ctx.fillRect(0, 0, W, H);
  // jemný pruh nahoře
  ctx.fillStyle = "#256b4a";
  ctx.fillRect(0, 0, W, 18);

  // medailon
  const cx = W / 2, cy = 430, r = 230;
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  if (d.tier === "platinum") { g.addColorStop(0, "#5e9c94"); g.addColorStop(0.55, "#5b6b7a"); g.addColorStop(1, "#6a5a9c"); }
  else { g.addColorStop(0, TIER_HEX[d.tier]); g.addColorStop(1, TIER_HEX[d.tier] + "cc"); }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(cx, cy, r - 36, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  if (d.icon === "hundred") {
    ctx.fillStyle = "#fff"; ctx.font = font(800, 150); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("100", cx, cy + 8);
  } else {
    const s = 11;
    ctx.translate(cx - 12 * s, cy - 12 * s); ctx.scale(s, s);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.stroke(new Path2D(BADGE_GLYPHS[d.icon] ?? BADGE_GLYPHS.feather));
  }
  ctx.restore();

  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = TIER_HEX[d.tier]; ctx.font = font(700, 34);
  ctx.fillText(TIER_NAME[d.tier].toUpperCase(), cx, 760);
  ctx.fillStyle = "#1b2227"; ctx.font = font(800, 84);
  ctx.fillText(d.name, cx, 860);
  ctx.fillStyle = "#55616b"; ctx.font = font(500, 38);
  wrap(ctx, d.description, W - 200).slice(0, 3).forEach((l, i) => ctx.fillText(l, cx, 930 + i * 52));
  ctx.fillStyle = "#1b2227"; ctx.font = font(700, 46);
  ctx.fillText(d.userName, cx, 1130);
  ctx.fillStyle = "#55616b"; ctx.font = font(500, 34);
  ctx.fillText(`${d.title} · ${new Date(d.earnedAt).toLocaleDateString("cs-CZ")}`, cx, 1182);
  ctx.fillStyle = "#256b4a"; ctx.font = font(800, 40);
  ctx.fillText("Holubí strážci", cx, 1280);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Kartu se nepodařilo vytvořit."))), "image/png"));
}

/** Vrací "shared" | "downloaded". */
export async function shareBadgeCard(d: BadgeCardData): Promise<"shared" | "downloaded"> {
  const blob = await renderBadgeCard(d);
  const file = new File([blob], `odznak-${d.name.toLowerCase().replace(/\s+/g, "-")}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: d.name, text: `Mám odznak ${d.name} u Holubích strážců.` });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "shared";
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "downloaded";
}
