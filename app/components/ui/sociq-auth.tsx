"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import SociqLogo from "@/app/components/ui/SociqLogo";
import { motion } from "motion/react";
import SunsetBands from "@/app/components/ui/SunsetBands";
import EtherealGrainPanel from "./EtherealGrainPanel";

const DEV_LOGIN_UNAVAILABLE_MESSAGE =
  "Development login is unavailable. Check your local setup and connection, then try again.";

export function SociqAuth() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [hoveredCard, setHoveredCard] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rightColRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  // 1. Generate path.cv's exact paper shader grain texture on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = (canvas.width = canvas.parentElement?.clientWidth || 700);
    const height = (canvas.height = canvas.parentElement?.clientHeight || 900);

    const imgData = ctx.createImageData(width, height);
    const buffer32 = new Uint32Array(imgData.data.buffer);

    // Generate high-frequency paper grain noise (grayscale values 140-230)
    for (let i = 0; i < buffer32.length; i++) {
      const val = 145 + Math.floor(Math.random() * 85);
      // RGBA in little-endian: 0xAABBGGRR
      buffer32[i] = (255 << 24) | (val << 16) | (val << 8) | val;
    }
    ctx.putImageData(imgData, 0, 0);
  }, []);

  // 2. 3D Tilt Parallax on Right Panel
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!rightColRef.current) return;
    const rect = rightColRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -(y * 6), y: x * 8 });
  }, []);

  const handleMouseLeave = useCallback(() => {
    setTilt({ x: 0, y: 0 });
    setHoveredCard(null);
  }, []);

  // 3. Check existing Supabase session
  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        router.replace("/dashboard");
      } else {
        setCheckingAuth(false);
      }
    });
  }, [router]);

  // 4. Google OAuth
  const handleGoogleAuth = async (promptSelectAccount = false) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: promptSelectAccount ? { prompt: "select_account" } : undefined,
        },
      });
      if (error) {
        setError(error.message || "Couldn't connect to Google. Please try again.");
        setLoading(false);
      }
    } catch {
      setError("Couldn't connect to Google. Please check your connection and try again.");
      setLoading(false);
    }
  };


  // 5. Development / Email Access
  const handleDevLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/dev-login", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        router.replace("/dashboard");
      } else {
        // Never surface raw network/provider errors or configuration details.
        setError(DEV_LOGIN_UNAVAILABLE_MESSAGE);
        setLoading(false);
      }
    } catch {
      setError(DEV_LOGIN_UNAVAILABLE_MESSAGE);
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-white text-[#171717] dark:text-[#F5F5F5] antialiased select-none dark:bg-[#090909] dark:text-[#F5F5F5]">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* ========================================================================= */}
        {/* LEFT COLUMN: Pixel-by-pixel path.cv/login match                           */}
        {/* ========================================================================= */}
        <div className="flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md space-y-8">
            {/* Top Brand Logo */}
            <div className="flex flex-col items-center gap-6">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 text-[#171717] dark:text-[#F5F5F5] hover:opacity-85 transition-opacity"
                aria-label="Sociq Home"
              >
                <SociqLogo variant="mark" size="sm" theme="auto" />
                <span className="font-bold text-xl tracking-[-0.035em] text-[#171717] dark:text-[#F5F5F5]">
                  Sociq
                </span>
              </Link>
            </div>

            {/* Heading and Subtitle */}
            <div className="w-full text-center">
              <h1
                className="text-center text-3xl text-[rgb(38,35,35)] font-semibold"
                style={{
                  fontFamily: 'var(--font-plus-jakarta), Georgia, "Times New Roman", serif',
                  letterSpacing: "-1.05px",
                  lineHeight: "1.2",
                }}
              >
                Sign in to your account
              </h1>
              <p className="mt-2 text-center text-sm text-[rgba(38,35,35,0.7)] dark:text-white/70 font-normal">
                Or{" "}
                <button
                  type="button"
                  onClick={() => handleGoogleAuth(true)}
                  className="font-medium text-[rgb(38,35,35)] dark:text-white underline underline-offset-4 decoration-[rgba(38,35,35,0.4)] dark:decoration-white/40 hover:decoration-[rgb(38,35,35)] dark:hover:decoration-white transition-colors cursor-pointer"
                >
                  create a new account
                </button>
              </p>
            </div>

            {/* Error Banner */}
            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="font-bold underline text-rose-800 shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Action Buttons: Exact path.cv h-10 rounded-full border-black/10 */}
            <div className="space-y-3">
              {/* Google Button */}
              <button
                type="button"
                onClick={() => handleGoogleAuth(false)}
                disabled={loading || checkingAuth}
                className="inline-flex items-center justify-center font-medium rounded-full transition-colors active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none relative border border-black/10 dark:border-white/10 text-black/70 dark:text-white/70 hover:bg-black/5 dark:hover:bg-white/5 px-4 py-2 text-base h-10 w-full gap-3 cursor-pointer"
              >
                {loading ? (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                    <span>Connecting...</span>
                  </div>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              {/* Email / Dev Button (development only) */}
              {process.env.NODE_ENV !== "production" && (
                <button
                  type="button"
                  onClick={handleDevLogin}
                  disabled={loading || checkingAuth}
                  className="inline-flex items-center justify-center font-medium rounded-full transition-colors active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none relative border border-black/10 dark:border-white/10 text-black/70 dark:text-white/70 hover:bg-black/5 dark:hover:bg-white/5 px-4 py-2 text-base h-10 w-full cursor-pointer"
                >
                  <span>Continue with Email (Dev)</span>
                </button>
              )}
            </div>

            {/* Legal Notice */}
            <p className="text-center text-xs text-[rgba(38,35,35,0.6)] dark:text-white/60 leading-relaxed">
              By continuing, you acknowledge that you understand and agree to the{" "}
              <Link href="/terms" className="underline underline-offset-2 hover:text-black dark:hover:text-white">
                Terms & Conditions
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-black dark:hover:text-white">
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: Pixel-by-pixel path.cv/login match with Ethereal gradient   */}
        {/* ========================================================================= */}
        <div
          ref={rightColRef}
          className="relative hidden lg:block p-4"
        >
          {/* Exact rounded card container from path.cv — filled with radiant Ethereal gradient */}
          <div
            className="relative h-full w-full overflow-hidden rounded-[16px] border border-white/20 shadow-[0_24px_70px_rgba(235,97,1,0.25)] select-none"
            style={{
              background:
                "linear-gradient(180deg, #FFF1CF 0%, #F8B500 28%, #EB6101 62%, #824880 100%)",
            }}
            aria-hidden="true"
          >
            {/* 1. Live Ethereal Sunset Bands Canvas Engine */}
            <SunsetBands
              speed={0.4}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                aspectRatio: "auto",
              }}
            />

            {/* 2. Authentic Paper Grain Noise Texture */}
            <div
              className="absolute inset-0 pointer-events-none opacity-35 mix-blend-overlay"
              style={{
                backgroundImage: "url(/noise.png)",
                backgroundRepeat: "repeat",
                backgroundSize: "128px 128px",
              }}
            />

            {/* 3. Soft Depth Vignette */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 50% 30%, rgba(255, 241, 207, 0.22) 0%, transparent 68%), linear-gradient(180deg, transparent 55%, rgba(130, 72, 128, 0.4) 100%)",
              }}
            />

            {/* 4. Exact path.cv 3D Cards Centered Stage (h-[380px] w-[360px] xl:h-[420px] xl:w-[400px] xl:scale-105) */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative h-[380px] w-[360px] xl:h-[420px] xl:w-[400px] xl:scale-105 pointer-events-auto">
                {/* ----------------------------------------------------------------- */}
                {/* CARD 1: INSTAGRAM POST (Left / Background, path.cv Blue position) */}
                {/* Coordinates: width: 160, height: 230, top: 110, shiftX: -90, rot: -12, zIndex: 1 */}
                {/* ----------------------------------------------------------------- */}
                <div
                  onMouseEnter={() => setHoveredCard("insta")}
                  onMouseLeave={() => setHoveredCard(null)}
                  className="absolute overflow-hidden rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.28)] border border-white/10 cursor-pointer"
                  style={{
                    width: "160px",
                    height: "230px",
                    backgroundColor: "#140B12",
                    top: "110px",
                    left: "50%",
                    zIndex: hoveredCard === "insta" ? 10 : 1,
                    transform:
                      hoveredCard === "insta"
                        ? "translateX(calc(-50% - 90px)) translateY(-8px) scale(1.05) rotate(-6deg)"
                        : "translateX(calc(-50% - 90px)) rotate(-12deg)",
                    transition: "transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease, z-index 0.3s ease",
                  }}
                >
                  {/* Micro-scaled Instagram post content */}
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      width: "360px",
                      transform: "translateX(-50%) scale(0.44)",
                      transformOrigin: "center top",
                      pointerEvents: "none",
                      textAlign: "left",
                    }}
                    className="p-3 text-white font-sans"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between pb-2 border-b border-white/15">
                      <div className="flex items-center gap-2">
                        {/* Story Gradient Ring */}
                        <div className="w-8 h-8 rounded-full p-[1.5px] bg-linear-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4]">
                          <div className="w-full h-full rounded-full bg-[#140B12] flex items-center justify-center p-0.5">
                            <SociqLogo variant="mark" size="sm" theme="dark" />
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center gap-1 font-bold text-xs">
                            <span>sociq.ai</span>
                            <span className="text-sky-400 text-[10px]">✓</span>
                          </div>
                          <p className="text-[9px] text-white/60">Autonomous Presence</p>
                        </div>
                      </div>
                      <span className="text-xs text-white/50">•••</span>
                    </div>

                    {/* Visual Card */}
                    <div className="my-2 p-3 rounded-lg bg-white/5 border border-white/10">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[8px] uppercase tracking-wider font-mono text-[#F8B500] font-bold">
                          Perspective Radar #04
                        </span>
                        <span className="text-[8px] font-mono text-white/50">1/3</span>
                      </div>
                      <p className="font-serif italic text-xs text-white/95 leading-snug">
                        “The highest-converting social presence is your contrarian thinking, adapted into native decks without the writing grind.”
                      </p>
                      <div className="flex items-center gap-1.5 mt-2 pt-1.5 border-t border-white/10 text-[9px] text-emerald-400 font-mono">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>96% Conviction Gate</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between text-[10px] pt-1 text-white/80">
                      <span className="font-bold">❤️ 2,842 likes</span>
                      <span className="text-white/50">194 comments</span>
                    </div>
                  </div>

                  {/* Bottom fade gradient */}
                  <div
                    className="absolute bottom-0 left-0 right-0 h-20 pointer-events-none"
                    style={{ background: "linear-gradient(to top, #140B12 0%, rgba(20,11,18,0) 100%)" }}
                  />
                </div>

                {/* ----------------------------------------------------------------- */}
                {/* CARD 2: X / TWITTER POST (Middle / Top, path.cv Amber position)   */}
                {/* Coordinates: width: 180, height: 250, top: 40, shiftX: -10, rot: -6, zIndex: 2 */}
                {/* ----------------------------------------------------------------- */}
                <div
                  onMouseEnter={() => setHoveredCard("x")}
                  onMouseLeave={() => setHoveredCard(null)}
                  className="absolute overflow-hidden rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.32)] border border-white/15 cursor-pointer"
                  style={{
                    width: "180px",
                    height: "250px",
                    backgroundColor: "#0B080D",
                    top: "40px",
                    left: "50%",
                    zIndex: hoveredCard === "x" ? 10 : 2,
                    transform:
                      hoveredCard === "x"
                        ? "translateX(calc(-50% - 10px)) translateY(-8px) scale(1.05) rotate(0deg)"
                        : "translateX(calc(-50% - 10px)) rotate(-6deg)",
                    transition: "transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease, z-index 0.3s ease",
                  }}
                >
                  {/* Micro-scaled X post content */}
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      width: "380px",
                      transform: "translateX(-50%) scale(0.47)",
                      transformOrigin: "center top",
                      pointerEvents: "none",
                      textAlign: "left",
                    }}
                    className="p-3 text-white font-sans"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between pb-2 border-b border-white/10">
                      <div className="flex items-start gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#1E0B1B] border border-[#F8B500]/30 flex items-center justify-center p-1 text-white shadow-xs">
                          <SociqLogo variant="mark" size="sm" theme="dark" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1 font-bold text-xs text-white">
                            <span>SOCIQ</span>
                            <span className="text-[#F8B500] text-xs">✓</span>
                            <span className="text-zinc-500 text-[10px] font-normal">@sociq · 42m</span>
                          </div>
                          <p className="text-[9px] text-[#F8B500]/80 font-mono">Autonomous Presence Engine</p>
                        </div>
                      </div>
                      <span className="font-bold text-xs text-zinc-400">𝕏</span>
                    </div>

                    {/* Copy */}
                    <div className="text-[11px] leading-relaxed text-zinc-200 my-2">
                      <p className="font-semibold text-white mb-1">
                        Most founders want an authoritative presence but can’t justify 10 hrs/week.
                      </p>
                      <p className="text-zinc-400 text-[10px]">
                        The mistake is drafting from scratch. Your sharpest insights happen in customer syncs. We stage 3 native platform decks with zero slop.
                      </p>
                    </div>

                    {/* Embedded Radar Badge */}
                    <div className="p-2 rounded-lg bg-white/5 border border-white/10 my-2">
                      <div className="flex items-center justify-between text-[9px] font-mono text-[#EB6101]">
                        <span className="font-bold">● Live Signal Capture</span>
                        <span className="text-zinc-400">+44% Velocity</span>
                      </div>
                      <p className="text-[10px] font-bold text-white mt-0.5">Zero-Slop Publishing Protocol</p>
                    </div>

                    {/* Metrics */}
                    <div className="flex items-center justify-between text-[9px] text-zinc-500 pt-1.5 border-t border-white/10">
                      <span>86 replies</span>
                      <span>342 reposts</span>
                      <span className="font-bold text-white">1.8K likes</span>
                    </div>
                  </div>

                  {/* Bottom fade gradient */}
                  <div
                    className="absolute bottom-0 left-0 right-0 h-20 pointer-events-none"
                    style={{ background: "linear-gradient(to top, #0B080D 0%, rgba(11,8,13,0) 100%)" }}
                  />
                </div>

                {/* ----------------------------------------------------------------- */}
                {/* CARD 3: LINKEDIN POST (Right / Foreground, path.cv White position) */}
                {/* Coordinates: width: 200, height: 270, top: 100, shiftX: 64, rot: 6, zIndex: 3 */}
                {/* ----------------------------------------------------------------- */}
                <div
                  onMouseEnter={() => setHoveredCard("linkedin")}
                  onMouseLeave={() => setHoveredCard(null)}
                  className="absolute overflow-hidden rounded-xl bg-white text-zinc-900 shadow-[0_24px_60px_rgba(0,0,0,0.22)] border border-black/8 cursor-pointer"
                  style={{
                    width: "200px",
                    height: "270px",
                    top: "100px",
                    left: "50%",
                    zIndex: hoveredCard === "linkedin" ? 10 : 3,
                    transform:
                      hoveredCard === "linkedin"
                        ? "translateX(calc(-50% + 64px)) translateY(-8px) scale(1.05) rotate(0deg)"
                        : "translateX(calc(-50% + 64px)) rotate(6deg)",
                    transition: "transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease, z-index 0.3s ease",
                  }}
                >
                  {/* Micro-scaled LinkedIn post content matching authentic path.cv card structure */}
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      width: "410px",
                      transform: "translateX(-50%) scale(0.48)",
                      transformOrigin: "center top",
                      pointerEvents: "none",
                      textAlign: "left",
                    }}
                    className="p-3 text-zinc-900 bg-white font-sans"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between pb-2 border-b border-black/5">
                      <div className="flex items-start gap-2">
                        <div className="w-8 h-8 rounded-lg bg-[#0A66C2]/10 border border-[#0A66C2]/20 flex items-center justify-center p-1">
                          <SociqLogo variant="mark" size="sm" theme="auto" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1 font-bold text-xs text-zinc-900">
                            <span>SOCIQ</span>
                            <span className="text-[9px] text-zinc-400 font-semibold">• 1st</span>
                          </div>
                          <p className="text-[9px] text-zinc-500 leading-tight">
                            Autonomous Digital Presence Engine
                          </p>
                          <p className="text-[8px] text-zinc-400">1h • Edited • 🌐</p>
                        </div>
                      </div>

                      <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold text-[#0A66C2] border border-[#0A66C2]/40">
                        + Follow
                      </span>
                    </div>

                    {/* Post Copy */}
                    <div className="text-[10px] leading-relaxed text-zinc-700 my-2 space-y-1">
                      <p className="font-semibold text-zinc-950">
                        Generative AI made copywriting free. It also made generic LinkedIn advice invisible.
                      </p>
                      <p className="text-zinc-600 text-[9px]">
                        The future of executive presence isn’t “more posts”—it’s calibrated contrarian conviction mined from real work.
                      </p>
                    </div>

                    {/* Memo preview box */}
                    <div className="rounded-lg bg-zinc-50 border border-black/8 p-2 text-left mb-2">
                      <div className="flex items-center justify-between text-[8px] text-zinc-400 mb-0.5">
                        <span className="font-mono uppercase font-bold text-[#EB6101]">Confidential Memo</span>
                        <span>Page 1 of 8</span>
                      </div>
                      <p className="font-serif italic text-[11px] text-zinc-900 font-semibold leading-tight">
                        “The Architecture of Autonomous Founder Authority”
                      </p>
                      <p className="text-[8px] text-zinc-500 mt-0.5">8 pages • SOCIQ Research Lab</p>
                    </div>

                    {/* Reactions Bar */}
                    <div className="flex items-center justify-between text-[9px] text-zinc-500 pt-1.5 border-t border-black/5">
                      <div className="flex items-center gap-1">
                        <span>👍 ❤️ 💡</span>
                        <span className="font-medium text-zinc-700">842 reactions</span>
                      </div>
                      <span>112 comments</span>
                    </div>
                  </div>

                  {/* Bottom fade gradient */}
                  <div
                    className="absolute bottom-0 left-0 right-0 h-20 pointer-events-none"
                    style={{ background: "linear-gradient(to top, #ffffff 0%, rgba(255,255,255,0) 100%)" }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export default SociqAuth;
