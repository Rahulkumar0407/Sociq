"use client";

/**
 * ConversationCard — the floating "Top conversation" preview that overlaps
 * the lower-left of the dashboard.
 *
 * This is a demo social post. The author, handle and counts are illustrative
 * placeholders for a product preview — they are not a real account and not
 * captured engagement.
 */

import React from "react";
import { Bookmark, Heart, MessageCircle, Repeat2 } from "lucide-react";
import HeroAvatar from "./HeroAvatar";
import { VerifiedBadge, XMark } from "./PlatformGlyphs";
import { heroConversation } from "./heroFixtures";
import { COMING_SOON_COPY } from "@/lib/platformAvailability";

export default function ConversationCard() {
  const { label, platform, author, body, metrics } = heroConversation;

  return (
    <article className="hx-convo" aria-label="Conversation preview (demo)">
      <header className="hx-convo-head">
        <span className="hx-eyebrow-dot" aria-hidden="true" />
        <span className="hx-convo-label">{label}</span>
        <span className="hx-convo-badge" aria-hidden="true">
          {platform === "x" ? <XMark /> : null}
        </span>
        {platform === "x" ? (
          <span
            role="note"
            title={COMING_SOON_COPY.x.description}
            aria-label={`${COMING_SOON_COPY.x.title}: ${COMING_SOON_COPY.x.label}. ${COMING_SOON_COPY.x.description}`}
            className="ml-auto font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[#966981] dark:text-[#8A91A4]"
          >
            {COMING_SOON_COPY.x.label}
          </span>
        ) : null}
      </header>

      <div className="hx-convo-author">
        <span className="hx-avatar" style={{ width: "calc(var(--du) * 3.1)", height: "calc(var(--du) * 3.1)" }}>
          <HeroAvatar tone={author.tone} className="h-full w-full" />
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="hx-convo-name">{author.name}</span>
            <VerifiedBadge className="h-[calc(var(--du)*1.35)] w-[calc(var(--du)*1.35)]" />
          </span>
          <span className="hx-convo-handle block">
            {author.handle} {author.time}
          </span>
        </span>
      </div>

      <p className="hx-convo-body">{body}</p>
      {platform === "x" ? (
        <p
          role="note"
          className="mt-1 font-mono-tech text-[9px] leading-relaxed text-[#966981] dark:text-[#8A91A4]"
        >
          {COMING_SOON_COPY.x.description}
        </p>
      ) : null}

      <div className="hx-convo-actions">
        <span className="hx-convo-action">
          <Heart aria-hidden="true" />
          {metrics.likes}
        </span>
        <span className="hx-convo-action">
          <MessageCircle aria-hidden="true" />
          {metrics.replies}
        </span>
        <span className="hx-convo-action">
          <Repeat2 aria-hidden="true" />
          {metrics.reposts}
        </span>
        <span className="hx-convo-action">
          <Bookmark aria-hidden="true" />
          <span className="sr-only">Save</span>
        </span>
      </div>
    </article>
  );
}
