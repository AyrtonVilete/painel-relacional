import { LogoMark } from "@/components/brand/logo-mark";

// Shown by each route's loading.tsx while the server is still fetching the
// page's data. Without it the screen stays blank until the whole page is
// ready; with it the header and the page's rough shape appear immediately and
// the real content replaces them. Pure markup, no data and nothing per user,
// so it is safe to render before the session has been looked at.

function Bar({ className }: { className: string }) {
  return (
    <div className={`animate-pulse rounded-md bg-slate-200 dark:bg-slate-800 ${className}`} />
  );
}

function HeaderSkeleton() {
  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-[100rem] items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <div>
            <Bar className="h-3.5 w-32" />
            <Bar className="mt-1.5 h-3 w-44" />
          </div>
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          <Bar className="h-8 w-20" />
          <Bar className="h-8 w-24" />
          <Bar className="h-8 w-20" />
          <Bar className="h-8 w-8" />
        </div>
      </div>
    </header>
  );
}

function Frame({
  fullHeight,
  children,
}: {
  fullHeight?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={`flex flex-col bg-slate-50 dark:bg-slate-950 ${
        fullHeight ? "h-screen" : "min-h-screen"
      }`}
    >
      <span className="sr-only">Carregando…</span>
      <HeaderSkeleton />
      {children}
    </div>
  );
}

// The kanban: a few columns of cards.
export function BoardSkeleton() {
  return (
    <Frame fullHeight>
      <div className="mx-auto flex w-full min-w-0 max-w-[100rem] flex-1 flex-col gap-4 overflow-hidden px-6 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <Bar className="h-8 w-28" />
          <Bar className="h-8 w-28" />
          <Bar className="h-8 w-28" />
          <Bar className="h-8 w-40" />
        </div>
        <div className="flex flex-1 gap-4 overflow-hidden">
          {[3, 2, 3, 1].map((cards, column) => (
            <div
              key={column}
              className="flex w-72 shrink-0 flex-col gap-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-900"
            >
              <Bar className="h-4 w-32" />
              {Array.from({ length: cards }).map((_, card) => (
                <div
                  key={card}
                  className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
                >
                  <Bar className="h-3.5 w-full" />
                  <Bar className="mt-2 h-3 w-2/3" />
                  <div className="mt-4 flex gap-2">
                    <Bar className="h-5 w-14" />
                    <Bar className="h-5 w-16" />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

// Dashboards: title, a row of figures and a couple of charts.
export function DashboardSkeleton() {
  return (
    <Frame>
      <main className="mx-auto w-full max-w-[100rem] flex-1 px-6 py-8">
        <Bar className="h-6 w-48" />
        <Bar className="mt-2 h-4 w-72" />
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <Bar className="h-3.5 w-24" />
              <Bar className="mt-3 h-7 w-16" />
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <Bar className="h-4 w-40" />
              <Bar className="mt-4 h-52 w-full" />
            </div>
          ))}
        </div>
      </main>
    </Frame>
  );
}

// Lists and tables: title, then rows.
export function ListSkeleton() {
  return (
    <Frame>
      <main className="mx-auto w-full max-w-[100rem] flex-1 px-6 py-8">
        <Bar className="h-6 w-48" />
        <Bar className="mt-2 h-4 w-80" />
        <div className="mt-6 space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <Bar className="h-4 w-1/2" />
              <Bar className="mt-2 h-3 w-1/3" />
            </div>
          ))}
        </div>
      </main>
    </Frame>
  );
}
