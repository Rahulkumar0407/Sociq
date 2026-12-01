"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import type { FeedPost } from "@/app/types";
import { SectionHead } from "./dash/primitives";

interface UpcomingScheduleProps {
  posts: FeedPost[];
  onCreateClick: () => void;
  onInspectPost?: (post: FeedPost) => void;
  onViewAll?: () => void;
}

export default function UpcomingSchedule({ onCreateClick }: UpcomingScheduleProps) {
  // Deprecated by the Overview's publication-backed "Next out" panel. Feed
  // posts have no reliable publication relationship, so none can be scheduled.
  return (
    <section aria-label="Upcoming publications">
      <SectionHead eyebrow="Coming up" title="Next out" />

      <div className="pt-4">
        <p className="text-[13px] leading-[1.5] text-[var(--dash-text-secondary)]">
          Publication schedules live in Calendar.
        </p>
        <button
          type="button"
          onClick={onCreateClick}
          className="dash-link mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold"
        >
          Open Studio
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>
    </section>
  );
}
