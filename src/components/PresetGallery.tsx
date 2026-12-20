import React, { useEffect, useMemo, useRef, useState } from "react";
import { Flower2, Loader2, Sparkles, Star } from "lucide-react";
import { CaptionCue, CaptionStyle } from "../types";
import { PresetCategory, STYLE_PRESETS, StylePreset } from "../data/presets";
import { drawCaptionOverlay } from "../lib/mediaEngine";

const FAVORITES_KEY = "sinstudio_favorite_presets_v1";

type FilterTab = "all" | PresetCategory | "saved";

interface PresetGalleryProps {
  activePresetId: string;
  autoStyling: boolean;
  canAutoStyle: boolean;
  onAutoStyle: () => void;
  onSelectPreset: (preset: StylePreset) => void;
}

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function getPreviewTypographyStyle(s: CaptionStyle, compact = false): React.CSSProperties {
  const glow = s.glowColor || s.highlightColor;
  const effect = s.textEffect ?? "none";
  const intensity = Math.max(0.2, Math.min(1, (s.effectIntensity ?? 70) / 100));

  const style: React.CSSProperties = {
    fontFamily: s.fontFamily,
    fontWeight: s.fontWeight,
    fontStyle: s.fontStyle ?? "normal",
    color: s.textColor,
    letterSpacing: s.letterSpacing ? `${Math.min(2.5, s.letterSpacing * 0.5)}px` : undefined,
    lineHeight: 1.12,
  };

  if (effect === "neon-glow") {
    const r1 = compact ? 6 : 10 * intensity + 4;
    const r2 = compact ? 12 : 20 * intensity + 6;
    style.textShadow = `0 0 ${r1.toFixed(0)}px ${glow}, 0 0 ${r2.toFixed(0)}px ${glow}`;
  } else if (effect === "hard-shadow") {
    style.textShadow = compact
      ? "1.5px 1.5px 0 rgba(0,0,0,0.92)"
      : "2.5px 2.5px 0 rgba(0,0,0,0.92)";
  } else if (effect === "glitch") {
    style.textShadow = compact
      ? "-1.5px 0 #06B6D4, 1.5px 0 #F43F5E"
      : "-2px 0 #06B6D4, 2px 0 #F43F5E";
  } else if (effect === "metallic-gold") {
    style.backgroundImage = "linear-gradient(180deg, #FFF7C2 0%, #FACC15 45%, #B45309 100%)";
    style.WebkitBackgroundClip = "text";
    style.backgroundClip = "text";
    style.color = "transparent";
  } else if (effect === "chrome") {
    style.backgroundImage = "linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 45%, #64748B 100%)";
    style.WebkitBackgroundClip = "text";
    style.backgroundClip = "text";
    style.color = "transparent";
  } else if (effect === "gradient-sunset") {
    style.backgroundImage = "linear-gradient(90deg, #FDE047 0%, #FB923C 50%, #F43F5E 100%)";
    style.WebkitBackgroundClip = "text";
    style.backgroundClip = "text";
    style.color = "transparent";
  } else if (effect === "light-sweep") {
    style.textShadow = `0 0 ${compact ? 6 : 12}px ${glow}`;
  }

  return style;
}

function getPreviewPlateStyle(s: CaptionStyle): React.CSSProperties | undefined {
  if (!s.bgGradient && !s.bgBorderColor && s.bgOpacity <= 0.05) return undefined;
  const radiusMult = s.bgRadius ?? 0.26;
  return {
    background: s.bgGradient
      ? `linear-gradient(90deg, ${s.bgGradient[0]}, ${s.bgGradient[1]})`
      : s.bgColor || "#0B0D11",
    border: s.bgBorderColor
      ? `${Math.max(1, Math.min(2.5, (s.bgBorderWidth ?? 2) * 0.65))}px solid ${s.bgBorderColor}`
      : undefined,
    borderRadius: radiusMult >= 1 ? "9999px" : `${Math.max(4, Math.round(radiusMult * 18))}px`,
    opacity: s.bgGradient ? 0.98 : Math.max(0.55, s.bgOpacity),
    padding: radiusMult >= 1 ? "4px 12px" : "3px 8px",
  };
}

function HoverCanvasPreview({ preset }: { preset: StylePreset }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = 220;
    const height = 104;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isMotionStacked = preset.category === "motion" && Boolean(preset.previewAccent);
    const wordsText = isMotionStacked
      ? [preset.previewText, preset.previewAccent!]
      : [preset.previewText];

    const loopDur = 2.05;
    const cueDur = 1.75;
    const wordStep = cueDur / wordsText.length;

    const syntheticCue: CaptionCue = {
      id: `preview-${preset.id}`,
      start: 0,
      end: cueDur,
      text: wordsText.join(" "),
      positionX: 50,
      positionY: 52,
      words: wordsText.map((word, idx) => ({
        word,
        start: idx * wordStep,
        end: (idx + 1) * wordStep,
      })),
    };

    const speed = Math.max(1.05, preset.style.animationSpeed ?? 1);
    const previewStyle: CaptionStyle = {
      ...preset.style,
      positionX: 50,
      positionY: 52,
      fontSize: isMotionStacked ? 165 : preset.style.fontSize <= 48 ? 175 : 210,
      maxWordsPerLine: isMotionStacked ? 1 : 4,
      lineHeight: 1.15,
      animationSpeed: speed,
    };

    let rafId = 0;
    const startedAt = performance.now();

    const renderFrame = (now: number) => {
      const elapsedSec = ((now - startedAt) / 1000) % loopDur;
      ctx.clearRect(0, 0, width, height);
      drawCaptionOverlay(
        ctx,
        width,
        height,
        syntheticCue,
        Math.min(cueDur - 0.01, elapsedSec),
        previewStyle
      );
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [preset]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

function PresetCard({
  preset,
  active,
  isFavorite,
  onSelect,
  onToggleFavorite,
}: {
  preset: StylePreset;
  active: boolean;
  isFavorite: boolean;
  onSelect: () => void;
  onToggleFavorite: (e: React.MouseEvent) => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const s = preset.style;
  const plateStyle = getPreviewPlateStyle(s);
  const textStyle = getPreviewTypographyStyle(s, false);
  const compactStyle = getPreviewTypographyStyle(s, true);
  const isMotion = preset.category === "motion";
  const accentColor = s.highlightColor;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative flex flex-col rounded-xl border p-2 text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
        active
          ? "border-[#F59E0B] bg-[#F59E0B]/10"
          : "border-[#262D3B] bg-[#12151C] hover:border-[#353E52] hover:bg-[#161B24]"
      }`}
    >
      {/* Live styled mini preview box */}
      <div className="relative h-[64px] w-full rounded-lg bg-[#090B10] border border-[#1E2430] flex flex-col items-center justify-center overflow-hidden px-1.5">
        {preset.previewSpark === "blossom" && (
          <Flower2 className="pointer-events-none absolute left-1.5 top-1.5 h-3.5 w-3.5 text-pink-300 drop-shadow-[0_0_5px_rgba(244,114,182,0.8)]" />
        )}
        {preset.previewSpark === "spark" && (
          <Sparkles
            className="pointer-events-none absolute left-1.5 top-1.5 h-3 w-3"
            style={{ color: s.highlightColor }}
          />
        )}

        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? `Remove ${preset.name} from saved presets` : `Save ${preset.name} preset`}
          className="absolute right-1 top-1 z-10 rounded p-1 text-[#667287] hover:text-[#F59E0B] hover:bg-[#12151C]/80 transition-colors"
        >
          <Star
            className={`h-3.5 w-3.5 ${isFavorite ? "fill-[#F59E0B] text-[#F59E0B]" : ""}`}
          />
        </button>

        {isHovered ? (
          <HoverCanvasPreview preset={preset} />
        ) : (
          <div style={plateStyle} className="inline-flex flex-col items-center justify-center max-w-full">
            {isMotion && preset.previewAccent ? (
              <>
                <span
                  style={{
                    fontFamily: s.fontFamily,
                    fontWeight: 800,
                    fontStyle: s.fontStyle ?? "normal",
                    color: accentColor,
                    textShadow:
                      s.textEffect === "neon-glow" || s.textEffect === "light-sweep"
                        ? `0 0 10px ${s.glowColor || accentColor}`
                        : undefined,
                  }}
                  className="text-[12px] leading-none truncate max-w-full"
                >
                  {preset.previewText}
                </span>
                <span
                  style={{
                    ...textStyle,
                    fontSize: "14px",
                    letterSpacing: s.letterSpacing ? `${Math.min(3, s.letterSpacing * 0.6)}px` : undefined,
                  }}
                  className="mt-0.5 leading-none truncate max-w-full"
                >
                  {preset.previewAccent}
                </span>
              </>
            ) : (
              <span
                style={
                  s.ringColor
                    ? {
                        border: `2px solid ${s.ringColor}`,
                        borderRadius: "9999px",
                        padding: "3px 12px",
                        boxShadow: `0 0 8px ${s.ringColor}`,
                      }
                    : undefined
                }
                className="relative inline-flex flex-col items-center max-w-full"
              >
                <span className="inline-flex items-center gap-0.5 max-w-full">
                  <span
                    style={{
                      ...textStyle,
                      fontSize: s.fontSize <= 48 ? "12px" : s.fontSize >= 64 ? "16px" : "14px",
                    }}
                    className="truncate max-w-[100px]"
                  >
                    {preset.previewText}
                  </span>
                  {s.cursorBar && (
                    <span
                      className="inline-block h-3.5 w-[2px] rounded-full shrink-0"
                      style={{
                        backgroundColor: s.glowColor || s.highlightColor,
                        boxShadow: `0 0 6px ${s.glowColor || s.highlightColor}`,
                      }}
                    />
                  )}
                </span>
                {s.accentBarColor && (
                  <span
                    style={{ backgroundColor: s.accentBarColor }}
                    className="mt-0.5 h-[2.5px] w-full rounded-full"
                  />
                )}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Preset Name */}
      <div className="mt-2 px-0.5 flex items-center justify-between gap-1">
        <span className="text-[12px] font-semibold text-[#F3F5F8] leading-tight truncate">
          {preset.name}
        </span>
      </div>

      {/* Sample text with that preset applied directly under the name */}
      <div className="mt-1 px-0.5 min-h-[20px] flex items-center overflow-hidden">
        <span
          style={{
            ...compactStyle,
            fontSize: "11px",
            ...(s.bgGradient
              ? {
                  background: `linear-gradient(90deg, ${s.bgGradient[0]}, ${s.bgGradient[1]})`,
                  color: s.textColor,
                  padding: "1px 6px",
                  borderRadius: s.bgRadius && s.bgRadius >= 1 ? "9999px" : "4px",
                }
              : s.bgBorderColor
                ? {
                    backgroundColor: s.bgColor,
                    border: `1px solid ${s.bgBorderColor}`,
                    color: s.textColor,
                    padding: "1px 6px",
                    borderRadius: s.bgRadius && s.bgRadius >= 1 ? "9999px" : "4px",
                  }
                : {}),
          }}
          className="truncate max-w-full"
        >
          {preset.previewAccent ? `${preset.previewText} ${preset.previewAccent}` : preset.previewText}
        </span>
      </div>
    </div>
  );
}

export function PresetGallery({
  activePresetId,
  autoStyling,
  canAutoStyle,
  onAutoStyle,
  onSelectPreset,
}: PresetGalleryProps) {
  const [filter, setFilter] = useState<FilterTab>("all");
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // ignore storage quota errors
    }
  }, [favorites]);

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const socialPresets = useMemo(() => STYLE_PRESETS.filter((p) => p.category === "social"), []);
  const motionPresets = useMemo(() => STYLE_PRESETS.filter((p) => p.category === "motion"), []);
  const studioStylePresets = useMemo(() => STYLE_PRESETS.filter((p) => p.category === "styles"), []);
  const corePresets = useMemo(() => STYLE_PRESETS.filter((p) => p.category === "core"), []);
  const savedPresets = useMemo(
    () => STYLE_PRESETS.filter((p) => favorites.includes(p.id)),
    [favorites]
  );

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: "all", label: "All" },
    { id: "styles", label: `Styles (${studioStylePresets.length})` },
    { id: "social", label: `Social (${socialPresets.length})` },
    { id: "motion", label: `Motion (${motionPresets.length})` },
    { id: "core", label: "Classic" },
    { id: "saved", label: favorites.length > 0 ? `Saved (${favorites.length})` : "Saved" },
  ];

  const renderSection = (title: string, items: StylePreset[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A0B4]">
            {title}
          </h4>
          <span className="text-[10.5px] font-mono tabular-nums text-[#667287]">
            {items.length}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {items.map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              active={activePresetId === preset.id}
              isFavorite={favorites.includes(preset.id)}
              onSelect={() => onSelectPreset(preset)}
              onToggleFavorite={(e) => toggleFavorite(preset.id, e)}
            />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* AI Auto-Style action */}
      <button
        type="button"
        onClick={onAutoStyle}
        disabled={autoStyling || !canAutoStyle}
        className="w-full text-left rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/10 hover:bg-[#F59E0B]/15 p-3 transition-colors disabled:opacity-45"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#F59E0B]">
            {autoStyling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{autoStyling ? "Designing captions..." : "AI Auto-Style"}</span>
          </span>
          <span className="text-[10.5px] font-mono text-[#F59E0B]/80 whitespace-nowrap">
            Auto-Pick
          </span>
        </div>
        <p className="mt-1 text-[11.5px] text-[#94A0B4] leading-snug">
          Picks safe positions, fonts, effects, and animations across your captions.
        </p>
      </button>

      {/* Category Filter Row */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#262D3B]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              filter === tab.id
                ? "bg-[#F59E0B] text-[#0B0D11]"
                : "text-[#94A0B4] hover:text-[#F3F5F8]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filtered Preset Grids */}
      {filter === "all" && (
        <div className="space-y-4">
          {renderSection("Styles", studioStylePresets)}
          {renderSection("Motion", motionPresets)}
          {renderSection("Social", socialPresets)}
          {renderSection("Classic", corePresets)}
        </div>
      )}

      {filter === "styles" && renderSection("Studio Styles", studioStylePresets)}
      {filter === "social" && renderSection("Social Presets", socialPresets)}
      {filter === "motion" && renderSection("Motion Presets", motionPresets)}
      {filter === "core" && renderSection("Classic Presets", corePresets)}

      {filter === "saved" &&
        (savedPresets.length > 0 ? (
          renderSection("Saved Presets", savedPresets)
        ) : (
          <div className="rounded-lg border border-dashed border-[#262D3B] bg-[#12151C] px-3 py-6 text-center text-[12px] text-[#94A0B4]">
            Click the star on any preset to save it here.
          </div>
        ))}
    </div>
  );
}
