"use client";

import type { ReactNode } from "react";
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export default function LandingChoreography({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    const context = gsap.context(() => {
      const scenes = gsap.utils.toArray<HTMLElement>("[data-gsap-scene]");

      scenes.forEach((scene) => {
        const object = scene.querySelector<HTMLElement>("[data-gsap-object]");
        if (object) {
          gsap.fromTo(
            object,
            { autoAlpha: 0.72, y: 18 },
            {
              autoAlpha: 1,
              y: 0,
              ease: "none",
              scrollTrigger: {
                trigger: scene,
                start: "top 88%",
                end: "top 56%",
                scrub: 0.65,
              },
            }
          );
        }

        const threads = scene.querySelectorAll<SVGPathElement>("[data-flow-thread]");
        threads.forEach((thread, index) => {
          gsap.fromTo(
            thread,
            { strokeDashoffset: 280 },
            {
              strokeDashoffset: 0,
              ease: "none",
              scrollTrigger: {
                trigger: scene,
                start: "top 84%",
                end: "top 48%",
                scrub: 0.8,
              },
              delay: index * 0.02,
            }
          );
        });
      });

      const hero = document.querySelector<HTMLElement>("[data-gsap-hero]");
      if (hero) {
        gsap.to(hero, {
          y: -10,
          ease: "none",
          scrollTrigger: {
            trigger: hero,
            start: "top top",
            end: "bottom top",
            scrub: 0.7,
          },
        });
      }
    }, root);

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("resize", refresh);
    window.setTimeout(refresh, 0);

    return () => {
      window.removeEventListener("resize", refresh);
      context.revert();
    };
  }, []);

  return <div ref={root} className="contents">{children}</div>;
}
