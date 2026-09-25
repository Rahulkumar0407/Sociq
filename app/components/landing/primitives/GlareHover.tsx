"use client";

import { useRef } from "react";
import type { ReactNode } from "react";

interface GlareHoverProps {
  children: ReactNode;
  className?: string;
}

export default function GlareHover({ children, className = "" }: GlareHoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={ref}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 100;
        const y = ((event.clientY - rect.top) / rect.height) * 100;
        event.currentTarget.style.setProperty("--glare-x", `${x}%`);
        event.currentTarget.style.setProperty("--glare-y", `${y}%`);
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.setProperty("--glare-x", "50%");
        event.currentTarget.style.setProperty("--glare-y", "35%");
      }}
      className={`sociq-glare-hover ${className}`}
    >
      <span aria-hidden="true" className="sociq-glare-hover-sheen" />
      {children}
    </div>
  );
}
