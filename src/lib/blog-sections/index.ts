// Builder schema of the section of the store app `blog` (M184,
// plans/blog/BLOG-DESIGN.md 6.7 and 9.4): "Latest posts".
// Hand-made mirror of multi-stores-web/src/components/blog/sections/
// registry.ts: same key, field order, types, option values, limits,
// defaults, translatable keys, page types and `requiresApp`, with every text
// in the six dashboard locales. lib/sectionRequiresApp.test.mjs compares the
// two files when the web checkout holds the web registry.
//
// `requiresApp` hides the section from the "Add section" dialog unless the
// app is on (lib/sectionRequiresApp.ts). The heading tag select
// (`heading_level`, default h2) is added by section-schemas.ts
// (HEADING_LEVEL_DEFAULTS), like every other section with a heading.
//
// Type-only import: section-schemas.ts imports this file.

import type { LocalizedString, SectionSchema } from '../section-schemas';

/** Six-locale text, in the order en, ar, tr, de, fr, sv. */
const L = (en: string, ar: string, tr: string, de: string, fr: string, sv: string): LocalizedString => ({
  en, ar, tr, de, fr, sv,
});

export const BLOG_LATEST_POSTS_KEY = 'blog-latest-posts';

const latestPosts: SectionSchema = {
  id: BLOG_LATEST_POSTS_KEY,
  label: L('Latest blog posts', 'أحدث مقالات المدونة', 'Son blog yazıları', 'Neueste Blogbeiträge', 'Derniers articles du blog', 'Senaste blogginläggen'),
  icon: 'newspaper',
  category: 'content',
  description: L(
    'The newest or the featured posts of your blog as cards, with a link to the whole blog.',
    'أحدث مقالات مدونتك أو المميزة منها على شكل بطاقات، مع رابط إلى المدونة كاملة.',
    'Blogunuzun en yeni veya öne çıkan yazıları kartlar halinde, tüm bloga bir bağlantıyla.',
    'Die neuesten oder die hervorgehobenen Beiträge Ihres Blogs als Karten, mit einem Link zum ganzen Blog.',
    'Les articles les plus récents ou mis en avant de votre blog sous forme de cartes, avec un lien vers tout le blog.',
    'De senaste eller utvalda inläggen i din blogg som kort, med en länk till hela bloggen.',
  ),
  pageTypes: ['HOME', 'LANDING', 'STATIC'],
  requiresApp: 'blog',
  translatable: ['heading', 'subheading', 'link_label'],
  schema: [
    {
      key: 'heading',
      type: 'text',
      label: L('Heading', 'العنوان', 'Başlık', 'Überschrift', 'Titre', 'Rubrik'),
    },
    {
      key: 'subheading',
      type: 'textarea',
      label: L('Subheading', 'العنوان الفرعي', 'Alt başlık', 'Unterüberschrift', 'Sous-titre', 'Underrubrik'),
    },
    {
      key: 'link_label',
      type: 'text',
      label: L('"See all" link text', 'نص رابط "عرض الكل"', '"Tümünü gör" bağlantı metni', 'Text des Links „Alle ansehen“', 'Texte du lien « Tout voir »', 'Text för länken ”Visa alla”'),
      description: L(
        'Empty = the default text in the page language.',
        'فارغ = النص الافتراضي بلغة الصفحة.',
        'Boş = sayfa dilindeki varsayılan metin.',
        'Leer = der Standardtext in der Sprache der Seite.',
        'Vide = le texte par défaut dans la langue de la page.',
        'Tomt = standardtexten på sidans språk.',
      ),
    },
    {
      key: 'source',
      type: 'select',
      label: L('Posts', 'المقالات', 'Yazılar', 'Beiträge', 'Articles', 'Inlägg'),
      defaultValue: 'latest',
      options: [
        { value: 'latest', label: L('Newest posts', 'أحدث المقالات', 'En yeni yazılar', 'Neueste Beiträge', 'Articles les plus récents', 'Senaste inläggen') },
        { value: 'featured', label: L('Featured posts', 'المقالات المميزة', 'Öne çıkan yazılar', 'Hervorgehobene Beiträge', 'Articles mis en avant', 'Utvalda inlägg') },
      ],
    },
    {
      key: 'limit',
      type: 'number',
      label: L('Number of posts', 'عدد المقالات', 'Yazı sayısı', 'Anzahl der Beiträge', 'Nombre d’articles', 'Antal inlägg'),
      min: 1,
      max: 12,
      defaultValue: 3,
    },
    {
      key: 'columns',
      type: 'number',
      label: L('Columns (desktop)', 'الأعمدة (الحاسوب)', 'Sütunlar (masaüstü)', 'Spalten (Desktop)', 'Colonnes (ordinateur)', 'Kolumner (dator)'),
      min: 1,
      max: 4,
      defaultValue: 3,
    },
    {
      key: 'columns_tablet',
      type: 'number',
      label: L('Columns (tablet)', 'الأعمدة (الجهاز اللوحي)', 'Sütunlar (tablet)', 'Spalten (Tablet)', 'Colonnes (tablette)', 'Kolumner (surfplatta)'),
      min: 1,
      max: 4,
      defaultValue: 2,
    },
    {
      key: 'columns_mobile',
      type: 'number',
      label: L('Columns (phone)', 'الأعمدة (الجوال)', 'Sütunlar (telefon)', 'Spalten (Handy)', 'Colonnes (téléphone)', 'Kolumner (mobil)'),
      min: 1,
      max: 2,
      defaultValue: 1,
    },
    {
      key: 'aspect',
      type: 'select',
      label: L('Image shape', 'شكل الصورة', 'Görsel biçimi', 'Bildformat', 'Format de l’image', 'Bildformat'),
      defaultValue: 'landscape',
      options: [
        { value: 'landscape', label: L('Landscape (16:9)', 'أفقي (16:9)', 'Yatay (16:9)', 'Querformat (16:9)', 'Paysage (16:9)', 'Liggande (16:9)') },
        { value: 'square', label: L('Square', 'مربع', 'Kare', 'Quadratisch', 'Carré', 'Kvadratisk') },
        { value: 'portrait', label: L('Portrait', 'عمودي', 'Dikey', 'Hochformat', 'Portrait', 'Stående') },
      ],
    },
    {
      key: 'show_excerpt',
      type: 'boolean',
      label: L('Show the excerpt', 'إظهار المقتطف', 'Özeti göster', 'Auszug anzeigen', 'Afficher l’extrait', 'Visa utdraget'),
      defaultValue: true,
    },
    {
      key: 'show_date',
      type: 'boolean',
      label: L('Show the date', 'إظهار التاريخ', 'Tarihi göster', 'Datum anzeigen', 'Afficher la date', 'Visa datumet'),
      defaultValue: true,
    },
    {
      key: 'show_image',
      type: 'boolean',
      label: L('Show the cover image', 'إظهار صورة الغلاف', 'Kapak görselini göster', 'Titelbild anzeigen', 'Afficher l’image de couverture', 'Visa omslagsbilden'),
      defaultValue: true,
    },
    { key: 'heading_color', type: 'color', label: L('Heading colour', 'لون العنوان', 'Başlık rengi', 'Farbe der Überschrift', 'Couleur du titre', 'Rubrikens färg') },
    { key: 'subheading_color', type: 'color', label: L('Subheading colour', 'لون العنوان الفرعي', 'Alt başlık rengi', 'Farbe der Unterüberschrift', 'Couleur du sous-titre', 'Underrubrikens färg') },
    { key: 'link_color', type: 'color', label: L('Link colour', 'لون الرابط', 'Bağlantı rengi', 'Linkfarbe', 'Couleur du lien', 'Länkens färg') },
  ],
  defaultSettings: {
    source: 'latest',
    limit: 3,
    columns: 3,
    columns_tablet: 2,
    columns_mobile: 1,
    aspect: 'landscape',
    show_excerpt: true,
    show_date: true,
    show_image: true,
  },
  defaultContent: {},
};

/** The sections of the app, in the web registry's key order. */
export const BLOG_SECTION_SCHEMAS: SectionSchema[] = [latestPosts];
