import { X, CheckCircle2, AlertCircle, Info } from "lucide-react";
import { ToastMessage } from "../types";

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === "success"
            ? CheckCircle2
            : t.tone === "error"
              ? AlertCircle
              : Info;
        const iconColor =
          t.tone === "success"
            ? "text-emerald-400"
            : t.tone === "error"
              ? "text-rose-400"
              : "text-[#F59E0B]";

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-[#353E52] bg-[#1A1F2A] px-3.5 py-3 text-[13px] text-[#F3F5F8] shadow-xl"
          >
            <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
            <p className="flex-1 leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-[#667287] hover:text-[#F3F5F8] p-0.5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
