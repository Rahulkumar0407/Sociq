"use client";

import {
  Bookmark,
  ChartNoAxesColumn,
  Ellipsis,
  Globe,
  Heart,
  MessageCircle,
  Repeat2,
  Send,
  Share,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { sunsetHero, sunsetSocial } from "@/content/sunset";
import { useToast } from "../Toast";
import ReactionBurst, {
  type BurstDirection,
  type BurstKind,
} from "./ReactionBurst";
import { formatEngagement } from "./deck";

/**
 * The three platform-native posts in the hero deck.
 *
 * Each card follows its own platform's conventions — shell, density, type
 * rhythm, action row and state colors — rather than reskinning one shared
 * card. Identities and counts are illustrative demo content (see
 * `sunsetSocial`); nothing here is wired to a real account.
 *
 * When `interactive` is false the card renders as a static preview: controls
 * become inert spans, so peeking cards can sit behind the deck without
 * pulling focus or stealing clicks.
 */

export interface CardCommonProps {
  interactive: boolean;
  /** Opens the comments dock. */
  onComment: () => void;
  /** Opens the share dock. */
  onShare: () => void;
  commentOpen: boolean;
  shareOpen: boolean;
}

const creator = sunsetSocial.creator;

/* -------------------------------------------------------------------------- */
/* Shared primitives                                                           */
/* -------------------------------------------------------------------------- */

function ActionButton({
  interactive,
  label,
  pressed,
  expanded,
  controls,
  onClick,
  className = "",
  activeClass = "",
  icon: Icon,
  children,
  burst,
}: {
  interactive: boolean;
  label: string;
  pressed?: boolean;
  expanded?: boolean;
  controls?: string;
  onClick?: () => void;
  className?: string;
  activeClass?: string;
  icon: LucideIcon;
  children?: React.ReactNode;
  burst?: { id: number; kind: BurstKind; direction?: BurstDirection };
}) {
  const stateful = pressed !== undefined;
  const classes = `sh-act ${pressed && activeClass ? activeClass : ""} ${className}`;
  const inner = (
    <>
      <span className="sh-act-icon">
        <Icon
          aria-hidden="true"
          className={`h-[18px] w-[18px] ${pressed ? "sh-act-glyph--on" : ""}`}
        />
        {burst && (
          <ReactionBurst
            burstId={burst.id}
            kind={burst.kind}
            direction={burst.direction}
          />
        )}
      </span>
      {children != null && <span className="sh-act-text">{children}</span>}
    </>
  );

  if (!interactive) {
    return (
      <span aria-hidden="true" className={`${classes} sh-act--static`}>
        {inner}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={stateful ? pressed : undefined}
      aria-expanded={!stateful && expanded !== undefined ? expanded : undefined}
      aria-controls={!stateful && controls ? controls : undefined}
      className={classes}
    >
      {inner}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* LinkedIn — white, dense, first-person long-form                             */
/* -------------------------------------------------------------------------- */

export function LinkedInCard({
  interactive,
  body,
  onComment,
  onShare,
  commentOpen,
  shareOpen,
}: CardCommonProps & { body: string }) {
  const li = sunsetSocial.linkedin;
  const [liked, setLiked] = useState(false);
  const [reposted, setReposted] = useState(false);
  const [burst, setBurst] = useState(0);
  const [flow, setFlow] = useState(0);

  return (
    <article
      className="sh-card sh-card--li"
      aria-label="LinkedIn post preview"
    >
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="sh-li-avatar">
          {creator.initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="sh-li-name">{creator.name}</p>
          <p className="sh-li-headline">{creator.linkedinHeadline}</p>
          <p className="sh-li-meta">
            {creator.time} ·{" "}
            <Globe aria-hidden="true" className="inline h-3 w-3 align-[-2px]" />
          </p>
        </div>
        <Ellipsis aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-black/30" />
      </header>

      <p className="sh-li-body">{body}</p>
      <p className="sh-li-tags">{li.hashtags}</p>
      <p className="sh-li-counts">
        {formatEngagement(li.likes + (liked ? 1 : 0))} · {li.comments} comments ·{" "}
        {formatEngagement(li.reposts + (reposted ? 1 : 0))} reposts
      </p>

      <div className="sh-li-actions">
        <ActionButton
          interactive={interactive}
          label={liked ? "Unlike this post" : "Like this post"}
          pressed={liked}
          activeClass="sh-act--li-on"
          icon={ThumbsUp}
          onClick={() => {
            if (!liked) setBurst((value) => value + 1);
            setLiked((value) => !value);
          }}
          burst={{ id: burst, kind: "heart" }}
        >
          {liked ? "Liked" : "Like"}
        </ActionButton>
        <ActionButton
          interactive={interactive}
          label="Show comments"
          expanded={commentOpen}
          controls="hero-stage-dock"
          icon={MessageCircle}
          onClick={onComment}
        >
          Comment
        </ActionButton>
        <ActionButton
          interactive={interactive}
          label={reposted ? "Undo repost" : "Repost this post"}
          pressed={reposted}
          activeClass="sh-act--li-re"
          icon={Repeat2}
          onClick={() => {
            if (!reposted) setFlow((value) => value + 1);
            setReposted((value) => !value);
          }}
          burst={{ id: flow, kind: "repost", direction: "right" }}
        >
          {reposted ? "Reposted" : "Repost"}
        </ActionButton>
        <ActionButton
          interactive={interactive}
          label="Share this post"
          expanded={shareOpen}
          controls="hero-stage-dock"
          icon={Send}
          onClick={onShare}
        >
          Send
        </ActionButton>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* X — dark, terse, metrics-dense                                              */
/* -------------------------------------------------------------------------- */

export function XCard({
  interactive,
  body,
  onComment,
  onShare,
  commentOpen,
  shareOpen,
}: CardCommonProps & { body: string }) {
  const x = sunsetSocial.twitter;
  const [liked, setLiked] = useState(false);
  const [reposted, setReposted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [burst, setBurst] = useState(0);
  const [flow, setFlow] = useState(0);
  const { toast } = useToast();

  return (
    <article className="sh-card sh-card--x" aria-label="X post preview">
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="sh-x-avatar">
          {creator.initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="sh-x-name">
            {creator.name}{" "}
            <span className="sh-x-handle">@{creator.handle}</span>
            <span className="sh-x-handle"> · {creator.time}</span>
          </p>
        </div>
        <Ellipsis aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-white/25" />
      </header>

      <p className="sh-x-body">{body}</p>

      <div className="sh-x-actions">
        <ActionButton
          interactive={interactive}
          label="Show replies"
          expanded={commentOpen}
          controls="hero-stage-dock"
          icon={MessageCircle}
          onClick={onComment}
          className="sh-act--x"
        >
          {x.replies}
        </ActionButton>
        <ActionButton
          interactive={interactive}
          label={reposted ? "Undo repost" : "Repost"}
          pressed={reposted}
          activeClass="sh-act--x-re"
          icon={Repeat2}
          onClick={() => {
            if (!reposted) setFlow((value) => value + 1);
            setReposted((value) => !value);
          }}
          burst={{ id: flow, kind: "repost", direction: "right" }}
          className="sh-act--x"
        >
          {x.reposts + (reposted ? 1 : 0)}
        </ActionButton>
        <ActionButton
          interactive={interactive}
          label={liked ? "Unlike" : "Like"}
          pressed={liked}
          activeClass="sh-act--x-like"
          icon={Heart}
          onClick={() => {
            if (!liked) setBurst((value) => value + 1);
            setLiked((value) => !value);
          }}
          burst={{ id: burst, kind: "heart" }}
          className="sh-act--x"
        >
          {formatEngagement(x.likes + (liked ? 1 : 0))}
        </ActionButton>
        <span aria-hidden="true" className="sh-act sh-act--x sh-act--static">
          <span className="sh-act-icon">
            <ChartNoAxesColumn className="h-[18px] w-[18px]" />
          </span>
          <span className="sh-act-text">{x.views}</span>
        </span>

        <span className="ml-auto flex items-center gap-0.5">
          <ActionButton
            interactive={interactive}
            label={saved ? "Remove bookmark" : "Bookmark this post"}
            pressed={saved}
            activeClass="sh-act--x-save"
            icon={Bookmark}
            onClick={() => {
              setSaved((value) => !value);
              if (!saved) toast(sunsetSocial.instagram.saved);
            }}
            className="sh-act--x"
          />
          <ActionButton
            interactive={interactive}
            label="Share this post"
            expanded={shareOpen}
            controls="hero-stage-dock"
            icon={Share}
            onClick={onShare}
            className="sh-act--x"
          />
        </span>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Instagram — white, media-first, caption-light                               */
/* -------------------------------------------------------------------------- */

export function InstagramCard({
  interactive,
  caption,
  onComment,
  onShare,
  commentOpen,
  shareOpen,
}: CardCommonProps & { caption: string }) {
  const ig = sunsetSocial.instagram;
  const media = sunsetHero.platforms.instagram;
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [following, setFollowing] = useState(false);
  const [burst, setBurst] = useState(0);
  const { toast } = useToast();

  return (
    <article className="sh-card sh-card--ig" aria-label="Instagram post preview">
      <header className="flex items-center gap-2.5 px-4 py-3">
        <span aria-hidden="true" className="sh-ig-ring">
          <span className="sh-ig-ring-inner">{creator.initials}</span>
        </span>
        <span className="sh-ig-user">{creator.igHandle}</span>
        {interactive ? (
          <button
            type="button"
            aria-pressed={following}
            onClick={() => setFollowing((value) => !value)}
            className={`sh-ig-follow ${following ? "sh-ig-follow--on" : ""}`}
          >
            {following ? "Following" : ig.follow}
          </button>
        ) : (
          <span aria-hidden="true" className="sh-ig-follow">
            {ig.follow}
          </span>
        )}
        <Ellipsis aria-hidden="true" className="ml-auto h-4 w-4 text-black/40" />
      </header>

      <div className="sh-ig-media">
        <div className="flex items-start justify-between gap-3">
          <span className="sh-ig-slide-meta">{media.meta}</span>
          <span className="sh-ig-slide-meta">1/4</span>
        </div>
        <div>
          <p className="sh-ig-slide-title">{media.title}</p>
          <p className="sh-ig-slide-sub">{media.sub}</p>
        </div>
        <div className="flex items-end justify-between gap-3">
          <span className="sh-ig-dots" aria-hidden="true">
            <span data-on="" />
            <span />
            <span />
            <span />
          </span>
          <span className="sh-ig-slide-index">{media.index}</span>
        </div>
      </div>

      <div className="px-4 pt-2.5">
        <div className="sh-ig-actions">
          <ActionButton
            interactive={interactive}
            label={liked ? "Unlike" : "Like"}
            pressed={liked}
            activeClass="sh-act--ig-like"
            icon={Heart}
            onClick={() => {
              if (!liked) setBurst((value) => value + 1);
              setLiked((value) => !value);
            }}
            burst={{ id: burst, kind: "heart" }}
            className="sh-act--ig"
          />
          <ActionButton
            interactive={interactive}
            label="Show comments"
            expanded={commentOpen}
            controls="hero-stage-dock"
            icon={MessageCircle}
            onClick={onComment}
            className="sh-act--ig"
          />
          <ActionButton
            interactive={interactive}
            label="Share this post"
            expanded={shareOpen}
            controls="hero-stage-dock"
            icon={Send}
            onClick={onShare}
            className="sh-act--ig"
          />
          <ActionButton
            interactive={interactive}
            label={saved ? "Remove from collection" : "Save to collection"}
            pressed={saved}
            activeClass="sh-act--ig-save"
            icon={Bookmark}
            onClick={() => {
              setSaved((value) => !value);
              if (!saved) toast(ig.saved);
            }}
            className="sh-act--ig ml-auto"
          />
        </div>

        <p className="sh-ig-likes">
          {formatEngagement(ig.likes + (liked ? 1 : 0))} likes
        </p>
        <p className="sh-ig-caption">
          <span className="font-semibold">{creator.igHandle}</span> {caption}
        </p>
        {interactive ? (
          <button
            type="button"
            onClick={onComment}
            aria-expanded={commentOpen}
            aria-controls="hero-stage-dock"
            className="sh-ig-viewall"
          >
            {ig.viewComments} {ig.comments} comments
          </button>
        ) : (
          <span aria-hidden="true" className="sh-ig-viewall">
            {ig.viewComments} {ig.comments} comments
          </span>
        )}
      </div>
    </article>
  );
}
