"use client";

import { landingCreation, landingDiscovery, landingPersona } from "@/content/landing";
import { useLandingFlow } from "../LandingFlowContext";
import PersonaObject from "../visuals/PersonaObject";
import SignalField from "../visuals/SignalField";
import ThoughtTransformer from "../visuals/ThoughtTransformer";
import AILoadingState from "../primitives/AILoadingState";
import AnimatedList from "../primitives/AnimatedList";

export default function SceneProductFlow() {
  const {
    signal,
    hasChosen,
    selectSignal,
    persona,
    personaId,
    setPersonaId,
    rawThought,
    refinedThought,
    isChained,
    commandStatus,
  } = useLandingFlow();
  const selectedSignalId = signal.id === "sig-default" ? landingDiscovery.signals[0].id : signal.id;
  const filterLine = `Voice: ${persona.voice} · Focus: ${persona.topics[0]}`;

  return (
    <section
      id="how-it-works"
      className="relative mx-auto w-full max-w-[1280px] scroll-mt-28 px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
    >
      <div data-gsap-scene="voice" className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-4">
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">01 / Voice</p>
          <h2 className="sociq-display-lg mt-3 font-display text-3xl font-medium leading-tight text-[var(--land-ink)] sm:text-4xl">{landingPersona.statement}</h2>
          <p className="mt-3 font-body text-sm text-[var(--land-soft)]">{landingPersona.sub}</p>
          <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Choose a perspective">
            {landingPersona.audiences.map((audience) => {
              const active = audience.archetypeId === personaId;
              return (
                <button
                  key={audience.label}
                  type="button"
                  onClick={() => setPersonaId(audience.archetypeId)}
                  aria-pressed={active}
                  className={`min-h-[36px] rounded-full px-3 py-2 font-mono-tech text-[11px] uppercase tracking-[0.12em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${active ? "bg-[var(--land-ink)] font-bold text-[var(--land-onaccent)] dark:bg-white dark:text-[var(--land-deep)]" : "text-[var(--land-soft)] underline decoration-[#8A2E5E]/25 underline-offset-4 hover:text-[var(--land-ink)] hover:decoration-[#F4664D]"}`}
                >
                  {audience.label}
                </button>
              );
            })}
          </div>
        </div>
        <div data-gsap-object className="lg:col-span-8">
          <PersonaObject archetype={persona} name={persona.name} initials="AR" />
        </div>
      </div>

      <div className="mt-16 border-t border-[#8A2E5E]/15 pt-10 dark:border-white/10 sm:mt-24 sm:pt-12">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">02 / Discover</p>
            <h2 className="sociq-display-lg mt-3 font-display text-3xl font-medium leading-tight text-[var(--land-ink)] sm:text-4xl">{landingDiscovery.statement}</h2>
          </div>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[var(--land-soft)]">{landingDiscovery.sub}</p>
        </div>
        <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(260px,0.75fr)] lg:items-start">
          <SignalField
            topics={landingDiscovery.floatingTopics}
            signals={landingDiscovery.signals}
            selectedId={selectedSignalId}
            onSelect={selectSignal}
          />
          <div className="lg:pt-2">
            <AnimatedList activeSignal={`${signal.source} · ${signal.topic}`} />
          </div>
        </div>
      </div>

      <div className="mt-16 border-t border-[#8A2E5E]/15 pt-10 dark:border-white/10 sm:mt-24 sm:pt-12">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">03 / Shape</p>
            <h2 className="sociq-display-lg mt-3 font-display text-3xl font-medium leading-tight text-[var(--land-ink)] sm:text-4xl">{landingCreation.statement}</h2>
          </div>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[var(--land-soft)]">{landingCreation.sub}</p>
        </div>
        <div className="mt-7">
          <AILoadingState active={commandStatus === "processing"} />
          <ThoughtTransformer raw={rawThought} filterLine={filterLine} final={refinedThought} chainLabel={isChained ? signal.topic : null} processing={commandStatus === "processing"} />
        </div>
        {hasChosen && <p className="mt-3 font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--land-soft)]">Source chain active · selection carries into distribution</p>}
      </div>
    </section>
  );
}
