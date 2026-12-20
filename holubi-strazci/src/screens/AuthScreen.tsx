import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { repo } from "@/data";
import { useAuth } from "@/lib/auth";
import { Button, Field, Icon, Input, Notice, Tabs, useAction } from "@/ui";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.500-.2-2.200H12v4.200h5.900a5 5 0 0 1-2.200 3.300v2.700h3.500c2.100-1.900 3.300-4.700 3.300-8Z" />
      <path fill="#34A853" d="M12 23c3 0 5.500-1 7.300-2.700l-3.500-2.700c-1 .7-2.300 1.100-3.800 1.100-2.900 0-5.300-1.900-6.200-4.600H2.200v2.800A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.800 14.100a6.600 6.600 0 0 1 0-4.200V7.100H2.200a11 11 0 0 0 0 9.800l3.600-2.800Z" />
      <path fill="#EA4335" d="M12 5.400c1.600 0 3.100.600 4.200 1.600l3.100-3.100A11 11 0 0 0 2.200 7.100l3.600 2.800C6.700 7.300 9.100 5.400 12 5.400Z" />
    </svg>
  );
}

export default function AuthScreen() {
  const { user } = useAuth();
  const nav = useNavigate();
  const act = useAction();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => { if (user) nav("/profil", { replace: true }); }, [user, nav]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void act.run(async () => {
      if (mode === "in") return repo.signInWithPassword(email.trim(), password);
      if (name.trim().length < 2) throw new Error("Napište prosím jméno nebo přezdívku.");
      if (password.length < 8) throw new Error("Heslo musí mít aspoň 8 znaků.");
      await repo.signUp(email.trim(), password, name.trim());
      if (!(await repo.getSession())) setSent(true); // čeká se na potvrzení e-mailu
    });
  };

  return (
    <div className="safe-t safe-b h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-5 px-5 py-6">
        <Link to="/" className="-ml-2 inline-flex min-h-12 items-center gap-1 self-start px-2 font-semibold text-muted"><Icon name="back" size={20} />Zpět na mapu</Link>
        <div className="space-y-2">
          <span className="grid size-16 place-items-center rounded-3xl bg-primary text-on-primary"><Icon name="bird" size={36} /></span>
          <h1 className="text-3xl leading-tight font-bold">Vítejte v hejnu</h1>
          <p className="text-muted">S účtem můžete přebírat případy, sbírat Zrnka a pírka a psát si s ostatními strážci.</p>
        </div>

        {sent ? (
          <Notice tone="ok" title="Ještě potvrďte e-mail">Poslali jsme vám odkaz na {email}. Po kliknutí budete přihlášeni.</Notice>
        ) : (
          <>
            <Button variant="secondary" block busy={act.busy} onClick={() => void act.run(() => repo.signInWithGoogle())}>
              <GoogleMark />Pokračovat přes Google
            </Button>
            <div className="flex items-center gap-3 text-sm text-muted"><span className="h-px flex-1 bg-line" />nebo e-mailem<span className="h-px flex-1 bg-line" /></div>
            <Tabs value={mode} onChange={setMode} tabs={[{ value: "in", label: "Přihlášení" }, { value: "up", label: "Nový účet" }]} />
            <form onSubmit={submit} className="space-y-4">
              {mode === "up" && <Field label="Jméno nebo přezdívka"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={40} required /></Field>}
              <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required /></Field>
              <Field label="Heslo" hint={mode === "up" ? "Aspoň 8 znaků." : undefined}>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "in" ? "current-password" : "new-password"} required />
              </Field>
              <Button type="submit" block busy={act.busy}>{mode === "in" ? "Přihlásit se" : "Založit účet"}</Button>
            </form>
          </>
        )}

        <div className="mt-auto space-y-3 pt-2">
          <Notice tone="info">Našli jste holuba v nouzi? Účet nepotřebujete – nahlášení zabere minutu.</Notice>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/nahlasit" className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-primary-soft px-3 text-center font-semibold text-primary-strong">Nahlásit holuba</Link>
            <Link to="/" className="inline-flex min-h-12 items-center justify-center rounded-2xl border-2 border-line bg-surface px-3 text-center font-semibold">Pokračovat bez účtu</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
