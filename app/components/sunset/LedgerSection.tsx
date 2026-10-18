"use client";

import { Download, Plus } from "lucide-react";
import { useState } from "react";
import { sunsetLedger } from "@/content/sunset";
import Reveal from "./Reveal";
import { useToast } from "./Toast";

/**
 * Memory Ledger as an archive index: numbered rows, dotted leaders to the
 * filed count, and the hub's description opening in place. No new dashboard
 * — the export and hub-creation entry points stay, quietly, in the header.
 */
export default function LedgerSection() {
  const { toast } = useToast();
  const [openKey, setOpenKey] = useState<string | null>(
    sunsetLedger.hubs[0].key,
  );

  return (
    <section
      id="ledger"
      className="relative border-t border-ink/8 bg-surface py-20 lg:py-28"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <h2 className="sunset-serif text-[34px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px] lg:text-[52px]">
              {sunsetLedger.heading}
            </h2>
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ink-muted">
              {sunsetLedger.sub}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => toast("Ledger export runs inside the workspace")}
              className="inline-flex items-center gap-2 rounded-lg border border-ink/15 bg-pure px-4 py-2.5 text-[13px] font-bold text-ink transition-colors hover:bg-surface-warm"
            >
              <Download aria-hidden="true" className="h-4 w-4" />
              {sunsetLedger.exportAction}
            </button>
            <button
              type="button"
              onClick={() => toast("Topic hubs are created inside the workspace")}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-[13px] font-bold text-ink-muted transition-colors hover:bg-gold/10 hover:text-ink"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              {sunsetLedger.addHub}
            </button>
          </div>
        </Reveal>

        <Reveal className="mt-12" delay={90}>
          <ul className="sx-index max-w-[920px]">
            {sunsetLedger.hubs.map((hub, index) => {
              const open = openKey === hub.key;
              const numeral = String(index + 1).padStart(2, "0");
              return (
                <li key={hub.key} className="sx-index-item">
                  <h3>
                    <button
                      type="button"
                      id={`hub-${hub.key}`}
                      aria-expanded={open}
                      aria-controls={`hub-panel-${hub.key}`}
                      onClick={() => setOpenKey(open ? null : hub.key)}
                      className="sx-index-row"
                    >
                      <span className="sunset-mono text-[12px] font-semibold text-ink-subtle">
                        {numeral}
                      </span>
                      <span className="sx-index-name">{hub.name}</span>
                      <span aria-hidden="true" className="sx-index-leader" />
                      <span className="sunset-mono text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
                        {hub.count}
                      </span>
                    </button>
                  </h3>
                  <div
                    id={`hub-panel-${hub.key}`}
                    role="region"
                    aria-labelledby={`hub-${hub.key}`}
                    className="sx-index-panel"
                    data-open={open ? "" : undefined}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <p className="max-w-[62ch] pb-5 text-[15px] leading-relaxed text-ink-muted">
                        {hub.description}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
