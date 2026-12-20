import { useEffect, useState } from "react";
import {
  Mic,
  Download,
  Trash2,
  Plus,
  Loader2,
  Subtitles,
  Users,
  User,
} from "lucide-react";
import { DialogueLine, VoiceoverItem } from "../types";
import { VOICE_PERSONAS } from "../data/presets";
import { deleteMediaBlob, getMediaBlob, putMediaBlob } from "../lib/storage";
import { downloadBlob, sanitizeFilename } from "../lib/subtitleUtils";
import { getMediaDuration } from "../lib/mediaEngine";

interface VoiceoverStudioProps {
  voiceovers: VoiceoverItem[];
  onSaveVoiceovers: (items: VoiceoverItem[]) => void;
  onCreateCaptionsFromVoiceover: (item: VoiceoverItem, blob: Blob) => void;
  incomingText?: string;
  incomingTitle?: string;
  onClearIncoming?: () => void;
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function VoiceoverStudio({
  voiceovers,
  onSaveVoiceovers,
  onCreateCaptionsFromVoiceover,
  incomingText,
  incomingTitle,
  onClearIncoming,
  notify,
}: VoiceoverStudioProps) {
  const [mode, setMode] = useState<"single" | "dual">("single");
  const [title, setTitle] = useState("New Voiceover");
  const [text, setText] = useState("");
  const [voice, setVoice] = useState("Kore");
  const [secondaryVoice, setSecondaryVoice] = useState("Puck");
  const [speakerA, setSpeakerA] = useState("Kasun");
  const [speakerB, setSpeakerB] = useState("Nethmi");
  const [stylePrompt, setStylePrompt] = useState("Warm, clear, engaging creator narration");
  const [dialogue, setDialogue] = useState<DialogueLine[]>([
    {
      id: "dl-1",
      speaker: "Kasun",
      text: "Welcome back! Today we are talking about editing short-form videos fast.",
      style: "Bright, friendly podcast host",
    },
    {
      id: "dl-2",
      speaker: "Nethmi",
      text: "Yes, and pairing clear voiceovers with karaoke captions makes a huge difference.",
      style: "Curious, articulate co-host",
    },
  ]);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (incomingText) {
      setMode("single");
      setText(incomingText);
      if (incomingTitle) setTitle(incomingTitle);
      onClearIncoming?.();
    }
  }, [incomingText, incomingTitle, onClearIncoming]);

  // Load audio playback URLs for saved voiceovers from IndexedDB
  useEffect(() => {
    let active = true;
    const created: string[] = [];

    Promise.all(
      voiceovers.map(async (item) => {
        if (audioUrls[item.audioBlobId]) return;
        const blob = await getMediaBlob(item.audioBlobId).catch(() => null);
        if (blob && active) {
          const url = URL.createObjectURL(blob);
          created.push(url);
          setAudioUrls((prev) => ({ ...prev, [item.audioBlobId]: url }));
        }
      })
    );

    return () => {
      active = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [voiceovers]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "single" && text.trim().length < 2) {
      setError("Please enter text for your voiceover.");
      return;
    }
    if (mode === "dual" && dialogue.filter((d) => d.text.trim()).length === 0) {
      setError("Add at least one line of dialogue.");
      return;
    }

    setGenerating(true);
    try {
      const payload =
        mode === "dual"
          ? {
              mode: "dual",
              voice,
              secondaryVoice,
              speakerA,
              speakerB,
              stylePrompt,
              dialogueLines: dialogue.map((d) => ({
                speaker: d.speaker === speakerB ? speakerB : speakerA,
                text: d.text,
                style: d.style || stylePrompt,
              })),
            }
          : {
              mode: "single",
              text: text.trim(),
              voice,
              stylePrompt,
            };

      const res = await fetch("/api/voiceover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Voiceover generation failed.");

      const mimeType = data.mimeType || "audio/wav";
      const blob = base64ToBlob(data.audioBase64, mimeType);
      const blobId = `vo-blob-${Date.now()}`;
      await putMediaBlob(blobId, blob);

      const url = URL.createObjectURL(blob);
      const durationSec = await getMediaDuration(url, "audio");
      setAudioUrls((prev) => ({ ...prev, [blobId]: url }));

      const newItem: VoiceoverItem = {
        id: `vo-${Date.now()}`,
        title: title.trim() || "Untitled Voiceover",
        mode,
        voice,
        secondaryVoice: mode === "dual" ? secondaryVoice : undefined,
        speakerA: mode === "dual" ? speakerA : undefined,
        speakerB: mode === "dual" ? speakerB : undefined,
        stylePrompt,
        scriptText:
          mode === "dual"
            ? dialogue.map((d) => `${d.speaker}: ${d.text}`).join("\n")
            : text.trim(),
        audioBlobId: blobId,
        mimeType,
        durationSec,
        createdAt: Date.now(),
      };

      onSaveVoiceovers([newItem, ...voiceovers]);
      notify("Studio WAV voiceover generated and saved locally.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate voiceover.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (item: VoiceoverItem) => {
    await deleteMediaBlob(item.audioBlobId).catch(() => undefined);
    onSaveVoiceovers(voiceovers.filter((v) => v.id !== item.id));
    notify("Voiceover deleted.", "info");
  };

  const handleDownload = async (item: VoiceoverItem) => {
    const blob = await getMediaBlob(item.audioBlobId);
    if (!blob) {
      notify("Audio file not found in local storage.", "error");
      return;
    }
    downloadBlob(blob, `${sanitizeFilename(item.title)}.wav`);
  };

  const handleSendToCaptions = async (item: VoiceoverItem) => {
    const blob = await getMediaBlob(item.audioBlobId);
    if (!blob) {
      notify("Audio file not found in local storage.", "error");
      return;
    }
    onCreateCaptionsFromVoiceover(item, blob);
  };

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden">
      {/* Left: Voiceover Builder */}
      <form
        onSubmit={handleGenerate}
        className="w-full lg:w-[440px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#262D3B] bg-[#0F1218] p-5 overflow-y-auto space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#F3F5F8]">AI Voiceover Studio</h2>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0B0D11] border border-[#262D3B]">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium ${
                mode === "single" ? "bg-[#1A1F2A] text-[#F3F5F8]" : "text-[#94A0B4]"
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>Single</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("dual")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium ${
                mode === "dual" ? "bg-[#1A1F2A] text-[#F3F5F8]" : "text-[#94A0B4]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Podcast Duo</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13.5px] text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
          />
        </div>

        {mode === "single" ? (
          <>
            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Voice Persona
              </label>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13px] text-[#F3F5F8]"
              >
                {VOICE_PERSONAS.map((vp) => (
                  <option key={vp.id} value={vp.id} className="bg-[#12151C]">
                    {vp.name} — {vp.description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Delivery Direction
              </label>
              <input
                type="text"
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                placeholder="e.g. Warm, confident documentary narrator"
                className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13px] text-[#F3F5F8]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                Voiceover Script
              </label>
              <textarea
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste your narration script here (Sinhala, English, or Singlish)..."
                className="w-full resize-none rounded-lg border border-[#262D3B] bg-[#0B0D11] p-3 text-[13.5px] leading-relaxed text-[#F3F5F8] placeholder:text-[#667287] focus:border-[#F59E0B] focus:outline-none"
              />
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={speakerA}
                  onChange={(e) => setSpeakerA(e.target.value)}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-1.5 text-[12.5px] text-[#F3F5F8]"
                  placeholder="Speaker 1"
                />
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-1.5 text-[12px] text-[#94A0B4]"
                >
                  {VOICE_PERSONAS.map((vp) => (
                    <option key={vp.id} value={vp.id}>{vp.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={speakerB}
                  onChange={(e) => setSpeakerB(e.target.value)}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-1.5 text-[12.5px] text-[#F3F5F8]"
                  placeholder="Speaker 2"
                />
                <select
                  value={secondaryVoice}
                  onChange={(e) => setSecondaryVoice(e.target.value)}
                  className="w-full rounded-lg border border-[#262D3B] bg-[#0B0D11] px-2.5 py-1.5 text-[12px] text-[#94A0B4]"
                >
                  {VOICE_PERSONAS.map((vp) => (
                    <option key={vp.id} value={vp.id}>{vp.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              {dialogue.map((line) => (
                <div key={line.id} className="rounded-lg border border-[#262D3B] bg-[#0B0D11] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={line.speaker}
                      onChange={(e) =>
                        setDialogue((prev) =>
                          prev.map((d) => (d.id === line.id ? { ...d, speaker: e.target.value } : d))
                        )
                      }
                      className="rounded bg-[#12151C] px-2 py-1 text-[11.5px] font-medium text-[#F59E0B]"
                    >
                      <option value={speakerA}>{speakerA}</option>
                      <option value={speakerB}>{speakerB}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setDialogue((prev) => prev.filter((d) => d.id !== line.id))}
                      className="text-[#667287] hover:text-rose-400 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={line.text}
                    onChange={(e) =>
                      setDialogue((prev) =>
                        prev.map((d) => (d.id === line.id ? { ...d, text: e.target.value } : d))
                      )
                    }
                    className="w-full resize-none bg-transparent text-[13px] text-[#F3F5F8] focus:outline-none"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setDialogue((prev) => [
                    ...prev,
                    {
                      id: `dl-${Date.now()}`,
                      speaker: prev.length % 2 === 0 ? speakerA : speakerB,
                      text: "",
                    },
                  ])
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#353E52] py-2 text-[12px] text-[#94A0B4] hover:text-[#F3F5F8]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Dialogue Line</span>
              </button>
            </div>
          </div>
        )}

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
              <span>Synthesizing audio...</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>Generate WAV Voiceover</span>
            </>
          )}
        </button>
      </form>

      {/* Right: Saved Voiceover Clips */}
      <main className="flex-1 overflow-y-auto bg-[#0B0D11] p-6">
        <div className="max-w-3xl mx-auto">
          <div className="mb-5 flex items-baseline justify-between border-b border-[#262D3B] pb-3">
            <h3 className="text-[18px] font-bold text-[#F3F5F8]">Generated Voiceovers</h3>
            <span className="text-[12.5px] font-mono tabular-nums text-[#667287]">
              {voiceovers.length} clips
            </span>
          </div>

          {voiceovers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#262D3B] bg-[#12151C] px-6 py-14 text-center">
              <Mic className="h-6 w-6 text-[#667287] mx-auto" />
              <p className="mt-3 text-[14.5px] font-semibold text-[#F3F5F8]">No voiceovers yet</p>
              <p className="mt-1 text-[13px] text-[#94A0B4]">
                Generate a single narrator clip or a dual-speaker podcast intro. Every clip exports as crisp 24kHz WAV and can be sent straight to Caption Studio.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {voiceovers.map((item) => {
                const url = audioUrls[item.audioBlobId];
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#262D3B] bg-[#12151C] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[15px] font-semibold text-[#F3F5F8]">{item.title}</p>
                        <p className="mt-0.5 text-[12px] text-[#94A0B4] tabular-nums">
                          {item.mode === "dual"
                            ? `${item.speakerA} (${item.voice}) & ${item.speakerB} (${item.secondaryVoice})`
                            : `Voice: ${item.voice}`}
                          {" · "}
                          {item.durationSec.toFixed(1)}s · WAV
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSendToCaptions(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#353E52] bg-[#1A1F2A] px-3 py-1.5 text-[12px] font-medium text-[#F3F5F8] hover:border-[#F59E0B]"
                        >
                          <Subtitles className="h-3.5 w-3.5 text-[#F59E0B]" />
                          <span>Create Captions</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(item)}
                          className="rounded-lg border border-[#262D3B] bg-[#1A1F2A] p-2 text-[#94A0B4] hover:text-[#F3F5F8]"
                          aria-label="Download WAV"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="rounded-lg border border-[#262D3B] bg-[#1A1F2A] p-2 text-[#667287] hover:text-rose-400"
                          aria-label="Delete voiceover"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {url && <audio controls src={url} className="w-full h-9" />}

                    <p className="text-[12.5px] text-[#94A0B4] line-clamp-2 whitespace-pre-wrap">
                      {item.scriptText}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
