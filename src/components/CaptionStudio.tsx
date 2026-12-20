import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Plus,
  Trash2,
  Undo2,
  Redo2,
  Wand2,
  Download,
  RefreshCw,
  X,
  Search,
  Copy,
  Check,
  Film,
  FileAudio,
  AlertCircle,
  Loader2,
  Languages,
  Move,
  RotateCcw,
  Music,
  Sparkles,
} from "lucide-react";
import {
  AspectRatio,
  CaptionAnimation,
  CaptionCue,
  CaptionCueStyleOverride,
  CaptionEffect,
  CaptionProject,
  CaptionStyle,
  KaraokeMode,
  LanguageMode,
  MusicTrackSettings,
} from "../types";
import { STUDIO_FONTS, STYLE_PRESETS } from "../data/presets";
import {
  buildAss,
  buildPlainTranscript,
  buildSrt,
  buildVtt,
  createSampleSinglishProject,
  distributeWords,
  downloadBlob,
  downloadTextFile,
  formatClock,
  sanitizeFilename,
} from "../lib/subtitleUtils";
import { unicodeToFM } from "../lib/sinhalaConverter";
import {
  captureCueFramesForAI,
  drawCaptionOverlay,
  drawSampleBackdrop,
  exportBurnedInVideo,
  extractAudioForTranscription,
  getCanvasDimensions,
  getMediaDuration,
} from "../lib/mediaEngine";
import { deleteMediaBlob, getMediaBlob, putMediaBlob } from "../lib/storage";
import {
  computeMusicGain,
  decodeAudioBlob,
  extractWaveformPeaks,
  remixAudioToDuration,
} from "../lib/audioRemix";
import { MusicPanel } from "./MusicPanel";
import { PresetGallery } from "./PresetGallery";
import { FontPicker, loadAndRegisterCustomFonts } from "./FontPicker";
import { getEffectiveHeroIndices } from "../lib/emphasisHelper";

interface CaptionStudioProps {
  project: CaptionProject | null;
  onUpdateProject: (updated: CaptionProject) => void;
  onCreateProject: (created: CaptionProject) => void;
  exportModalOpen: boolean;
  onCloseExportModal: () => void;
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

const LANGUAGE_LABELS: Record<LanguageMode, string> = {
  singlish: "Singlish (සිං + EN)",
  sinhala: "Sinhala Unicode",
  english: "English",
  romanized: "Romanized Singlish",
};

const KARAOKE_MODES: Array<{ id: KaraokeMode; label: string }> = [
  { id: "word-pop", label: "Word Pop" },
  { id: "sweep-fill", label: "Sweep Fill" },
  { id: "word-highlight", label: "Highlight" },
  { id: "box", label: "Word Box" },
  { id: "underline", label: "Underline" },
  { id: "dim-inactive", label: "Focus Dim" },
  { id: "classic", label: "Classic" },
];

const TEXT_EFFECTS: Array<{ id: CaptionEffect; label: string }> = [
  { id: "none", label: "Solid" },
  { id: "metallic-gold", label: "Metallic Gold" },
  { id: "neon-glow", label: "Neon Glow" },
  { id: "chrome", label: "Liquid Chrome" },
  { id: "light-sweep", label: "Light Sweep" },
  { id: "glitch", label: "Digital Glitch" },
  { id: "gradient-sunset", label: "Sunset" },
  { id: "hard-shadow", label: "3D Shadow" },
];

const ANIMATION_MODES: Array<{ id: CaptionAnimation; label: string }> = [
  { id: "none", label: "None" },
  { id: "pop", label: "Spring Pop" },
  { id: "bounce", label: "Bounce" },
  { id: "slide-up", label: "Slide Up" },
  { id: "fade", label: "Fade" },
  { id: "typewriter", label: "Typewriter" },
  { id: "zoom", label: "Zoom In" },
  { id: "wave", label: "Wave" },
];

const COLOR_SWATCHES = ["#F59E0B", "#FFFFFF", "#10B981", "#38BDF8", "#F43F5E", "#FDE047"];

export function CaptionStudio({
  project,
  onUpdateProject,
  onCreateProject,
  exportModalOpen,
  onCloseExportModal,
  notify,
}: CaptionStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const didInitSeekRef = useRef(false);
  const codecCheckTimerRef = useRef<number | null>(null);

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaLoadState, setMediaLoadState] = useState<"idle" | "loading" | "ready" | "missing" | "error">("idle");
  const [videoErrorMsg, setVideoErrorMsg] = useState<string | null>(null);
  const [convertingVideo, setConvertingVideo] = useState(false);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({ width: 320, height: 568 });
  const [isDragging, setIsDragging] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadLang, setUploadLang] = useState<LanguageMode>("singlish");

  const [transcribing, setTranscribing] = useState(false);
  const [transcribeStage, setTranscribeStage] = useState("");
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [polishingCueId, setPolishingCueId] = useState<string | null>(null);
  const [autoStyling, setAutoStyling] = useState(false);

  const [history, setHistory] = useState<CaptionCue[][]>([]);
  const [future, setFuture] = useState<CaptionCue[][]>([]);

  const [inspectorTab, setInspectorTab] = useState<"presets" | "effects" | "style" | "music" | "script">("presets");
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [processingMusic, setProcessingMusic] = useState(false);
  const [positionScope, setPositionScope] = useState<"all" | "selected">("all");
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);
  const [isScrubbingTimeline, setIsScrubbingTimeline] = useState(false);
  const scrubbingPointerIdRef = useRef<number | null>(null);
  const dragCaptionRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    moved: boolean;
    startX: number;
    startY: number;
    rectW: number;
    rectH: number;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [exportRes, setExportRes] = useState<"1080p" | "720p">("1080p");
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [copiedFm, setCopiedFm] = useState(false);

  // Register any user-uploaded custom fonts stored locally
  useEffect(() => {
    loadAndRegisterCustomFonts().catch(() => {});
  }, []);

  // Load media blob from IndexedDB whenever active project changes
  useEffect(() => {
    let activeUrl: string | null = null;
    let cancelled = false;

    setIsPlaying(false);
    setCurrentTime(0);
    setHistory([]);
    setFuture([]);
    setTranscribeError(null);
    setVideoErrorMsg(null);
    didInitSeekRef.current = false;
    if (codecCheckTimerRef.current !== null) {
      window.clearTimeout(codecCheckTimerRef.current);
      codecCheckTimerRef.current = null;
    }

    if (!project || !project.mediaId || project.mediaType === "sample") {
      setMediaUrl(null);
      setMediaLoadState("idle");
      return;
    }

    setMediaLoadState("loading");
    getMediaBlob(project.mediaId)
      .then((blob) => {
        if (cancelled) return;
        if (blob) {
          const fallbackMime =
            project.mediaMime || (project.mediaType === "video" ? "video/mp4" : "audio/mpeg");
          const typedBlob = blob.type ? blob : new Blob([blob], { type: fallbackMime });
          activeUrl = URL.createObjectURL(typedBlob);
          setMediaUrl(activeUrl);
          setMediaLoadState("ready");
        } else {
          setMediaUrl(null);
          setMediaLoadState("missing");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMediaUrl(null);
          setMediaLoadState("error");
        }
      });

    return () => {
      cancelled = true;
      if (codecCheckTimerRef.current !== null) {
        window.clearTimeout(codecCheckTimerRef.current);
        codecCheckTimerRef.current = null;
      }
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [project?.id, project?.mediaId, project?.mediaType, project?.mediaMime]);

  // Load background music blob (remixed if enabled, otherwise original)
  const activeMusicBlobId =
    project?.musicTrack?.autoRemix && project.musicTrack.remixedBlobId
      ? project.musicTrack.remixedBlobId
      : project?.musicTrack?.originalBlobId ?? null;

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    if (!activeMusicBlobId) {
      setMusicUrl(null);
      return;
    }
    getMediaBlob(activeMusicBlobId)
      .then((blob) => {
        if (cancelled || !blob) return;
        const typed = blob.type
          ? blob
          : new Blob([blob], { type: project?.musicTrack?.mimeType || "audio/wav" });
        url = URL.createObjectURL(typed);
        setMusicUrl(url);
      })
      .catch(() => {
        if (!cancelled) setMusicUrl(null);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [project?.id, activeMusicBlobId, project?.musicTrack?.mimeType]);

  // Apply real-time video volume to <video> / <audio> element
  useEffect(() => {
    const vol = Math.max(0, Math.min(1, project?.videoVolume ?? 1));
    if (videoRef.current) videoRef.current.volume = vol;
    if (audioRef.current) audioRef.current.volume = vol;
  }, [project?.videoVolume, mediaUrl]);

  // Apply live music volume & fade envelope whenever playhead/settings change
  useEffect(() => {
    const mEl = musicAudioRef.current;
    const mt = project?.musicTrack;
    if (!mEl || !mt || !project) return;
    const effectiveDur = Math.max(0.5, project.duration);
    const gain = computeMusicGain(
      currentTime,
      effectiveDur,
      Math.min(1, mt.volume),
      mt.muted || isMuted,
      mt.fadeIn,
      mt.fadeOut
    );
    mEl.volume = Math.max(0, Math.min(1, gain));
  }, [currentTime, isMuted, project?.duration, project?.musicTrack, musicUrl]);

  // Compute exact pixel-fitted preview frame inside center stage
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el || !project) return;

    const targetRatio =
      project.aspectRatio === "9:16" ? 9 / 16 : project.aspectRatio === "1:1" ? 1 : 16 / 9;

    const updateSize = () => {
      const pad = 32;
      const availW = Math.max(120, el.clientWidth - pad);
      const availH = Math.max(120, el.clientHeight - pad);
      let width = availW;
      let height = width / targetRatio;
      if (height > availH) {
        height = availH;
        width = height * targetRatio;
      }
      setStageSize({ width: Math.round(width), height: Math.round(height) });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [project?.id, project?.aspectRatio]);

  // Keep selected cue synced to active playhead
  const activeCue = useMemo(() => {
    if (!project) return null;
    return project.captions.find((c) => currentTime >= c.start && currentTime <= c.end) ?? null;
  }, [project, currentTime]);

  const targetCue = useMemo(() => {
    if (!project) return null;
    if (selectedCueId) {
      return project.captions.find((c) => c.id === selectedCueId) ?? activeCue;
    }
    return activeCue;
  }, [project, selectedCueId, activeCue]);

  const customPositionedCount = useMemo(() => {
    if (!project) return 0;
    return project.captions.filter((c) => c.positionX !== undefined || c.positionY !== undefined).length;
  }, [project]);

  const customStyledCount = useMemo(() => {
    if (!project) return 0;
    return project.captions.filter(
      (c) => c.positionX !== undefined || c.positionY !== undefined || Boolean(c.styleOverride)
    ).length;
  }, [project]);

  const effectiveStyle = useMemo<CaptionStyle | null>(() => {
    if (!project) return null;
    if (positionScope === "selected" && targetCue?.styleOverride) {
      return { ...project.style, ...targetCue.styleOverride };
    }
    return project.style;
  }, [project, positionScope, targetCue]);

  const filteredCues = useMemo(() => {
    if (!project) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return project.captions;
    return project.captions.filter((c) => c.text.toLowerCase().includes(q));
  }, [project, searchQuery]);

  // Synchronized preview playback & caption overlay canvas render loop
  useEffect(() => {
    if (!project) return;
    let rafId = 0;
    let lastPerf = performance.now();
    let localTime = currentTime;

    const draw = (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const { w, h } = getCanvasDimensions(project.aspectRatio, "720p");
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);

      // Draw studio waveform backdrop ONLY for audio/sample projects (video renders natively below)
      if (project.mediaType !== "video") {
        drawSampleBackdrop(ctx, w, h, t);
      }

      const cue = project.captions.find((c) => t >= c.start && t <= c.end) ?? null;
      drawCaptionOverlay(ctx, w, h, cue, t, project.style);
    };

    const tick = (now: number) => {
      const dt = (now - lastPerf) / 1000;
      lastPerf = now;

      const mediaEl =
        project.mediaType === "video"
          ? videoRef.current
          : project.mediaType === "audio"
            ? audioRef.current
            : null;

      if (mediaEl && isPlaying) {
        localTime = mediaEl.currentTime;
        setCurrentTime(localTime);
        if (mediaEl.ended) {
          musicAudioRef.current?.pause();
          setIsPlaying(false);
        }
      } else if (!mediaEl && isPlaying) {
        localTime += dt;
        if (localTime >= project.duration) {
          localTime = 0;
          musicAudioRef.current?.pause();
          setCurrentTime(0);
          setIsPlaying(false);
        } else {
          setCurrentTime(localTime);
        }
      }

      draw(localTime);

      // Sync background music element volume envelope and keep drift tight
      const mEl = musicAudioRef.current;
      const mt = project.musicTrack;
      if (mEl && mt && isPlaying) {
        if (Math.abs(mEl.currentTime - localTime) > 0.35 && localTime < (mEl.duration || project.duration) - 0.1) {
          mEl.currentTime = Math.max(0, localTime);
        }
        mEl.volume = Math.max(
          0,
          Math.min(
            1,
            computeMusicGain(localTime, project.duration, Math.min(1, mt.volume), mt.muted || isMuted, mt.fadeIn, mt.fadeOut)
          )
        );
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(tick);
      }
    };

    draw(currentTime);
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }

    return () => cancelAnimationFrame(rafId);
  }, [project, currentTime, isPlaying, mediaUrl, isMuted]);

  // Spacebar play/pause shortcut when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !project ||
        exportModalOpen ||
        (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT"))
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const getActiveMediaEl = (): HTMLMediaElement | null => {
    if (!project) return null;
    if (project.mediaType === "video") return videoRef.current;
    if (project.mediaType === "audio") return audioRef.current;
    return null;
  };

  const togglePlay = () => {
    if (!project) return;
    const el = getActiveMediaEl();
    const mEl = musicAudioRef.current;
    if (isPlaying) {
      el?.pause();
      mEl?.pause();
      setIsPlaying(false);
    } else {
      const startAt = currentTime >= project.duration - 0.1 ? 0 : currentTime;
      if (startAt === 0) {
        seekTo(0);
      }
      if (el) {
        el.play().catch(() => {
          notify("Could not play media. Click the preview to try again.", "error");
        });
      }
      if (mEl && musicUrl) {
        mEl.currentTime = Math.max(0, Math.min(mEl.duration || project.duration, startAt));
        mEl.play().catch(() => undefined);
      }
      setIsPlaying(true);
    }
  };

  const seekTo = (t: number) => {
    if (!project) return;
    const clamped = Math.max(0, Math.min(project.duration, t));
    setCurrentTime(clamped);
    const el = getActiveMediaEl();
    if (el) el.currentTime = clamped;
    const mEl = musicAudioRef.current;
    if (mEl) {
      mEl.currentTime = Math.max(0, Math.min(mEl.duration || clamped, clamped));
    }
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
    if (audioRef.current) audioRef.current.muted = next;
    if (musicAudioRef.current) musicAudioRef.current.muted = next;
  };

  const pushCaptionChange = useCallback(
    (nextCues: CaptionCue[]) => {
      if (!project) return;
      setHistory((h) => [...h.slice(-24), project.captions]);
      setFuture([]);
      onUpdateProject({ ...project, captions: nextCues, updatedAt: Date.now() });
    },
    [project, onUpdateProject]
  );

  const handleUndo = () => {
    if (!project || history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [project.captions, ...f.slice(0, 24)]);
    setHistory((h) => h.slice(0, -1));
    onUpdateProject({ ...project, captions: prev, updatedAt: Date.now() });
  };

  const handleRedo = () => {
    if (!project || future.length === 0) return;
    const next = future[0];
    setHistory((h) => [...h.slice(-24), project.captions]);
    setFuture((f) => f.slice(1));
    onUpdateProject({ ...project, captions: next, updatedAt: Date.now() });
  };

  const runTranscription = async (
    targetProject: CaptionProject,
    blob: Blob,
    lang: LanguageMode
  ) => {
    setTranscribing(true);
    setTranscribeError(null);
    setTranscribeStage("Extracting audio locally in your browser...");

    try {
      const { audioBase64, mimeType, durationSec } = await extractAudioForTranscription(blob);
      setTranscribeStage("Transcribing Sinhala + English speech...");

      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          languageMode: lang,
          durationSec,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Transcription failed.");
      }

      const rawCues: Array<{ start: number; end: number; text: string; words?: Array<{ word: string; start: number; end: number }> }> =
        Array.isArray(data.cues) ? data.cues : [];

      const cues: CaptionCue[] = rawCues.map((c, idx) => ({
        id: `cue-${Date.now()}-${idx}`,
        start: Number(c.start.toFixed(3)),
        end: Number(c.end.toFixed(3)),
        text: c.text,
        words:
          c.words && c.words.length > 0
            ? c.words
            : distributeWords(c.text, c.start, c.end),
      }));

      onUpdateProject({
        ...targetProject,
        duration: Math.max(targetProject.duration, durationSec),
        languageMode: lang,
        captions: cues,
        updatedAt: Date.now(),
      });

      if (cues.length === 0) {
        notify("No spoken words detected. Try adding captions manually or choosing a clearer clip.", "info");
      } else {
        notify(`Generated ${cues.length} word-synced captions.`, "success");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not transcribe audio.";
      setTranscribeError(message);
      notify(message, "error");
    } finally {
      setTranscribing(false);
      setTranscribeStage("");
    }
  };

  const ratioToAspect = (width: number, height: number): AspectRatio => {
    if (!width || !height) return "9:16";
    const ratio = width / height;
    if (ratio > 1.25) return "16:9";
    if (ratio > 0.8) return "1:1";
    return "9:16";
  };

  const probeVideoCompatibility = (
    url: string
  ): Promise<{ playable: boolean; width: number; height: number; duration: number; aspectRatio: AspectRatio }> =>
    new Promise((resolve) => {
      const probe = document.createElement("video");
      probe.preload = "metadata";
      probe.muted = true;
      probe.playsInline = true;
      let done = false;
      let lateTimer: number | null = null;

      const finish = (playable: boolean) => {
        if (done) return;
        done = true;
        if (lateTimer !== null) window.clearTimeout(lateTimer);
        window.clearTimeout(hardTimer);
        const w = probe.videoWidth || 0;
        const h = probe.videoHeight || 0;
        const dur = Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 10;
        probe.src = "";
        probe.load();
        resolve({ playable: playable && w > 0 && h > 0, width: w, height: h, duration: dur, aspectRatio: ratioToAspect(w, h) });
      };

      const hardTimer = window.setTimeout(() => finish(false), 3500);

      probe.onloadeddata = () => finish(probe.videoWidth > 0 && probe.videoHeight > 0);
      probe.onloadedmetadata = () => {
        if (probe.videoWidth > 0 && probe.videoHeight > 0) {
          finish(true);
        } else {
          // HEVC/H.265 clips often report metadata/duration with videoWidth === 0 and never fire onerror
          lateTimer = window.setTimeout(() => finish(false), 900);
        }
      };
      probe.onerror = () => finish(false);
      probe.src = url;
    });

  const convertBlobForBrowser = async (blob: Blob, filename?: string): Promise<Blob> => {
    const extMatch = (filename || "").match(/(\.[a-z0-9]{2,5})$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : ".mp4";
    const resp = await fetch("/api/convert-video", {
      method: "POST",
      headers: {
        "Content-Type": blob.type || "video/mp4",
        "X-File-Ext": ext,
      },
      body: blob,
    });
    if (!resp.ok) {
      let errMsg = "Could not convert video for browser playback.";
      try {
        const json = await resp.json();
        if (json?.error) errMsg = String(json.error);
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(errMsg);
    }
    const converted = await resp.blob();
    return converted.type ? converted : new Blob([converted], { type: "video/mp4" });
  };

  const handleFixCurrentVideo = async () => {
    if (!project || !project.mediaId || project.mediaType !== "video" || convertingVideo) return;
    setConvertingVideo(true);
    setVideoErrorMsg(null);
    try {
      const existing = await getMediaBlob(project.mediaId);
      if (!existing) {
        notify("Stored video file was not found. Please use Replace Media.", "error");
        return;
      }
      const converted = await convertBlobForBrowser(existing, project.mediaName);
      const probeUrl = URL.createObjectURL(converted);
      const info = await probeVideoCompatibility(probeUrl);
      URL.revokeObjectURL(probeUrl);

      if (!info.playable) {
        throw new Error("Converted video still could not be decoded in this browser.");
      }

      const newMediaId = `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await putMediaBlob(newMediaId, converted);

      const safeTitle = (project.mediaName || "video").replace(/\.[^.]+$/, "");
      onUpdateProject({
        ...project,
        mediaId: newMediaId,
        mediaName: `${safeTitle}.mp4`,
        mediaMime: "video/mp4",
        aspectRatio: info.aspectRatio,
        duration: info.duration > 0 ? info.duration : project.duration,
        updatedAt: Date.now(),
      });
      notify("Video converted to browser-compatible H.264 MP4.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not convert video.";
      setVideoErrorMsg(msg);
      notify(msg, "error");
    } finally {
      setConvertingVideo(false);
    }
  };

  const handleMediaFile = async (file: File) => {
    const extLower = (file.name.match(/\.[^.]+$/)?.[0] || "").toLowerCase();
    const isVideo =
      file.type.startsWith("video/") || [".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".3gp"].includes(extLower);
    const isAudio =
      file.type.startsWith("audio/") || [".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac"].includes(extLower);
    if (!isVideo && !isAudio) {
      notify("Please select a video (.mp4, .mov, .webm, .mkv) or audio (.mp3, .wav, .m4a) file.", "error");
      return;
    }

    let finalBlob: Blob = file;
    let finalMime = file.type || (isVideo ? "video/mp4" : "audio/mpeg");
    let finalName = file.name;
    let mediaType: "video" | "audio" = isVideo ? "video" : "audio";
    let duration = 10;
    let detectedAspect: AspectRatio = isVideo ? "9:16" : "16:9";

    const tempUrl = URL.createObjectURL(file);
    if (isVideo) {
      const probe = await probeVideoCompatibility(tempUrl);
      duration = probe.duration;
      detectedAspect = probe.aspectRatio;
      URL.revokeObjectURL(tempUrl);

      if (!probe.playable) {
        setConvertingVideo(true);
        notify("Converting video to browser-compatible H.264 MP4...", "info");
        try {
          const converted = await convertBlobForBrowser(file, file.name);
          const convUrl = URL.createObjectURL(converted);
          const convProbe = await probeVideoCompatibility(convUrl);
          URL.revokeObjectURL(convUrl);
          if (convProbe.playable) {
            finalBlob = converted;
            finalMime = "video/mp4";
            finalName = `${file.name.replace(/\.[^.]+$/, "")}.mp4`;
            duration = convProbe.duration;
            detectedAspect = convProbe.aspectRatio;
            notify("Video converted for smooth browser playback.", "success");
          } else {
            notify("Could not verify video frames after conversion. Saving original file.", "info");
          }
        } catch (err) {
          notify(
            err instanceof Error ? err.message : "Could not auto-convert video codec. Saving original file.",
            "error"
          );
        } finally {
          setConvertingVideo(false);
        }
      }
    } else {
      duration = await getMediaDuration(tempUrl, mediaType);
      URL.revokeObjectURL(tempUrl);
    }

    const mediaId = `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      await putMediaBlob(mediaId, finalBlob);
    } catch {
      notify("Could not store media locally in IndexedDB.", "error");
      return;
    }

    const baseTitle = file.name.replace(/\.[^.]+$/, "");
    const newProject: CaptionProject = {
      id: `proj-${Date.now()}`,
      title: baseTitle || "Untitled Caption Project",
      updatedAt: Date.now(),
      aspectRatio: detectedAspect,
      duration,
      mediaId,
      mediaName: finalName,
      mediaType,
      mediaMime: finalMime,
      languageMode: uploadLang,
      captions: [],
      style: { ...STYLE_PRESETS[0].style },
    };

    onCreateProject(newProject);
    await runTranscription(newProject, finalBlob, uploadLang);
  };

  const handleRetranscribe = async () => {
    if (!project || !project.mediaId || project.mediaType === "sample") {
      notify("Upload a video or audio clip first to run AI transcription.", "info");
      return;
    }
    const blob = await getMediaBlob(project.mediaId);
    if (!blob) {
      notify("Stored media file was not found in this browser.", "error");
      return;
    }
    await runTranscription(project, blob, project.languageMode);
  };

  const handlePolishCue = async (cue: CaptionCue, action: string) => {
    if (!project) return;
    setPolishingCueId(cue.id);
    try {
      const response = await fetch("/api/polish-caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cue.text, action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not rewrite caption.");
      const newText = String(data.text || cue.text).trim();
      const updated = project.captions.map((c) =>
        c.id === cue.id
          ? { ...c, text: newText, words: distributeWords(newText, c.start, c.end) }
          : c
      );
      pushCaptionChange(updated);
      notify("Caption updated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to polish caption.", "error");
    } finally {
      setPolishingCueId(null);
    }
  };

  const updateCueText = (id: string, text: string) => {
    if (!project) return;
    const next = project.captions.map((c) =>
      c.id === id ? { ...c, text, words: distributeWords(text, c.start, c.end) } : c
    );
    onUpdateProject({ ...project, captions: next, updatedAt: Date.now() });
  };

  const updateCueTiming = (id: string, field: "start" | "end", raw: string) => {
    if (!project) return;
    const value = Math.max(0, Number(raw) || 0);
    const next = project.captions.map((c) => {
      if (c.id !== id) return c;
      const start = field === "start" ? Math.min(value, c.end - 0.2) : c.start;
      const end = field === "end" ? Math.max(value, c.start + 0.2) : c.end;
      return {
        ...c,
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        words: distributeWords(c.text, start, end),
      };
    });
    onUpdateProject({ ...project, captions: next, updatedAt: Date.now() });
  };

  const addCue = () => {
    if (!project) return;
    const start = Number(currentTime.toFixed(2));
    const end = Number(Math.min(project.duration, start + 2.5).toFixed(2));
    const text = "අලුත් caption line එකක්";
    const newCue: CaptionCue = {
      id: `cue-${Date.now()}`,
      start,
      end: Math.max(start + 0.5, end),
      text,
      words: distributeWords(text, start, Math.max(start + 0.5, end)),
    };
    const next = [...project.captions, newCue].sort((a, b) => a.start - b.start);
    pushCaptionChange(next);
    setSelectedCueId(newCue.id);
  };

  const deleteCue = (id: string) => {
    if (!project) return;
    pushCaptionChange(project.captions.filter((c) => c.id !== id));
    if (selectedCueId === id) setSelectedCueId(null);
  };

  const updateStyle = (patch: Partial<CaptionStyle>) => {
    if (!project) return;
    onUpdateProject({
      ...project,
      style: { ...project.style, ...patch },
      updatedAt: Date.now(),
    });
  };

  const applyScopedStyle = (patch: Partial<CaptionCueStyleOverride>, markCustomPreset = false) => {
    if (!project) return;
    if (positionScope === "selected" && targetCue) {
      const nextCues = project.captions.map((c) =>
        c.id === targetCue.id
          ? {
              ...c,
              styleOverride: {
                ...(c.styleOverride ?? {}),
                ...patch,
              },
            }
          : c
      );
      onUpdateProject({ ...project, captions: nextCues, updatedAt: Date.now() });
      return;
    }

    updateStyle({
      ...patch,
      ...(markCustomPreset ? { presetId: "custom" } : {}),
    });
  };

  const resetSelectedCueAll = () => {
    if (!project || !targetCue) return;
    const nextCues = project.captions.map((c) => {
      if (c.id !== targetCue.id) return c;
      const { positionX: _px, positionY: _py, styleOverride: _so, aiReason: _ar, ...rest } = c;
      return rest;
    });
    pushCaptionChange(nextCues);
    notify("Selected caption reset to global style & position.", "info");
  };

  const resetAllCustomAll = () => {
    if (!project) return;
    const nextCues = project.captions.map((c) => {
      const { positionX: _px, positionY: _py, styleOverride: _so, aiReason: _ar, ...rest } = c;
      return rest;
    });
    pushCaptionChange(nextCues);
    notify("All custom per-caption styles and positions cleared.", "info");
  };

  const handleAutoStyleCaptions = async () => {
    if (!project || project.captions.length === 0 || autoStyling) return;
    setAutoStyling(true);
    try {
      let frames: Array<{ cueId: string; timestamp: number; jpegBase64: string }> = [];
      if (project.mediaType === "video" && mediaUrl && !videoErrorMsg) {
        try {
          frames = await captureCueFramesForAI(mediaUrl, project.captions, 8);
        } catch {
          frames = [];
        }
      }

      const res = await fetch("/api/auto-style-captions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aspectRatio: project.aspectRatio,
          cues: project.captions.map((c) => ({
            id: c.id,
            start: c.start,
            end: c.end,
            text: c.text,
          })),
          frames,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "AI Auto-Style failed. Please try again.");
      }

      const resolveFontFamily = (fontId: string | undefined) =>
        STUDIO_FONTS.find((f) => f.id === fontId)?.family ?? STUDIO_FONTS[0].family;

      const g = data.globalStyle ?? {};
      const nextGlobalStyle: CaptionStyle = {
        ...project.style,
        presetId: "ai-auto",
        fontFamily: resolveFontFamily(g.fontId),
        textEffect: g.textEffect ?? project.style.textEffect ?? "none",
        animation: g.animation ?? project.style.animation ?? "pop",
        karaokeMode: g.karaokeMode ?? project.style.karaokeMode,
        highlightColor: g.highlightColor ?? project.style.highlightColor,
        glowColor: g.highlightColor ?? project.style.glowColor,
        positionX: typeof g.positionX === "number" ? g.positionX : project.style.positionX ?? 50,
        positionY: typeof g.positionY === "number" ? g.positionY : project.style.positionY ?? 76,
      };

      const styleById = new Map<
        string,
        {
          fontId?: string;
          textEffect?: CaptionEffect;
          animation?: CaptionAnimation;
          karaokeMode?: KaraokeMode;
          highlightColor?: string;
          positionX?: number;
          positionY?: number;
          emphasisWordIndex?: number;
          reason?: string;
        }
      >();
      if (Array.isArray(data.cueStyles)) {
        for (const item of data.cueStyles) {
          if (item && typeof item.id === "string") {
            styleById.set(item.id, item);
          }
        }
      }

      const nextCues = project.captions.map((cue) => {
        const aiCue = styleById.get(cue.id);
        if (!aiCue) return cue;
        const override: CaptionCueStyleOverride = {
          fontFamily: resolveFontFamily(aiCue.fontId),
          textEffect: aiCue.textEffect ?? nextGlobalStyle.textEffect,
          animation: aiCue.animation ?? nextGlobalStyle.animation,
          karaokeMode: aiCue.karaokeMode ?? nextGlobalStyle.karaokeMode,
          highlightColor: aiCue.highlightColor ?? nextGlobalStyle.highlightColor,
          glowColor: aiCue.highlightColor ?? nextGlobalStyle.glowColor,
        };
        const wc = Math.max(1, cue.text.trim().split(/\s+/).filter(Boolean).length);
        const aiHeroIdx =
          typeof aiCue.emphasisWordIndex === "number" && Number.isFinite(aiCue.emphasisWordIndex)
            ? [Math.max(0, Math.min(wc - 1, Math.floor(aiCue.emphasisWordIndex)))]
            : cue.emphasisWordIndices;
        return {
          ...cue,
          positionX: typeof aiCue.positionX === "number" ? aiCue.positionX : nextGlobalStyle.positionX,
          positionY: typeof aiCue.positionY === "number" ? aiCue.positionY : nextGlobalStyle.positionY,
          emphasisWordIndices: aiHeroIdx,
          styleOverride: override,
          aiReason: typeof aiCue.reason === "string" ? aiCue.reason : undefined,
        };
      });

      setHistory((h) => [...h.slice(-24), project.captions]);
      setFuture([]);
      onUpdateProject({
        ...project,
        style: nextGlobalStyle,
        captions: nextCues,
        updatedAt: Date.now(),
      });

      const frameNote = data.framesAnalyzed > 0 ? ` (analyzed ${data.framesAnalyzed} frames)` : "";
      notify(`${data.summary || "Captions auto-styled by AI."}${frameNote}`, "success");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not run AI Auto-Style.";
      notify(message, "error");
    } finally {
      setAutoStyling(false);
    }
  };

  const effectivePosX =
    positionScope === "selected" && targetCue
      ? targetCue.positionX ?? project?.style.positionX ?? 50
      : project?.style.positionX ?? 50;

  const effectivePosY =
    positionScope === "selected" && targetCue
      ? targetCue.positionY ?? project?.style.positionY ?? 74
      : project?.style.positionY ?? 74;

  const updateCaptionPosition = (patch: { positionX?: number; positionY?: number }) => {
    if (!project) return;
    const clampedX =
      patch.positionX !== undefined ? Math.max(15, Math.min(85, Math.round(patch.positionX))) : undefined;
    const clampedY =
      patch.positionY !== undefined ? Math.max(8, Math.min(92, Math.round(patch.positionY))) : undefined;

    if (positionScope === "selected" && targetCue) {
      const nextCues = project.captions.map((c) =>
        c.id === targetCue.id
          ? {
              ...c,
              ...(clampedX !== undefined ? { positionX: clampedX } : {}),
              ...(clampedY !== undefined ? { positionY: clampedY } : {}),
            }
          : c
      );
      onUpdateProject({ ...project, captions: nextCues, updatedAt: Date.now() });
      return;
    }

    updateStyle({
      ...(clampedX !== undefined ? { positionX: clampedX } : {}),
      ...(clampedY !== undefined ? { positionY: clampedY } : {}),
    });
  };

  const resetSelectedCuePosition = () => {
    if (!project || !targetCue) return;
    const nextCues = project.captions.map((c) => {
      if (c.id !== targetCue.id) return c;
      const { positionX: _px, positionY: _py, ...rest } = c;
      return rest;
    });
    pushCaptionChange(nextCues);
    notify("Selected caption reset to global position.", "info");
  };

  const resetAllCustomPositions = () => {
    if (!project) return;
    const nextCues = project.captions.map((c) => {
      const { positionX: _px, positionY: _py, ...rest } = c;
      return rest;
    });
    pushCaptionChange(nextCues);
    notify("All custom caption positions cleared.", "info");
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!project || convertingVideo || videoErrorMsg || e.button !== 0) return;
    if (positionScope === "selected" && !targetCue) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragCaptionRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
      startX: effectivePosX,
      startY: effectivePosY,
      rectW: Math.max(1, rect.width),
      rectH: Math.max(1, rect.height),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragCaptionRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      setIsDraggingCaption(true);
    }
    let nextX = drag.startX + (dx / drag.rectW) * 100;
    const nextY = drag.startY + (dy / drag.rectH) * 100;
    // Soft magnetic snap to horizontal center
    if (Math.abs(nextX - 50) <= 2) nextX = 50;
    updateCaptionPosition({ positionX: nextX, positionY: nextY });
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragCaptionRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
    dragCaptionRef.current = null;
    setIsDraggingCaption(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const seekFromClientX = useCallback(
    (clientX: number) => {
      if (!project || !timelineRef.current) return;
      const rect = timelineRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      seekTo(ratio * project.duration);
    },
    [project, seekTo]
  );

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!project || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    scrubbingPointerIdRef.current = e.pointerId;
    setIsScrubbingTimeline(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (scrubbingPointerIdRef.current !== e.pointerId) return;
    seekFromClientX(e.clientX);
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (scrubbingPointerIdRef.current !== e.pointerId) return;
    scrubbingPointerIdRef.current = null;
    setIsScrubbingTimeline(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handlePlayheadKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!project) return;
    const step = e.shiftKey ? 2 : 0.5;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekTo(Math.max(0, currentTime - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      seekTo(Math.min(project.duration, currentTime + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      seekTo(0);
    } else if (e.key === "End") {
      e.preventDefault();
      seekTo(project.duration);
    }
  };

  const handleUploadMusicFile = async (file: File) => {
    if (!project) return;
    setProcessingMusic(true);
    try {
      const targetDur = Math.max(1, project.duration);
      const originalBlobId = `music-orig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await putMediaBlob(originalBlobId, file);

      // Run smart energy-aware auto-remix so track immediately fits the full video length
      const remix = await remixAudioToDuration(file, targetDur, { mode: "auto", variant: 0 });
      const remixedBlobId = `music-remix-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await putMediaBlob(remixedBlobId, remix.blob);

      // Clean up previous music blobs if replacing
      if (project.musicTrack) {
        deleteMediaBlob(project.musicTrack.originalBlobId).catch(() => undefined);
        if (project.musicTrack.remixedBlobId) {
          deleteMediaBlob(project.musicTrack.remixedBlobId).catch(() => undefined);
        }
      }

      const defaultFadeIn = Math.min(1.0, Number((targetDur * 0.1).toFixed(1)));
      const defaultFadeOut = Math.min(2.0, Number((targetDur * 0.15).toFixed(1)));

      const track: MusicTrackSettings = {
        id: `bgm-${Date.now()}`,
        name: file.name,
        originalBlobId,
        remixedBlobId,
        mimeType: "audio/wav",
        originalDuration: remix.originalDuration,
        effectiveDuration: remix.duration,
        autoRemix: true,
        remixMode: "auto",
        remixVariant: 0,
        remixSummary: remix.summary,
        cutPointsSec: remix.cutPointsSec,
        waveformPeaks: remix.waveformPeaks,
        volume: project.musicTrack?.volume ?? 0.25,
        muted: false,
        fadeIn: defaultFadeIn,
        fadeOut: defaultFadeOut,
      };

      onUpdateProject({ ...project, musicTrack: track, updatedAt: Date.now() });
      notify(`Background music added (${remix.summary}).`, "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not decode audio from that file.",
        "error"
      );
    } finally {
      setProcessingMusic(false);
    }
  };

  const handleUpdateMusic = (patch: Partial<MusicTrackSettings>) => {
    if (!project || !project.musicTrack) return;
    onUpdateProject({
      ...project,
      musicTrack: { ...project.musicTrack, ...patch },
      updatedAt: Date.now(),
    });
  };

  const handleRemixMusic = async (opts: {
    mode?: "auto" | "loop" | "trim";
    nextVariant?: boolean;
    autoRemix?: boolean;
  }) => {
    if (!project || !project.musicTrack) return;
    const mt = project.musicTrack;
    const nextAuto = opts.autoRemix !== undefined ? opts.autoRemix : mt.autoRemix;
    const nextMode = opts.mode ?? mt.remixMode;
    const nextVariant = opts.nextVariant ? (mt.remixVariant ?? 0) + 1 : mt.remixVariant ?? 0;

    if (!nextAuto) {
      // Revert preview/export back to raw uploaded audio track
      setProcessingMusic(true);
      try {
        const orig = await getMediaBlob(mt.originalBlobId);
        let peaks = mt.waveformPeaks;
        let origDur = mt.originalDuration;
        if (orig) {
          const decoded = await decodeAudioBlob(orig);
          peaks = extractWaveformPeaks(decoded, 96);
          origDur = decoded.duration;
        }
        handleUpdateMusic({
          autoRemix: false,
          effectiveDuration: origDur,
          cutPointsSec: [],
          waveformPeaks: peaks,
          remixSummary: "Playing original unedited audio",
        });
      } catch {
        handleUpdateMusic({ autoRemix: false });
      } finally {
        setProcessingMusic(false);
      }
      return;
    }

    setProcessingMusic(true);
    try {
      const orig = await getMediaBlob(mt.originalBlobId);
      if (!orig) {
        notify("Original music file is missing from local storage.", "error");
        return;
      }
      const remix = await remixAudioToDuration(orig, Math.max(1, project.duration), {
        mode: nextMode,
        variant: nextVariant,
      });
      const newRemixId = `music-remix-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await putMediaBlob(newRemixId, remix.blob);
      if (mt.remixedBlobId) deleteMediaBlob(mt.remixedBlobId).catch(() => undefined);

      onUpdateProject({
        ...project,
        musicTrack: {
          ...mt,
          autoRemix: true,
          remixMode: nextMode,
          remixVariant: nextVariant,
          remixedBlobId: newRemixId,
          effectiveDuration: remix.duration,
          originalDuration: remix.originalDuration,
          cutPointsSec: remix.cutPointsSec,
          waveformPeaks: remix.waveformPeaks,
          remixSummary: remix.summary,
        },
        updatedAt: Date.now(),
      });
      notify(`Remixed music: ${remix.summary}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not remix music track.", "error");
    } finally {
      setProcessingMusic(false);
    }
  };

  const handleRemoveMusic = () => {
    if (!project || !project.musicTrack) return;
    musicAudioRef.current?.pause();
    const { originalBlobId, remixedBlobId } = project.musicTrack;
    deleteMediaBlob(originalBlobId).catch(() => undefined);
    if (remixedBlobId) deleteMediaBlob(remixedBlobId).catch(() => undefined);
    const { musicTrack: _removed, ...rest } = project;
    onUpdateProject({ ...rest, updatedAt: Date.now() });
    notify("Removed background music track.", "info");
  };

  const handleExportVideo = async () => {
    if (!project) return;
    setExporting(true);
    setExportProgress(0);
    const abort = new AbortController();
    exportAbortRef.current = abort;

    try {
      const { blob, ext } = await exportBurnedInVideo({
        mediaUrl: mediaUrl || undefined,
        mediaType: project.mediaType || "sample",
        duration: project.duration,
        aspectRatio: project.aspectRatio,
        resolution: exportRes,
        cues: project.captions,
        style: project.style,
        videoVolume: project.videoVolume ?? 1,
        music:
          project.musicTrack && musicUrl
            ? {
                url: musicUrl,
                volume: Math.min(1, project.musicTrack.volume),
                muted: project.musicTrack.muted,
                fadeIn: project.musicTrack.fadeIn,
                fadeOut: project.musicTrack.fadeOut,
              }
            : undefined,
        onProgress: setExportProgress,
        signal: abort.signal,
      });
      const filename = `${sanitizeFilename(project.title)}-${exportRes}.${ext}`;
      downloadBlob(blob, filename);
      notify(`Exported ${filename} with no watermark.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Video export failed.";
      if (msg !== "Export cancelled.") notify(msg, "error");
    } finally {
      setExporting(false);
      setExportProgress(0);
      exportAbortRef.current = null;
    }
  };

  // Zero-state dropzone before a project is open
  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-12 overflow-y-auto">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,audio/*,.mkv,.mov,.m4v,.3gp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleMediaFile(file);
            e.target.value = "";
          }}
        />

        <div className="w-full max-w-2xl">
          <div className="text-center mb-8">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F3F5F8]">
              Auto-caption Sinhala &amp; English videos in seconds
            </h1>
            <p className="mt-3 text-[15px] text-[#94A0B4] max-w-xl mx-auto leading-relaxed">
              Upload any video or audio file to generate word-level Singlish karaoke captions, convert to legacy FM fonts, and export burned-in clips or SRT files — completely free with no watermarks.
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleMediaFile(file);
            }}
            className={`rounded-xl border border-dashed p-10 text-center transition-colors ${
              isDragging
                ? "border-[#F59E0B] bg-[#F59E0B]/10"
                : "border-[#353E52] bg-[#12151C]"
            }`}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-[#1A1F2A] text-[#F59E0B]">
              <Upload className="h-5 w-5" />
            </div>
            <p className="mt-4 text-[16px] font-semibold text-[#F3F5F8]">
              Drop your video or audio file here
            </p>
            <p className="mt-1 text-[13px] text-[#94A0B4]">
              Supports MP4, MOV, WebM, MP3, WAV, M4A · Processed privately from your browser
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <div className="flex items-center gap-2 rounded-lg border border-[#262D3B] bg-[#0B0D11] px-3 py-2 text-[13px]">
                <Languages className="h-4 w-4 text-[#94A0B4]" />
                <select
                  value={uploadLang}
                  onChange={(e) => setUploadLang(e.target.value as LanguageMode)}
                  aria-label="Caption language mode"
                  className="bg-transparent text-[#F3F5F8] focus:outline-none"
                >
                  <option value="singlish" className="bg-[#12151C]">Singlish (සිං + EN)</option>
                  <option value="sinhala" className="bg-[#12151C]">Sinhala Unicode</option>
                  <option value="english" className="bg-[#12151C]">English</option>
                  <option value="romanized" className="bg-[#12151C]">Romanized Singlish</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-[#F59E0B] px-5 py-2.5 text-[13.5px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
              >
                Choose File
              </button>

              <button
                type="button"
                onClick={() => onCreateProject(createSampleSinglishProject())}
                className="rounded-lg border border-[#353E52] bg-[#1A1F2A] px-4 py-2.5 text-[13.5px] font-medium text-[#F3F5F8] hover:bg-[#212736] transition-colors whitespace-nowrap shrink-0"
              >
                Load Demo Singlish Project
              </button>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-[#262D3B] pt-6 text-[13px]">
            <div>
              <p className="font-semibold text-[#F3F5F8]">Natural code-switching</p>
              <p className="mt-1 text-[#94A0B4]">
                Keeps Sinhala in Unicode and spoken English terms in English letters.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#F3F5F8]">Unicode &amp; FM Abhaya</p>
              <p className="mt-1 text-[#94A0B4]">
                Toggle legacy FM encoding or download FM-ready SRT files for Premiere &amp; CapCut.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#F3F5F8]">Unlimited HD exports</p>
              <p className="mt-1 text-[#94A0B4]">
                Burn karaoke captions directly in the browser with no subscription or watermark.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Hidden audio element for audio-only projects */}
      {project.mediaType === "audio" && mediaUrl && (
        <audio
          ref={audioRef}
          src={mediaUrl}
          muted={isMuted}
          preload="auto"
          className="hidden"
          onEnded={() => {
            musicAudioRef.current?.pause();
            setIsPlaying(false);
          }}
          onTimeUpdate={() => {
            if (audioRef.current && !isPlaying) setCurrentTime(audioRef.current.currentTime);
          }}
        />
      )}
      {musicUrl && (
        <audio
          ref={musicAudioRef}
          src={musicUrl}
          muted={isMuted || Boolean(project.musicTrack?.muted)}
          preload="auto"
          className="hidden"
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,.mkv,.mov,.m4v,.3gp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleMediaFile(file);
          e.target.value = "";
        }}
      />

      {/* Video conversion progress banner */}
      {convertingVideo && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-950/30 px-5 py-2.5 text-[13px] text-amber-100">
          <span className="flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#F59E0B]" />
            <span>Converting video to browser-compatible H.264 MP4...</span>
          </span>
          <span className="text-[12px] text-amber-200/70">Fixes black HEVC/H.265 &amp; HDR clips</span>
        </div>
      )}

      {/* Transcription progress / error banner */}
      {transcribing && (
        <div className="flex items-center justify-between gap-3 border-b border-[#262D3B] bg-[#1A1F2A] px-5 py-2.5 text-[13px] text-[#F3F5F8]">
          <span className="flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#F59E0B]" />
            <span>{transcribeStage || "Processing audio..."}</span>
          </span>
          <span className="text-[12px] text-[#94A0B4]">Please keep this tab open</span>
        </div>
      )}

      {transcribeError && !transcribing && (
        <div className="flex items-center justify-between gap-3 border-b border-rose-500/30 bg-rose-950/40 px-5 py-2.5 text-[13px] text-rose-200">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{transcribeError}</span>
          </span>
          <button
            type="button"
            onClick={handleRetranscribe}
            className="rounded-md bg-rose-500/20 px-3 py-1 text-[12px] font-medium text-rose-100 hover:bg-rose-500/30 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main 3-pane NLE workspace */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[340px_1fr_336px] min-h-0 overflow-y-auto xl:overflow-hidden">
        {/* LEFT PANE: Transcript & Cues */}
        <section className="flex flex-col border-b xl:border-b-0 xl:border-r border-[#262D3B] bg-[#0F1218] min-h-[340px] xl:min-h-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#262D3B] px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-semibold text-[#F3F5F8] truncate">
                Transcript Cues
              </h2>
              <p className="text-[11.5px] text-[#94A0B4] tabular-nums">
                {project.captions.length} lines · {LANGUAGE_LABELS[project.languageMode]}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.length === 0}
                title="Undo"
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8] disabled:opacity-30"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={future.length === 0}
                title="Redo"
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8] disabled:opacity-30"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={addCue}
                title="Add caption line"
                className="flex items-center gap-1 rounded-md bg-[#1A1F2A] px-2.5 py-1.5 text-[12px] font-medium text-[#F3F5F8] hover:bg-[#212736]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 border-b border-[#262D3B] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-[#667287] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search captions..."
              className="w-full bg-transparent text-[12.5px] text-[#F3F5F8] placeholder:text-[#667287] focus:outline-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#262D3B]/70">
            {filteredCues.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-[13px] text-[#94A0B4]">
                  {project.captions.length === 0
                    ? "No captions yet. Upload audio/video or click Add to write your first line."
                    : "No matching caption lines."}
                </p>
                {project.mediaType !== "sample" && project.captions.length === 0 && (
                  <button
                    type="button"
                    onClick={handleRetranscribe}
                    disabled={transcribing}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#F59E0B] px-4 py-2 text-[12.5px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Auto-Caption Audio</span>
                  </button>
                )}
              </div>
            ) : (
              filteredCues.map((cue) => {
                const isCurrent = activeCue?.id === cue.id;
                const isSelected = selectedCueId === cue.id;
                const isPolishing = polishingCueId === cue.id;
                return (
                  <div
                    key={cue.id}
                    onClick={() => {
                      setSelectedCueId(cue.id);
                      seekTo(cue.start + 0.05);
                    }}
                    className={`px-3.5 py-3 transition-colors cursor-pointer ${
                      isCurrent
                        ? "bg-[#F59E0B]/10"
                        : isSelected
                          ? "bg-[#1A1F2A]/80"
                          : "hover:bg-[#1A1F2A]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#94A0B4]">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={cue.start}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateCueTiming(cue.id, "start", e.target.value)}
                          className="w-14 rounded bg-[#0B0D11] border border-[#262D3B] px-1.5 py-0.5 text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
                        />
                        <span>→</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={cue.end}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateCueTiming(cue.id, "end", e.target.value)}
                          className="w-14 rounded bg-[#0B0D11] border border-[#262D3B] px-1.5 py-0.5 text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
                        />
                        {(cue.positionX !== undefined || cue.positionY !== undefined) && (
                          <span
                            title="This caption has a custom position"
                            className="inline-flex items-center gap-0.5 text-[10px] text-[#F59E0B] ml-1"
                          >
                            <Move className="h-3 w-3" />
                            <span>
                              {cue.positionX ?? project.style.positionX ?? 50}/{cue.positionY ?? project.style.positionY ?? 74}
                            </span>
                          </span>
                        )}
                        {cue.styleOverride && (
                          <span
                            title={cue.aiReason || "Custom style or animation"}
                            className="inline-flex items-center text-[#F59E0B] ml-0.5"
                          >
                            <Sparkles className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCue(cue.id);
                        }}
                        aria-label="Delete caption"
                        className="rounded p-1 text-[#667287] hover:text-rose-400 hover:bg-[#0B0D11]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <textarea
                      value={cue.text}
                      rows={2}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateCueText(cue.id, e.target.value)}
                      className="w-full resize-none rounded-md bg-transparent text-[13.5px] leading-relaxed text-[#F3F5F8] focus:bg-[#0B0D11] focus:outline-none focus:ring-1 focus:ring-[#F59E0B] px-1.5 py-1"
                    />

                    {(isSelected || isCurrent) && (() => {
                      const cueWords = cue.text.trim().split(/\s+/).filter(Boolean);
                      const showHeroPicker =
                        cueWords.length >= 2 &&
                        Boolean(cue.styleOverride?.editorialLayout ?? project.style.editorialLayout);
                      if (!showHeroPicker) return null;
                      const activeHeroSet = new Set(getEffectiveHeroIndices(cue, cueWords.length));
                      return (
                        <div
                          className="mt-1.5 px-1.5 flex flex-wrap items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-[10px] font-medium text-[#667287] mr-0.5">
                            Hero word:
                          </span>
                          {cueWords.map((w, wIdx) => {
                            const isHero = activeHeroSet.has(wIdx);
                            return (
                              <button
                                key={`${cue.id}-hw-${wIdx}`}
                                type="button"
                                onClick={() => {
                                  const nextCues = project.captions.map((c) => {
                                    if (c.id !== cue.id) return c;
                                    const isSameSingle =
                                      Array.isArray(c.emphasisWordIndices) &&
                                      c.emphasisWordIndices.length === 1 &&
                                      c.emphasisWordIndices[0] === wIdx;
                                    if (isSameSingle) {
                                      const { emphasisWordIndices: _e, ...rest } = c;
                                      return rest;
                                    }
                                    return { ...c, emphasisWordIndices: [wIdx] };
                                  });
                                  pushCaptionChange(nextCues);
                                }}
                                title={isHero ? "Highlighted as special hero word (click for auto)" : "Make this the big highlighted hero word"}
                                className={`rounded px-1.5 py-0.5 text-[10.5px] border transition-colors ${
                                  isHero
                                    ? "border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE047] font-semibold"
                                    : "border-[#262D3B] bg-[#0B0D11] text-[#94A0B4] hover:text-[#F3F5F8] hover:border-[#353E52]"
                                }`}
                              >
                                {w}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}

                    {(isSelected || isCurrent) && (
                      <div
                        className="mt-2 flex flex-wrap items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isPolishing ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#F59E0B]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Rewriting...
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePolishCue(cue, "fix-singlish")}
                              className="rounded bg-[#1A1F2A] px-2 py-1 text-[11px] text-[#94A0B4] hover:text-[#F3F5F8] hover:bg-[#212736]"
                            >
                              Fix Singlish
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePolishCue(cue, "to-sinhala")}
                              className="rounded bg-[#1A1F2A] px-2 py-1 text-[11px] text-[#94A0B4] hover:text-[#F3F5F8] hover:bg-[#212736]"
                            >
                              To Sinhala
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePolishCue(cue, "to-english")}
                              className="rounded bg-[#1A1F2A] px-2 py-1 text-[11px] text-[#94A0B4] hover:text-[#F3F5F8] hover:bg-[#212736]"
                            >
                              To English
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePolishCue(cue, "tighten")}
                              className="rounded bg-[#1A1F2A] px-2 py-1 text-[11px] text-[#94A0B4] hover:text-[#F3F5F8] hover:bg-[#212736]"
                            >
                              Tighten
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCueId(cue.id);
                                setPositionScope("selected");
                                setInspectorTab("effects");
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#1A1F2A] px-2 py-1 text-[11px] text-[#F59E0B] hover:bg-[#212736]"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>Style</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCueId(cue.id);
                                setPositionScope("selected");
                                setInspectorTab("style");
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#1A1F2A] px-2 py-1 text-[11px] text-[#F59E0B] hover:bg-[#212736]"
                            >
                              <Move className="h-3 w-3" />
                              <span>Position</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* CENTER PANE: Live Preview Canvas + Transport */}
        <section className="flex flex-col bg-[#0B0D11] min-h-[420px] xl:min-h-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262D3B] px-4 py-2.5">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#12151C] border border-[#262D3B]">
              {(["9:16", "1:1", "16:9"] as AspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateProject({ ...project, aspectRatio: ratio })}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    project.aspectRatio === ratio
                      ? "bg-[#1A1F2A] text-[#F3F5F8]"
                      : "text-[#94A0B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoStyleCaptions}
                disabled={autoStyling || project.captions.length === 0}
                title="Analyze video frames and automatically choose suitable positions, fonts, effects, and animations"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-3 py-1.5 text-[12px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/25 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {autoStyling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{autoStyling ? "Styling..." : "AI Auto-Style"}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-1.5 text-[12px] font-medium text-[#F3F5F8] hover:bg-[#1A1F2A] whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Replace Media</span>
              </button>
              {project.mediaType === "video" && (
                <button
                  type="button"
                  onClick={handleFixCurrentVideo}
                  disabled={convertingVideo}
                  title="Re-encode this video as 8-bit H.264 MP4 if the preview shows a black screen"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-1.5 text-[12px] font-medium text-[#F3F5F8] hover:bg-[#1A1F2A] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Film className={`h-3.5 w-3.5 ${convertingVideo ? "animate-pulse text-[#F59E0B]" : ""}`} />
                  <span>{convertingVideo ? "Converting..." : "Fix Video"}</span>
                </button>
              )}
              {project.mediaType !== "sample" && (
                <button
                  type="button"
                  onClick={handleRetranscribe}
                  disabled={transcribing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-1.5 text-[12px] font-medium text-[#F3F5F8] hover:bg-[#1A1F2A] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${transcribing ? "animate-spin" : ""}`} />
                  <span>Re-transcribe</span>
                </button>
              )}
            </div>
          </div>

          {/* Preview Stage: Native visible video + transparent animated caption canvas */}
          <div
            ref={stageContainerRef}
            className="flex-1 flex items-center justify-center p-4 min-h-0 overflow-hidden"
          >
            <div
              onClick={() => {
                if (!suppressClickRef.current) togglePlay();
              }}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              style={{ width: `${stageSize.width}px`, height: `${stageSize.height}px` }}
              className={`relative rounded-lg border shadow-2xl overflow-hidden bg-black shrink-0 select-none touch-none ${
                isDraggingCaption
                  ? "border-[#F59E0B] cursor-grabbing"
                  : "border-[#262D3B] cursor-grab"
              }`}
            >
              {isDraggingCaption && (
                <>
                  <div
                    className={`pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-30 border-l border-dashed ${
                      effectivePosX === 50 ? "border-[#F59E0B]/80" : "border-white/25"
                    }`}
                  />
                  <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-30 rounded bg-[#0B0D11]/85 border border-[#353E52] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[#F3F5F8] whitespace-nowrap">
                    {positionScope === "selected" && targetCue ? "Selected" : "All"} · X {effectivePosX}% · Y {effectivePosY}%
                  </div>
                </>
              )}
              {project.mediaType === "video" && mediaUrl && !videoErrorMsg && (
                <video
                  ref={videoRef}
                  src={mediaUrl}
                  muted={isMuted}
                  playsInline
                  preload="auto"
                  onLoadedMetadata={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setVideoErrorMsg(null);
                      return;
                    }
                    if (codecCheckTimerRef.current !== null) window.clearTimeout(codecCheckTimerRef.current);
                    codecCheckTimerRef.current = window.setTimeout(() => {
                      const cur = videoRef.current;
                      if (cur && (cur.videoWidth === 0 || cur.videoHeight === 0)) {
                        setVideoErrorMsg(
                          "Your browser decoded the audio track only (common with HEVC/H.265 phone videos). Convert it below to display video frames."
                        );
                      }
                    }, 1200);
                  }}
                  onLoadedData={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.videoWidth === 0 || v.videoHeight === 0) {
                      setVideoErrorMsg(
                        "Your browser decoded the audio track only (common with HEVC/H.265 phone videos). Convert it below to display video frames."
                      );
                      return;
                    }
                    if (codecCheckTimerRef.current !== null) {
                      window.clearTimeout(codecCheckTimerRef.current);
                      codecCheckTimerRef.current = null;
                    }
                    setVideoErrorMsg(null);
                    if (!didInitSeekRef.current && v.currentTime === 0) {
                      didInitSeekRef.current = true;
                      v.currentTime = Math.max(0.01, currentTime);
                    }
                  }}
                  onCanPlay={() => {
                    const v = videoRef.current;
                    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
                      if (codecCheckTimerRef.current !== null) {
                        window.clearTimeout(codecCheckTimerRef.current);
                        codecCheckTimerRef.current = null;
                      }
                      setVideoErrorMsg(null);
                    }
                  }}
                  onSeeked={() => {
                    if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
                  }}
                  onTimeUpdate={() => {
                    if (videoRef.current && !isPlaying) setCurrentTime(videoRef.current.currentTime);
                  }}
                  onEnded={() => {
                    musicAudioRef.current?.pause();
                    setIsPlaying(false);
                  }}
                  onError={() => {
                    setVideoErrorMsg(
                      "Your browser could not decode this video format. Convert it below to standard H.264 MP4."
                    );
                  }}
                  className="absolute inset-0 z-0 h-full w-full object-contain bg-black"
                />
              )}

              {project.mediaType === "video" && (mediaLoadState === "loading" || convertingVideo || (mediaLoadState === "idle" && !mediaUrl)) && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#0F1218]/90 text-[#94A0B4] px-4 text-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#F59E0B]" />
                  <span className="text-[12.5px]">
                    {convertingVideo ? "Converting video to H.264 MP4..." : "Loading video preview..."}
                  </span>
                </div>
              )}

              {project.mediaType === "video" && !convertingVideo && (mediaLoadState === "missing" || mediaLoadState === "error" || videoErrorMsg) && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0F1218]/95 px-5 text-center cursor-default"
                >
                  <AlertCircle className="h-6 w-6 text-amber-400" />
                  <p className="text-[13px] font-semibold text-[#F3F5F8]">
                    {videoErrorMsg ? "Video codec not supported in browser" : "Video file missing from local storage"}
                  </p>
                  <p className="text-[11.5px] text-[#94A0B4] leading-relaxed max-w-[260px]">
                    {videoErrorMsg || "Click Replace Media above to re-attach this video file."}
                  </p>
                  {videoErrorMsg && (
                    <button
                      type="button"
                      onClick={handleFixCurrentVideo}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-4 py-2 text-[12.5px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] transition-colors"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>Fix &amp; Convert Video</span>
                    </button>
                  )}
                </div>
              )}

              <canvas
                ref={canvasRef}
                className="pointer-events-none absolute inset-0 z-10 h-full w-full"
              />
            </div>
          </div>

          {/* Transport Bar */}
          <div className="flex items-center justify-between gap-4 border-t border-[#262D3B] bg-[#12151C] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => seekTo(currentTime - 2)}
                aria-label="Skip back 2 seconds"
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8]"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0B0D11] hover:bg-[#FBBF24] transition-colors"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => seekTo(currentTime + 2)}
                aria-label="Skip forward 2 seconds"
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8]"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Unmute" : "Mute"}
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8]"
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            <div className="font-mono text-[12.5px] tabular-nums text-[#F3F5F8]">
              {formatClock(currentTime)}
              <span className="text-[#667287]"> / {formatClock(project.duration)}</span>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-[12px] text-[#94A0B4] truncate max-w-[200px]">
              {project.mediaType === "audio" ? (
                <FileAudio className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Film className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">{project.mediaName || "Local media"}</span>
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Style & Format Inspector */}
        <section className="flex flex-col border-t xl:border-t-0 xl:border-l border-[#262D3B] bg-[#0F1218] min-h-[300px] xl:min-h-0 overflow-hidden">
          <div className="flex border-b border-[#262D3B] p-1 gap-0.5">
            {(
              [
                ["presets", "Presets"],
                ["effects", "Effects"],
                ["style", "Style"],
                ["music", "Music"],
                ["script", "FM"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`flex-1 rounded-md py-1.5 px-1 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  inspectorTab === id
                    ? "bg-[#1A1F2A] text-[#F3F5F8]"
                    : "text-[#94A0B4] hover:text-[#F3F5F8]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {(inspectorTab === "effects" || inspectorTab === "style") && (
              <div className="rounded-lg border border-[#262D3B] bg-[#12151C] p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#0B0D11] border border-[#262D3B]">
                  <button
                    type="button"
                    onClick={() => setPositionScope("all")}
                    className={`rounded py-1.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      positionScope === "all"
                        ? "bg-[#F59E0B] text-[#0B0D11]"
                        : "text-[#94A0B4] hover:text-[#F3F5F8]"
                    }`}
                  >
                    All Captions
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPositionScope("selected");
                      if (!selectedCueId && activeCue) setSelectedCueId(activeCue.id);
                    }}
                    className={`rounded py-1.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      positionScope === "selected"
                        ? "bg-[#F59E0B] text-[#0B0D11]"
                        : "text-[#94A0B4] hover:text-[#F3F5F8]"
                    }`}
                  >
                    Selected Only
                  </button>
                </div>

                {positionScope === "selected" && (
                  <div className="text-[11px] text-[#94A0B4] leading-snug space-y-1">
                    {targetCue ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[#F3F5F8]">
                            {formatClock(targetCue.start)} · {targetCue.text}
                          </span>
                          {(targetCue.styleOverride ||
                            targetCue.positionX !== undefined ||
                            targetCue.positionY !== undefined) && (
                            <button
                              type="button"
                              onClick={resetSelectedCueAll}
                              title="Reset this caption back to global style & position"
                              className="inline-flex items-center gap-1 text-[10.5px] text-[#F59E0B] hover:underline whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reset</span>
                            </button>
                          )}
                        </div>
                        {targetCue.aiReason && (
                          <div className="flex items-center gap-1 text-[10.5px] text-[#F59E0B]/90">
                            <Sparkles className="h-3 w-3 shrink-0" />
                            <span className="truncate">{targetCue.aiReason}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <span>Select a caption line on the left to style or move it individually.</span>
                    )}
                  </div>
                )}

                {positionScope === "all" && customStyledCount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A0B4]">
                    <span className="tabular-nums">
                      {customStyledCount} caption{customStyledCount > 1 ? "s" : ""} customized
                    </span>
                    <button
                      type="button"
                      onClick={resetAllCustomAll}
                      className="inline-flex items-center gap-1 text-[10.5px] text-[#F59E0B] hover:underline whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset Custom</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {inspectorTab === "presets" && (
              <PresetGallery
                activePresetId={project.style.presetId}
                autoStyling={autoStyling}
                canAutoStyle={project.captions.length > 0}
                onAutoStyle={handleAutoStyleCaptions}
                onSelectPreset={(preset) => {
                  updateStyle({
                    fontStyle: "normal",
                    bgGradient: undefined,
                    bgBorderColor: undefined,
                    bgBorderWidth: undefined,
                    bgRadius: undefined,
                    ringColor: undefined,
                    accentBarColor: undefined,
                    editorialLayout: false,
                    cursorBar: false,
                    blurReveal: false,
                    letterSpacing: 0,
                    ...preset.style,
                    positionX: project.style.positionX,
                    positionY: project.style.positionY,
                  });
                  notify(`Applied ${preset.name} preset.`, "info");
                }}
              />
            )}

            {inspectorTab === "effects" && effectiveStyle && (
              <>
                <div className="rounded-lg border border-[#262D3B] bg-[#12151C] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[12px] font-medium text-[#F3F5F8]">Hero Word Layout</div>
                      <p className="text-[10.5px] text-[#667287] leading-snug mt-0.5">
                        Enlarges the key word with outlined lead &amp; trail lines
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(effectiveStyle.editorialLayout)}
                      disabled={positionScope === "selected" && !targetCue}
                      onClick={() =>
                        applyScopedStyle({ editorialLayout: !effectiveStyle.editorialLayout }, true)
                      }
                      className={`relative h-5 w-9 rounded-full transition-colors shrink-0 disabled:opacity-40 ${
                        effectiveStyle.editorialLayout ? "bg-[#F59E0B]" : "bg-[#262D3B]"
                      }`}
                    >
                      <span
                        className={`block h-3.5 w-3.5 rounded-full bg-[#0B0D11] transition-transform ${
                          effectiveStyle.editorialLayout ? "translate-x-[19px]" : "translate-x-[3px]"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#94A0B4] mb-2">
                    Text Surface Effect
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TEXT_EFFECTS.map((ef) => (
                      <button
                        key={ef.id}
                        type="button"
                        disabled={positionScope === "selected" && !targetCue}
                        onClick={() => applyScopedStyle({ textEffect: ef.id }, true)}
                        className={`rounded-md border px-2.5 py-2 text-[12px] font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                          (effectiveStyle.textEffect ?? "none") === ef.id
                            ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F3F5F8]"
                            : "border-[#262D3B] bg-[#12151C] text-[#94A0B4] hover:text-[#F3F5F8]"
                        }`}
                      >
                        {ef.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(effectiveStyle.textEffect ?? "none") !== "none" && (
                  <>
                    <div>
                      <div className="flex justify-between text-[12px] mb-1">
                        <span className="text-[#94A0B4]">Effect Intensity</span>
                        <span className="font-mono tabular-nums text-[#F3F5F8]">
                          {effectiveStyle.effectIntensity ?? 70}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        disabled={positionScope === "selected" && !targetCue}
                        value={effectiveStyle.effectIntensity ?? 70}
                        onChange={(e) => applyScopedStyle({ effectIntensity: Number(e.target.value) })}
                        className="w-full accent-[#F59E0B] disabled:opacity-40"
                      />
                    </div>

                    {(effectiveStyle.textEffect === "neon-glow" || effectiveStyle.textEffect === "glitch") && (
                      <div>
                        <label className="block text-[12px] font-medium text-[#94A0B4] mb-2">
                          Glow Accent Color
                        </label>
                        <div className="flex items-center gap-2">
                          {COLOR_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              disabled={positionScope === "selected" && !targetCue}
                              aria-label={`Set glow color ${hex}`}
                              onClick={() => applyScopedStyle({ glowColor: hex })}
                              className={`h-7 w-7 rounded-md border transition-transform disabled:opacity-40 ${
                                (effectiveStyle.glowColor || effectiveStyle.highlightColor).toLowerCase() ===
                                hex.toLowerCase()
                                  ? "border-white scale-110"
                                  : "border-[#353E52]"
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-[12px] font-medium text-[#94A0B4] mb-2">
                    Entrance &amp; Word Animation
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ANIMATION_MODES.map((an) => (
                      <button
                        key={an.id}
                        type="button"
                        disabled={positionScope === "selected" && !targetCue}
                        onClick={() => applyScopedStyle({ animation: an.id }, true)}
                        className={`rounded-md border px-2.5 py-2 text-[12px] font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                          (effectiveStyle.animation ?? "none") === an.id
                            ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F3F5F8]"
                            : "border-[#262D3B] bg-[#12151C] text-[#94A0B4] hover:text-[#F3F5F8]"
                        }`}
                      >
                        {an.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(effectiveStyle.animation ?? "none") !== "none" && (
                  <div>
                    <div className="flex justify-between text-[12px] mb-1">
                      <span className="text-[#94A0B4]">Animation Speed</span>
                      <span className="font-mono tabular-nums text-[#F3F5F8]">
                        {(effectiveStyle.animationSpeed ?? 1).toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.1}
                      disabled={positionScope === "selected" && !targetCue}
                      value={effectiveStyle.animationSpeed ?? 1}
                      onChange={(e) => applyScopedStyle({ animationSpeed: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] disabled:opacity-40"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[12px] font-medium text-[#94A0B4] mb-2">
                    Karaoke Word Mode
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {KARAOKE_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled={positionScope === "selected" && !targetCue}
                        onClick={() => applyScopedStyle({ karaokeMode: m.id }, true)}
                        className={`rounded-md border px-2.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                          effectiveStyle.karaokeMode === m.id
                            ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F3F5F8]"
                            : "border-[#262D3B] bg-[#12151C] text-[#94A0B4] hover:text-[#F3F5F8]"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {inspectorTab === "style" && effectiveStyle && (
              <>
                <FontPicker
                  value={effectiveStyle.fontFamily}
                  disabled={positionScope === "selected" && !targetCue}
                  onChange={(family) => applyScopedStyle({ fontFamily: family })}
                  notify={notify}
                />

                <div>
                  <label className="block text-[12px] font-medium text-[#94A0B4] mb-2">
                    Active Word Highlight
                  </label>
                  <div className="flex items-center gap-2">
                    {COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={positionScope === "selected" && !targetCue}
                        aria-label={`Set highlight color ${hex}`}
                        onClick={() => applyScopedStyle({ highlightColor: hex })}
                        className={`h-7 w-7 rounded-md border transition-transform disabled:opacity-40 ${
                          effectiveStyle.highlightColor.toLowerCase() === hex.toLowerCase()
                            ? "border-white scale-110"
                            : "border-[#353E52]"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#94A0B4]">Font Size</span>
                    <span className="font-mono tabular-nums text-[#F3F5F8]">{effectiveStyle.fontSize}</span>
                  </div>
                  <input
                    type="range"
                    min={36}
                    max={92}
                    disabled={positionScope === "selected" && !targetCue}
                    value={effectiveStyle.fontSize}
                    onChange={(e) => applyScopedStyle({ fontSize: Number(e.target.value) })}
                    className="w-full accent-[#F59E0B] disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#94A0B4]">Letter Spacing</span>
                    <span className="font-mono tabular-nums text-[#F3F5F8]">
                      {(project.style.letterSpacing ?? 0) > 0 ? `+${project.style.letterSpacing}` : project.style.letterSpacing ?? 0}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-4}
                    max={20}
                    step={1}
                    value={project.style.letterSpacing ?? 0}
                    onChange={(e) => updateStyle({ letterSpacing: Number(e.target.value) })}
                    className="w-full accent-[#F59E0B]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#94A0B4]">Line Spacing</span>
                    <span className="font-mono tabular-nums text-[#F3F5F8]">
                      {(project.style.lineHeight ?? 1.38).toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.9}
                    max={2.2}
                    step={0.05}
                    value={project.style.lineHeight ?? 1.38}
                    onChange={(e) => updateStyle({ lineHeight: Number(e.target.value) })}
                    className="w-full accent-[#F59E0B]"
                  />
                </div>

                <div className="rounded-lg border border-[#262D3B] bg-[#12151C] p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#F3F5F8]">Caption Position</span>
                    <span className="text-[10.5px] text-[#667287]">Drag preview</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#0B0D11] border border-[#262D3B]">
                    <button
                      type="button"
                      onClick={() => setPositionScope("all")}
                      className={`rounded py-1.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                        positionScope === "all"
                          ? "bg-[#F59E0B] text-[#0B0D11]"
                          : "text-[#94A0B4] hover:text-[#F3F5F8]"
                      }`}
                    >
                      All Captions
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPositionScope("selected");
                        if (!selectedCueId && activeCue) setSelectedCueId(activeCue.id);
                      }}
                      className={`rounded py-1.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                        positionScope === "selected"
                          ? "bg-[#F59E0B] text-[#0B0D11]"
                          : "text-[#94A0B4] hover:text-[#F3F5F8]"
                      }`}
                    >
                      Selected Only
                    </button>
                  </div>

                  {positionScope === "selected" && (
                    <div className="text-[11px] text-[#94A0B4] leading-snug">
                      {targetCue ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[#F3F5F8]">
                            {formatClock(targetCue.start)} · {targetCue.text}
                          </span>
                          {(targetCue.positionX !== undefined || targetCue.positionY !== undefined) && (
                            <button
                              type="button"
                              onClick={resetSelectedCuePosition}
                              title="Reset this caption back to global position"
                              className="inline-flex items-center gap-1 text-[10.5px] text-[#F59E0B] hover:underline whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reset</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span>Click any caption line on the left to adjust its position individually.</span>
                      )}
                    </div>
                  )}

                  {positionScope === "all" && customPositionedCount > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A0B4]">
                      <span className="tabular-nums">
                        {customPositionedCount} caption{customPositionedCount > 1 ? "s have" : " has"} custom pos
                      </span>
                      <button
                        type="button"
                        onClick={resetAllCustomPositions}
                        className="inline-flex items-center gap-1 text-[10.5px] text-[#F59E0B] hover:underline whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset All</span>
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ["Top", { positionY: 18 }],
                        ["Middle", { positionY: 50 }],
                        ["Bottom", { positionY: 78 }],
                      ] as const
                    ).map(([label, patch]) => (
                      <button
                        key={label}
                        type="button"
                        disabled={positionScope === "selected" && !targetCue}
                        onClick={() => updateCaptionPosition(patch)}
                        className="rounded border border-[#262D3B] bg-[#0B0D11] py-1 text-[11px] font-medium text-[#94A0B4] hover:text-[#F3F5F8] hover:border-[#353E52] disabled:opacity-40"
                      >
                        {label}
                      </button>
                    ))}
                    {(
                      [
                        ["Left", { positionX: 25 }],
                        ["Center", { positionX: 50 }],
                        ["Right", { positionX: 75 }],
                      ] as const
                    ).map(([label, patch]) => (
                      <button
                        key={label}
                        type="button"
                        disabled={positionScope === "selected" && !targetCue}
                        onClick={() => updateCaptionPosition(patch)}
                        className="rounded border border-[#262D3B] bg-[#0B0D11] py-1 text-[11px] font-medium text-[#94A0B4] hover:text-[#F3F5F8] hover:border-[#353E52] disabled:opacity-40"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <div className="flex justify-between text-[11.5px] mb-1">
                      <span className="text-[#94A0B4]">Horizontal (X)</span>
                      <span className="font-mono tabular-nums text-[#F3F5F8]">{effectivePosX}%</span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      disabled={positionScope === "selected" && !targetCue}
                      value={effectivePosX}
                      onChange={(e) => updateCaptionPosition({ positionX: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] disabled:opacity-40"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11.5px] mb-1">
                      <span className="text-[#94A0B4]">Vertical (Y)</span>
                      <span className="font-mono tabular-nums text-[#F3F5F8]">{effectivePosY}%</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={92}
                      disabled={positionScope === "selected" && !targetCue}
                      value={effectivePosY}
                      onChange={(e) => updateCaptionPosition({ positionY: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] disabled:opacity-40"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#94A0B4]">Outline Stroke</span>
                    <span className="font-mono tabular-nums text-[#F3F5F8]">{project.style.strokeWidth}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={14}
                    value={project.style.strokeWidth}
                    onChange={(e) => updateStyle({ strokeWidth: Number(e.target.value) })}
                    className="w-full accent-[#F59E0B]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#94A0B4]">Background Box Opacity</span>
                    <span className="font-mono tabular-nums text-[#F3F5F8]">
                      {Math.round(project.style.bgOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={Math.round(project.style.bgOpacity * 100)}
                    onChange={(e) => updateStyle({ bgOpacity: Number(e.target.value) / 100 })}
                    className="w-full accent-[#F59E0B]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#94A0B4]">Max Words Per Line</span>
                    <span className="font-mono tabular-nums text-[#F3F5F8]">{project.style.maxWordsPerLine}</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    value={project.style.maxWordsPerLine}
                    onChange={(e) => updateStyle({ maxWordsPerLine: Number(e.target.value) })}
                    className="w-full accent-[#F59E0B]"
                  />
                </div>

                <label className="flex items-center justify-between gap-2 text-[12.5px] text-[#F3F5F8] cursor-pointer">
                  <span>Uppercase English words</span>
                  <input
                    type="checkbox"
                    checked={project.style.uppercaseEnglish}
                    onChange={(e) => updateStyle({ uppercaseEnglish: e.target.checked })}
                    className="h-4 w-4 accent-[#F59E0B]"
                  />
                </label>
              </>
            )}

            {inspectorTab === "music" && (
              <MusicPanel
                videoDuration={project.duration}
                videoVolume={project.videoVolume ?? 1}
                onChangeVideoVolume={(vol) =>
                  onUpdateProject({ ...project, videoVolume: vol, updatedAt: Date.now() })
                }
                musicTrack={project.musicTrack}
                isProcessing={processingMusic}
                onUploadMusicFile={handleUploadMusicFile}
                onUpdateMusic={handleUpdateMusic}
                onRemixMusic={handleRemixMusic}
                onRemoveMusic={handleRemoveMusic}
              />
            )}

            {inspectorTab === "script" && (
              <>
                <div>
                  <label className="block text-[12px] font-medium text-[#94A0B4] mb-1.5">
                    Transcription Language Mode
                  </label>
                  <select
                    value={project.languageMode}
                    onChange={(e) =>
                      onUpdateProject({ ...project, languageMode: e.target.value as LanguageMode })
                    }
                    className="w-full rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-2 text-[13px] text-[#F3F5F8] focus:border-[#F59E0B] focus:outline-none"
                  >
                    <option value="singlish" className="bg-[#12151C]">Singlish (සිං + EN)</option>
                    <option value="sinhala" className="bg-[#12151C]">Sinhala Unicode</option>
                    <option value="english" className="bg-[#12151C]">English</option>
                    <option value="romanized" className="bg-[#12151C]">Romanized Singlish</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#94A0B4] mb-2">
                    Output Encoding (Unicode vs Legacy FM)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#12151C] border border-[#262D3B]">
                    <button
                      type="button"
                      onClick={() => updateStyle({ scriptMode: "unicode" })}
                      className={`rounded-md py-1.5 text-[12px] font-medium ${
                        project.style.scriptMode === "unicode"
                          ? "bg-[#1A1F2A] text-[#F3F5F8]"
                          : "text-[#94A0B4]"
                      }`}
                    >
                      Unicode
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStyle({ scriptMode: "fm" })}
                      className={`rounded-md py-1.5 text-[12px] font-medium ${
                        project.style.scriptMode === "fm"
                          ? "bg-[#1A1F2A] text-[#F3F5F8]"
                          : "text-[#94A0B4]"
                      }`}
                    >
                      FM Legacy
                    </button>
                  </div>
                  <p className="mt-2 text-[12px] text-[#94A0B4] leading-relaxed">
                    Use <strong>Unicode</strong> for direct video exports and YouTube. Switch to <strong>FM Legacy</strong> to copy FM Abhaya text for Premiere Pro, After Effects, or Photoshop.
                  </p>
                </div>

                <div className="rounded-lg border border-[#262D3B] bg-[#12151C] p-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[12px] font-medium text-[#F3F5F8]">
                      FM Abhaya Output Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const fm = buildPlainTranscript(project.captions, true);
                        navigator.clipboard.writeText(fm);
                        setCopiedFm(true);
                        notify("Copied FM-encoded transcript.", "success");
                        setTimeout(() => setCopiedFm(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#F59E0B] hover:text-[#FBBF24]"
                    >
                      {copiedFm ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedFm ? "Copied" : "Copy FM"}</span>
                    </button>
                  </div>
                  <p className="font-mono text-[11.5px] text-[#94A0B4] max-h-36 overflow-y-auto whitespace-pre-wrap break-words">
                    {activeCue
                      ? unicodeToFM(activeCue.text)
                      : project.captions[0]
                        ? unicodeToFM(project.captions[0].text)
                        : "No captions yet."}
                  </p>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* BOTTOM MULTI-TRACK TIMELINE (Captions + Separate Background Music Track) */}
      <div className="shrink-0 border-t border-[#262D3B] bg-[#12151C] px-4 pt-3 pb-2.5 select-none">
        <div className="flex items-stretch gap-2">
          {/* Left Track Labels Column */}
          <div className="w-20 shrink-0 flex flex-col gap-1.5">
            {/* Spacer matching time ruler height */}
            <div className="h-5" />
            <div className="h-10 flex items-center text-[11px] font-medium text-[#94A0B4] truncate">
              Captions
            </div>
            <button
              type="button"
              onClick={() => setInspectorTab("music")}
              className={`${project.musicTrack ? "h-9" : "h-8"} inline-flex items-center gap-1 text-[11px] font-medium text-[#94A0B4] hover:text-[#F3F5F8] truncate`}
            >
              <Music className="h-3 w-3 text-emerald-400 shrink-0" />
              <span>Music</span>
            </button>
          </div>

          {/* Right Tracks + Shared Interactive Playhead Overlay */}
          <div ref={timelineRef} className="relative flex-1 flex flex-col gap-1.5 min-w-0">
            {/* Click-and-drag Time Ruler */}
            <div
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
              title="Click or drag to scrub timeline"
              className="relative h-5 flex items-end justify-between text-[10.5px] font-mono tabular-nums text-[#667287] cursor-pointer touch-none border-b border-[#262D3B]/70 pb-0.5"
            >
              <span>00:00.0</span>
              <span>{formatClock(project.duration * 0.25)}</span>
              <span>{formatClock(project.duration * 0.5)}</span>
              <span>{formatClock(project.duration * 0.75)}</span>
              <span>{formatClock(project.duration)}</span>
            </div>

            {/* Track 1: Captions */}
            <div
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
              className="relative h-10 rounded-md border border-[#262D3B] bg-[#0B0D11] overflow-hidden cursor-pointer touch-none"
            >
              {project.captions.map((cue) => {
                const left = `${(cue.start / Math.max(0.5, project.duration)) * 100}%`;
                const width = `${Math.max(1.2, ((cue.end - cue.start) / Math.max(0.5, project.duration)) * 100)}%`;
                const isCurrent = activeCue?.id === cue.id;
                return (
                  <button
                    key={cue.id}
                    type="button"
                    title={cue.text}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCueId(cue.id);
                      seekTo(cue.start + 0.05);
                    }}
                    style={{ left, width }}
                    className={`absolute top-1.5 bottom-1.5 rounded border px-1.5 text-left text-[10.5px] truncate transition-colors ${
                      isCurrent
                        ? "bg-[#F59E0B]/25 border-[#F59E0B] text-[#F3F5F8]"
                        : "bg-[#1A1F2A] border-[#353E52] text-[#94A0B4] hover:text-[#F3F5F8]"
                    }`}
                  >
                    {cue.text}
                  </button>
                );
              })}
            </div>

            {/* Track 2: Background Music (Separate Audio Track with Waveform, Remix Cuts & Fade Ramps) */}
            {project.musicTrack ? (
              <div
                onPointerDown={handleTimelinePointerDown}
                onPointerMove={handleTimelinePointerMove}
                onPointerUp={handleTimelinePointerUp}
                onPointerCancel={handleTimelinePointerUp}
                className={`relative h-9 rounded-md border overflow-hidden cursor-pointer touch-none ${
                  project.musicTrack.muted
                    ? "border-[#262D3B] bg-[#0B0D11]/60 opacity-60"
                    : "border-emerald-500/40 bg-emerald-950/20"
                }`}
              >
                {/* Waveform bars */}
                <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-1">
                  {project.musicTrack.waveformPeaks.map((peak, i) => (
                    <div
                      key={i}
                      style={{ height: `${Math.max(10, Math.round(peak * 82))}%` }}
                      className={`flex-1 rounded-sm ${
                        project.musicTrack?.muted ? "bg-[#353E52]" : "bg-emerald-400/45"
                      }`}
                    />
                  ))}
                </div>

                {/* Fade-in visual ramp */}
                {project.musicTrack.fadeIn > 0.05 && (
                  <div
                    style={{
                      width: `${Math.min(48, (project.musicTrack.fadeIn / Math.max(0.5, project.duration)) * 100)}%`,
                      clipPath: "polygon(0 0, 100% 0, 0 100%)",
                    }}
                    className="pointer-events-none absolute left-0 top-0 bottom-0 bg-[#0B0D11]/65"
                  />
                )}

                {/* Fade-out visual ramp */}
                {project.musicTrack.fadeOut > 0.05 && (
                  <div
                    style={{
                      width: `${Math.min(48, (project.musicTrack.fadeOut / Math.max(0.5, project.duration)) * 100)}%`,
                      clipPath: "polygon(0 0, 100% 0, 100% 100%)",
                    }}
                    className="pointer-events-none absolute right-0 top-0 bottom-0 bg-[#0B0D11]/65"
                  />
                )}

                {/* Auto-remix cut/loop markers */}
                {project.musicTrack.cutPointsSec.map((cutSec, i) => (
                  <div
                    key={`${cutSec}-${i}`}
                    title={`Auto-remix stitch at ${formatClock(cutSec)}`}
                    style={{ left: `${Math.min(99, (cutSec / Math.max(0.5, project.duration)) * 100)}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 border-l border-dashed border-[#F59E0B]/85"
                  />
                ))}

                {/* Track label */}
                <div className="pointer-events-none absolute left-2 top-0.5 flex items-center gap-2 text-[10px] font-mono text-emerald-100/90 drop-shadow">
                  <span className="truncate max-w-[180px]">{project.musicTrack.name}</span>
                  <span className="text-emerald-300/80">
                    {project.musicTrack.muted ? "MUTED" : `${Math.round(project.musicTrack.volume * 100)}%`}
                  </span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setInspectorTab("music")}
                className="h-8 rounded-md border border-dashed border-[#262D3B] bg-[#0B0D11]/60 px-3 text-left text-[11px] text-[#667287] hover:border-[#F59E0B]/60 hover:text-[#94A0B4] transition-colors"
              >
                + Add background music track (MP3, WAV, M4A, or video file)
              </button>
            )}

            {/* Shared Playhead Line + Easy-Grab Top Handle */}
            <div
              style={{
                left: `${Math.max(0, Math.min(100, (currentTime / Math.max(0.5, project.duration)) * 100))}%`,
              }}
              className="pointer-events-none absolute top-0 bottom-0 z-20"
            >
              {/* Continuous crisp playhead line spanning ruler + all tracks */}
              <div
                className={`absolute top-4 bottom-0 -translate-x-1/2 transition-colors ${
                  isScrubbingTimeline
                    ? "w-[2px] bg-[#FDE047] shadow-[0_0_8px_rgba(245,158,11,0.75)]"
                    : "w-[2px] bg-[#F59E0B]"
                }`}
              />

              {/* Generous interactive top handle (pointer-events enabled, unclipped) */}
              <div
                role="slider"
                tabIndex={0}
                aria-label="Timeline playhead"
                aria-valuemin={0}
                aria-valuemax={Number(project.duration.toFixed(1))}
                aria-valuenow={Number(currentTime.toFixed(1))}
                title="Drag to scrub timeline"
                onPointerDown={handleTimelinePointerDown}
                onPointerMove={handleTimelinePointerMove}
                onPointerUp={handleTimelinePointerUp}
                onPointerCancel={handleTimelinePointerUp}
                onKeyDown={handlePlayheadKeyDown}
                className="pointer-events-auto group absolute -top-2 left-0 -translate-x-1/2 flex h-7 w-7 items-start justify-center cursor-grab active:cursor-grabbing touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE047] rounded"
              >
                {isScrubbingTimeline && (
                  <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 rounded bg-[#0B0D11] border border-[#F59E0B] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#F3F5F8] shadow-lg whitespace-nowrap">
                    {formatClock(currentTime)}
                  </div>
                )}
                <div
                  className={`flex flex-col items-center transition-transform ${
                    isScrubbingTimeline
                      ? "scale-115"
                      : "group-hover:scale-110"
                  }`}
                >
                  <div
                    className={`flex h-4 w-4 items-center justify-center rounded-t-[4px] rounded-b-[1px] shadow-md transition-colors ${
                      isScrubbingTimeline
                        ? "bg-[#FDE047]"
                        : "bg-[#F59E0B] group-hover:bg-[#FBBF24]"
                    }`}
                  >
                    <div className="h-2 w-[2px] rounded-full bg-[#0B0D11]/65" />
                  </div>
                  <div
                    className={`h-0 w-0 border-l-[8px] border-r-[8px] border-t-[6px] border-l-transparent border-r-transparent transition-colors ${
                      isScrubbingTimeline
                        ? "border-t-[#FDE047]"
                        : "border-t-[#F59E0B] group-hover:border-t-[#FBBF24]"
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* EXPORT MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#353E52] bg-[#12151C] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#262D3B] pb-4">
              <div>
                <h3 className="text-[18px] font-bold text-[#F3F5F8]">Export Project</h3>
                <p className="mt-1 text-[13px] text-[#94A0B4]">
                  Unlimited free exports · Zero watermarks · Rendered locally
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (exporting) exportAbortRef.current?.abort();
                  onCloseExportModal();
                }}
                aria-label="Close export modal"
                className="rounded-md p-1.5 text-[#94A0B4] hover:bg-[#1A1F2A] hover:text-[#F3F5F8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              {/* Burned-in Video Export */}
              <div className="rounded-lg border border-[#262D3B] bg-[#0B0D11] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-semibold text-[#F3F5F8]">
                      Burned-in Video with Karaoke Captions
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#94A0B4]">
                      Aspect {project.aspectRatio} · Duration {formatClock(project.duration)}
                    </p>
                  </div>
                  <select
                    value={exportRes}
                    disabled={exporting}
                    onChange={(e) => setExportRes(e.target.value as "1080p" | "720p")}
                    className="rounded-md border border-[#262D3B] bg-[#12151C] px-2.5 py-1.5 text-[12.5px] text-[#F3F5F8]"
                  >
                    <option value="1080p">1080p Full HD</option>
                    <option value="720p">720p HD</option>
                  </select>
                </div>

                {exporting ? (
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between text-[12px] font-mono tabular-nums text-[#94A0B4]">
                      <span>Rendering video frames...</span>
                      <span>{exportProgress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#1A1F2A] overflow-hidden">
                      <div
                        className="h-full bg-[#F59E0B] transition-all duration-150"
                        style={{ width: `${exportProgress}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => exportAbortRef.current?.abort()}
                      className="text-[12px] text-rose-400 hover:text-rose-300"
                    >
                      Cancel export
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleExportVideo}
                    className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#F59E0B] px-4 py-2.5 text-[13.5px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24] transition-colors"
                  >
                    <Download className="h-4 w-4" />
                    <span>Render &amp; Download Video</span>
                  </button>
                )}
              </div>

              {/* Subtitle & Transcript Files */}
              <div>
                <p className="text-[12.5px] font-medium text-[#94A0B4] mb-2.5">
                  Subtitle &amp; Transcript Files
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        buildSrt(project.captions, false),
                        `${sanitizeFilename(project.title)}-unicode.srt`
                      );
                      notify("Downloaded Unicode SRT file.", "success");
                    }}
                    className="flex items-center justify-between rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3.5 py-2.5 text-[13px] text-[#F3F5F8] hover:border-[#353E52]"
                  >
                    <span>SRT (Unicode)</span>
                    <Download className="h-3.5 w-3.5 text-[#94A0B4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        buildSrt(project.captions, true),
                        `${sanitizeFilename(project.title)}-fm-abhaya.srt`
                      );
                      notify("Downloaded Legacy FM Abhaya SRT file.", "success");
                    }}
                    className="flex items-center justify-between rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3.5 py-2.5 text-[13px] text-[#F3F5F8] hover:border-[#353E52]"
                  >
                    <span>SRT (FM Legacy)</span>
                    <Download className="h-3.5 w-3.5 text-[#94A0B4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        buildVtt(project.captions, false),
                        `${sanitizeFilename(project.title)}.vtt`
                      );
                      notify("Downloaded WebVTT file.", "success");
                    }}
                    className="flex items-center justify-between rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3.5 py-2.5 text-[13px] text-[#F3F5F8] hover:border-[#353E52]"
                  >
                    <span>WebVTT (.vtt)</span>
                    <Download className="h-3.5 w-3.5 text-[#94A0B4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        buildAss(project.captions, {
                          title: project.title,
                          primaryColor: project.style.textColor,
                          highlightColor: project.style.highlightColor,
                          outlineColor: project.style.strokeColor,
                          useFM: false,
                        }),
                        `${sanitizeFilename(project.title)}-karaoke.ass`
                      );
                      notify("Downloaded styled karaoke ASS file.", "success");
                    }}
                    className="flex items-center justify-between rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3.5 py-2.5 text-[13px] text-[#F3F5F8] hover:border-[#353E52]"
                  >
                    <span>ASS Karaoke (.ass)</span>
                    <Download className="h-3.5 w-3.5 text-[#94A0B4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        buildAss(project.captions, {
                          title: project.title,
                          primaryColor: project.style.textColor,
                          highlightColor: project.style.highlightColor,
                          outlineColor: project.style.strokeColor,
                          useFM: true,
                        }),
                        `${sanitizeFilename(project.title)}-karaoke-fm.ass`
                      );
                      notify("Downloaded FM Legacy karaoke ASS file.", "success");
                    }}
                    className="flex items-center justify-between rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3.5 py-2.5 text-[13px] text-[#F3F5F8] hover:border-[#353E52]"
                  >
                    <span>ASS (FM Legacy)</span>
                    <Download className="h-3.5 w-3.5 text-[#94A0B4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        buildPlainTranscript(project.captions, project.style.scriptMode === "fm"),
                        `${sanitizeFilename(project.title)}-${project.style.scriptMode}.txt`
                      );
                      notify("Downloaded plain transcript.", "success");
                    }}
                    className="flex items-center justify-between rounded-lg border border-[#262D3B] bg-[#1A1F2A] px-3.5 py-2.5 text-[13px] text-[#F3F5F8] hover:border-[#353E52]"
                  >
                    <span>Transcript (.txt)</span>
                    <Download className="h-3.5 w-3.5 text-[#94A0B4]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
