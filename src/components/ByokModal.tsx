"use client";

import { KeyRound, X } from "lucide-react";

export interface ByokKeys {
  openrouter: string;
  openai: string;
  anthropic: string;
  gemini: string;
}

interface ByokModalProps {
  open: boolean;
  keys: ByokKeys;
  onChange: (next: ByokKeys) => void;
  onClose: () => void;
  onRunLive: () => void;
  running: boolean;
}

export function ByokModal({
  open,
  keys,
  onChange,
  onClose,
  onRunLive,
  running,
}: ByokModalProps) {
  if (!open) return null;

  const hasAnyKey = Boolean(
    keys.openrouter.trim() ||
      keys.openai.trim() ||
      keys.anthropic.trim() ||
      keys.gemini.trim(),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bring Your Own Key"
    >
      <div className="w-full max-w-md rounded-[10px] border border-rule-2 bg-paper-2 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-rule">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-accent" />
            <h2 className="text-sm text-ink">Live run API keys</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-ink active:opacity-70 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-muted leading-relaxed">
            Keys stay in your browser memory or localStorage and are forwarded only to the
            selected LLM provider during a live run. No server storage, no account required.
          </p>

          <KeyInput
            label="OpenRouter (recommended, runs all 3 models)"
            placeholder="sk-or-v1-..."
            value={keys.openrouter}
            onChange={(v) => onChange({ ...keys, openrouter: v })}
          />
          <KeyInput
            label="OpenAI (optional)"
            placeholder="sk-..."
            value={keys.openai}
            onChange={(v) => onChange({ ...keys, openai: v })}
          />
          <KeyInput
            label="Anthropic (optional)"
            placeholder="sk-ant-..."
            value={keys.anthropic}
            onChange={(v) => onChange({ ...keys, anthropic: v })}
          />
          <KeyInput
            label="Gemini (optional)"
            placeholder="AIza..."
            value={keys.gemini}
            onChange={(v) => onChange({ ...keys, gemini: v })}
          />
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-rule bg-paper-3">
          <button
            type="button"
            onClick={onClose}
            className="console-btn px-3 py-1.5 text-xs cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasAnyKey || running}
            onClick={onRunLive}
            className="console-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {running ? "Running live..." : "Run live arena"}
          </button>
        </div>
      </div>
    </div>
  );
}

function KeyInput({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-ink-2">{label}</span>
      <input
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="measured w-full rounded-[6px] border border-rule bg-paper-3 px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
      />
    </label>
  );
}
