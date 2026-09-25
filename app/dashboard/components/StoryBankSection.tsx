"use client";

import React, { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, X, Check } from "lucide-react";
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
    if (!window.confirm("Delete this story? Generated drafts keep their text, but SOCIQ will stop referencing it.")) {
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

  return (
    <section className="flex flex-col gap-4 pt-6 border-t border-[var(--dash-divider)]" aria-label="Story Bank">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h3 className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
            Story Bank
          </h3>
          <p className="text-[12px] text-[var(--dash-text-secondary)]">
            Real moments from your work. SOCIQ references these when writing — never invents them.
          </p>
        </div>
        {savedTick && (
          <span className="inline-flex items-center gap-1 text-[11px] font-[var(--font-geist-mono),monospace] text-emerald-600 dark:text-emerald-400 font-semibold">
            <Check className="w-3.5 h-3.5" />
            <span>Saved</span>
          </span>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[12px] flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="hover:opacity-80" aria-label="Dismiss error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Add / edit form */}
      <form onSubmit={handleSave} className="flex flex-col gap-2.5 p-4 rounded-2xl border border-[var(--dash-divider)] bg-black/[0.015] dark:bg-white/[0.02]">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value as StoryCategory })}
            aria-label="Story category"
            className="sm:w-44 px-3 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)] focus:outline-hidden focus:border-[var(--accent)] cursor-pointer"
          >
            {STORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c.replace(/_/g, " ")}</option>
            ))}
          </select>
          <input
            type="text"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Short title — e.g. Cut onboarding from 3 weeks to 4 days"
            aria-label="Story title"
            className="flex-1 px-3 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden focus:border-[var(--accent)]"
          />
        </div>
        <textarea
          rows={2}
          value={form.detail}
          onChange={(e) => setForm({ ...form, detail: e.target.value })}
          placeholder="What actually happened, in your own words…"
          aria-label="Story detail"
          className="w-full px-3 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden focus:border-[var(--accent)] resize-none leading-relaxed"
        />
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={form.metrics}
            onChange={(e) => setForm({ ...form, metrics: e.target.value })}
            placeholder="Exact numbers (optional) — e.g. 3 weeks → 4 days, 40%"
            aria-label="Story metrics"
            className="flex-1 px-3 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={form.tags}
            onChange={(e) => setForm({ ...form, tags: e.target.value })}
            placeholder="Tags, comma separated (optional)"
            aria-label="Story tags"
            className="flex-1 px-3 py-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] placeholder:text-[var(--dash-text-tertiary)] focus:outline-hidden focus:border-[var(--accent)]"
          />
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={isSaving || !form.title.trim() || !form.detail.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[var(--accent)] hover:text-white text-[12px] font-semibold font-[var(--font-geist-mono),monospace] transition-all disabled:opacity-40"
          >
            {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{isSaving ? "Saving…" : editingId ? "Save changes" : "Add story"}</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="px-3.5 py-2 rounded-xl text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {/* List */}
      <div className="flex flex-col gap-2">
        {isLoading ? (
          <p className="text-[12px] text-[var(--dash-text-tertiary)] italic">Loading stories…</p>
        ) : stories.length > 0 ? (
          stories.map((s) => (
            <div
              key={s._id}
              className="flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--dash-divider)] bg-black/[0.015] dark:bg-white/[0.02]"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--accent)] uppercase tracking-wider">
                    {s.category.replace(/_/g, " ")}
                  </span>
                  <span className="text-[13px] font-semibold text-[var(--dash-text-primary)] truncate">
                    {s.title}
                  </span>
                </div>
                <p className="text-[12px] text-[var(--dash-text-secondary)] leading-relaxed line-clamp-2">
                  {s.detail}
                </p>
                {(s.metrics || (s.tags && s.tags.length > 0)) && (
                  <p className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] truncate">
                    {[s.metrics, (s.tags || []).join(", ")].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(s)}
                  className="p-1.5 text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] transition-colors"
                  aria-label={`Edit story: ${s.title}`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(s._id)}
                  className="p-1.5 text-[var(--dash-text-tertiary)] hover:text-rose-500 transition-colors"
                  aria-label={`Delete story: ${s.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className="text-[12px] text-[var(--dash-text-tertiary)] italic">
            No stories yet. Add one real moment — SOCIQ will reference it when it fits, and leave it out when it doesn&apos;t.
          </p>
        )}
      </div>
    </section>
  );
}
