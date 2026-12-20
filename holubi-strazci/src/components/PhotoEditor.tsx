// Náhled fotky s rozmazáním: obličeje se označí automaticky (kde to prohlížeč umí),
// ťuknutím přidáte další oblast (SPZ, tvář), ťuknutím na oblast ji odeberete.
import { useEffect, useRef, useState } from "react";
import { useObjectUrl } from "./useObjectUrl";
import { Button, Icon, Spinner } from "@/ui";
import { detectFaces, type BlurBox } from "@/lib/photos";

const BOX_W = 0.26; // šířka ručně přidané oblasti vůči fotce

export function PhotoEditor({ file, boxes, onChange, onRemove }: { file: Blob; boxes: BlurBox[]; onChange: (b: BlurBox[]) => void; onRemove: () => void }) {
  const url = useObjectUrl(file);
  const [detecting, setDetecting] = useState(true);
  const [ratio, setRatio] = useState(1); // šířka / výška
  const wrap = useRef<HTMLDivElement>(null);
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    let alive = true;
    setDetecting(true);
    detectFaces(file).then((faces) => {
      if (!alive) return;
      if (faces.length) cb.current(faces);
      setDetecting(false);
    });
    return () => { alive = false; };
  }, [file]);

  const add = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = wrap.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const w = BOX_W, h = Math.min(0.9, BOX_W * ratio * 0.7);
    onChange([...boxes, { x: Math.max(0, Math.min(1 - w, x - w / 2)), y: Math.max(0, Math.min(1 - h, y - h / 2)), w, h }]);
  };

  return (
    <div className="space-y-2">
      <div ref={wrap} onClick={add} className="relative overflow-hidden rounded-3xl bg-surface-2 shadow-card" role="button" aria-label="Ťuknutím rozmažete oblast">
        {url && <img src={url} alt="Vaše fotka" className="block max-h-[46dvh] w-full object-contain" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />}
        {/* oblasti pozicujeme vůči zobrazenému obrázku – ten je object-contain, proto vnitřní vrstva se stejným poměrem */}
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative max-h-full max-w-full" style={{ aspectRatio: String(ratio), width: "100%", maxHeight: "46dvh" }}>
            {boxes.map((b, i) => (
              <button
                key={i}
                type="button"
                aria-label="Odebrat rozmazání"
                onClick={(e) => { e.stopPropagation(); onChange(boxes.filter((_, k) => k !== i)); }}
                className="pointer-events-auto absolute grid place-items-center rounded-xl border-2 border-white/90 bg-black/30 text-white backdrop-blur-md"
                style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
              >
                <Icon name="close" size={18} />
              </button>
            ))}
          </div>
        </div>
        {detecting && <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-sm font-semibold text-white"><Spinner size={16} />Hledám obličeje…</div>}
      </div>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted">
          Je na fotce obličej nebo SPZ? Ťukněte na ně a rozmažeme je.{boxes.length ? ` Rozmazáno: ${boxes.length}.` : ""}
        </p>
        <Button variant="secondary" size="sm" icon="trash" onClick={onRemove}>Jiná fotka</Button>
      </div>
    </div>
  );
}
