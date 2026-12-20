import { useMemo, useState } from "react";
import { ArrowLeftRight, Copy, Check, Download, RotateCcw } from "lucide-react";
import { fmToUnicode, unicodeToFM } from "../lib/sinhalaConverter";
import { SAMPLE_CONVERTER_TEXTS } from "../data/presets";
import { downloadTextFile } from "../lib/subtitleUtils";

interface FontConverterProps {
  notify: (message: string, tone?: "success" | "error" | "info") => void;
}

export function FontConverter({ notify }: FontConverterProps) {
  const [direction, setDirection] = useState<"uni-to-fm" | "fm-to-uni">("uni-to-fm");
  const [input, setInput] = useState(SAMPLE_CONVERTER_TEXTS[0].unicode);
  const [previewSize, setPreviewSize] = useState(18);
  const [copied, setCopied] = useState(false);

  const output = useMemo(() => {
    return direction === "uni-to-fm" ? unicodeToFM(input) : fmToUnicode(input);
  }, [input, direction]);

  const swapDirection = () => {
    const nextDir = direction === "uni-to-fm" ? "fm-to-uni" : "uni-to-fm";
    setDirection(nextDir);
    setInput(output);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(output);
    setCopied(true);
    notify(
      direction === "uni-to-fm"
        ? "Copied FM Abhaya text — paste into Premiere, After Effects, or Photoshop."
        : "Copied Sinhala Unicode text.",
      "success"
    );
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0B0D11] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#262D3B] pb-4">
          <div>
            <h2 className="text-2xl font-bold text-[#F3F5F8]">
              Sinhala Unicode ⇄ FM Legacy Converter
            </h2>
            <p className="mt-1 text-[13.5px] text-[#94A0B4]">
              Convert mixed Singlish sentences instantaneously while keeping English words untouched. Ideal for Premiere Pro, After Effects, DaVinci Resolve, and Photoshop.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[12px] text-[#94A0B4]">
            <span>Text Size</span>
            <input
              type="range"
              min={14}
              max={30}
              value={previewSize}
              onChange={(e) => setPreviewSize(Number(e.target.value))}
              className="w-24 accent-[#F59E0B]"
            />
          </div>
        </div>

        {/* Sample quick-loaders */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-[#667287] mr-1">Samples:</span>
          {SAMPLE_CONVERTER_TEXTS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setDirection("uni-to-fm");
                setInput(s.unicode);
              }}
              className="rounded-lg border border-[#262D3B] bg-[#12151C] px-3 py-1.5 text-[12px] text-[#94A0B4] hover:text-[#F3F5F8] hover:border-[#353E52]"
            >
              {s.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setInput("")}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] text-[#667287] hover:text-[#F3F5F8]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>

        {/* Dual Conversion Panes */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-stretch">
          <div className="flex flex-col rounded-xl border border-[#262D3B] bg-[#12151C] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#262D3B] px-4 py-2.5 text-[12.5px] font-semibold text-[#F3F5F8]">
              <span>
                {direction === "uni-to-fm"
                  ? "Input · Sinhala Unicode"
                  : "Input · Legacy FM (FM Abhaya)"}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#667287]">
                {input.length} chars
              </span>
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={9}
              style={{ fontSize: `${previewSize}px` }}
              placeholder={
                direction === "uni-to-fm"
                  ? "මෙතන සිංහල Unicode හෝ Singlish type කරන්න..."
                  : "Paste FM Abhaya encoded text here..."
              }
              className={`flex-1 w-full resize-none bg-transparent p-4 leading-relaxed text-[#F3F5F8] placeholder:text-[#667287] focus:outline-none ${
                direction === "fm-to-uni" ? "font-mono" : ""
              }`}
            />
          </div>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={swapDirection}
              title="Swap conversion direction"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#353E52] bg-[#1A1F2A] text-[#F59E0B] hover:bg-[#212736] transition-colors"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col rounded-xl border border-[#262D3B] bg-[#12151C] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#262D3B] px-4 py-2.5 text-[12.5px] font-semibold text-[#F3F5F8]">
              <span>
                {direction === "uni-to-fm"
                  ? "Output · Legacy FM (FM Abhaya)"
                  : "Output · Sinhala Unicode"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      output,
                      direction === "uni-to-fm" ? "sinstudio-fm-abhaya.txt" : "sinstudio-unicode.txt"
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11.5px] text-[#94A0B4] hover:text-[#F3F5F8]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>TXT</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-md bg-[#F59E0B] px-2.5 py-1 text-[11.5px] font-semibold text-[#0B0D11] hover:bg-[#FBBF24]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>
            <textarea
              readOnly
              value={output}
              rows={9}
              style={{ fontSize: `${previewSize}px` }}
              className={`flex-1 w-full resize-none bg-[#0F1218] p-4 leading-relaxed text-[#F3F5F8] focus:outline-none ${
                direction === "uni-to-fm" ? "font-mono" : ""
              }`}
            />
          </div>
        </div>

        <div className="rounded-lg border border-[#262D3B] bg-[#12151C] p-4 text-[13px] text-[#94A0B4] leading-relaxed">
          <p className="font-semibold text-[#F3F5F8] mb-1">Quick tip for external video editors</p>
          <p>
            When pasting FM Legacy output into Adobe Premiere Pro, After Effects, or Photoshop, select an installed legacy Sinhala typeface such as <span className="font-mono text-[#F3F5F8]">FM Abhaya</span>, <span className="font-mono text-[#F3F5F8]">FM Derana</span>, or <span className="font-mono text-[#F3F5F8]">FM Malithi</span> so ligatures render cleanly. For YouTube SRT files or browser video exports, keep using standard Sinhala Unicode.
          </p>
        </div>
      </div>
    </div>
  );
}
