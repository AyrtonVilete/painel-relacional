// Shown while the chart code (recharts, the heaviest dependency of the app) is
// still being downloaded. It only needs to hold roughly the same space as the
// charts so the page does not jump when they appear.
export function ChartsPlaceholder() {
  return (
    <div role="status" aria-busy="true" className="space-y-6">
      <span className="sr-only">Carregando gráficos…</span>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="h-3.5 w-24 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
            <div className="mt-3 h-7 w-16 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="h-4 w-40 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
            <div className="mt-4 h-52 w-full animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
