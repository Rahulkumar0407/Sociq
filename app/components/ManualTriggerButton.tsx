"use client";

import { motion } from "motion/react";
import { Loader2, Zap } from "lucide-react";

export default function ManualTriggerButton({
  onRun,
  isRunning,
}: {
  onRun: () => void;
  isRunning: boolean;
}) {
  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onRun}
      disabled={isRunning}
      className={`relative inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl font-mono font-medium text-xs md:text-sm tracking-wide transition-all duration-200 shadow-sm overflow-hidden ${
        isRunning
          ? "bg-amber-100 border border-amber-300 text-amber-800 cursor-wait"
          : "bg-sky-600 hover:bg-sky-700 text-white font-semibold border border-sky-500 shadow-sky-500/20"
      }`}
      title="Trigger an on-demand autonomous cycle"
    >
      {isRunning ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-amber-700" />
          <span>EXECUTING PASS…</span>
        </>
      ) : (
        <>
          <Zap className="w-4 h-4 fill-white" />
          <span>RUN CYCLE</span>
        </>
      )}
    </motion.button>
  );
}
