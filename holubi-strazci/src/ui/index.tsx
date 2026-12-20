// Sada UI komponent. Velké dotykové plochy (min. 56 px) pro terén a rukavice, vysoký kontrast na slunci.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { Icon, type IconName } from "./icons";
import type { CaseStatus, Urgency } from "@/data/types";
import { STATUS_LABEL, URGENCY_LABEL, isClosed } from "@/lib/labels";

export { Icon, type IconName };
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ───────────────────────── Tlačítka ─────────────────────────
type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
const VARIANT: Record<Variant, string> = {
  primary: "bg-primary text-on-primary active:bg-primary-strong shadow-card",
  secondary: "bg-surface text-ink border-2 border-line active:bg-surface-2",
  soft: "bg-primary-soft text-primary-strong active:opacity-80",
  ghost: "text-primary-strong active:bg-surface-2",
  danger: "bg-critical text-white active:opacity-90 shadow-card",
};
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "lg" | "md" | "sm";
  icon?: IconName;
  busy?: boolean;
  block?: boolean;
}
export function Button({ variant = "primary", size = "lg", icon, busy, block, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 select-none",
        size === "lg" && "min-h-14 px-5 text-[1.0625rem]",
        size === "md" && "min-h-12 px-4 text-base",
        size === "sm" && "min-h-10 px-3 text-sm rounded-xl",
        block && "w-full",
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <Spinner size={20} /> : icon ? <Icon name={icon} size={size === "sm" ? 18 : 22} /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("grid size-12 shrink-0 place-items-center rounded-full text-ink active:bg-surface-2", className)} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

/** Přepínací štítek (filtry, dovednosti). */
export function Chip({ active, onClick, children, icon, className }: { active?: boolean; onClick?: () => void; children: ReactNode; icon?: IconName; className?: string }) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": !!active } : {})}
      className={cx(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-[0.9375rem] font-medium whitespace-nowrap select-none",
        active ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface text-ink",
        className,
      )}
    >
      {icon && <Icon name={icon} size={18} />}
      {children}
    </Tag>
  );
}

/** Velká volba pro triage: Ano / Ne / Nevím. */
export function BigChoice<V extends string>({ value, onChange, options, columns = 2 }: { value: V | null; onChange: (v: V) => void; options: { value: V; label: string; hint?: string; tone?: "danger" | "ok" }[]; columns?: 2 | 3 }) {
  return (
    <div className={cx("grid gap-3", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cx(
              "min-h-20 rounded-2xl border-2 px-3 py-3 text-center text-lg font-semibold leading-tight transition-colors active:scale-[0.98]",
              on && o.tone === "danger" && "border-critical bg-critical-soft text-critical",
              on && o.tone !== "danger" && "border-primary bg-primary-soft text-primary-strong",
              !on && "border-line bg-surface text-ink",
            )}
          >
            {o.label}
            {o.hint && <span className="mt-1 block text-sm font-normal text-muted">{o.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────── Rozvržení ─────────────────────────
export function Card({ children, className, onClick, to }: { children: ReactNode; className?: string; onClick?: () => void; to?: string }) {
  const cls = cx("block rounded-3xl bg-surface p-4 shadow-card", (onClick || to) && "text-left w-full active:scale-[0.99] transition-transform", className);
  if (to) return <Link to={to} className={cls}>{children}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{children}</button>;
  return <div className={cls}>{children}</div>;
}

/** Stránka s hlavičkou. `back` = true (o krok zpět) nebo cesta. */
export function Page({ title, subtitle, back, action, children, footer, flush }: { title: ReactNode; subtitle?: ReactNode; back?: boolean | string; action?: ReactNode; children: ReactNode; footer?: ReactNode; flush?: boolean }) {
  const nav = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <header className="safe-t sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-2xl items-center gap-1 px-2">
          {back ? <IconButton icon="back" label="Zpět" onClick={() => (typeof back === "string" ? nav(back) : history.length > 1 ? nav(-1) : nav("/"))} /> : <span className="w-2" />}
          <div className="min-w-0 flex-1 py-2">
            <h1 className="truncate text-xl font-bold leading-tight">{title}</h1>
            {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      </header>
      <main className="flex-1 overflow-y-auto">
        <div className={cx("mx-auto max-w-2xl", !flush && "space-y-4 px-4 py-4")}>{children}</div>
      </main>
      {footer && <div className="hs-footer safe-b border-t border-line bg-bg px-4 py-3"><div className="mx-auto max-w-2xl">{footer}</div></div>}
    </div>
  );
}

export function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("space-y-2", className)}>
      <div className="flex items-end justify-between gap-2 px-1">
        <h2 className="text-sm font-bold tracking-wide text-muted uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Spodní list (modál vyjíždějící zdola). */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-end justify-center" role="dialog" aria-modal="true">
      <div className="anim-fade absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="anim-sheet safe-b relative flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-3xl bg-bg shadow-card">
        <div className="flex items-center gap-2 px-4 pt-3 pb-1">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{title}</h2>
          <IconButton icon="close" label="Zavřít" onClick={onClose} />
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Tabs<V extends string>({ value, onChange, tabs }: { value: V; onChange: (v: V) => void; tabs: { value: V; label: ReactNode }[] }) {
  return (
    <div role="tablist" className="flex gap-1 rounded-2xl bg-surface-2 p-1">
      {tabs.map((t) => (
        <button key={t.value} role="tab" type="button" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cx("min-h-11 flex-1 rounded-xl px-2 text-[0.9375rem] font-semibold", value === t.value ? "bg-surface text-ink shadow-card" : "text-muted")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ───────────────────────── Formuláře ─────────────────────────
const fieldCls = "w-full min-h-14 rounded-2xl border-2 border-line bg-surface px-4 text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none";
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block px-1 text-[0.9375rem] font-semibold">{label}</span>
      {children}
      {hint && <span className="block px-1 text-sm text-muted">{hint}</span>}
    </label>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(fieldCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx(fieldCls, "py-3", p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(fieldCls, "appearance-none", p.className)} />;
export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-14 w-full items-center gap-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className={cx("relative h-8 w-14 shrink-0 rounded-full transition-colors", checked ? "bg-primary" : "bg-line")}>
        <span className={cx("absolute top-1 size-6 rounded-full bg-white shadow transition-all", checked ? "left-7" : "left-1")} />
      </span>
    </button>
  );
}

// ───────────────────────── Stavové prvky ─────────────────────────
const URG_CLS: Record<Urgency, string> = {
  critical: "bg-critical-soft text-critical", urgent: "bg-urgent-soft text-urgent", normal: "bg-normal-soft text-normal", watch: "bg-watch-soft text-watch",
};
export function UrgencyBadge({ urgency, className }: { urgency: Urgency; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold", URG_CLS[urgency], className)}>
      <span className="size-2 rounded-full bg-current" />
      {URGENCY_LABEL[urgency]}
    </span>
  );
}
export function StatusBadge({ status, className }: { status: CaseStatus; className?: string }) {
  const good = status === "released" || status === "treated_on_site";
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-1 text-sm font-semibold",
      good ? "bg-primary-soft text-primary-strong" : isClosed(status) ? "bg-watch-soft text-watch" : "bg-dove-soft text-dove", className)}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Spinner({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-label="Načítám">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
export const Loading = ({ label = "Načítám…" }: { label?: string }) => (
  <div className="grid place-items-center gap-2 py-16 text-muted"><Spinner /><span className="text-sm">{label}</span></div>
);
export function Empty({ icon = "bird", title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 px-6 py-12 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-surface-2 text-dove"><Icon name={icon} size={30} /></span>
      <h3 className="text-lg font-bold">{title}</h3>
      {children && <p className="max-w-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
export function Notice({ tone = "info", icon, title, children }: { tone?: "info" | "warn" | "danger" | "ok"; icon?: IconName; title?: ReactNode; children?: ReactNode }) {
  const cls = { info: "bg-normal-soft text-ink", warn: "bg-urgent-soft text-ink", danger: "bg-critical-soft text-ink", ok: "bg-primary-soft text-ink" }[tone];
  const ic = { info: "text-normal", warn: "text-urgent", danger: "text-critical", ok: "text-primary-strong" }[tone];
  return (
    <div className={cx("flex gap-3 rounded-2xl p-4", cls)}>
      <Icon name={icon ?? (tone === "ok" ? "check" : tone === "info" ? "info" : "alert")} className={cx("mt-0.5 shrink-0", ic)} />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className="text-[0.9375rem]">{children}</div>}
      </div>
    </div>
  );
}
export function ProgressBar({ value, className, tone = "primary" }: { value: number; className?: string; tone?: "primary" | "accent" | "gold" }) {
  const bg = { primary: "bg-primary", accent: "bg-accent", gold: "bg-gold" }[tone];
  return (
    <div className={cx("h-3 overflow-hidden rounded-full bg-surface-2", className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx("h-full rounded-full transition-[width] duration-700", bg)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}
export function Avatar({ name, url, size = 44 }: { name: string; url?: string | null; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} referrerPolicy="no-referrer" />;
  return <span className="grid shrink-0 place-items-center rounded-full bg-dove-soft font-bold text-dove" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>;
}
/** Řádek seznamu s šipkou. */
export function Row({ icon, title, subtitle, to, onClick, right, tone }: { icon?: IconName; title: ReactNode; subtitle?: ReactNode; to?: string; onClick?: () => void; right?: ReactNode; tone?: "danger" }) {
  const inner = (
    <>
      {icon && <span className={cx("grid size-11 shrink-0 place-items-center rounded-2xl", tone === "danger" ? "bg-critical-soft text-critical" : "bg-primary-soft text-primary-strong")}><Icon name={icon} /></span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{title}</span>
        {subtitle && <span className="block truncate text-sm text-muted">{subtitle}</span>}
      </span>
      {right ?? ((to || onClick) && <Icon name="chevron" size={20} className="shrink-0 text-muted" />)}
    </>
  );
  const cls = "flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-surface-2";
  if (to) return <Link to={to} className={cls}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}
export const RowGroup = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line overflow-hidden rounded-3xl bg-surface shadow-card">{children}</div>;

// ───────────────────────── Toast ─────────────────────────
interface ToastApi { show: (msg: string, tone?: "ok" | "error") => void }
const ToastCtx = createContext<ToastApi>({ show: () => {} });
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "error"; id: number } | null>(null);
  const timer = useRef<number>(0);
  const show = useCallback((msg: string, tone: "ok" | "error" = "ok") => {
    window.clearTimeout(timer.current);
    setToast({ msg, tone, id: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), tone === "error" ? 5000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      {toast && createPortal(
        <div key={toast.id} role="status" className="anim-fade pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+12px)] z-[1100] flex justify-center px-4">
          <div className={cx("flex max-w-md items-center gap-2 rounded-2xl px-4 py-3 font-semibold text-white shadow-card", toast.tone === "error" ? "bg-critical" : "bg-ink dark:bg-surface-2 dark:text-ink")}>
            <Icon name={toast.tone === "error" ? "alert" : "check"} size={20} />{toast.msg}
          </div>
        </div>, document.body)}
    </ToastCtx.Provider>
  );
}

// ───────────────────────── Hooky ─────────────────────────
/** Načtení dat s jednoduchým stavem. `reload()` načte znovu bez probliknutí. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const run = useCallback(async () => {
    try {
      const data = await fnRef.current();
      setState({ data, loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setState((s) => ({ ...s, loading: true })); void run(); }, deps);
  return { ...state, reload: run };
}

/** Spustí akci, ukáže chybu jako toast, vrací busy stav. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = useCallback(async (fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(true);
    try {
      await fn();
      if (okMsg) toast.show(okMsg);
      return true;
    } catch (e) {
      toast.show((e as Error).message || "Něco se nepovedlo. Zkuste to prosím znovu.", "error");
      return false;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { busy, run };
}
