import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Trash2,
  X,
  FileText,
  Calendar,
  Columns3,
} from "lucide-react";
import { PlannerItem, PlannerStatus } from "../types";

interface ContentPlannerProps {
  items: PlannerItem[];
  onSaveItems: (items: PlannerItem[]) => void;
  onDraftScript: (topic: string) => void;
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

const STATUS_META: Record<PlannerStatus, { label: string; textClass: string }> = {
  idea: { label: "Idea", textClass: "text-[#94A0B4]" },
  scripted: { label: "Scripted", textClass: "text-sky-400" },
  filmed: { label: "Filmed", textClass: "text-amber-400" },
  captioned: { label: "Captioned", textClass: "text-indigo-400" },
  published: { label: "Published", textClass: "text-emerald-400" },
};

const PLATFORMS: PlannerItem["platform"][] = [
  "Instagram Reels",
  "TikTok",
  "YouTube",
  "Facebook",
  "Podcast",
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ContentPlanner({
  items,
  onSaveItems,
  onDraftScript,
  notify,
}: ContentPlannerProps) {
  const [view, setView] = useState<"calendar" | "board">("board");
  const [cursorDate, setCursorDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlannerItem | null>(null);

  // Modal form state
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<PlannerItem["platform"]>("Instagram Reels");
  const [status, setStatus] = useState<PlannerStatus>("idea");
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (platformFilter !== "all" && item.platform !== platformFilter) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.notes.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, search, platformFilter]);

  const openNew = (defaultDate?: string) => {
    setEditing(null);
    setTitle("");
    setPlatform("Instagram Reels");
    setStatus("idea");
    setScheduledDate(defaultDate || new Date().toISOString().slice(0, 10));
    setNotes("");
    setModalOpen(true);
  };

  const openEdit = (item: PlannerItem) => {
    setEditing(item);
    setTitle(item.title);
    setPlatform(item.platform);
    setStatus(item.status);
    setScheduledDate(item.scheduledDate);
    setNotes(item.notes);
    setModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (editing) {
      onSaveItems(
        items.map((it) =>
          it.id === editing.id
            ? { ...it, title: title.trim(), platform, status, scheduledDate, notes: notes.trim() }
            : it
        )
      );
      notify("Content item updated.", "success");
    } else {
      const created: PlannerItem = {
        id: `plan-${Date.now()}`,
        title: title.trim(),
        platform,
        status,
        scheduledDate,
        notes: notes.trim(),
        createdAt: Date.now(),
      };
      onSaveItems([created, ...items]);
      notify("Added to content planner.", "success");
    }
    setModalOpen(false);
  };

  const moveStatus = (id: string, nextStatus: PlannerStatus) => {
    onSaveItems(items.map((it) => (it.id === id ? { ...it, status: nextStatus } : it)));
  };

  const deleteItem = (id: string) => {
    onSaveItems(items.filter((it) => it.id !== id));
    setModalOpen(false);
    notify("Removed from planner.", "info");
  };

  // Calendar matrix
  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const monthLabel = cursorDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const firstDayOffset = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const calendarCells: Array<{ day: number | null; iso: string | null }> = [];
  for (let i = 0; i < firstDayOffset; i++) calendarCells.push({ day: null, iso: null });
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    calendarCells.push({ day: d, iso });
  }
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#0B0D11]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262D3B] bg-[#0F1218] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0B0D11] border border-[#262D3B]">
            <button
              type="button"
              onClick={() => setView("board")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium ${
                view === "board" ? "bg-[#1A1F2A] text-[#F3F5F8]" : "text-[#94A0B4]"
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium ${
                view === "calendar" ? "bg-[#1A1F2A] text-[#F3F5F8]" : "text-[#94A0B4]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Calendar</span>
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-[#667287]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ideas..."
              className="w-40 sm:w-52 bg-transparent text-[12.5px] text-[#F3F5F8] placeholder:text-[#667287] focus:outline-none"
            />
          </div>

          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-1.5 text-[12.5px] text-[#F3F5F8]"
          >
            <option value="all">All Platforms</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => openNew()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-[13px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Content Idea</span>
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto p-5">
        {view === "board" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 min-w-0">
            {(Object.keys(STATUS_META) as PlannerStatus[]).map((col) => {
              const colItems = filtered.filter((it) => it.status === col);
              return (
                <div key={col} className="flex flex-col min-w-0">
                  <div className="flex items-center justify-between mb-3 px-1">
                    <span className={`text-[13px] font-semibold ${STATUS_META[col].textClass}`}>
                      {STATUS_META[col].label}
                    </span>
                    <span className="font-mono text-[11.5px] tabular-nums text-[#667287]">
                      {colItems.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {colItems.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#262D3B] py-6 px-3 text-center text-[12px] text-[#667287]">
                        No items
                      </div>
                    ) : (
                      colItems.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => openEdit(item)}
                          className="rounded-lg border border-[#262D3B] bg-[#12151C] p-3.5 cursor-pointer hover:border-[#353E52] transition-colors space-y-2.5"
                        >
                          <p className="text-[13.5px] font-semibold text-[#F3F5F8] leading-snug">
                            {item.title}
                          </p>
                          <p className="text-[11.5px] text-[#94A0B4] tabular-nums">
                            {item.platform} · {item.scheduledDate}
                          </p>
                          {item.notes && (
                            <p className="text-[12px] text-[#667287] line-clamp-2">{item.notes}</p>
                          )}
                          <div
                            className="flex items-center justify-between gap-2 pt-2 border-t border-[#262D3B]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              value={item.status}
                              onChange={(e) => moveStatus(item.id, e.target.value as PlannerStatus)}
                              className="rounded bg-[#0B0D11] px-2 py-1 text-[11px] text-[#94A0B4] border border-[#262D3B]"
                            >
                              {(Object.keys(STATUS_META) as PlannerStatus[]).map((st) => (
                                <option key={st} value={st}>
                                  {STATUS_META[st].label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => onDraftScript(item.title)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F59E0B] hover:text-[#FBBF24]"
                            >
                              <FileText className="h-3 w-3" />
                              <span>Script</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[18px] font-bold text-[#F3F5F8]">{monthLabel}</h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCursorDate(new Date(year, month - 1, 1))}
                  className="rounded-lg border border-[#262D3B] bg-[#12151C] p-2 text-[#94A0B4] hover:text-[#F3F5F8]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    setCursorDate(new Date(d.getFullYear(), d.getMonth(), 1));
                  }}
                  className="rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-1.5 text-[12px] text-[#F3F5F8]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setCursorDate(new Date(year, month + 1, 1))}
                  className="rounded-lg border border-[#262D3B] bg-[#12151C] p-2 text-[#94A0B4] hover:text-[#F3F5F8]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-t border-l border-[#262D3B] rounded-lg overflow-hidden">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="border-r border-b border-[#262D3B] bg-[#12151C] py-2 px-2 text-center text-[11.5px] font-medium text-[#94A0B4]"
                >
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell, idx) => {
                const dayItems = cell.iso
                  ? filtered.filter((it) => it.scheduledDate === cell.iso)
                  : [];
                const isToday = cell.iso === todayIso;
                return (
                  <div
                    key={idx}
                    onClick={() => cell.iso && openNew(cell.iso)}
                    className={`min-h-[108px] border-r border-b border-[#262D3B] p-2 transition-colors ${
                      cell.iso
                        ? "bg-[#0F1218] hover:bg-[#161B24] cursor-pointer"
                        : "bg-[#0B0D11]"
                    }`}
                  >
                    {cell.day && (
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`font-mono text-[11.5px] tabular-nums ${
                            isToday ? "text-[#F59E0B] font-bold" : "text-[#94A0B4]"
                          }`}
                        >
                          {cell.day}
                        </span>
                      </div>
                    )}
                    <div className="space-y-1">
                      {dayItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(it);
                          }}
                          className="w-full text-left rounded bg-[#1A1F2A] border border-[#262D3B] px-1.5 py-1 text-[11px] text-[#F3F5F8] truncate hover:border-[#F59E0B]"
                        >
                          {it.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveModal}
            className="w-full max-w-md rounded-xl border border-[#353E52] bg-[#12151C] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-[#F3F5F8]">
                {editing ? "Edit Content Idea" : "New Content Idea"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Top 5 budget mics in Sri Lanka"
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13.5px] text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#94A0B4] mb-1">Platform</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as PlannerItem["platform"])}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-2 text-[12.5px] text-[#F3F5F8]"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#94A0B4] mb-1">Stage</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PlannerStatus)}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-2 text-[12.5px] text-[#F3F5F8]"
                >
                  {(Object.keys(STATUS_META) as PlannerStatus[]).map((st) => (
                    <option key={st} value={st}>{STATUS_META[st].label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1">Publish Date</label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13px] font-mono text-[#F3F5F8]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1">Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shot list, location, hashtags..."
                className="w-full resize-none rounded-lg border border-[#262D3B] bg-[#0B0D11] p-2.5 text-[13px] text-[#F3F5F8]"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              {editing ? (
                <button
                  type="button"
                  onClick={() => deleteItem(editing.id)}
                  className="inline-flex items-center gap-1.5 text-[12.5px] text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#262D3B] px-3.5 py-2 text-[13px] text-[#94A0B4] hover:text-[#F3F5F8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#F59E0B] px-4 py-2 text-[13px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24]"
                >
                  {editing ? "Save Changes" : "Add Idea"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
