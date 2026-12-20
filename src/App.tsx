/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from "react";
import { Menu, Download, Plus, KeyRound, RefreshCw } from "lucide-react";
import {
  CaptionProject,
  PlannerItem,
  ScriptItem,
  StudioTab,
  ToastMessage,
  VoiceoverItem,
} from "./types";
import {
  loadPlannerItems,
  loadProjects,
  loadScripts,
  loadVoiceovers,
  putMediaBlob,
  savePlannerItems,
  saveProjects,
  saveScripts,
  saveVoiceovers,
} from "./lib/storage";
import { createSampleSinglishProject } from "./lib/subtitleUtils";
import { STYLE_PRESETS } from "./data/presets";
import { Sidebar } from "./components/Sidebar";
import { ToastStack } from "./components/Toast";
import { CaptionStudio } from "./components/CaptionStudio";
import { Scriptwriter } from "./components/Scriptwriter";
import { VoiceoverStudio } from "./components/VoiceoverStudio";
import { ContentPlanner } from "./components/ContentPlanner";
import { FontConverter } from "./components/FontConverter";
import { ProjectsLibrary } from "./components/ProjectsLibrary";

const TAB_TITLES: Record<StudioTab, string> = {
  captions: "Caption Studio",
  scriptwriter: "Scriptwriter & Teleprompter",
  voiceover: "Voiceover Studio",
  planner: "Content Planner",
  converter: "Font Converter",
  projects: "Projects Library",
};

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>("captions");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<CaptionProject[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    const initial = loadProjects();
    return initial[0]?.id ?? null;
  });
  const [scripts, setScripts] = useState<ScriptItem[]>(() => loadScripts());
  const [voiceovers, setVoiceovers] = useState<VoiceoverItem[]>(() => loadVoiceovers());
  const [plannerItems, setPlannerItems] = useState<PlannerItem[]>(() => loadPlannerItems());

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [checkingConfig, setCheckingConfig] = useState(false);

  // Cross-module handoff states
  const [scriptPromptHandoff, setScriptPromptHandoff] = useState<string | undefined>();
  const [voiceoverHandoff, setVoiceoverHandoff] = useState<{ text: string; title: string } | null>(null);

  const notify = useCallback((message: string, tone: "success" | "error" | "info" = "info") => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveScripts(scripts);
  }, [scripts]);

  useEffect(() => {
    saveVoiceovers(voiceovers);
  }, [voiceovers]);

  useEffect(() => {
    savePlannerItems(plannerItems);
  }, [plannerItems]);

  const checkAiConfig = useCallback(async (showFeedback = false) => {
    setCheckingConfig(true);
    try {
      const res = await fetch("/api/config-status");
      if (!res.ok) return;
      const data = await res.json();
      const ready = Boolean(data?.configured);
      setAiConfigured(ready);
      if (showFeedback) {
        notify(
          ready
            ? "GEMINI_API_KEY detected. All AI features are ready."
            : "GEMINI_API_KEY is still not configured on the server.",
          ready ? "success" : "info"
        );
      }
    } catch {
      // Keep UI unblocked on transient network failures
    } finally {
      setCheckingConfig(false);
    }
  }, [notify]);

  useEffect(() => {
    void checkAiConfig(false);
  }, [checkAiConfig]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const handleUpdateProject = useCallback((updated: CaptionProject) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }, []);

  const handleCreateProject = useCallback((created: CaptionProject) => {
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setActiveTab("captions");
  }, []);

  const handleCreateCaptionsFromVoiceover = async (item: VoiceoverItem, blob: Blob) => {
    const mediaId = `vo-media-${Date.now()}`;
    await putMediaBlob(mediaId, blob);

    const created: CaptionProject = {
      id: `proj-${Date.now()}`,
      title: item.title,
      updatedAt: Date.now(),
      aspectRatio: "9:16",
      duration: Math.max(1, item.durationSec),
      mediaId,
      mediaName: `${item.title}.wav`,
      mediaType: "audio",
      mediaMime: item.mimeType || "audio/wav",
      languageMode: "singlish",
      captions: [],
      style: { ...STYLE_PRESETS[0].style },
    };

    handleCreateProject(created);
    notify("Voiceover loaded in Caption Studio. Click Re-transcribe to auto-caption it.", "success");
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0B0D11] text-[#F3F5F8]">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        projectCount={projects.length}
        plannerCount={plannerItems.length}
      />

      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Clean single-row top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#262D3B] bg-[#12151C] px-4 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8]"
            >
              <Menu className="h-5 w-5" />
            </button>

            {activeTab === "captions" && activeProject ? (
              <div className="flex items-center gap-2 min-w-0">
                <span className="hidden sm:inline text-[13px] text-[#667287] whitespace-nowrap">
                  Caption Studio /
                </span>
                <input
                  type="text"
                  value={activeProject.title}
                  onChange={(e) =>
                    handleUpdateProject({
                      ...activeProject,
                      title: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  aria-label="Project title"
                  className="bg-transparent text-[14.5px] font-semibold text-[#F3F5F8] truncate max-w-[200px] sm:max-w-[360px] focus:outline-none focus:bg-[#0B0D11] rounded px-1.5 py-0.5"
                />
              </div>
            ) : (
              <h1 className="text-[15px] font-semibold text-[#F3F5F8] truncate whitespace-nowrap">
                {TAB_TITLES[activeTab]}
              </h1>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === "captions" && activeProject && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveProjectId(null)}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3 py-1.5 text-[12.5px] font-medium text-[#F3F5F8] hover:bg-[#212736] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-1.5 text-[13px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export</span>
                </button>
              </>
            )}
          </div>
        </header>

        {aiConfigured === false && (
          <div className="shrink-0 border-b border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <KeyRound className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5 sm:mt-0" />
              <p className="text-[12.5px] text-[#F3F5F8] leading-snug">
                <span className="font-semibold text-[#F59E0B]">AI setup needed:</span>{" "}
                Add <code className="rounded bg-[#0B0D11]/80 border border-[#262D3B] px-1.5 py-0.5 font-mono text-[11.5px]">GEMINI_API_KEY</code> once in{" "}
                <span className="font-medium">Settings &gt; Secrets</span> (or your server <code className="font-mono text-[11.5px]">.env</code> file) to enable auto-captioning, AI Auto-Style, rewriting, Scriptwriter, and Voiceover.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void checkAiConfig(true)}
              disabled={checkingConfig}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#12151C] px-3 py-1.5 text-[12px] font-medium text-[#F59E0B] hover:bg-[#1A1F2A] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingConfig ? "animate-spin" : ""}`} />
              <span>{checkingConfig ? "Checking..." : "Check Again"}</span>
            </button>
          </div>
        )}

        {/* Active Studio Module */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {activeTab === "captions" && (
            <CaptionStudio
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onCreateProject={handleCreateProject}
              exportModalOpen={exportModalOpen}
              onCloseExportModal={() => setExportModalOpen(false)}
              notify={notify}
            />
          )}

          {activeTab === "scriptwriter" && (
            <Scriptwriter
              scripts={scripts}
              onSaveScripts={setScripts}
              initialPrompt={scriptPromptHandoff}
              onClearInitialPrompt={() => setScriptPromptHandoff(undefined)}
              onSendToVoiceover={(text, title) => {
                setVoiceoverHandoff({ text, title });
                setActiveTab("voiceover");
              }}
              notify={notify}
            />
          )}

          {activeTab === "voiceover" && (
            <VoiceoverStudio
              voiceovers={voiceovers}
              onSaveVoiceovers={setVoiceovers}
              incomingText={voiceoverHandoff?.text}
              incomingTitle={voiceoverHandoff?.title}
              onClearIncoming={() => setVoiceoverHandoff(null)}
              onCreateCaptionsFromVoiceover={handleCreateCaptionsFromVoiceover}
              notify={notify}
            />
          )}

          {activeTab === "planner" && (
            <ContentPlanner
              items={plannerItems}
              onSaveItems={setPlannerItems}
              onDraftScript={(topic) => {
                setScriptPromptHandoff(topic);
                setActiveTab("scriptwriter");
              }}
              notify={notify}
            />
          )}

          {activeTab === "converter" && <FontConverter notify={notify} />}

          {activeTab === "projects" && (
            <ProjectsLibrary
              projects={projects}
              activeProjectId={activeProjectId}
              onOpenProject={(id) => {
                setActiveProjectId(id);
                setActiveTab("captions");
              }}
              onSaveProjects={(next) => {
                setProjects(next);
                if (activeProjectId && !next.some((p) => p.id === activeProjectId)) {
                  setActiveProjectId(next[0]?.id ?? null);
                }
              }}
              onNewDemoProject={() => handleCreateProject(createSampleSinglishProject())}
              notify={notify}
            />
          )}
        </div>
      </div>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
