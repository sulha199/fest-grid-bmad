import * as React from 'react';
import { LogoMark } from './LogoMark';

export function Logo({ className }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 lg:gap-3 ${className || ''}`}>
      {/* Owner prototype 2026-12-22 (desktop sidebar): from `lg` the 2x2 mark sits in a coral tile with an ink border and a hard shadow. */}
      <span className="flex shrink-0 items-center justify-center lg:size-10 lg:rounded-md lg:border-2 lg:border-ink lg:bg-secondary lg:shadow-sm">
        {/* 2x2 grid logomark */}
        <LogoMark className="size-6 lg:size-5" />
      </span>
      {/* Logotype: hidden on tablet rail (hidden lg:flex) */}
      <div className="text-xl tracking-tight hidden lg:flex items-baseline">
        <span className="font-bold">Fest</span>
        <span className="font-light">Daily</span>
      </div>
    </div>
  );
}
