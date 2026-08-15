"use client";

import { useEffect, useState, useRef } from "react";
import { Check, ChevronDown, Building2 } from "lucide-react";

interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "editor" | "viewer";
  isActive: boolean;
}

interface WorkspaceSwitcherProps {
  onWorkspaceChanged?: () => void;
}

export default function WorkspaceSwitcher({ onWorkspaceChanged }: WorkspaceSwitcherProps) {
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceInfo | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const fetchWorkspaces = async () => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.workspaces)) {
        setWorkspaces(data.workspaces);
        const active =
          data.workspaces.find((w: WorkspaceInfo) => w.isActive) ??
          data.workspaces[0] ??
          null;
        setActiveWorkspace(active);
      }
    } catch {
      // ignore network errors
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const switchWorkspace = async (workspaceId: string) => {
    if (workspaceId === activeWorkspace?.id) {
      setIsOpen(false);
      return;
    }

    setIsSwitching(true);
    try {
      const res = await fetch("/api/workspaces/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        setIsOpen(false);
        await fetchWorkspaces();
        if (onWorkspaceChanged) {
          onWorkspaceChanged();
        } else {
          window.location.reload();
        }
      }
    } catch {
      // ignore
    } finally {
      setIsSwitching(false);
    }
  };

  if (!activeWorkspace) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-slate-200 text-xs font-mono text-slate-500">
        <Building2 className="w-3.5 h-3.5 text-slate-400" />
        <span>Workspace</span>
      </div>
    );
  }

  const roleColors: Record<string, string> = {
    owner: "bg-purple-100 text-purple-700 border-purple-200",
    admin: "bg-indigo-100 text-indigo-700 border-indigo-200",
    editor: "bg-emerald-100 text-emerald-700 border-emerald-200",
    viewer: "bg-slate-100 text-slate-600 border-slate-200",
  };

  const badgeClass =
    roleColors[activeWorkspace.role] ??
    "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => {
          if (workspaces.length > 1) {
            setIsOpen(!isOpen);
          }
        }}
        disabled={isSwitching}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all ${
          workspaces.length > 1
            ? "bg-white/90 border-slate-200 hover:border-slate-300 shadow-2xs cursor-pointer text-slate-800"
            : "bg-slate-50/80 border-slate-200 text-slate-700 cursor-default"
        }`}
        title={
          workspaces.length > 1
            ? "Switch active workspace"
            : `Active workspace: ${activeWorkspace.name}`
        }
      >
        <Building2 className="w-3.5 h-3.5 text-sky-600" />
        <span className="max-w-[140px] truncate font-semibold">
          {activeWorkspace.name}
        </span>
        <span
          className={`text-[0.65rem] px-1.5 py-0.5 rounded-md font-mono uppercase tracking-wider font-bold border ${badgeClass}`}
        >
          {activeWorkspace.role}
        </span>
        {workspaces.length > 1 && (
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        )}
      </button>

      {isOpen && workspaces.length > 1 && (
        <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-lg py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
          <div className="px-3 py-1.5 border-b border-slate-100 text-[0.7rem] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Switch Workspace ({workspaces.length})
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => switchWorkspace(ws.id)}
                disabled={isSwitching}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                  ws.id === activeWorkspace.id
                    ? "bg-sky-50 text-sky-900 font-semibold"
                    : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <Building2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{ws.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[0.6rem] px-1.5 py-0.5 rounded font-mono uppercase font-bold border ${
                      roleColors[ws.role] ?? "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {ws.role}
                  </span>
                  {ws.id === activeWorkspace.id && (
                    <Check className="w-3.5 h-3.5 text-sky-600" />
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
