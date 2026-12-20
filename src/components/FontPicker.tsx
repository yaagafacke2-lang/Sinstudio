import React, { useEffect, useRef, useState } from "react";
import { Upload, Trash2, Loader2 } from "lucide-react";
import { FontOption, STUDIO_FONTS } from "../data/presets";
import { deleteMediaBlob, getMediaBlob, putMediaBlob } from "../lib/storage";

const CUSTOM_FONTS_KEY = "sinstudio_custom_fonts_v1";
const MAX_FONT_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_EXT_RE = /\.(ttf|otf|woff2?)$/i;

export interface CustomFontMeta {
  id: string;
  label: string;
  cssName: string;
  family: string;
  blobId: string;
}

const loadedCustomIds = new Set<string>();
let customFontsLoadPromise: Promise<CustomFontMeta[]> | null = null;

function readCustomFontMeta(): CustomFontMeta[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FONTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomFontMeta =>
        item &&
        typeof item.id === "string" &&
        typeof item.label === "string" &&
        typeof item.cssName === "string" &&
        typeof item.family === "string" &&
        typeof item.blobId === "string" &&
        /^[a-zA-Z0-9_-]+$/.test(item.cssName)
    );
  } catch {
    return [];
  }
}

function writeCustomFontMeta(list: CustomFontMeta[]): void {
  try {
    localStorage.setItem(CUSTOM_FONTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota issues quietly
  }
}

async function registerFontFace(cssName: string, buffer: ArrayBuffer): Promise<void> {
  const face = new FontFace(cssName, buffer);
  const loaded = await face.load();
  document.fonts.add(loaded);
}

/**
 * Loads all user-uploaded custom fonts from IndexedDB and registers them with
 * the browser FontFace API so saved projects render accurately on load/export.
 */
export function loadAndRegisterCustomFonts(): Promise<CustomFontMeta[]> {
  if (customFontsLoadPromise) return customFontsLoadPromise;
  customFontsLoadPromise = (async () => {
    const metas = readCustomFontMeta();
    const valid: CustomFontMeta[] = [];
    for (const meta of metas) {
      if (loadedCustomIds.has(meta.id)) {
        valid.push(meta);
        continue;
      }
      try {
        const blob = await getMediaBlob(meta.blobId);
        if (!blob) continue;
        const buffer = await blob.arrayBuffer();
        await registerFontFace(meta.cssName, buffer);
        loadedCustomIds.add(meta.id);
        valid.push(meta);
      } catch {
        // Skip corrupted or unreadable custom font entry
      }
    }
    if (valid.length !== metas.length) {
      writeCustomFontMeta(valid);
    }
    return valid;
  })();
  return customFontsLoadPromise;
}

interface FontPickerProps {
  value: string;
  disabled?: boolean;
  onChange: (family: string) => void;
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

const GROUP_CONFIG: Array<{
  category: FontOption["category"];
  title: string;
  subtitle: string;
}> = [
  {
    category: "Sinhala Display",
    title: "Sinhala Display",
    subtitle: "Big words & hooks",
  },
  {
    category: "Sinhala Clean",
    title: "Sinhala Clean",
    subtitle: "Small lines & plain captions",
  },
  {
    category: "English",
    title: "English",
    subtitle: "Bold titles & mixed captions",
  },
];

function extractFontLabel(filename: string): string {
  const base = filename.replace(ALLOWED_EXT_RE, "").replace(/[_-]+/g, " ").trim();
  return (base || "Custom Font").slice(0, 28);
}

function matchesActiveFont(currentValue: string, optionFamily: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/["'\s]+/g, "");
  return norm(currentValue) === norm(optionFamily);
}

export function FontPicker({ value, disabled = false, onChange, notify }: FontPickerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customFonts, setCustomFonts] = useState<CustomFontMeta[]>(() => readCustomFontMeta());
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    loadAndRegisterCustomFonts().then((list) => {
      if (active) setCustomFonts(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectFont = (family: string) => {
    if (disabled) return;
    onChange(family);
    const primary = family.split(",")[0]?.trim();
    if (primary && typeof document !== "undefined" && document.fonts?.load) {
      document.fonts.load(`700 40px ${primary}`).catch(() => {});
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_EXT_RE.test(file.name)) {
      notify("Please upload a .ttf, .otf, .woff, or .woff2 font file.", "error");
      return;
    }
    if (file.size > MAX_FONT_BYTES) {
      notify("Font file must be 8 MB or smaller.", "error");
      return;
    }

    setUploading(true);
    try {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const cssName = `CustomFont_${id}`;
      const blobId = `font_${id}`;
      const buffer = await file.arrayBuffer();

      await registerFontFace(cssName, buffer.slice(0));
      await putMediaBlob(blobId, new Blob([buffer], { type: file.type || "font/ttf" }));
      loadedCustomIds.add(id);

      const meta: CustomFontMeta = {
        id,
        label: extractFontLabel(file.name),
        cssName,
        family: `"${cssName}", "Noto Sans Sinhala", sans-serif`,
        blobId,
      };

      const next = [...readCustomFontMeta(), meta];
      writeCustomFontMeta(next);
      customFontsLoadPromise = Promise.resolve(next);
      setCustomFonts(next);
      onChange(meta.family);
      notify(`Loaded custom font "${meta.label}".`, "success");
    } catch {
      notify("Could not load that font file. Try a valid .ttf, .otf, or .woff2 file.", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteCustom = async (e: React.MouseEvent, meta: CustomFontMeta) => {
    e.stopPropagation();
    try {
      await deleteMediaBlob(meta.blobId);
    } catch {
      // Remove metadata even if blob is already missing
    }
    loadedCustomIds.delete(meta.id);
    const next = customFonts.filter((item) => item.id !== meta.id);
    writeCustomFontMeta(next);
    customFontsLoadPromise = Promise.resolve(next);
    setCustomFonts(next);

    if (matchesActiveFont(value, meta.family)) {
      onChange(STUDIO_FONTS[0].family);
    }
    notify(`Removed "${meta.label}".`, "info");
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[12px] font-medium text-[#94A0B4]">
          Sinhala &amp; English Font
        </label>
        <input
          ref={fileInputRef}
          type="file"
          accept=".ttf,.otf,.woff,.woff2"
          onChange={handleUpload}
          className="hidden"
        />
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#262D3B] bg-[#1A1F2A] px-2.5 py-1 text-[11px] font-medium text-[#F3F5F8] hover:border-[#F59E0B] hover:text-[#F59E0B] transition-colors disabled:opacity-40 whitespace-nowrap"
        >
          {uploading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Upload className="h-3 w-3" />
          )}
          Upload Font
        </button>
      </div>

      {GROUP_CONFIG.map(({ category, title, subtitle }) => {
        const fonts = STUDIO_FONTS.filter((f) => f.category === category);
        return (
          <div key={category} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#CBD5E1]">{title}</span>
              <span className="text-[10px] text-[#64748B] truncate">{subtitle}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {fonts.map((font) => {
                const active = matchesActiveFont(value, font.family);
                return (
                  <button
                    key={font.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectFont(font.family)}
                    className={`group flex flex-col items-center justify-center rounded-lg border px-2 py-2.5 text-center transition-colors disabled:opacity-40 ${
                      active
                        ? "border-[#F59E0B] bg-[#F59E0B]/12 text-[#F3F5F8]"
                        : "border-[#262D3B] bg-[#12151C] text-[#CBD5E1] hover:border-[#3A4458] hover:bg-[#171B24]"
                    }`}
                  >
                    <span
                      className={`leading-tight ${
                        category === "English" ? "text-[22px] font-bold" : "text-[20px] font-bold"
                      } ${active ? "text-white" : "text-[#E2E8F0]"}`}
                      style={{ fontFamily: font.family }}
                    >
                      {font.sample}
                    </span>
                    <span
                      className={`mt-1 w-full truncate text-[10px] font-medium ${
                        active ? "text-[#FBBF24]" : "text-[#94A0B4] group-hover:text-[#CBD5E1]"
                      }`}
                    >
                      {font.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* User-uploaded custom fonts */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#CBD5E1]">
            My Fonts {customFonts.length > 0 ? `(${customFonts.length})` : ""}
          </span>
          <span className="text-[10px] text-[#64748B]">.ttf / .otf / .woff2</span>
        </div>

        {customFonts.length > 0 ? (
          <div className="grid grid-cols-2 gap-1.5">
            {customFonts.map((font) => {
              const active = matchesActiveFont(value, font.family);
              return (
                <div
                  key={font.id}
                  className={`group relative flex flex-col items-center justify-center rounded-lg border px-2 py-2.5 text-center transition-colors ${
                    active
                      ? "border-[#F59E0B] bg-[#F59E0B]/12 text-[#F3F5F8]"
                      : "border-[#262D3B] bg-[#12151C] text-[#CBD5E1] hover:border-[#3A4458] hover:bg-[#171B24]"
                  }`}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectFont(font.family)}
                    className="flex w-full flex-col items-center disabled:opacity-40"
                  >
                    <span
                      className={`text-[18px] font-bold leading-tight ${
                        active ? "text-white" : "text-[#E2E8F0]"
                      }`}
                      style={{ fontFamily: font.family }}
                    >
                      අදම / Aa
                    </span>
                    <span
                      className={`mt-1 w-full truncate text-[10px] font-medium ${
                        active ? "text-[#FBBF24]" : "text-[#94A0B4] group-hover:text-[#CBD5E1]"
                      }`}
                    >
                      {font.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${font.label}`}
                    onClick={(e) => handleDeleteCustom(e, font)}
                    className="absolute right-1 top-1 rounded p-1 text-[#64748B] opacity-0 hover:bg-[#262D3B] hover:text-rose-400 focus:opacity-100 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-[#262D3B] bg-[#0F1218] px-2.5 py-2 text-[11px] leading-relaxed text-[#64748B]">
            Own proprietary packs (like SN 01–SN 21, FM/ISI, or Larken Bold)? Upload them above to use locally in previews and exports.
          </p>
        )}
      </div>
    </div>
  );
}
