'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { listBlogTags } from '@/lib/blog.api';
import {
  BLOG_LIMITS,
  addTagChip,
  blogTagListQuery,
  removeTagChip,
  tagChipLabel,
  termName,
  type BlogTagChip,
  type OwnerTag,
} from '@/lib/blog';

/**
 * Tag chips of a post in the active locale (D18). Suggestions come from
 * `GET /tags?locale=&q=`; Enter or comma adds the typed name as a new tag of
 * that locale (`{ new_name, locale }`, the API re-uses a tag with the same
 * slug). A chip without a name in the active locale shows its first name in
 * grey with a hint.
 */
export function BlogTagInput({
  token,
  locale,
  primaryLocale,
  value,
  onChange,
  disabled,
}: {
  token: string;
  locale: string;
  primaryLocale: string;
  value: BlogTagChip[];
  onChange: (next: BlogTagChip[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('blog.editor');
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [suggestions, setSuggestions] = useState<OwnerTag[]>([]);
  const [focused, setFocused] = useState(false);
  const full = value.length >= BLOG_LIMITS.tagsPerPost;

  useEffect(() => {
    const h = setTimeout(() => setDebounced(text.trim()), 250);
    return () => clearTimeout(h);
  }, [text]);

  useEffect(() => {
    if (!focused) return;
    let cancelled = false;
    listBlogTags(token, blogTagListQuery({ q: debounced, locale, limit: 8 }))
      .then((list) => {
        if (!cancelled) setSuggestions(list.items);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token, debounced, locale, focused]);

  const addNew = () => {
    const name = text.replace(/,/g, ' ').trim();
    if (!name) return;
    onChange(addTagChip(value, { kind: 'new', new_name: name, locale }));
    setText('');
  };

  const shown = suggestions.filter((s) => !value.some((c) => c.kind === 'existing' && c.id === s.id));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" id="blog-field-tags">
        {value.map((chip, i) => {
          const label = tagChipLabel(chip, locale);
          return (
            <span
              key={chip.kind === 'existing' ? chip.id : `new-${chip.locale}-${chip.new_name}`}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${label.missing ? 'border-dashed text-muted-foreground' : 'bg-zinc-50'}`}
              title={label.missing ? t('tagNoLocaleName', { locale: locale.toUpperCase() }) : undefined}
            >
              <span dir="auto">{label.name}</span>
              {chip.kind === 'new' && <span className="text-[10px] text-emerald-700">{t('tagNew')}</span>}
              {!disabled && (
                <button
                  type="button"
                  className="opacity-60 hover:opacity-100"
                  aria-label={`${t('removeTag')}: ${label.name}`}
                  onClick={() => onChange(removeTagChip(value, i))}
                >
                  <X className="size-3" />
                </button>
              )}
            </span>
          );
        })}
      </div>
      {!disabled && (
        <div className="relative">
          <Input
            value={text}
            disabled={full}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            maxLength={BLOG_LIMITS.tagName}
            placeholder={full ? t('tagsFull') : t('tagsPlaceholder')}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                addNew();
              }
            }}
            aria-label={t('tags')}
          />
          {focused && shown.length > 0 && !full && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-48 overflow-auto rounded-md border bg-white py-1 text-sm shadow-md">
              {shown.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="block w-full px-3 py-1.5 text-start hover:bg-zinc-50"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(addTagChip(value, { kind: 'existing', id: s.id, translations: s.translations }));
                      setText('');
                    }}
                  >
                    <span dir="auto">{termName(s.translations, locale, primaryLocale)}</span>
                    <span className="ms-2 text-[11px] text-muted-foreground">{s.post_count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{t('tagsHint', { locale: locale.toUpperCase() })}</p>
    </div>
  );
}
