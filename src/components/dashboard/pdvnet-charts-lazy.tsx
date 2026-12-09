"use client";

import dynamic from "next/dynamic";
import { ChartsPlaceholder } from "@/components/dashboard/charts-placeholder";

// The charts pull in recharts, which is large. Loading them on demand keeps
// it out of the JavaScript every visitor of this page has to download and run
// before the page becomes usable. `ssr: false` is only allowed in a client
// component, hence this small wrapper for the (server) page.
export const PdvnetCharts = dynamic(
  () => import("@/components/dashboard/pdvnet-charts").then((m) => m.PdvnetCharts),
  { ssr: false, loading: () => <ChartsPlaceholder /> }
);
