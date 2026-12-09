"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Defers mounting below-the-fold landing sections (and their JS chunks,
 * loaded via next/dynamic by the parent) until the placeholder approaches
 * the viewport. The placeholder reserves comparable height in the section's
 * own background so scroll position and layout stay stable when the real
 * section mounts. Hero/navigation remain eager.
 */
export default function DeferredSection({
  children,
  minHeight,
  backgroundClassName = "",
}: {
  children: React.ReactNode;
  minHeight: number;
  backgroundClassName?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: "900px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={backgroundClassName} style={ready ? undefined : { minHeight }}>
      {ready ? children : null}
    </div>
  );
}
