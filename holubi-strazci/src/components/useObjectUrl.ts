import { useEffect, useState } from "react";

/** Dočasná URL pro náhled souboru; po odpojení se uvolní (bezpečné i ve StrictMode). */
export function useObjectUrl(file: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}
