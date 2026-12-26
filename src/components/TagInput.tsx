import type { KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";

export function mergeTags(values: string[], raw: string): string[] {
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return values;

  const next = [...values];
  for (const part of parts) {
    const clipped = part.slice(0, 100);
    if (!next.some((value) => value.toLowerCase() === clipped.toLowerCase())) {
      next.push(clipped);
    }
  }
  return next;
}

interface TagInputProps {
  id: string;
  label: string;
  helperText: string;
  placeholder: string;
  values: string[];
  onChange: (values: string[]) => void;
  draft: string;
  onDraftChange: (value: string) => void;
  suggestions?: string[];
  Icon: typeof Plus;
  error?: string | null;
  disabled?: boolean;
}

export function TagInput({
  id,
  label,
  helperText,
  placeholder,
  values,
  onChange,
  draft,
  onDraftChange,
  suggestions = [],
  Icon,
  error,
  disabled = false,
}: TagInputProps) {
  const errorId = `${id}-error`;

  function addFromInput(raw: string) {
    if (disabled) return;
    const next = mergeTags(values, raw);
    if (next.length !== values.length) onChange(next);
    onDraftChange("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addFromInput(draft);
      return;
    }
    if (event.key === "Backspace" && draft === "" && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  }

  const remaining = suggestions.filter(
    (suggestion) =>
      !values.some((value) => value.toLowerCase() === suggestion.toLowerCase())
  );

  return (
    <section aria-labelledby={`${id}-label`}>
      <div className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <label
            id={`${id}-label`}
            htmlFor={id}
            className="block text-sm font-semibold text-foreground"
          >
            {label}
          </label>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            {helperText}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          type="text"
          value={draft}
          disabled={disabled}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1 rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition-colors placeholder:text-subtle-foreground focus:border-primary disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
        />
        <button
          type="button"
          onClick={() => addFromInput(draft)}
          disabled={disabled || !draft.trim()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add
        </button>
      </div>

      {values.length > 0 && (
        <ul
          className="mt-3 flex flex-wrap gap-2"
          aria-label={`Selected ${label.toLowerCase()}`}
        >
          {values.map((value) => (
            <li
              key={value}
              className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary-soft py-1 pl-3 pr-1 text-[13px] font-medium text-primary"
            >
              <span>{value}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onChange(values.filter((item) => item !== value))
                }
                aria-label={`Remove ${value}`}
                className="rounded-full p-0.5 text-primary/70 transition-colors hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {remaining.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-subtle-foreground">Suggestions:</span>
          {remaining.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              onClick={() => onChange(mergeTags(values, suggestion))}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-2 text-[13px] font-medium text-danger"
        >
          {error}
        </p>
      )}
    </section>
  );
}
