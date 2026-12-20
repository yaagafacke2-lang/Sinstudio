import React, { useRef } from "react";
import {
  Music,
  Loader2,
  Trash2,
  Volume2,
  VolumeX,
  Shuffle,
} from "lucide-react";
import { MusicTrackSettings } from "../types";
import { formatClock } from "../lib/subtitleUtils";

interface MusicPanelProps {
  videoDuration: number;
  videoVolume: number;
  onChangeVideoVolume: (vol: number) => void;
  musicTrack?: MusicTrackSettings;
  isProcessing: boolean;
  onUploadMusicFile: (file: File) => void;
  onUpdateMusic: (patch: Partial<MusicTrackSettings>) => void;
  onRemixMusic: (opts: { mode?: "auto" | "loop" | "trim"; nextVariant?: boolean; autoRemix?: boolean }) => void;
  onRemoveMusic: () => void;
}

export function MusicPanel({
  videoDuration,
  videoVolume,
  onChangeVideoVolume,
  musicTrack,
  isProcessing,
  onUploadMusicFile,
  onUpdateMusic,
  onRemixMusic,
  onRemoveMusic,
}: MusicPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.mp4,.mov,.webm"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadMusicFile(f);
          e.target.value = "";
        }}
      />

      <button
        type="button"
        disabled={isProcessing}
        onClick={() => fileInputRef.current?.click()}
        className="w-full rounded-lg border border-dashed border-[#353E52] bg-[#12151C] px-3 py-4 text-center hover:border-[#F59E0B] hover:bg-[#F59E0B]/5 transition-colors disabled:opacity-50"
      >
        {isProcessing ? (
          <div className="flex flex-col items-center gap-1.5 text-[#F59E0B]">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-[12px] font-medium">Analyzing &amp; remixing track...</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <Music className="h-5 w-5 text-[#F59E0B]" />
            <span className="text-[12.5px] font-medium text-[#F3F5F8]">
              {musicTrack ? "Replace background music" : "Add background music"}
            </span>
            <span className="text-[11px] text-[#667287]">
              MP3, WAV, M4A, OGG, or video file
            </span>
          </div>
        )}
      </button>

      {/* Loaded music track controls */}
      {musicTrack && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#262D3B] bg-[#12151C] p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-[#F3F5F8] truncate">
                  {musicTrack.name}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#94A0B4]">
                  Src {formatClock(musicTrack.originalDuration)} → Track {formatClock(musicTrack.effectiveDuration)}
                </p>
              </div>
              <button
                type="button"
                onClick={onRemoveMusic}
                aria-label="Remove background music"
                className="rounded p-1 text-[#667287] hover:bg-[#0B0D11] hover:text-rose-400 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {musicTrack.remixSummary && (
              <p className="text-[11px] text-[#F59E0B]/90">{musicTrack.remixSummary}</p>
            )}

            {/* Auto-remix toggle */}
            <label className="flex items-center justify-between gap-2 pt-1 text-[12px] text-[#F3F5F8] cursor-pointer">
              <span>Auto-remix to fit video ({formatClock(videoDuration)})</span>
              <input
                type="checkbox"
                checked={musicTrack.autoRemix}
                disabled={isProcessing}
                onChange={(e) => onRemixMusic({ autoRemix: e.target.checked })}
                className="h-4 w-4 accent-[#F59E0B]"
              />
            </label>

            {musicTrack.autoRemix && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ["auto", "Smart Cut"],
                      ["loop", "Loop"],
                      ["trim", "Trim"],
                    ] as const
                  ).map(([mId, label]) => (
                    <button
                      key={mId}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => onRemixMusic({ mode: mId, autoRemix: true })}
                      className={`rounded border py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        musicTrack.remixMode === mId
                          ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F3F5F8]"
                          : "border-[#262D3B] bg-[#0B0D11] text-[#94A0B4] hover:text-[#F3F5F8]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onRemixMusic({ nextVariant: true, autoRemix: true })}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[#353E52] bg-[#1A1F2A] py-1.5 text-[11.5px] font-medium text-[#F3F5F8] hover:bg-[#212736] disabled:opacity-40"
                >
                  <Shuffle className="h-3.5 w-3.5 text-[#F59E0B]" />
                  <span>Try Another Remix Cut</span>
                </button>
              </div>
            )}
          </div>

          {/* Volume Mix */}
          <div className="space-y-3 rounded-lg border border-[#262D3B] bg-[#12151C] p-3">
            <div>
              <div className="flex items-center justify-between text-[12px] mb-1">
                <span className="inline-flex items-center gap-1.5 text-[#94A0B4]">
                  <button
                    type="button"
                    onClick={() => onUpdateMusic({ muted: !musicTrack.muted })}
                    aria-label={musicTrack.muted ? "Unmute music" : "Mute music"}
                    className="hover:text-[#F3F5F8]"
                  >
                    {musicTrack.muted ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-[#F59E0B]" />
                    )}
                  </button>
                  <span>Music Volume</span>
                </span>
                <span className="font-mono tabular-nums text-[#F3F5F8]">
                  {musicTrack.muted ? "Muted" : `${Math.round(musicTrack.volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={musicTrack.muted ? 0 : Math.round(musicTrack.volume * 100)}
                onChange={(e) =>
                  onUpdateMusic({
                    volume: Number(e.target.value) / 100,
                    muted: Number(e.target.value) === 0,
                  })
                }
                className="w-full accent-[#F59E0B]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[12px] mb-1">
                <span className="text-[#94A0B4]">Original Video Audio</span>
                <span className="font-mono tabular-nums text-[#F3F5F8]">
                  {Math.round(videoVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(videoVolume * 100)}
                onChange={(e) => onChangeVideoVolume(Number(e.target.value) / 100)}
                className="w-full accent-[#F59E0B]"
              />
            </div>
          </div>

          {/* Fade In / Fade Out */}
          <div className="space-y-3 rounded-lg border border-[#262D3B] bg-[#12151C] p-3">
            <span className="block text-[12px] font-medium text-[#F3F5F8]">Fade Effects</span>
            <div>
              <div className="flex justify-between text-[11.5px] mb-1">
                <span className="text-[#94A0B4]">Fade In</span>
                <span className="font-mono tabular-nums text-[#F3F5F8]">
                  {musicTrack.fadeIn.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.min(8, Math.max(2, Math.floor(videoDuration * 0.5)))}
                step={0.1}
                value={musicTrack.fadeIn}
                onChange={(e) => onUpdateMusic({ fadeIn: Number(e.target.value) })}
                className="w-full accent-[#F59E0B]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11.5px] mb-1">
                <span className="text-[#94A0B4]">Fade Out</span>
                <span className="font-mono tabular-nums text-[#F3F5F8]">
                  {musicTrack.fadeOut.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.min(8, Math.max(2, Math.floor(videoDuration * 0.5)))}
                step={0.1}
                value={musicTrack.fadeOut}
                onChange={(e) => onUpdateMusic({ fadeOut: Number(e.target.value) })}
                className="w-full accent-[#F59E0B]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
