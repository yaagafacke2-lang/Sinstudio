import { useEffect, useState } from "react";
import { Search, Copy, Trash2, FolderOpen, Plus, Film, FileAudio, HardDrive } from "lucide-react";
import { CaptionProject } from "../types";
import { deleteMediaBlob, estimateStorageUsage } from "../lib/storage";
import { formatClock } from "../lib/subtitleUtils";

interface ProjectsLibraryProps {
  projects: CaptionProject[];
  activeProjectId: string | null;
  onOpenProject: (id: string) => void;
  onSaveProjects: (projects: CaptionProject[]) => void;
  onNewDemoProject: () => void;
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

export function ProjectsLibrary({
  projects,
  activeProjectId,
  onOpenProject,
  onSaveProjects,
  onNewDemoProject,
  notify,
}: ProjectsLibraryProps) {
  const [search, setSearch] = useState("");
  const [storage, setStorage] = useState<{ usedMB: number; quotaMB: number }>({ usedMB: 0, quotaMB: 0 });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    estimateStorageUsage().then(setStorage);
  }, [projects.length]);

  const filtered = projects.filter((p) => {
    const q = search.trim().toLowerCase();
    return !q || p.title.toLowerCase().includes(q) || (p.mediaName || "").toLowerCase().includes(q);
  });

  const duplicateProject = (proj: CaptionProject) => {
    const copy: CaptionProject = {
      ...proj,
      id: `proj-${Date.now()}`,
      title: `${proj.title} (Copy)`,
      updatedAt: Date.now(),
    };
    onSaveProjects([copy, ...projects]);
    notify("Project duplicated locally.", "success");
  };

  const deleteProject = async (proj: CaptionProject) => {
    if (proj.mediaId && !projects.some((p) => p.id !== proj.id && p.mediaId === proj.mediaId)) {
      await deleteMediaBlob(proj.mediaId).catch(() => undefined);
    }
    onSaveProjects(projects.filter((p) => p.id !== proj.id));
    setConfirmDeleteId(null);
    notify("Project deleted from browser storage.", "info");
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0B0D11] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262D3B] pb-4">
          <div>
            <h2 className="text-2xl font-bold text-[#F3F5F8]">Local Projects</h2>
            <p className="mt-1 text-[13.5px] text-[#94A0B4]">
              Saved directly in this browser · No account or cloud upload required
            </p>
          </div>
          <div className="flex items-center gap-3">
            {storage.quotaMB > 0 && (
              <div className="hidden sm:flex items-center gap-2 text-[12px] font-mono tabular-nums text-[#94A0B4]">
                <HardDrive className="h-3.5 w-3.5 text-[#667287]" />
                <span>{storage.usedMB} MB used locally</span>
              </div>
            )}
            <button
              type="button"
              onClick={onNewDemoProject}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-[13px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>New Demo Project</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[#262D3B] bg-[#12151C] px-3.5 py-2 max-w-sm">
          <Search className="h-4 w-4 text-[#667287]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved projects..."
            className="w-full bg-transparent text-[13px] text-[#F3F5F8] placeholder:text-[#667287] focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#262D3B] bg-[#12151C] px-6 py-14 text-center">
            <FolderOpen className="h-6 w-6 text-[#667287] mx-auto" />
            <p className="mt-3 text-[15px] font-semibold text-[#F3F5F8]">
              {projects.length === 0 ? "No saved projects yet" : "No matching projects"}
            </p>
            <p className="mt-1 text-[13px] text-[#94A0B4]">
              Upload a video in Caption Studio or start a demo project to save your work automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((proj) => {
              const isActive = proj.id === activeProjectId;
              const isConfirming = confirmDeleteId === proj.id;
              return (
                <div
                  key={proj.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                    isActive
                      ? "border-[#F59E0B] bg-[#1A1F2A]"
                      : "border-[#262D3B] bg-[#12151C] hover:border-[#353E52]"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="text-left font-semibold text-[15px] text-[#F3F5F8] hover:text-[#F59E0B] transition-colors line-clamp-2"
                      >
                        {proj.title}
                      </button>
                      {proj.mediaType === "audio" ? (
                        <FileAudio className="h-4 w-4 shrink-0 text-[#667287] mt-0.5" />
                      ) : (
                        <Film className="h-4 w-4 shrink-0 text-[#667287] mt-0.5" />
                      )}
                    </div>
                    <p className="mt-2 text-[12px] text-[#94A0B4] tabular-nums">
                      {proj.aspectRatio} · {formatClock(proj.duration)} · {proj.captions.length} cues
                    </p>
                    <p className="mt-1 text-[11.5px] text-[#667287]">
                      Updated {new Date(proj.updatedAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#262D3B] flex items-center justify-between gap-2">
                    {isConfirming ? (
                      <div className="flex items-center gap-2 text-[12px]">
                        <button
                          type="button"
                          onClick={() => deleteProject(proj)}
                          className="text-rose-400 font-semibold hover:text-rose-300"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[#94A0B4] hover:text-[#F3F5F8]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="text-[12.5px] font-medium text-[#F59E0B] hover:text-[#FBBF24]"
                        >
                          Open in Studio
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => duplicateProject(proj)}
                            title="Duplicate project"
                            className="rounded p-1.5 text-[#94A0B4] hover:bg-[#0B0D11] hover:text-[#F3F5F8]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(proj.id)}
                            title="Delete project"
                            className="rounded p-1.5 text-[#667287] hover:bg-[#0B0D11] hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
