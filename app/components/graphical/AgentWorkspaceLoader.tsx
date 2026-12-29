"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const DOTTED_BACKGROUND_STYLE = {
  backgroundImage: "radial-gradient(circle, #20232d 1.1px, transparent 1.1px)",
  backgroundSize: "24px 24px",
} as const;

function CanvasPlaceholder() {
  return (
    <div
      aria-hidden="true"
      className="relative w-full h-[580px] bg-[#0c0d12] overflow-hidden select-none cursor-default"
      style={DOTTED_BACKGROUND_STYLE}
    />
  );
}

// The interactive desktop canvas is code-split into its own chunk and only
// requested on the client once the >=1024px viewport is near the section.
const GraphicalAgentWorkspaceDesktop = dynamic(
  () => import("./GraphicalAgentWorkspaceDesktop"),
  {
    ssr: false,
    loading: () => <CanvasPlaceholder />,
  },
);

export default function AgentWorkspaceLoader() {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    const el = placeholderRef.current;
    if (!el) return;

    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    let observer: IntersectionObserver | null = null;
    let nearViewport = false;

    const stopObserving = () => {
      observer?.disconnect();
      observer = null;
    };

    const startObserving = () => {
      if (observer || nearViewport) return;
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            nearViewport = true;
            stopObserving();
            setMounted(true);
          }
        },
        { rootMargin: "200px 0px" },
      );
      observer.observe(el);
    };

    const handleDesktopChange = () => {
      if (desktopQuery.matches) {
        startObserving();
      } else {
        stopObserving();
      }
    };

    handleDesktopChange();
    desktopQuery.addEventListener("change", handleDesktopChange);

    return () => {
      desktopQuery.removeEventListener("change", handleDesktopChange);
      stopObserving();
    };
  }, [mounted]);

  return (
    <div ref={placeholderRef} className="hidden lg:block relative w-full">
      {mounted ? <GraphicalAgentWorkspaceDesktop /> : <CanvasPlaceholder />}
    </div>
  );
}
