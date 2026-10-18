"use client";

/**
 * HeroWorkspace — the layered product interface on the right of the hero.
 *
 * Composition only: a compact vertical sidebar, the trending-conversations
 * panel that overlaps it, a soft "previous surface" panel behind the
 * floating conversation card, and the compose column. Everything is real
 * DOM laid out with CSS — no screenshot, no canvas, no 3D.
 *
 * Depth here is 2D: small opposite rotations per column, warm low-opacity
 * shadows, and plain z-index overlap. Geometry is expressed in `--du`
 * (design units) so the whole thing scales proportionally with its
 * container instead of drifting at other viewport widths.
 */

import React from "react";
import {
  Archive,
  CalendarDays,
  Layers,
  Pencil,
  Search,
} from "lucide-react";
import MockArt from "./MockArt";
import ConversationCard from "./ConversationCard";
import { heroSidebarItems, heroTopics } from "./heroFixtures";

const SIDEBAR_ICONS = {
  search: Search,
  pencil: Pencil,
  layers: Layers,
  calendar: CalendarDays,
  archive: Archive,
} as const;

/** Small orange "this is climbing" indicator on each trending row. */
function TrendArrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="hx-trend-arrow"
      aria-hidden="true"
    >
      <path d="M3 17.5 8 12l3.6 3.4L20 6.6" />
      <path d="M14.6 6.6H20V12" />
    </svg>
  );
}

function WorkspaceSidebar() {
  return (
    <nav className="hx-side" aria-label="Workspace (preview)">
      <span className="hx-side-brand" aria-hidden="true">
        S
      </span>
      {heroSidebarItems.map((item) => {
        const Icon = SIDEBAR_ICONS[item.icon];
        return (
          <span
            key={item.id}
            className="hx-side-item"
            data-active={item.active ? "true" : "false"}
            aria-current={item.active ? "page" : undefined}
          >
            <span className="hx-side-chip">
              <Icon aria-hidden="true" />
            </span>
            <span>{item.label}</span>
          </span>
        );
      })}
    </nav>
  );
}

function TrendingPanel() {
  return (
    <section className="hx-trend" aria-label="Trending today (preview)">
      <header className="hx-trend-head">
        <h2 className="hx-trend-title">Trending today</h2>
        <span className="hx-trend-see-all">See all</span>
      </header>
      <ul className="hx-trend-rows">
        {heroTopics.map((topic) => (
          <li key={topic.id} className="hx-trend-row">
            <span className="hx-trend-thumb">
              <MockArt variant={topic.art} />
            </span>
            <span className="min-w-0">
              <span className="hx-trend-name block truncate">{topic.name}</span>
              <span className="hx-trend-meta block">{topic.posts}</span>
            </span>
            <TrendArrow />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The softened surface the conversation card is lifted off. */
function GhostPanel() {
  return (
    <div className="hx-ghost" aria-hidden="true">
      <div className="hx-ghost-bar" />
      <div className="hx-ghost-row">
        <span className="hx-ghost-blob" style={{ width: 34, height: 34 }} />
        <span className="flex-1">
          <span className="hx-ghost-blob block" style={{ width: "58%", height: 9 }} />
          <span
            className="hx-ghost-blob mt-1.5 block"
            style={{ width: "82%", height: 9 }}
          />
        </span>
      </div>
      <div className="mt-4 space-y-2">
        <span className="hx-ghost-blob block" style={{ width: "92%", height: 8 }} />
        <span className="hx-ghost-blob block" style={{ width: "76%", height: 8 }} />
      </div>
    </div>
  );
}

export default function HeroBackdrop() {
  return (
    <>
      <WorkspaceSidebar />
      <TrendingPanel />
      <GhostPanel />
      <ConversationCard />
    </>
  );
}
