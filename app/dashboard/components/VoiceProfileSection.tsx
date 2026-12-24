"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import type {
  IPersonaVoiceExample,
  IPersonaVoiceProfile,
  VoiceProfileFeatures,
} from "@/lib/types";
import { fetchWithLocalLlmKeys } from "@/lib/client/localLlmKeys";
import { isAiProviderRequiredError } from "./AiProviderBanner";

type VoiceExampleForm = {
  topic: string;
  angle: string;
  category: string;
  originalText: string;
  sourceReference: string;
};

const EMPTY_FORM: VoiceExampleForm = {
  topic: "",
  angle: "",
  category: "",
  originalText: "",
  sourceReference: "",
};

async function responseData(response: Response): Promise<Record<string, unknown>> {
  const data = (await response.json()) as Record<string, unknown>;
  if (!response.ok || data.success !== true) {
    const err = new Error(
      typeof data.error === "string" ? data.error : "Voice profile request failed.",
    ) as Error & { code?: string };
    if (typeof data.code === "string") err.code = data.code;
    throw err;
  }
  return data;
}

interface VoiceProfileSectionProps {
  onNavigateToAiSettings?: () => void;
}

export default function VoiceProfileSection({
  onNavigateToAiSettings,
}: VoiceProfileSectionProps) {
  const [examples, setExamples] = useState<IPersonaVoiceExample[]>([]);
  const [profile, setProfile] = useState<IPersonaVoiceProfile | null>(null);
  const [profilePreferences, setProfilePreferences] = useState<VoiceProfileFeatures | null>(null);
  const [form, setForm] = useState<VoiceExampleForm>(EMPTY_FORM);
  const [isLoading, setIsLoading] = useState(true);
  const [errorRequiresAiProvider, setErrorRequiresAiProvider] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const [examplesResponse, profileResponse] = await Promise.all([
        fetch("/api/persona/voice-examples"),
        fetch("/api/persona/voice-profile"),
      ]);
      const [examplesData, profileData] = await Promise.all([
        responseData(examplesResponse),
        responseData(profileResponse),
      ]);
      setExamples(Array.isArray(examplesData.examples) ? examplesData.examples as IPersonaVoiceExample[] : []);
      const loadedProfile = profileData.profile as IPersonaVoiceProfile | null;
      setProfile(loadedProfile);
      setProfilePreferences(loadedProfile?.profile ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load voice profile.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const approvedCount = examples.filter((example) => example.approvalStatus === "approved").length;
  const canGenerate = approvedCount >= 3 && approvedCount <= 5 && !isSaving;

  const addExample = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/persona/voice-examples", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      await responseData(response);
      setForm(EMPTY_FORM);
      setNotice("Example added as pending. Approve it before it can shape your voice profile.");
      await reload();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not add writing example.");
    } finally {
      setIsSaving(false);
    }
  };

  const approveExample = async (example: IPersonaVoiceExample) => {
    if (!example._id || isSaving) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/persona/voice-examples/${example._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalStatus: "approved" }),
      });
      await responseData(response);
      setNotice("Approved example saved. Regenerate the profile to apply it.");
      await reload();
    } catch (approveError) {
      setError(approveError instanceof Error ? approveError.message : "Could not approve example.");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteExample = async (example: IPersonaVoiceExample) => {
    if (!example._id || isSaving) return;
    if (!window.confirm("Delete this approved writing example? It will no longer be used for voice matching.")) {
      return;
    }
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/persona/voice-examples/${example._id}`, { method: "DELETE" });
      await responseData(response);
      setNotice("Example deleted.");
      await reload();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete example.");
    } finally {
      setIsSaving(false);
    }
  };

  const generateProfile = async () => {
    if (!canGenerate) return;
    setIsSaving(true);
    setError(null);
    setErrorRequiresAiProvider(false);
    setNotice(null);
    try {
      const response = await fetchWithLocalLlmKeys("/api/persona/voice-profile", { method: "POST" });
      await responseData(response);
      setNotice("Voice profile generated from approved examples.");
      await reload();
    } catch (generateError) {
      const typedErr = generateError as Error & { code?: string };
      const needsProvider = isAiProviderRequiredError(typedErr.code, typedErr.message);
      setErrorRequiresAiProvider(needsProvider);
      setError(
        needsProvider
          ? "Connect a Groq or Gemini API key in Settings → AI Provider to generate your voice profile."
          : typedErr instanceof Error
            ? typedErr.message
            : "Could not generate voice profile.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const savePreferences = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profilePreferences || isSaving) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/persona/voice-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lexical: profilePreferences.lexical,
          stance: profilePreferences.stance,
        }),
      });
      await responseData(response);
      setNotice("Voice preferences updated.");
      await reload();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update voice preferences.");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteProfile = async () => {
    if (!profile || isSaving) return;
    if (!window.confirm("Delete the extracted voice profile? Approved examples will remain.")) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/persona/voice-profile", { method: "DELETE" });
      await responseData(response);
      setProfile(null);
      setNotice("Voice profile deleted. Approved examples remain available for regeneration.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete voice profile.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section aria-labelledby="voice-profile-heading" className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 border-b border-[var(--dash-divider)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="dash-eyebrow">Personalization</p>
          <h2
            id="voice-profile-heading"
            className="dash-display mt-2 text-[1.45rem] text-[var(--dash-text-primary)] sm:text-[1.6rem]"
          >
            Voice profile
          </h2>
          <p className="mt-2 max-w-[64ch] text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
            Add writing you approve. SOCIQ extracts style patterns and only uses relevant examples; drafts and published posts are never added automatically.
          </p>
        </div>
        {profile ? (
          <button type="button" onClick={deleteProfile} disabled={isSaving} className="dash-btn dash-btn-quiet h-9 px-3 text-[12px]">
            Delete profile
          </button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded border border-[var(--dash-danger)]/30 p-3 text-sm text-[var(--dash-danger)]"
        >
          <span>{error}</span>
          {errorRequiresAiProvider && onNavigateToAiSettings ? (
            <button
              type="button"
              onClick={onNavigateToAiSettings}
              className="dash-btn dash-btn-secondary h-8 px-3 text-[12px]"
            >
              Set up API key
            </button>
          ) : null}
        </div>
      ) : null}
      {notice ? <div role="status" className="rounded border border-[var(--dash-success)]/30 p-3 text-sm text-[var(--dash-success)]">{notice}</div> : null}
      {isLoading ? (
        <p className="flex items-center gap-2 text-sm text-[var(--dash-text-secondary)]"><Loader2 className="h-4 w-4 animate-spin" />Loading voice profile…</p>
      ) : (
        <>
          <form onSubmit={addExample} className="dash-panel flex flex-col gap-4 p-4">
            <h3 className="dash-label">Add an example for approval</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                Topic
                <input required minLength={2} maxLength={200} value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} className="dash-field" />
              </label>
              <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                Angle
                <input required minLength={2} maxLength={200} value={form.angle} onChange={(event) => setForm({ ...form, angle: event.target.value })} className="dash-field" />
              </label>
              <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                Category
                <input required minLength={2} maxLength={80} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className="dash-field" />
              </label>
            </div>
            <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
              Original writing (40–5,000 characters)
              <textarea required minLength={40} maxLength={5000} rows={5} value={form.originalText} onChange={(event) => setForm({ ...form, originalText: event.target.value })} className="dash-field resize-y leading-relaxed" />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
              Source / provenance (optional)
              <input maxLength={500} value={form.sourceReference} onChange={(event) => setForm({ ...form, sourceReference: event.target.value })} placeholder="Where this writing came from" className="dash-field" />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--dash-text-tertiary)]">{approvedCount}/5 approved · at least 3 are needed to generate a profile</p>
              <button type="submit" disabled={isSaving} className="dash-btn dash-btn-secondary inline-flex h-10 items-center gap-2 px-4 text-[12px] disabled:opacity-60">
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add pending example
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-3">
            {examples.map((example) => (
              <article key={example._id} className="dash-panel flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--dash-text-primary)]">{example.topic}</h3>
                    <p className="mt-1 text-xs text-[var(--dash-text-secondary)]">{example.angle} · {example.category}</p>
                  </div>
                  <span className="dash-chip dash-chip-plain">{example.approvalStatus === "approved" ? "Approved" : "Pending approval"}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--dash-text-secondary)]">{example.originalText}</p>
                {example.sourceReference ? <p className="text-xs text-[var(--dash-text-tertiary)]">Source: {example.sourceReference}</p> : null}
                <div className="flex gap-2">
                  {example.approvalStatus !== "approved" ? (
                    <button type="button" onClick={() => approveExample(example)} disabled={isSaving || approvedCount >= 5} className="dash-btn dash-btn-secondary inline-flex h-9 items-center gap-2 px-3 text-[12px] disabled:opacity-50">
                      <Check className="h-4 w-4" />Approve for voice matching
                    </button>
                  ) : null}
                  <button type="button" onClick={() => deleteExample(example)} disabled={isSaving} className="dash-btn dash-btn-quiet inline-flex h-9 items-center gap-2 px-3 text-[12px]">
                    <Trash2 className="h-4 w-4" />Delete
                  </button>
                </div>
              </article>
            ))}
            {!examples.length ? <p className="text-sm text-[var(--dash-text-secondary)]">No examples yet. Add writing and approve it explicitly before use.</p> : null}
          </div>

          <div className="dash-panel flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--dash-text-primary)]">Extracted profile</h3>
                <p className="mt-1 text-xs text-[var(--dash-text-secondary)]">
                  {profile ? `Generated from ${profile.sourceExampleIds.length} approved examples.` : "Not generated yet."}
                </p>
              </div>
              <button type="button" onClick={generateProfile} disabled={!canGenerate} className="dash-btn dash-btn-primary h-10 px-4 text-[12px] disabled:opacity-50">
                {isSaving ? "Working…" : "Generate from approved examples"}
              </button>
            </div>
            {profile ? (
              <>
                <dl className="grid gap-3 text-xs sm:grid-cols-2">
                  <div><dt className="font-semibold text-[var(--dash-text-primary)]">Sentence cadence</dt><dd className="mt-1 text-[var(--dash-text-secondary)]">Mean {profile.profile.distribution.averageSentenceWords} words · SD {profile.profile.distribution.sentenceWordsStdDev}</dd></div>
                  <div><dt className="font-semibold text-[var(--dash-text-primary)]">Paragraph shape</dt><dd className="mt-1 text-[var(--dash-text-secondary)]">{profile.profile.distribution.averageParagraphWords} words · {profile.profile.distribution.averageParagraphsPerExample} paragraphs/example</dd></div>
                  <div><dt className="font-semibold text-[var(--dash-text-primary)]">Punctuation</dt><dd className="mt-1 text-[var(--dash-text-secondary)]">Questions: {profile.profile.distribution.questionsPer100Sentences}/100 sentences · em/en dashes: {profile.profile.distribution.emDashesPer100Words}/100 words · hashtags: {profile.profile.distribution.hashtagsPer100Words}/100 words</dd></div>
                  <div><dt className="font-semibold text-[var(--dash-text-primary)]">Structure</dt><dd className="mt-1 text-[var(--dash-text-secondary)]">Openings: {profile.profile.structure.openingStyles.join(", ")} · closings: {profile.profile.structure.closingStyles.join(", ")} · lists: {profile.profile.structure.bulletPreference}</dd></div>
                  <div><dt className="font-semibold text-[var(--dash-text-primary)]">Language patterns</dt><dd className="mt-1 text-[var(--dash-text-secondary)]">Contractions: {profile.profile.lexical.contractionPreference} · formality: {profile.profile.lexical.formality} · first person: {profile.profile.lexical.firstPerson} · second person: {profile.profile.lexical.secondPerson} · observational language: {profile.profile.lexical.observationalLanguage}</dd></div>
                  <div><dt className="font-semibold text-[var(--dash-text-primary)]">Content preferences</dt><dd className="mt-1 text-[var(--dash-text-secondary)]">Examples: {profile.profile.structure.exampleUse} · numbers: {profile.profile.structure.numberUse} · links: {profile.profile.structure.linkUse} · first-person storytelling: {profile.profile.stance.firstPersonStorytelling}</dd></div>
                </dl>
                {profilePreferences ? (
                  <form onSubmit={savePreferences} className="flex flex-col gap-3 border-t border-[var(--dash-divider)] pt-4">
                    <h4 className="text-sm font-semibold text-[var(--dash-text-primary)]">Maintain voice preferences</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Preferred terms (comma-separated)
                        <textarea rows={2} value={profilePreferences.lexical.preferredTerms.join(", ")} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, preferredTerms: event.target.value.split(",").map((term) => term.trim()).filter(Boolean) } })} className="dash-field resize-y" />
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Disallowed phrases (comma-separated)
                        <textarea rows={2} value={profilePreferences.lexical.disallowedPhrases.join(", ")} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, disallowedPhrases: event.target.value.split(",").map((term) => term.trim()).filter(Boolean) } })} className="dash-field resize-y" />
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Contraction preference
                        <select value={profilePreferences.lexical.contractionPreference} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, contractionPreference: event.target.value as VoiceProfileFeatures["lexical"]["contractionPreference"] } })} className="dash-field">
                          {["frequent", "occasional", "rare"].map((item) => <option key={item}>{item}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Formality
                        <select value={profilePreferences.lexical.formality} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, formality: event.target.value as VoiceProfileFeatures["lexical"]["formality"] } })} className="dash-field">
                          {["formal", "conversational", "mixed", "not_inferred"].map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        First-person language
                        <select value={profilePreferences.lexical.firstPerson} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, firstPerson: event.target.value as VoiceProfileFeatures["lexical"]["firstPerson"] } })} className="dash-field">
                          {["frequent", "occasional", "rare"].map((item) => <option key={item}>{item}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Second-person language
                        <select value={profilePreferences.lexical.secondPerson} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, secondPerson: event.target.value as VoiceProfileFeatures["lexical"]["secondPerson"] } })} className="dash-field">
                          {["frequent", "occasional", "rare"].map((item) => <option key={item}>{item}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Observational language
                        <select value={profilePreferences.lexical.observationalLanguage} onChange={(event) => setProfilePreferences({ ...profilePreferences, lexical: { ...profilePreferences.lexical, observationalLanguage: event.target.value as VoiceProfileFeatures["lexical"]["observationalLanguage"] } })} className="dash-field">
                          {["frequent", "occasional", "rare"].map((item) => <option key={item}>{item}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Assertiveness
                        <select value={profilePreferences.stance.assertiveness} onChange={(event) => setProfilePreferences({ ...profilePreferences, stance: { ...profilePreferences.stance, assertiveness: event.target.value as VoiceProfileFeatures["stance"]["assertiveness"] } })} className="dash-field">
                          {["not_inferred", "cautious", "balanced", "assertive"].map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Humor
                        <select value={profilePreferences.stance.humor} onChange={(event) => setProfilePreferences({ ...profilePreferences, stance: { ...profilePreferences.stance, humor: event.target.value as VoiceProfileFeatures["stance"]["humor"] } })} className="dash-field">
                          {["not_inferred", "rare", "occasional", "frequent"].map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        Opinion strength
                        <select value={profilePreferences.stance.opinionStrength} onChange={(event) => setProfilePreferences({ ...profilePreferences, stance: { ...profilePreferences.stance, opinionStrength: event.target.value as VoiceProfileFeatures["stance"]["opinionStrength"] } })} className="dash-field">
                          {["not_inferred", "measured", "clear", "strong"].map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs text-[var(--dash-text-secondary)]">
                        First-person storytelling
                        <select value={profilePreferences.stance.firstPersonStorytelling} onChange={(event) => setProfilePreferences({ ...profilePreferences, stance: { ...profilePreferences.stance, firstPersonStorytelling: event.target.value as VoiceProfileFeatures["stance"]["firstPersonStorytelling"] } })} className="dash-field">
                          {["not_inferred", "rare", "occasional", "frequent"].map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}
                        </select>
                      </label>
                    </div>
                    <button type="submit" disabled={isSaving} className="dash-btn dash-btn-secondary h-9 self-start px-3.5 text-[12px] disabled:opacity-50">
                      Save preferences
                    </button>
                  </form>
                ) : null}
              </>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
