import {
  Subtitles,
  FileText,
  Mic,
  CalendarDays,
  ArrowLeftRight,
  FolderOpen,
  X,
} from "lucide-react";
import { StudioTab } from "../types";

interface SidebarProps {
  activeTab: StudioTab;
  onSelect: (tab: StudioTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  projectCount: number;
  plannerCount: number;
}

const NAV_ITEMS: Array<{
  id: StudioTab;
  label: string;
  icon: typeof Subtitles;
}> = [
  { id: "captions", label: "Caption Studio", icon: Subtitles },
  { id: "scriptwriter", label: "Scriptwriter", icon: FileText },
  { id: "voiceover", label: "Voiceover", icon: Mic },
  { id: "planner", label: "Content Planner", icon: CalendarDays },
  { id: "converter", label: "Font Converter", icon: ArrowLeftRight },
  { id: "projects", label: "Projects", icon: FolderOpen },
];

export function Sidebar({
  activeTab,
  onSelect,
  mobileOpen,
  onCloseMobile,
  projectCount,
  plannerCount,
}: SidebarProps) {
  const content = (
    <div className="flex h-full flex-col bg-[#12151C] border-r border-[#262D3B]">
      {/* Brand mark — single clean wordmark */}
      <div className="flex h-14 items-center justify-between px-5 border-b border-[#262D3B]">
        <button
          type="button"
          onClick={() => {
            onSelect("captions");
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] rounded-md"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F59E0B] text-[#0B0D11] text-sm font-extrabold">
            සිං
          </span>
          <span className="font-[Plus_Jakarta_Sans] text-[17px] font-bold tracking-tight text-[#F3F5F8]">
            SinStudio
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden rounded-md p-1.5 text-[#94A0B4] hover:text-[#F3F5F8] hover:bg-[#1A1F2A]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const count =
            item.id === "projects" && projectCount > 0
              ? projectCount
              : item.id === "planner" && plannerCount > 0
                ? plannerCount
                : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                active
                  ? "bg-[#1A1F2A] text-[#F3F5F8]"
                  : "text-[#94A0B4] hover:bg-[#1A1F2A]/60 hover:text-[#F3F5F8]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-[#F59E0B]" : "text-[#667287]"}`}
                />
                <span>{item.label}</span>
              </span>
              {count !== null && (
                <span className="font-mono text-[11px] tabular-nums text-[#667287]">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet footer note */}
      <div className="border-t border-[#262D3B] px-5 py-4 text-[12px] leading-relaxed text-[#667287]">
        <p className="font-medium text-[#94A0B4]">Free forever · Local storage</p>
        <p className="mt-0.5">No sign-in, no watermarks.</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[240px] shrink-0 h-full">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
