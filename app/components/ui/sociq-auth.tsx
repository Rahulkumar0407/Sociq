"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import SociqLogo from "@/app/components/ui/SociqLogo";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import AnimatedAtmosphere from "@/app/components/ui/animated-atmosphere";
import BlurFade from "@/app/components/ui/BlurFade";

export function SociqAuth() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // If already authenticated, redirect directly to /dashboard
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

  // Trigger Google OAuth via Supabase
  const handleGoogleAuth = async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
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

  // One-click Developer / Demo sign-in for testing & QA
  const handleDevLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/dev-login", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        router.replace("/dashboard");
      } else {
        setError(data.error || "Failed to initialize dev session.");
        setLoading(false);
      }
    } catch {
      setError("Network error while initializing session.");
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen h-screen w-screen max-h-screen overflow-hidden select-none bg-[#F8F9FC] dark:bg-[#080A0F] text-slate-900 dark:text-white flex flex-col justify-between p-6 sm:p-8 lg:px-12 lg:py-8 transition-colors duration-500">
      {/* Full-Screen Atmospheric Background with Floating Blurred Gradients */}
      <AnimatedAtmosphere />

      {/* TOP BAR: Minimal Branding & Subtle Controls Floating on Canvas */}
      <header className="relative w-full max-w-7xl mx-auto flex items-center justify-between z-20">
        {/* Top-Left SOCIQ Logo */}
        <BlurFade delay={0} yOffset={6}>
          <Link
            href="/"
            className="hover:opacity-85 transition-opacity flex items-center"
          >
            <SociqLogo variant="full" size="sm" />
          </Link>
        </BlurFade>

        {/* Top-Right Minimal Controls */}
        <BlurFade delay={0.05} yOffset={6}>
          <div className="flex items-center gap-4 text-xs font-mono">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[#667085] dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>
          </div>
        </BlurFade>
      </header>

      {/* CENTER: Main Floating Login Composition (No Box / No Card Container) */}
      <main className="relative flex flex-col items-center justify-center my-auto z-10 w-full max-w-[440px] mx-auto px-4 text-center">
        {/* 1. SOCIQ Logo Mark */}
        <BlurFade delay={0} yOffset={8}>
          <div className="mb-5 flex justify-center">
            <div className="w-12 h-12 flex items-center justify-center filter drop-shadow-[0_4px_16px_rgba(91,91,247,0.25)]">
              <SociqLogo variant="mark" size="md" />
            </div>
          </div>
        </BlurFade>

        {/* 2. Eyebrow */}
        <BlurFade delay={0.1} yOffset={8}>
          <span className="inline-block font-mono text-[11px] font-bold tracking-[0.22em] text-[#5B5BF7] dark:text-[#818cf8] uppercase mb-3">
            WELCOME TO SOCIQ
          </span>
        </BlurFade>

        {/* 3. Heading (Staggered 2-Line Editorial Animation) */}
        <BlurFade delay={0.18} yOffset={10}>
          <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-semibold sm:font-bold tracking-[-0.04em] leading-[0.98] text-slate-950 dark:text-white mb-4">
            Create once.<br />
            Stay relevant.
          </h1>
        </BlurFade>

        {/* 4. Description */}
        <BlurFade delay={0.28} yOffset={10}>
          <p className="text-sm sm:text-base text-[#667085] dark:text-slate-300/80 font-normal leading-relaxed max-w-sm mx-auto mb-8">
            Your autonomous content engine for discovering, creating and publishing across every channel.
          </p>
        </BlurFade>

        {/* Inline Error Message (If Any) */}
        {error && (
          <BlurFade delay={0} yOffset={6} className="w-full max-w-[340px] mb-4">
            <div
              role="alert"
              aria-live="polite"
              className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-400 flex items-center justify-between gap-2 backdrop-blur-md"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="font-mono font-bold underline hover:opacity-80 flex-shrink-0"
              >
                Dismiss
              </button>
            </div>
          </BlurFade>
        )}

        {/* 5. Google Glass Button (340px pill floating on canvas) */}
        <BlurFade delay={0.38} yOffset={10} className="w-full flex justify-center">
          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={loading || checkingAuth}
            className="group relative h-14 w-full max-w-[340px] rounded-full bg-white/75 hover:bg-white/95 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] border border-slate-900/10 hover:border-slate-900/20 dark:border-white/15 dark:hover:border-white/30 text-slate-950 dark:text-white px-6 text-sm font-semibold tracking-wide backdrop-blur-xl shadow-lg shadow-slate-900/5 dark:shadow-black/20 transition-all duration-200 flex items-center justify-center gap-3 hover:scale-[0.98] active:scale-[0.96] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60 overflow-hidden"
            aria-label="Continue with Google"
          >
            {/* Subtle Glass Button Inner Highlight Reflection */}
            <div className="absolute inset-0 bg-gradient-to-t from-transparent via-transparent to-white/20 dark:to-white/10 pointer-events-none rounded-full" />

            {loading ? (
              <div className="flex items-center gap-2 font-mono text-xs text-current relative z-10">
                <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                <span>Connecting...</span>
              </div>
            ) : (
              <div className="flex items-center gap-3 relative z-10">
                {/* Official Google G Logo SVG */}
                <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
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
              </div>
            )}
          </button>
        </BlurFade>

        {/* Developer / Demo Quick Access */}
        <BlurFade delay={0.44} yOffset={8} className="w-full flex justify-center mt-3">
          <button
            type="button"
            onClick={handleDevLogin}
            disabled={loading || checkingAuth}
            className="w-full max-w-[340px] py-2.5 px-4 rounded-full bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10 text-[12px] font-mono font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-all border border-[var(--dash-divider)] flex items-center justify-center gap-2"
          >
            <span>Developer / Demo Workspace Access →</span>
          </button>
        </BlurFade>

        {/* 6. Support Text */}
        <BlurFade delay={0.50} yOffset={8}>
          <span className="block text-[11px] font-mono text-[#667085] dark:text-slate-400 mt-3">
            Secure authentication powered by Supabase
          </span>
        </BlurFade>

        {/* 7. Signature SOCIQ Phrase */}
        <BlurFade delay={0.56} yOffset={8}>
          <div className="mt-8 text-[10px] tracking-[0.22em] font-mono text-[#5B5BF7] dark:text-[#818cf8] uppercase select-none">
            CREATE &bull; ADAPT &bull; PUBLISH &bull; AUTOMATE
          </div>
        </BlurFade>
      </main>

      {/* FLOATING FOOTER TEXT (Direct on Canvas) */}
      <footer className="relative w-full max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono text-slate-900/45 dark:text-white/40 uppercase tracking-wider z-20">
        <span>&copy; 2026 SOCIQ</span>
        <span>AUTONOMOUS SOCIAL ENGINE</span>
      </footer>
    </div>
  );
}

export default SociqAuth;
