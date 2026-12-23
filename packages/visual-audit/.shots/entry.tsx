import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventPlaceChip } from '../../ui/src/features/events/EventPlaceChip';
const labels = { mapTrustLabel: 'x', newTabLabel: 'y' };
const base = 'Kedai Contoh Plaza Contoh Jogja Lippo Mal Besar Utara Selatan Timur Barat Tengah';
const samples: Record<string, string> = {
  mixed: base,
  caps: base.toUpperCase(),
  wide: 'Wwmm Wwmm Wwmm Wwmm Wwmm Wwmm Wwmm Wwmm Wwmm Wwmm Wwmm',
  narrow: 'illi illi illi illi illi illi illi illi illi illi illi',
};
const w = (window as unknown as { __w: number }).__w;
createRoot(document.getElementById('root')!).render(
  <div style={{ width: w }} className="flex flex-col gap-2">
    {Object.entries(samples).flatMap(([k, text]) => Array.from({ length: 60 }, (_, i) => i + 8).map((n) => (
      <div key={k + n} data-k={k} data-n={n} className="flex flex-wrap"><EventPlaceChip place={text.slice(0, n).trim().replace(/,$/, '')} labels={labels} className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border-2 border-ink bg-card px-2.5 py-1 text-xs font-bold text-foreground" /></div>
    )))}
  </div>,
);
