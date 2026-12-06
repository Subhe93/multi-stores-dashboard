'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { EyeOff, MoveUp, Paintbrush, Replace, Type, type LucideIcon } from 'lucide-react';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { AB_SNIPPETS, abSnippetSections, buildAbSnippet, type AbSectionsAnswer, type AbSnippetKind } from '@/lib/abTesting';

const ICONS: Record<AbSnippetKind, LucideIcon> = {
  hide: EyeOff,
  recolor: Paintbrush,
  text: Type,
  move_top: MoveUp,
  move_before: Replace,
};

interface SnippetBarProps {
  /** Sections of the store's published product template; null while loading. */
  sections: AbSectionsAnswer | null;
  loadFailed?: boolean;
  disabled?: boolean;
  /** Inserts the snippet text into the CSS or the JS box, at the cursor. */
  onInsert: (box: 'css' | 'js', text: string) => void;
}

/**
 * Ready snippets, inserted on click. They target the stable
 * `data-section-id` / `data-section-key` attributes of the storefront
 * sections; the price block is never offered as a target.
 */
export function SnippetBar({ sections, loadFailed, disabled, onInsert }: SnippetBarProps) {
  const t = useTranslations('abTesting.snippets');
  const [section, setSection] = useState('');
  const [other, setOther] = useState('');

  const usable = abSnippetSections(sections?.sections ?? []);
  const options = usable.map((s) => ({
    value: s.id,
    label: s.section_key || s.id,
    description: s.is_hidden ? `${s.id.slice(0, 8)} · ${t('hiddenSection')}` : s.id.slice(0, 8),
  }));
  const noTemplate = sections !== null && !sections.has_template;

  return (
    <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-3">
      <div>
        <p className="text-sm font-medium">{t('title')}</p>
        <p className="text-xs text-muted-foreground">{t('hint')}</p>
      </div>

      {loadFailed && <p className="text-xs text-red-600">{t('loadFailed')}</p>}
      {noTemplate && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{t('noTemplate')}</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ab-snippet-section">{t('section')}</Label>
          <SearchableSelect
            id="ab-snippet-section"
            options={options}
            value={section}
            onChange={setSection}
            placeholder={t('pickSection')}
            loading={sections === null && !loadFailed}
            emptyText={t('noSections')}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ab-snippet-other">{t('otherSection')}</Label>
          <SearchableSelect
            id="ab-snippet-other"
            options={options.filter((o) => o.value !== section)}
            value={other}
            onChange={setOther}
            placeholder={t('pickSection')}
            loading={sections === null && !loadFailed}
            emptyText={t('noSections')}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {AB_SNIPPETS.map((def) => {
          const text = buildAbSnippet(def.kind, { section, other });
          const Icon = ICONS[def.kind];
          return (
            <Button
              key={def.kind}
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || text === null}
              title={text === null ? t(def.needsOther ? 'needsTwoSections' : 'needsSection') : undefined}
              onClick={() => text !== null && onInsert(def.box, text)}
            >
              <Icon />
              {t(`items.${def.kind}`)}
              <span className="rounded bg-zinc-100 px-1 text-[10px] font-semibold uppercase text-zinc-600" dir="ltr">
                {def.box}
              </span>
            </Button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t('moveNote')}</p>
      <p className="text-xs text-muted-foreground">{t('recolorNote')}</p>
    </div>
  );
}
