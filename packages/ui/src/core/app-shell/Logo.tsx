import * as React from 'react';
import { LogoMark } from './LogoMark';

/** `compact` draws the coral tile alone (the collapsed sidebar). */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={`flex items-center gap-3 ${className || ''}`}>
      {/* Owner prototype 2026-12-22: the 2x2 mark sits in a coral tile with an ink border and a hard shadow. */}
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-secondary shadow-sm">
        {/* 2x2 grid logomark */}
        <LogoMark className="size-5" />
      </span>
      {!compact && (
        <div className="text-xl tracking-tight flex items-baseline">
          <span className="font-bold">Fest</span>
          <span className="font-light">Daily</span>
        </div>
      )}
    </div>
  );
}
