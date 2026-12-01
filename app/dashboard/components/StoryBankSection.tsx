"use client";

import React, { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, X, Check, ChevronDown } from "lucide-react";
import { STORY_CATEGORIES } from "@/lib/types";
import type { IPersonaStory, StoryCategory } from "@/lib/types";

const EMPTY_FORM = {
  category: "ANECDOTE" as StoryCategory,
  title: "",
  detail: "",
  metrics: "",
  tags: "",
};

/**
 * Story Bank — user-provided memories SOCIQ may reference when writing.
 * Plain add/edit/delete UI. Stories are facts the user enters; nothing
 * here is generated or embellished.
 */
export default function StoryBankSection() {
  const [stories, setStories] = useState<IPersonaStory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  const reload = async () => {
    try {
      setError(null);
      const res = await fetch("/api/persona/stories");
      const data = await res.json();
      if (data.success && Array.isArray(data.stories)) {
        setStories(data.stories);
      } else if (!data.success) {
        setError(data.error || "Could not load stories.");
      }
    } catch {
      setError("Could not load stories.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const startEdit = (s: IPersonaStory) => {
    setEditingId(s._id || null);
    setForm({
      category: s.category,
      title: s.title,
      detail: s.detail,
      metrics: s.metrics || "",
      tags: (s.tags || []).join(", "),
    });
    setError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    try {
      setIsSaving(true);
      setError(null);
      const url = editingId ? `/api/persona/stories/${editingId}` : "/api/persona/stories";
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not save story.");
      }
      if (editingId) {
        setStories(stories.map((s) => (s._id === editingId ? data.story : s)));
      } else {
        setStories([data.story, ...stories]);
      }
      cancelEdit();
      setSavedTick(true);
      setTimeout(() => setSavedTick(false), 2500);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id?: string) => {
    if (!id) return;
    if (
      !window.confirm(
        "Delete this story? Generated drafts keep their text, but SOCIQ will stop referencing it.",
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/persona/stories/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        setStories(stories.filter((s) => s._id !== id));
        if (editingId === id) cancelEdit();
      } else {
        setError(data.error || "Could not delete story.");
      }
    } catch {
      setError("Could not delete story.");
    }
  };

  const canSave = Boolean(form.title.trim() && form.detail.trim());

  return (
    <section aria-labelledby="settings-stories-heading" className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 border-b border-[var(--dash-divider)] pb-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="dash-eyebrow">Source material</p>
          <h2
            id="settings-stories-heading"
            className="dash-display mt-2 text-[1.45rem] text-[var(--dash-text-primary)] sm:text-[1.6rem]"
          >
            Story bank
          </h2>
          <p className="mt-2 max-w-[64ch] text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
            Real moments from your work. SOCIQ references these when writing and never invents them.
          </p>
        </div>
        {savedTick && (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex shrink-0 items-center gap-1.5 pb-1 text-[11px] font-[var(--font-geist-mono),monospace] font-semibold text-[var(--dash-success)]"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Saved</span>
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 bg-[var(--dash-danger)]/[0.08] px-4 py-3 text-[12.5px] text-[var(--dash-danger)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="dash-focus shrink-0 rounded-sm transition-opacity hover:opacity-70"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Add / edit form */}
      <form onSubmit={handleSave} className="dash-panel flex flex-col gap-4 p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[170px_minmax(0,1fr)]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="story-category" className="dash-label">
              Category
            </label>
            <div className="relative">
              <select
                id="story-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as StoryCategory })}
                disabled={isSaving}
                className="dash-field cursor-pointer appearance-none pr-9 disabled:cursor-not-allowed disabled:bg-[var(--dash-surface-muted)] disabled:text-[var(--dash-text-tertiary)] disabled:opacity-70"
              >
                {STORY_CATEGORIES.map((c) => (
                  <option
                    key={c}
                    value={c}
                    className="bg-[var(--dash-surface-solid)] text-[var(--dash-text-primary)]"
                  >
                    {c.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dash-text-tertiary)]"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="story-title" className="dash-label">
              Title
            </label>
            <input
              id="story-title"
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Cut onboarding from 3 weeks to 4 days"
              disabled={isSaving}
              className="dash-field disabled:cursor-not-allowed disabled:bg-[var(--dash-surface-muted)] disabled:text-[var(--dash-text-tertiary)] disabled:opacity-70"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="story-detail" className="dash-label">
            What happened
          </label>
          <textarea
            id="story-detail"
            rows={3}
            value={form.detail}
            onChange={(e) => setForm({ ...form, detail: e.target.value })}
            placeholder="What actually happened, in your own words"
            disabled={isSaving}
            className="dash-field resize-y leading-relaxed disabled:cursor-not-allowed disabled:bg-[var(--dash-surface-muted)] disabled:text-[var(--dash-text-tertiary)] disabled:opacity-70"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="story-metrics" className="dash-label">
              Metrics
            </label>
            <input
              id="story-metrics"
              type="text"
              value={form.metrics}
              onChange={(e) => setForm({ ...form, metrics: e.target.value })}
              placeholder="Optional — e.g. 3 weeks → 4 days, 40%"
              disabled={isSaving}
              className="dash-field disabled:cursor-not-allowed disabled:bg-[var(--dash-surface-muted)] disabled:text-[var(--dash-text-tertiary)] disabled:opacity-70"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="story-tags" className="dash-label">
              Tags
            </label>
            <input
              id="story-tags"
              type="text"
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              placeholder="Optional — comma separated"
              disabled={isSaving}
              className="dash-field disabled:cursor-not-allowed disabled:bg-[var(--dash-surface-muted)] disabled:text-[var(--dash-text-tertiary)] disabled:opacity-70"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--dash-divider)] pt-4">
          <button
            type="submit"
            disabled={isSaving || !canSave}
            className="dash-btn dash-btn-secondary h-10 px-4 text-[12px]"
          >
            {isSaving ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 animate-spin rounded-full border border-current border-t-transparent" />
                Saving…
              </span>
            ) : editingId ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save changes</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add story</span>
              </>
            )}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="dash-btn dash-btn-quiet h-10 px-2 text-[12px]"
            >
              Cancel
            </button>
          )}
          <span className="ml-auto text-[11px] text-[var(--dash-text-tertiary)]">
            {editingId ? "Editing a saved story" : "A story is a fact you supply"}
          </span>
        </div>
      </form>

      {/* List */}
      <div className="flex flex-col gap-2">
        {isLoading ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading stories">
            <span className="sr-only">Loading stories…</span>
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex flex-col gap-2.5 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] p-4"
              >
                <div className="dash-skeleton-line w-40" />
                <div className="dash-skeleton-line h-3 w-[min(420px,80%)]" />
              </div>
            ))}
          </div>
        ) : stories.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {stories.map((s) => (
              <li
                key={s._id}
                className="flex items-start justify-between gap-4 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] p-4"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="dash-chip dash-chip-plain">
                      {s.category.replace(/_/g, " ")}
                    </span>
                    <span className="truncate text-[13.5px] font-semibold text-[var(--dash-text-primary)]">
                      {s.title}
                    </span>
                  </div>
                  <p className="text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                    {s.detail}
                  </p>
                  {(s.metrics || (s.tags && s.tags.length > 0)) && (
                    <p className="truncate font-[var(--font-geist-mono),monospace] text-[10.5px] text-[var(--dash-text-tertiary)]">
                      {[s.metrics, (s.tags || []).join(", ")].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(s)}
                    aria-label={`Edit story: ${s.title}`}
                    className="dash-icon-btn h-8 w-8"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(s._id)}
                    aria-label={`Delete story: ${s.title}`}
                    className="dash-icon-btn h-8 w-8 hover:text-[var(--dash-danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12.5px] leading-relaxed text-[var(--dash-text-tertiary)]">
            No stories yet. Add one real moment — SOCIQ will reference it when it fits, and leave it
            out when it does not.
          </p>
        )}
      </div>
    </section>
  );
}
