"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";

const HIDE_UNTIL_KEY = "pr-cobranca-alert-until";
const HIDE_FOR_MS = 24 * 60 * 60 * 1000;

// Shown on entering the Quadro when some approved chamados still have no date
// and a cobrança is due. "Deixar para depois" hides it for a day, remembered
// in this browser only (it never needs to be reliable or shared).
export function SemDataBanner({ count }: { count: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const until = Number(localStorage.getItem(HIDE_UNTIL_KEY) ?? "0");
      setVisible(!(until > Date.now()));
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible || count <= 0) return null;

  function later() {
    try {
      localStorage.setItem(HIDE_UNTIL_KEY, String(Date.now() + HIDE_FOR_MS));
    } catch {
      // Without storage it just comes back next time.
    }
    setVisible(false);
  }

  return (
    <div
      role="alert"
      className="border-b border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30"
    >
      <div className="mx-auto flex w-full max-w-[100rem] flex-wrap items-center justify-between gap-3 px-6 py-3">
        <p className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-200">
          <BellRing className="h-4 w-4 shrink-0" aria-hidden />
          Você tem {count} {count === 1 ? "chamado aprovado sem data" : "chamados aprovados sem data"}.
          Deseja realizar a cobrança?
        </p>
        <div className="flex items-center gap-2">
          <Link href="/cobrancas">
            <Button type="button">Ver chamados</Button>
          </Link>
          <Button type="button" variant="secondary" onClick={later}>
            Deixar para depois
          </Button>
        </div>
      </div>
    </div>
  );
}
