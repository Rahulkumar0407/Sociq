import SociqLogo from "@/app/components/ui/SociqLogo";
import {
  InstagramLikeButton,
  InstagramLikeCount,
  InstagramMediaSlide,
  InstagramSaveButton,
  LinkedInFollowButton,
  LinkedInLikeButton,
  LinkedInLikeCount,
  LinkedInPdfViewer,
  MobilePlatformTabs,
  PathStageEnhancer,
  XMetricsButtons,
} from "./GraphicalPathShowcaseIslands";
import "./path-showcase.css";

export default function GraphicalPathShowcase() {
  return (
    <section className="path-showcase relative w-full pt-6 pb-24 sm:pb-36 px-4 sm:px-8 overflow-hidden select-none">
      {/* Background Ambient Glow — Static Sunset Colors */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[850px] sm:w-[1100px] h-[550px] rounded-full bg-gradient-to-tr from-[#824880]/15 via-[#EB6101]/18 to-[#F8B500]/18 blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      {/* Mobile Platform Switcher Tabs (< 768px) */}
      <MobilePlatformTabs />

      {/* Main 3D Stage Container — 3 authentic fanned social cards */}
      <div
        id="path-showcase-stage"
        data-active="linkedin"
        className="path-stage max-w-[1280px] mx-auto min-h-[580px] sm:min-h-[640px] md:min-h-[740px] lg:min-h-[820px] relative flex items-center justify-center cursor-default"
      >
        <div className="path-stage-tilt relative w-full h-full flex items-center justify-center transition-transform duration-300 ease-out">
          {/* ========================================================= */}
          {/* CARD 1: INSTAGRAM SCREEN (Left Card, Authentic Platform)  */}
          {/* ========================================================= */}
          <div
            data-card="insta"
            data-insta-slide="0"
            className="path-card path-card--insta absolute rounded-2xl bg-white text-[#171717] border border-black/10 overflow-hidden transition-all duration-500 ease-out cursor-pointer shadow-xl"
          >
            {/* Instagram Header */}
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-100 bg-white">
              <div className="flex items-center gap-2.5">
                {/* Official Multi-Stop IG Story Gradient Ring */}
                <div className="w-9 h-9 rounded-full p-[2px] bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] shadow-xs">
                  <div className="w-full h-full rounded-full bg-white p-[1.5px] flex items-center justify-center">
                    <SociqLogo variant="mark" size="sm" theme="light" />
                  </div>
                </div>
                <div className="text-left leading-tight">
                  <div className="flex items-center gap-1">
                    <span className="text-[12.5px] font-bold text-zinc-900 tracking-tight">sociq.ai</span>
                    {/* Official Blue Verified Badge SVG */}
                    <svg className="w-3.5 h-3.5 text-[#0095F6] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.8 14.2l-3.6-3.6 1.4-1.4 2.2 2.2 6.2-6.2 1.4 1.4-7.6 7.6z" />
                    </svg>
                  </div>
                  <div className="flex items-center gap-1 text-[10.5px] text-zinc-600 font-normal">
                    <svg className="w-2.5 h-2.5 text-zinc-600" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                    </svg>
                    <span>Original audio · sociq.ai</span>
                  </div>
                </div>
              </div>

              {/* Coming Soon badge + Menu */}
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase tracking-wider bg-zinc-100 text-zinc-600 border border-black/8">
                  Coming Soon
                </span>
                <button type="button" className="text-zinc-700 hover:text-black p-1" aria-label="More options">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="12" cy="12" r="1.75" />
                    <circle cx="5" cy="12" r="1.75" />
                    <circle cx="19" cy="12" r="1.75" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Instagram Visual Media Slide (High-Density Founder Deck Carousel) */}
            <InstagramMediaSlide />

            {/* Instagram Action Bar with Authentic Icons */}
            <div className="px-3.5 pt-2.5 flex items-center justify-between text-zinc-800">
              <div className="flex items-center gap-4">
                {/* Like Button */}
                <InstagramLikeButton />

                {/* Instagram Comment Bubble */}
                <button type="button" className="text-zinc-900 hover:text-zinc-600" aria-label="Comment">
                  <svg className="w-[21px] h-[21px] fill-none stroke-currentColor stroke-[1.8]" viewBox="0 0 24 24">
                    <path d="M20.656 17.008a9.993 9.993 0 10-3.59 3.615L22 22z" strokeLinejoin="round" />
                  </svg>
                </button>

                {/* Instagram Paper Airplane Share */}
                <button type="button" className="text-zinc-900 hover:text-zinc-600" aria-label="Share">
                  <svg className="w-[21px] h-[21px] fill-none stroke-currentColor stroke-[1.8]" viewBox="0 0 24 24">
                    <path d="M22 2L11 13" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M22 2L15 22L11 13L2 9L22 2Z" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {/* Instagram Centered Carousel Indicator Dots */}
              <div className="flex items-center gap-1">
                <span className="insta-carousel-dot insta-carousel-dot--0 w-1.5 h-1.5 rounded-full bg-zinc-300" />
                <span className="insta-carousel-dot insta-carousel-dot--1 w-1.5 h-1.5 rounded-full bg-zinc-300" />
                <span className="insta-carousel-dot insta-carousel-dot--2 w-1.5 h-1.5 rounded-full bg-zinc-300" />
              </div>

              {/* Instagram Bookmark Ribbon */}
              <InstagramSaveButton />
            </div>

            {/* Instagram Likes, Avatars & Caption */}
            <div className="px-3.5 pt-2 text-left text-xs text-zinc-900">
              <div className="flex items-center gap-1.5 mb-1">
                <div className="flex -space-x-1.5">
                  <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 border border-white text-[8px] font-bold text-white flex items-center justify-center">S</div>
                  <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 border border-white text-[8px] font-bold text-white flex items-center justify-center">P</div>
                  <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-500 border border-white text-[8px] font-bold text-white flex items-center justify-center">A</div>
                </div>
                <p className="text-[11.5px] text-zinc-900">
                  Liked by <strong className="font-semibold">sama</strong> and <strong className="font-semibold"><InstagramLikeCount /></strong>
                </p>
              </div>

              <p className="text-[11px] leading-snug line-clamp-2 text-zinc-800">
                <span className="font-bold text-zinc-900 mr-1">sociq.ai</span>
                Stop spending hours staring at a blank screen. Your best stories come from the fun things you figure out every single day!
              </p>

              <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-600">
                <span>View all 148 comments</span>
                <span className="text-[9px] uppercase tracking-wider font-mono">2h ago</span>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* CARD 2: X / TWITTER SCREEN (Middle Card, Authentic Dark)  */}
          {/* ========================================================= */}
          <div
            data-card="x"
            className="path-card path-card--x absolute rounded-2xl bg-[#000000] text-white border border-[#2f3336]/80 overflow-hidden transition-all duration-500 ease-out cursor-pointer shadow-2xl"
          >
            {/* Ambient Background Glow */}
            <div className="absolute top-0 right-0 w-48 h-48 rounded-full bg-[#FFC24B]/10 blur-3xl pointer-events-none" />

            {/* X Header */}
            <div className="p-3.5 pb-2 flex items-start justify-between">
              <div className="flex items-start gap-3">
                {/* X Circular Avatar */}
                <div className="w-10 h-10 rounded-full bg-[#181A20] border border-white/10 flex items-center justify-center p-1.5 shadow-sm">
                  <SociqLogo variant="mark" size="md" theme="dark" />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-[14px] text-white">SOCIQ</span>
                    {/* Official Gold Verified Org Checkmark for X */}
                    <svg className="w-4 h-4 text-[#E7B956] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2l2.4 2.4 3.4-.4 1 3.2 3.2 1.2-.4 3.4 2.4 2.4-2.4 2.4.4 3.4-3.2 1.2-1 3.2-3.4-.4L12 22l-2.4-2.4-3.4.4-1-3.2-3.2-1.2.4-3.4L0 12l2.4-2.4-.4-3.4 3.2-1.2 1-3.2 3.4.4L12 2zm-1 14.5l6-6-1.4-1.4-4.6 4.6-2.6-2.6-1.4 1.4 4 4z" />
                    </svg>
                    <span className="text-[#71767B] text-[13px]">@sociq</span>
                    <span className="text-[#71767B] text-[13px]">· 42m</span>
                  </div>
                  <p className="text-[11px] text-[#FFC24B]/90 font-mono">Create posts that sound like you</p>
                </div>
              </div>

              {/* Coming Soon badge + Modern X Logo */}
              <div className="flex items-center gap-2 text-zinc-600">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase tracking-wider bg-white/10 text-zinc-300 border border-white/15">
                  Coming Soon
                </span>
                <svg className="w-3.5 h-3.5 text-zinc-300" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </div>
            </div>

            {/* X Post Body */}
            <div className="px-4 text-left text-[13px] leading-relaxed text-[#e7e9ea]">
              <p className="mb-2">
                I spent an hour debugging an issue today. The fix was one line of code.
              </p>
              <p className="mb-2">
                Understanding why it worked took much longer.
              </p>
              <p className="text-zinc-600 text-xs">
                The best lessons don’t come from textbooks. They come from the small problems you solve every day.
              </p>
            </div>

            {/* Authentic Embedded X Link Preview Card */}
            <div className="mx-4 my-2.5 rounded-2xl border border-[#2f3336] bg-[#0c0d12] overflow-hidden text-left hover:border-zinc-600 transition-colors">
              <div className="h-28 bg-gradient-to-br from-[#1b101f] via-[#100a14] to-[#0c0d14] p-3 flex flex-col justify-between relative overflow-hidden">
                <div className="absolute -right-4 -bottom-4 w-28 h-28 rounded-full bg-[#FFC24B]/10 blur-xl pointer-events-none" />
                <div className="flex items-center justify-between text-[9.5px]">
                  <span className="font-mono text-[#F4664D] uppercase tracking-wider flex items-center gap-1 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F4664D] animate-ping" />
                    Daily Work to Post
                  </span>
                  <span className="font-mono text-zinc-600">SOCIQ Guide</span>
                </div>
                <div>
                  <p className="text-white font-bold text-[13px] tracking-tight">
                    How to Turn Everyday Work into Posts People Read
                  </p>
                  <p className="text-zinc-600 text-[10px] mt-0.5">
                    A simple guide to sharing real lessons and ideas without staring at a blank screen.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[9.5px] text-zinc-600 pt-1.5 border-t border-white/10 font-mono">
                  <span>Drafting: <strong className="text-white">2 mins</strong></span>
                  <span>Tone: <strong className="text-[#FFC24B]">Your own</strong></span>
                  <span>Platforms: <strong className="text-[#10B981]">3 apps</strong></span>
                </div>
              </div>
              <div className="p-2.5 bg-[#08080a] border-t border-[#2f3336]/60">
                <p className="text-[11px] text-zinc-600 font-mono">sociq.ai/guides/daily-work</p>
                <p className="text-xs font-semibold text-zinc-200">Turning Everyday Work into Good Posts</p>
              </div>
            </div>

            {/* X Post Timestamp & View Count */}
            <div className="px-4 pt-1 flex items-center gap-1.5 text-[11px] text-[#71767B]">
              <span>10:42 AM · Oct 18, 2026</span>
              <span>·</span>
              <span><strong className="text-white font-semibold">184.6K</strong> Views</span>
            </div>

            {/* X Post Metrics Row */}
            <div className="px-4 py-2.5 flex items-center justify-between text-xs text-[#71767B] border-t border-[#2f3336]/70 mt-2">
              {/* Replies */}
              <div className="flex items-center gap-1.5 hover:text-[#1d9bf0] transition-colors group">
                <svg className="w-4 h-4 group-hover:text-[#1d9bf0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
                <span>86</span>
              </div>

              {/* Reposts, Likes, Bookmark */}
              <XMetricsButtons />

              {/* Share */}
              <div className="flex items-center hover:text-[#1d9bf0] transition-colors">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* CARD 3: LINKEDIN DOCUMENT (Front Card, Authentic White)   */}
          {/* ========================================================= */}
          <div
            data-card="linkedin"
            className="path-card path-card--linkedin absolute rounded-2xl bg-white text-[#171717] border border-black/10 overflow-hidden transition-all duration-500 ease-out cursor-pointer shadow-2xl"
          >
            {/* LinkedIn Header */}
            <div className="p-4 pb-2.5 flex items-start justify-between border-b border-zinc-100 bg-white">
              <div className="flex items-start gap-3">
                {/* LinkedIn Squircle Logo Avatar */}
                <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#2B0F20] to-[#120912] flex items-center justify-center p-2 shadow-xs border border-black/5 shrink-0">
                  <SociqLogo variant="mark" size="md" theme="dark" />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-sm text-zinc-900">SOCIQ</span>
                    <span className="text-xs text-zinc-600 font-semibold">• 1st</span>
                  </div>
                  <p className="text-[11.5px] text-zinc-600 font-medium leading-tight">
                    A tool to help creators and professionals share what they learn
                  </p>
                  <p className="text-[10.5px] text-zinc-600 mt-0.5 flex items-center gap-1">
                    <span>38,420 followers</span>
                    <span>•</span>
                    <span>2h • Edited</span>
                    <span>•</span>
                    {/* Globe icon */}
                    <svg className="w-2.5 h-2.5 text-zinc-600 inline" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
                    </svg>
                  </p>
                </div>
              </div>

              {/* LinkedIn Follow & More Options */}
              <div className="flex items-center gap-1.5">
                <LinkedInFollowButton />
                <button type="button" className="text-zinc-600 hover:text-zinc-800 p-1" aria-label="Menu">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="12" cy="12" r="1.5" />
                    <circle cx="5" cy="12" r="1.5" />
                    <circle cx="19" cy="12" r="1.5" />
                  </svg>
                </button>
              </div>
            </div>

            {/* LinkedIn Post Text */}
            <div className="p-4 pt-2.5 pb-2 text-left text-[12.5px] leading-relaxed text-zinc-800 space-y-1.5">
              <p className="font-semibold text-zinc-900">
                Your portfolio should show how you solve problems, not just what tools you use.
              </p>
              <p className="text-zinc-600 text-[11.5px] leading-normal">
                When someone looks at your work, they want to understand your thinking: why you chose an approach, what trade-offs you made, and what you learned when something broke.
              </p>
              <p className="text-zinc-600 text-[11.5px] leading-normal">
                Share the real story behind the project. That is what people actually connect with and remember.
              </p>
            </div>

            {/* LinkedIn Embedded Slide Document Preview (Interactive PDF Viewer) */}
            <LinkedInPdfViewer />

            {/* Reactions Bar with Authentic LinkedIn Reaction Glyphs */}
            <div className="px-4 pt-2 flex items-center justify-between text-xs text-zinc-600">
              <div className="flex items-center gap-1.5">
                <span className="flex -space-x-1">
                  {/* Like 👍 */}
                  <span className="w-4 h-4 rounded-full bg-[#0A66C2] text-white text-[8px] flex items-center justify-center shadow-xs">👍</span>
                  {/* Insightful 💡 */}
                  <span className="w-4 h-4 rounded-full bg-[#E7A33E] text-white text-[8px] flex items-center justify-center shadow-xs">💡</span>
                  {/* Love ❤️ */}
                  <span className="w-4 h-4 rounded-full bg-[#DF704D] text-white text-[8px] flex items-center justify-center shadow-xs">❤️</span>
                  {/* Celebrate 👏 */}
                  <span className="w-4 h-4 rounded-full bg-[#6DAE43] text-white text-[8px] flex items-center justify-center shadow-xs">👏</span>
                </span>
                <span className="text-[11px] font-medium text-zinc-700">
                  <LinkedInLikeCount />
                </span>
              </div>
              <span className="text-[11px] text-zinc-600">112 comments • 46 reposts</span>
            </div>

            {/* LinkedIn 4-Action Buttons Bar */}
            <div className="px-4 py-2 mt-1.5 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-600 font-medium">
              <LinkedInLikeButton />

              <button type="button" className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors">
                <span className="text-sm">💬</span>
                <span>Comment</span>
              </button>

              <button type="button" className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors">
                <span className="text-sm">🔁</span>
                <span>Repost</span>
              </button>

              <button type="button" className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-zinc-100 transition-colors">
                <span className="text-sm">✈️</span>
                <span>Send</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <PathStageEnhancer />
    </section>
  );
}
