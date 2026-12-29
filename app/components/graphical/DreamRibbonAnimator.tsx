"use client";

import { useEffect } from "react";
import {
  COUNT,
  interpolateSpline,
  leftKeyframes,
  rightKeyframes,
} from "./dreamSpline";

// Null-rendering client island that drives the decorative ribbon animation
// via direct DOM updates, keeping GraphicalDreamSection a server component.
export default function DreamRibbonAnimator() {
  useEffect(() => {
    const sectionEl = document.querySelector<HTMLElement>("[data-dream-section]");
    if (!sectionEl) return;

    const leftContainer = sectionEl.querySelector<HTMLElement>("[data-dream-left]");
    const rightContainer = sectionEl.querySelector<HTMLElement>("[data-dream-right]");
    const leftNodes = leftContainer?.children;
    const rightNodes = rightContainer?.children;

    if (!leftNodes || !rightNodes) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let prefersReducedMotion = mq.matches;
    let isVisible = false;
    let animationFrameId: number | null = null;

    const stopAnimation = () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };

    // High-performance 60fps direct-DOM animation loop
    // Pauses when offscreen, on small mobile (<640px), or when reduced motion is preferred
    const startAnimation = () => {
      if (animationFrameId !== null) return;
      if (!isVisible || prefersReducedMotion) return;
      if (window.innerWidth < 640) return;

      let startTime: number | null = null;
      const speed = 0.045; // Smooth, hypnotic marching speed

      const animate = (timestamp: number) => {
        if (!startTime) startTime = timestamp;
        const elapsed = (timestamp - startTime) / 1000;
        const progress = (elapsed * speed) % 1;

        // 1. Update Left Arch (Instagram Hearts)
        for (let i = 0; i < COUNT; i++) {
          const node = leftNodes[i] as HTMLElement;
          if (!node) continue;

          const u = (i / COUNT + progress) % 1;
          const pt = interpolateSpline(leftKeyframes, u);
          const ptNext = interpolateSpline(leftKeyframes, Math.min(1, u + 0.015));
          const dx = ptNext.x - pt.x;
          const dy = ptNext.y - pt.y;
          const rot = (Math.atan2(dy, dx) * 180) / Math.PI;

          // Color transition along curve: Lavender/Periwinkle -> Magenta -> Hot Rose/Pink
          const hue = Math.round(260 + u * 80);
          const saturation = Math.round(85 + u * 10);
          const lightness = Math.round(68 - u * 16);

          // Tactile stamp-down scale effect as new cards enter the ribbon
          const scale = u < 0.08 ? 0.82 + (u / 0.08) * 0.18 : 1;
          // Fade in at head, fade out behind note at tail
          const opacity = u < 0.08 ? u / 0.08 : u > 0.92 ? (1 - u) / 0.08 : 1;

          const zIndex = Math.round(u * COUNT) + 1;

          node.style.left = `calc(50% + ${pt.x.toFixed(1)}px)`;
          node.style.top = `${pt.y.toFixed(1)}px`;
          node.style.transform = `translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(2)})`;
          node.style.opacity = opacity.toFixed(2);
          node.style.zIndex = `${zIndex}`;

          const innerCard = node.firstElementChild as HTMLElement;
          if (innerCard) {
            innerCard.style.backgroundColor = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
          }
        }

        // 2. Update Right Arch (LinkedIn Likes & X Stars)
        for (let i = 0; i < COUNT; i++) {
          const node = rightNodes[i] as HTMLElement;
          if (!node) continue;

          const u = (i / COUNT + progress) % 1;
          const pt = interpolateSpline(rightKeyframes, u);
          const ptNext = interpolateSpline(rightKeyframes, Math.min(1, u + 0.015));
          const dx = ptNext.x - pt.x;
          const dy = ptNext.y - pt.y;
          const rot = (Math.atan2(dy, dx) * 180) / Math.PI;

          // Color transition along curve: Emerald Green -> Lime -> Sunlit Yellow -> Golden Amber
          const hue = Math.round(145 - u * 105);
          const saturation = Math.round(80 + u * 15);
          const lightness = Math.round(48 + u * 8);

          // Tactile stamp scale effect emerging from behind the note
          const scale = u < 0.08 ? 0.82 + (u / 0.08) * 0.18 : 1;
          // Fade in from behind note, fade out at bottom-right tail
          const opacity = u < 0.08 ? u / 0.08 : u > 0.92 ? (1 - u) / 0.08 : 1;

          const zIndex = Math.round(u * COUNT) + 1;

          node.style.left = `calc(50% + ${pt.x.toFixed(1)}px)`;
          node.style.top = `${pt.y.toFixed(1)}px`;
          node.style.transform = `translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(2)})`;
          node.style.opacity = opacity.toFixed(2);
          node.style.zIndex = `${zIndex}`;

          const innerCard = node.firstElementChild as HTMLElement;
          if (innerCard) {
            innerCard.style.backgroundColor = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
          }
        }

        animationFrameId = requestAnimationFrame(animate);
      };

      animationFrameId = requestAnimationFrame(animate);
    };

    const syncAnimation = () => {
      if (isVisible && !prefersReducedMotion && window.innerWidth >= 640) {
        startAnimation();
      } else {
        stopAnimation();
      }
    };

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      prefersReducedMotion = event.matches;
      syncAnimation();
    };
    mq.addEventListener("change", handleReducedMotionChange);

    // Pause offscreen animations via IntersectionObserver
    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        syncAnimation();
      },
      { rootMargin: "100px" },
    );
    observer.observe(sectionEl);

    return () => {
      stopAnimation();
      observer.disconnect();
      mq.removeEventListener("change", handleReducedMotionChange);
    };
  }, []);

  return null;
}
