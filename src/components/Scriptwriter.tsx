import { useEffect, useRef, useState } from "react";
import {
  Wand2,
  Copy,
  Check,
  Mic,
  MonitorPlay,
  Trash2,
  Loader2,
  Play,
  Pause,
  RotateCcw,
  Camera,
  CameraOff,
  FlipHorizontal,
  X,
  Plus,
} from "lucide-react";
import { LanguageMode, ScriptItem } from "../types";

interface ScriptwriterProps {
  scripts: ScriptItem[];
  onSaveScripts: (scripts: ScriptItem[]) => void;
  onSendToVoiceover: (text: string, title: string) => void;
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

export function Scriptwriter({
  scripts,
  onSaveScripts,
  onSendToVoiceover,
  initialPrompt,
  onClearInitialPrompt,
  notify,
}: ScriptwriterProps) {
  const [selectedId, setSelectedId] = useState<string | null>(scripts[0]?.id ?? null);
  const [topic, setTopic] = useState(initialPrompt || "");
  const [platform, setPlatform] = useState("Reels / TikTok");
  const [tone, setTone] = useState("Energetic & Friendly");
  const [language, setLanguage] = useState<LanguageMode>("singlish");
  const [durationSec, setDurationSec] = useState(60);
  const [audience, setAudience] = useState("Sri Lankan creators and everyday viewers");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Teleprompter state
  const [prompterOpen, setPrompterOpen] = useState(false);
  const [prompterPlaying, setPrompterPlaying] = useState(false);
  const [prompterSpeed, setPrompterSpeed] = useState(32); // px/sec
  const [prompterFontSize, setPrompterFontSize] = useState(44);
  const [prompterMirror, setPrompterMirror] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const prompterScrollRef = useRef<HTMLDivElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setTopic(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  const activeScript = scripts.find((s) => s.id === selectedId) ?? scripts[0] ?? null;

  // Teleprompter auto-scroll loop
  useEffect(() => {
    if (!prompterOpen || !prompterPlaying) return;
    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (prompterScrollRef.current) {
        prompterScrollRef.current.scrollTop += prompterSpeed * dt;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [prompterOpen, prompterPlaying, prompterSpeed]);

  // Keyboard Space play/pause in teleprompter
  useEffect(() => {
    if (!prompterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        setPrompterPlaying((p) => !p);
      } else if (e.code === "Escape") {
        closePrompter();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prompterOpen]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  };

  const toggleCamera = async () => {
    if (cameraOn) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(() => {
        if (webcamVideoRef.current) {
          webcamVideoRef.current.srcObject = stream;
        }
      });
    } catch {
      notify("Camera access was denied. You can still use the teleprompter without video.", "info");
    }
  };

  const closePrompter = () => {
    setPrompterPlaying(false);
    stopCamera();
    setPrompterOpen(false);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 3) {
      setError("Please describe your video topic (at least 3 characters).");
      return;
    }
    setGenerating(true);
    setError(null);

    try {
      const res = await fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, platform, tone, language, durationSec, audience }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate script.");

      const created: ScriptItem = {
        id: `script-${Date.now()}`,
        title: String(data.title || topic.trim()).slice(0, 120),
        topic: topic.trim(),
        platform,
        tone,
        language,
        durationSec,
        hooks: Array.isArray(data.hooks) ? data.hooks : [],
        body: String(data.body || ""),
        cta: String(data.cta || ""),
        socialCaption: String(data.socialCaption || ""),
        createdAt: Date.now(),
      };

      onSaveScripts([created, ...scripts]);
      setSelectedId(created.id);
      notify("Script generated and saved locally.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate script.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setGenerating(false);
    }
  };

  const updateActive = (patch: Partial<ScriptItem>) => {
    if (!activeScript) return;
    onSaveScripts(scripts.map((s) => (s.id === activeScript.id ? { ...s, ...patch } : s)));
  };

  const deleteScript = (id: string) => {
    const next = scripts.filter((s) => s.id !== id);
    onSaveScripts(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
    notify("Script removed.", "info");
  };

  const copyText = (key: string, text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    notify(`Copied ${label}.`, "success");
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const createBlankScript = () => {
    const blank: ScriptItem = {
      id: `script-${Date.now()}`,
      title: "Untitled Script",
      topic: "",
      platform: "Reels / TikTok",
      tone: "Natural",
      language: "singlish",
      durationSec: 60,
      hooks: [],
      body: "ආයුබෝවන්! මේ අලුත් script එක මෙතන ලියන්න...",
      cta: "",
      socialCaption: "",
      createdAt: Date.now(),
    };
    onSaveScripts([blank, ...scripts]);
    setSelectedId(blank.id);
  };

  const fullSpeakableText = activeScript
    ? [
        activeScript.hooks[0] ? activeScript.hooks[0] : "",
        activeScript.body.replace(/\[[^\]]*\]/g, "").trim(),
        activeScript.cta,
      ]
        .filter(Boolean)
        .join("\n\n")
    : "";

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden">
      {/* Left: Generator Form + Saved Scripts List */}
      <aside className="w-full lg:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#262D3B] bg-[#0F1218] overflow-y-auto">
        <form onSubmit={handleGenerate} className="p-5 space-y-4 border-b border-[#262D3B]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[#F3F5F8]">AI Script Generator</h2>
            <button
              type="button"
              onClick={createBlankScript}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#94A0B4] hover:text-[#F3F5F8]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Blank</span>
            </button>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
              Video Topic or Idea
            </label>
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. How to edit Sinhala subtitles fast on your phone"
              className="w-full resize-none rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13.5px] text-[#F3F5F8] placeholder:text-[#667287] focus:border-[#F59E0B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Platform
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-2 text-[12.5px] text-[#F3F5F8]"
              >
                <option>Reels / TikTok</option>
                <option>YouTube Video</option>
                <option>YouTube Shorts</option>
                <option>Facebook Video</option>
                <option>Podcast Segment</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageMode)}
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-2 text-[12.5px] text-[#F3F5F8]"
              >
                <option value="singlish">Singlish (සිං + EN)</option>
                <option value="sinhala">Sinhala Unicode</option>
                <option value="english">English</option>
                <option value="romanized">Romanized</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-2 text-[12.5px] text-[#F3F5F8]"
              >
                <option>Energetic &amp; Friendly</option>
                <option>Calm &amp; Educational</option>
                <option>Storytelling</option>
                <option>Bold &amp; Persuasive</option>
                <option>Casual Humor</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Length (sec)
              </label>
              <input
                type="number"
                min={15}
                max={600}
                step={15}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value) || 60)}
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-2 text-[12.5px] font-mono tabular-nums text-[#F3F5F8]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
              Target Audience
            </label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[12.5px] text-[#F3F5F8]"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-[12px] text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={generating}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#F59E0B] px-4 py-2.5 text-[13.5px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] disabled:opacity-60 transition-colors"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Writing script...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>Generate Script</span>
              </>
            )}
          </button>
        </form>

        {/* Saved scripts list */}
        <div className="p-4">
          <p className="text-[12px] font-medium text-[#94A0B4] mb-2.5">
            Saved Scripts ({scripts.length})
          </p>
          {scripts.length === 0 ? (
            <p className="text-[12.5px] text-[#667287] py-4">
              Your generated and blank scripts will appear here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {scripts.map((s) => {
                const active = activeScript?.id === s.id;
                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                      active
                        ? "border-[#F59E0B]/70 bg-[#1A1F2A]"
                        : "border-[#262D3B] bg-[#12151C] hover:border-[#353E52]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#F3F5F8] truncate">{s.title}</p>
                      <p className="mt-0.5 text-[11.5px] text-[#667287] tabular-nums">
                        {s.platform} · {s.durationSec}s
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteScript(s.id);
                      }}
                      aria-label="Delete script"
                      className="rounded p-1 text-[#667287] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Right: Editable Script Studio */}
      <main className="flex-1 overflow-y-auto bg-[#0B0D11] p-6">
        {!activeScript ? (
          <div className="flex h-full items-center justify-center text-center">
            <div className="max-w-sm">
              <p className="text-[16px] font-semibold text-[#F3F5F8]">No script selected</p>
              <p className="mt-1.5 text-[13.5px] text-[#94A0B4]">
                Enter a topic on the left to generate a Sinhala, English, or Singlish script ready for recording.
              </p>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262D3B] pb-4">
              <input
                type="text"
                value={activeScript.title}
                onChange={(e) => updateActive({ title: e.target.value })}
                className="flex-1 min-w-[200px] bg-transparent font-[Plus_Jakarta_Sans] text-2xl font-bold text-[#F3F5F8] focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPrompterOpen(true);
                    setPrompterPlaying(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-[13px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] whitespace-nowrap shrink-0"
                >
                  <MonitorPlay className="h-4 w-4" />
                  <span>Open Teleprompter</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSendToVoiceover(fullSpeakableText, activeScript.title)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#353E52] bg-[#1A1F2A] px-3.5 py-2 text-[13px] font-medium text-[#F3F5F8] hover:bg-[#212736] whitespace-nowrap shrink-0"
                >
                  <Mic className="h-4 w-4 text-[#F59E0B]" />
                  <span>Send to Voiceover</span>
                </button>
              </div>
            </div>

            {activeScript.hooks.length > 0 && (
              <section className="space-y-2.5">
                <p className="text-[12.5px] font-semibold text-[#94A0B4]">
                  Scroll-Stopping Opening Hooks
                </p>
                <div className="divide-y divide-[#262D3B] rounded-lg border border-[#262D3B] bg-[#12151C]">
                  {activeScript.hooks.map((hook, idx) => (
                    <div key={idx} className="flex items-start justify-between gap-3 px-4 py-3">
                      <p className="text-[14px] text-[#F3F5F8] leading-relaxed">
                        <span className="font-mono text-[11.5px] text-[#F59E0B] mr-2.5">
                          0{idx + 1}.
                        </span>
                        {hook}
                      </p>
                      <button
                        type="button"
                        onClick={() => copyText(`hook-${idx}`, hook, "hook")}
                        className="shrink-0 rounded p-1.5 text-[#94A0B4] hover:text-[#F3F5F8] hover:bg-[#1A1F2A]"
                        aria-label="Copy hook"
                      >
                        {copiedKey === `hook-${idx}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[12.5px] font-semibold text-[#94A0B4]">
                  Script Body (Teleprompter Ready)
                </p>
                <button
                  type="button"
                  onClick={() => copyText("body", activeScript.body, "script body")}
                  className="inline-flex items-center gap-1.5 text-[12px] text-[#94A0B4] hover:text-[#F3F5F8]"
                >
                  {copiedKey === "body" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === "body" ? "Copied" : "Copy Script"}</span>
                </button>
              </div>
              <textarea
                rows={12}
                value={activeScript.body}
                onChange={(e) => updateActive({ body: e.target.value })}
                className="w-full rounded-xl border border-[#262D3B] bg-[#12151C] p-4 text-[15px] leading-[1.8] text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
              />
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="space-y-2">
                <p className="text-[12.5px] font-semibold text-[#94A0B4]">Closing Call-to-Action</p>
                <textarea
                  rows={3}
                  value={activeScript.cta}
                  onChange={(e) => updateActive({ cta: e.target.value })}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#12151C] p-3 text-[13.5px] text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
                />
              </section>
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[12.5px] font-semibold text-[#94A0B4]">Social Caption &amp; Hashtags</p>
                  <button
                    type="button"
                    onClick={() => copyText("social", activeScript.socialCaption, "social caption")}
                    className="text-[11.5px] text-[#F59E0B] hover:text-[#FBBF24]"
                  >
                    Copy
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={activeScript.socialCaption}
                  onChange={(e) => updateActive({ socialCaption: e.target.value })}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#12151C] p-3 text-[13.5px] text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
                />
              </section>
            </div>
          </div>
        )}
      </main>

      {/* FULL-SCREEN TELEPROMPTER OVERLAY */}
      {prompterOpen && activeScript && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#050608]">
          {cameraOn && (
            <video
              ref={webcamVideoRef}
              autoPlay
              muted
              playsInline
              className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-35 -scale-x-100"
            />
          )}

          {/* Top prompter controls */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#262D3B] bg-[#0B0D11]/90 px-5 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrompterPlaying((p) => !p)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#F59E0B] px-4 py-2 text-[13px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24]"
              >
                {prompterPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{prompterPlaying ? "Pause" : "Start Scroll"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0;
                  setPrompterPlaying(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-2 text-[12.5px] text-[#F3F5F8] hover:bg-[#1A1F2A]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={toggleCamera}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-2 text-[12.5px] text-[#F3F5F8] hover:bg-[#1A1F2A]"
              >
                {cameraOn ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                <span>{cameraOn ? "Hide Cam" : "Camera"}</span>
              </button>
              <button
                type="button"
                onClick={() => setPrompterMirror((m) => !m)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[12.5px] ${
                  prompterMirror
                    ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]"
                    : "border-[#262D3B] bg-[#12151C] text-[#F3F5F8]"
                }`}
              >
                <FlipHorizontal className="h-3.5 w-3.5" />
                <span>Mirror</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-[12px] text-[#94A0B4]">
              <label className="flex items-center gap-2">
                <span>Speed</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={prompterSpeed}
                  onChange={(e) => setPrompterSpeed(Number(e.target.value))}
                  className="w-24 accent-[#F59E0B]"
                />
                <span className="font-mono tabular-nums w-8 text-[#F3F5F8]">{prompterSpeed}</span>
              </label>
              <label className="flex items-center gap-2">
                <span>Size</span>
                <input
                  type="range"
                  min={24}
                  max={72}
                  value={prompterFontSize}
                  onChange={(e) => setPrompterFontSize(Number(e.target.value))}
                  className="w-24 accent-[#F59E0B]"
                />
                <span className="font-mono tabular-nums w-8 text-[#F3F5F8]">{prompterFontSize}</span>
              </label>
              <button
                type="button"
                onClick={closePrompter}
                aria-label="Close teleprompter"
                className="rounded-lg border border-[#262D3B] bg-[#12151C] p-2 text-[#F3F5F8] hover:bg-[#1A1F2A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Reading guide line */}
          <div className="pointer-events-none fixed left-0 right-0 top-[36%] z-10 border-t border-[#F59E0B]/40" />

          {/* Scrolling text */}
          <div
            ref={prompterScrollRef}
            className="relative z-0 flex-1 overflow-y-auto px-6 sm:px-16"
          >
            <div
              style={{
                fontSize: `${prompterFontSize}px`,
                transform: prompterMirror ? "scaleX(-1)" : undefined,
              }}
              className="mx-auto max-w-4xl py-[36vh] leading-[1.6] font-semibold text-[#F3F5F8] whitespace-pre-wrap"
            >
              {fullSpeakableText}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
