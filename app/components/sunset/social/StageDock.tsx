"use client";

import { Check, Link2, Type, X } from "lucide-react";
import { useCallback, useState } from "react";
import { sunsetHero, sunsetSocial } from "@/content/sunset";
import { copyToClipboard } from "../helpers";
import { useToast } from "../Toast";

/**
 * StageDock — the expanded state that opens under the deck.
 *
 * One dock, two contents: the comment thread or the share panel for the
 * active platform post. It replaces the old hero's separate comment block and
 * export menu with a single, labelled region that the card's own buttons
 * toggle (aria-expanded on the triggers, Escape closes, focus stays in the
 * normal document order).
 */

export type DockPanel = "comments" | "share";

export default function StageDock({
  panel,
  platformLabel,
  postText,
  onClose,
}: {
  panel: DockPanel;
  /** Human label of the platform whose post the dock belongs to. */
  platformLabel: string;
  /** The exact post text the active card is showing, for copy actions. */
  postText: string;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [copied, setCopied] = useState<"link" | "text" | null>(null);

  const onCopy = useCallback(
    async (kind: "link" | "text") => {
      const value = kind === "link" ? sunsetSocial.share.url : postText;
      const ok = await copyToClipboard(value);
      if (ok) {
        setCopied(kind);
        toast(
          kind === "link"
            ? sunsetSocial.share.copiedLink
            : sunsetSocial.share.copiedText,
        );
        window.setTimeout(() => setCopied(null), 2000);
      } else {
        toast("Copy blocked — select the text to copy it");
      }
    },
    [postText, toast],
  );

  const isComments = panel === "comments";

  return (
    <div
      id="hero-stage-dock"
      role="region"
      aria-label={
        isComments ? sunsetSocial.comments.title : sunsetSocial.share.title
      }
      className="sh-dock sx-pane"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="sh-dock-title">
          {isComments ? sunsetSocial.comments.title : sunsetSocial.share.title}
          <span className="sh-dock-chip">{platformLabel}</span>
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label={sunsetSocial.comments.close}
          className="sh-dock-close"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      {isComments ? (
        <ul className="mt-3 space-y-3">
          {sunsetHero.comments.map((comment) => (
            <li key={comment.name} className="flex gap-3">
              <span aria-hidden="true" className="sh-dock-avatar">
                {comment.name
                  .split(" ")
                  .map((part) => part[0])
                  .join("")}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f6e8d4]">
                  {comment.name}{" "}
                  <span className="sh-mono font-normal text-[#f6e8d4]/55">
                    {comment.time}
                  </span>
                </p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-[#f6e8d4]/75">
                  {comment.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onCopy("link")}
              className="sh-dock-action"
            >
              {copied === "link" ? (
                <Check aria-hidden="true" className="h-4 w-4 text-[#ffc24b]" />
              ) : (
                <Link2 aria-hidden="true" className="h-4 w-4" />
              )}
              {copied === "link" ? sunsetSocial.share.copied : sunsetSocial.share.link}
            </button>
            <button
              type="button"
              onClick={() => void onCopy("text")}
              className="sh-dock-action"
            >
              {copied === "text" ? (
                <Check aria-hidden="true" className="h-4 w-4 text-[#ffc24b]" />
              ) : (
                <Type aria-hidden="true" className="h-4 w-4" />
              )}
              {copied === "text" ? sunsetSocial.share.copied : sunsetSocial.share.text}
            </button>
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-[#f6e8d4]/45">
            {sunsetSocial.share.note}
          </p>
        </div>
      )}
    </div>
  );
}
