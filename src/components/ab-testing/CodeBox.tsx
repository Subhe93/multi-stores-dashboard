'use client';

import type { Ref } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';
import { abCodeBoxState } from '@/lib/abTesting';
import { cn } from '@/lib/utils';

interface CodeBoxProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Locked (experiment running or ended): the code can be read and copied only. */
  readOnly?: boolean;
  hint?: string;
  placeholder?: string;
  error?: string | null;
  textareaRef?: Ref<HTMLTextAreaElement>;
  rows?: number;
}

/**
 * Monospace code box with a UTF-8 byte counter (`n / 20 000`, the unit of the
 * API limit). Always left-to-right, also in an RTL dashboard.
 */
export function CodeBox({ id, label, value, onChange, readOnly, hint, placeholder, error, textareaRef, rows = 10 }: CodeBoxProps) {
  const t = useTranslations('abTesting.code');
  const locale = useLocale();
  const state = abCodeBoxState(value);
  const nf = new Intl.NumberFormat(locale);
  return (
    <div className="space-y-1.5" id={`${id}-field`}>
      <div className="flex items-end justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span
          className={cn(
            'text-[11px] tabular-nums',
            state.over ? 'font-semibold text-red-600' : state.near ? 'text-amber-700' : 'text-muted-foreground',
          )}
          aria-live="polite"
        >
          {t('bytes', { bytes: nf.format(state.bytes), max: nf.format(state.max) })}
        </span>
      </div>
      <textarea
        id={id}
        ref={textareaRef}
        dir="ltr"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        rows={rows}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={placeholder}
        aria-invalid={state.over || !!error || undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn(
          'block w-full resize-y rounded-lg border border-input bg-white px-3 py-2 text-start font-mono text-xs leading-5 outline-none',
          'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive',
          readOnly && 'bg-zinc-50 text-zinc-600',
        )}
      />
      {state.over && <p className="text-xs text-red-600">{t('tooLarge', { max: nf.format(state.max) })}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
