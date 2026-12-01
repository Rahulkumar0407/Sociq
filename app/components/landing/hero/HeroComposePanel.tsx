"use client";

/**
 * HeroComposePanel — the create-your-post column of the hero dashboard.
 *
 * Reads top to bottom the way the product does: one seed draft, three
 * rewrite controls, then the LinkedIn output it shapes. X and Instagram are
 * illustrative previews marked Coming Soon, never active outputs.
 * Every string is illustrative demo copy for a product preview.
 */

import React from "react";
import { ChevronDown, Paperclip, Scissors, Sparkles, Smile } from "lucide-react";
import MockArt from "./MockArt";
import HeroAvatar from "./HeroAvatar";
import { InstagramGlyph, LinkedInGlyph, XGlyph } from "./PlatformGlyphs";
import {
  heroDraft,
  heroDraftActions,
  heroOutputs,
  heroVoiceFaces,
  heroVoiceLabel,
} from "./heroFixtures";
import { COMING_SOON_COPY } from "@/lib/platformAvailability";

const comingSoonCopyFor = (name: string) =>
  name === "X (Twitter)"
    ? COMING_SOON_COPY.x
    : name === "Instagram"
      ? COMING_SOON_COPY.instagram
      : null;

const CHIP_ICONS = {
  shorten: Scissors,
  casual: Smile,
  examples: Paperclip,
} as const;

const OUTPUT_GLYPHS = {
  linkedin: LinkedInGlyph,
  x: XGlyph,
  instagram: InstagramGlyph,
} as const;

function ComposeHeader() {
  return (
    <header className="hx-create-head">
      <h2 className="hx-create-title">Create your post</h2>

      <span
        className="hx-avatar"
        style={{ width: "calc(var(--du) * 2.6)", height: "calc(var(--du) * 2.6)" }}
      >
        <HeroAvatar tone={heroVoiceFaces[1]} className="h-full w-full" />
      </span>

      <span className="hx-voice">
        {heroVoiceLabel}
        <ChevronDown aria-hidden="true" />
      </span>

      <span
        className="hx-avatar"
        style={{ width: "calc(var(--du) * 3.4)", height: "calc(var(--du) * 3.4)" }}
      >
        <HeroAvatar tone={heroVoiceFaces[0]} className="h-full w-full" />
      </span>
    </header>
  );
}

function OutputMedia({
  art,
  tone,
  gridSecond,
}: {
  art: Parameters<typeof MockArt>[0]["variant"];
  tone: "wide" | "tall" | "grid";
  gridSecond?: Parameters<typeof MockArt>[0]["variant"];
}) {
  if (tone === "grid") {
    return (
      <span className="hx-out-media hx-out-media-grid" aria-hidden="true">
        <span>
          <MockArt variant={art} />
        </span>
        <span className="hx-grid-more">
          <MockArt variant={gridSecond ?? "plum"} />
          <span className="hx-grid-more-label">+2</span>
        </span>
      </span>
    );
  }

  return (
    <span
      className={`hx-out-media ${tone === "tall" ? "hx-out-media-tall" : "hx-out-media-wide"}`}
      aria-hidden="true"
    >
      <MockArt variant={art} />
    </span>
  );
}

export default function HeroComposePanel() {
  return (
    <div className="hx-compose">
      <section className="hx-create" aria-label="Create your post (preview)">
        <ComposeHeader />

        <p className="hx-draft">{heroDraft}</p>

        <div className="hx-chips">
          {heroDraftActions.map((action) => {
            const Icon = CHIP_ICONS[action.id];
            return (
              <span key={action.id} className="hx-chip">
                <Icon aria-hidden="true" />
                {action.label}
              </span>
            );
          })}
          <span className="hx-chip-ghost" aria-hidden="true">
            <Sparkles />
          </span>
        </div>
      </section>

      <div className="hx-outputs">
        {heroOutputs.map((output) => {
          const Glyph = OUTPUT_GLYPHS[output.id];
          const comingSoon = output.comingSoon ? comingSoonCopyFor(output.name) : null;
          return (
            <section
              key={output.id}
              className="hx-out"
              data-tone={output.artTone ?? "wide"}
              aria-label={`${output.name} adaptation (preview${comingSoon ? ", Coming Soon" : ""})`}
            >
              <header className="hx-out-head">
                <Glyph />
                <h3 className="hx-out-name">{output.name}</h3>
                {comingSoon ? (
                  <span
                    role="note"
                    title={comingSoon.description}
                    aria-label={`${comingSoon.title}: ${comingSoon.label}. ${comingSoon.description}`}
                    className="ml-auto font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[#966981] dark:text-[#8A91A4]"
                  >
                    {comingSoon.label}
                  </span>
                ) : null}
              </header>

              <OutputMedia
                art={output.art}
                tone={output.artTone ?? "wide"}
                gridSecond={output.gridSecond}
              />

              <div className="hx-out-body">
                <div className="hx-out-copy">
                  <p>{output.body}</p>
                  {output.lines ? (
                    <div className="hx-out-lines">
                      {output.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                  ) : null}
                  {output.tail ? <p className="hx-out-tail">{output.tail}</p> : null}
                  {comingSoon ? (
                    <p
                      role="note"
                      className="mt-2 font-mono-tech text-[9px] leading-relaxed text-[#966981] dark:text-[#8A91A4]"
                    >
                      {comingSoon.description}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
