// Builder schemas of the sections of the store app `blog`: "Latest posts"
// (M184, plans/blog/BLOG-DESIGN.md 6.7 and 9.4) and the two magic sections
// of the blog builder templates (M185, M185-BLOG-TEMPLATES-DESIGN.md 4).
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

import type { FieldDefinition, LocalizedString, SectionSchema } from '../section-schemas';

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

// ── Blog templates (M185, plans/blog/M185-BLOG-TEMPLATES-DESIGN.md 4) ──────
// The two "magic" sections of the blog builder templates (five since M186): they render
// the core content (posts list / the post) from the page context. Defaults
// equal multi-stores-web/src/components/blog/sections/templateDefaults.ts and
// the API seed. Field `pageTypes` limits a field to some template types (the
// inspector hides it elsewhere). Neither section has a heading field.

export const BLOG_LISTING_KEY = 'blog-listing';
export const BLOG_ARTICLE_KEY = 'blog-article';

// M186 adds the author archive (listing mode 'author').
const LISTING_TYPES = ['BLOG_INDEX_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'] as SectionSchema['pageTypes'];

const showBreadcrumb = L('Show breadcrumb', 'إظهار مسار التنقل', 'İçerik haritasını göster', 'Brotkrümelnavigation anzeigen', 'Afficher le fil d’Ariane', 'Visa brödsmulor');
const showDate = L('Show date', 'إظهار التاريخ', 'Tarihi göster', 'Datum anzeigen', 'Afficher la date', 'Visa datum');
const showReadingTime = L('Show reading time', 'إظهار وقت القراءة', 'Okuma süresini göster', 'Lesezeit anzeigen', 'Afficher le temps de lecture', 'Visa lästid');

/** Sidebar side (same field in both sections); labels name the physical side. */
const sidebarField = (): FieldDefinition => ({
  key: 'sidebar',
  type: 'select',
  label: L('Sidebar', 'الشريط الجانبي', 'Kenar çubuğu', 'Seitenleiste', 'Barre latérale', 'Sidofält'),
  defaultValue: 'end',
  options: [
    {
      value: 'end',
      label: L(
        'Right (left on Arabic pages)',
        'يسار الصفحة (يمينها في الصفحات غير العربية)',
        'Sağ (Arapça sayfalarda sol)',
        'Rechts (auf arabischen Seiten links)',
        'À droite (à gauche sur les pages en arabe)',
        'Höger (vänster på arabiska sidor)',
      ),
    },
    {
      value: 'start',
      label: L(
        'Left (right on Arabic pages)',
        'يمين الصفحة (يسارها في الصفحات غير العربية)',
        'Sol (Arapça sayfalarda sağ)',
        'Links (auf arabischen Seiten rechts)',
        'À gauche (à droite sur les pages en arabe)',
        'Vänster (höger på arabiska sidor)',
      ),
    },
    { value: 'none', label: L('No sidebar', 'بدون', 'Kenar çubuğu yok', 'Keine Seitenleiste', 'Sans barre latérale', 'Inget sidofält') },
  ],
});

const blogListing: SectionSchema = {
  id: BLOG_LISTING_KEY,
  label: L('Blog posts list', 'قائمة مقالات المدونة', 'Blog yazıları listesi', 'Liste der Blogbeiträge', 'Liste des articles du blog', 'Lista över blogginlägg'),
  icon: 'newspaper',
  category: 'content',
  description: L(
    'The core of the blog page: page header, featured post, post cards, pagination and sidebar. Shows your real posts.',
    'قلب صفحة المدونة: رأس الصفحة، المقال المثبّت، بطاقات المقالات، الترقيم والشريط الجانبي. يعرض مقالاتك الفعلية.',
    'Blog sayfasının özü: sayfa başlığı, öne çıkan yazı, yazı kartları, sayfalama ve kenar çubuğu. Gerçek yazılarınızı gösterir.',
    'Das Herzstück der Blogseite: Seitenkopf, hervorgehobener Beitrag, Beitragskarten, Seitennavigation und Seitenleiste. Zeigt Ihre echten Beiträge.',
    'Le cœur de la page du blog : en-tête, article à la une, cartes d’articles, pagination et barre latérale. Affiche vos vrais articles.',
    'Kärnan i bloggsidan: sidhuvud, utvalt inlägg, inläggskort, sidnumrering och sidofält. Visar dina riktiga inlägg.',
  ),
  pageTypes: LISTING_TYPES,
  requiresApp: 'blog',
  translatable: [],
  schema: [
    {
      key: 'header_style',
      type: 'select',
      label: L('Page header style', 'شكل رأس الصفحة', 'Sayfa başlığı stili', 'Stil des Seitenkopfs', 'Style de l’en-tête de page', 'Stil på sidhuvudet'),
      defaultValue: 'band',
      options: [
        { value: 'band', label: L('Band', 'شريط ملوّن', 'Renkli bant', 'Farbband', 'Bandeau', 'Färgat band') },
        { value: 'plain', label: L('Plain', 'بسيط', 'Sade', 'Schlicht', 'Simple', 'Enkel') },
        {
          value: 'hidden',
          label: L(
            'Hidden — use my own header section',
            'مخفي — سأضيف رأساً خاصاً',
            'Gizli — kendi başlık bölümümü kullanacağım',
            'Ausgeblendet — ich nutze einen eigenen Kopfbereich',
            'Masqué — j’utilise ma propre section d’en-tête',
            'Dold — jag använder en egen sidhuvudsektion',
          ),
        },
      ],
    },
    {
      key: 'header_align',
      type: 'select',
      label: L('Header alignment', 'محاذاة الرأس', 'Başlık hizalaması', 'Ausrichtung des Seitenkopfs', 'Alignement de l’en-tête', 'Justering av sidhuvudet'),
      defaultValue: 'start',
      options: [
        { value: 'start', label: L('Start', 'البداية', 'Başta', 'Anfang', 'Début', 'Början') },
        { value: 'center', label: L('Centre', 'الوسط', 'Ortada', 'Mitte', 'Centre', 'Mitten') },
      ],
    },
    {
      key: 'show_description',
      type: 'boolean',
      label: L('Show description', 'إظهار الوصف', 'Açıklamayı göster', 'Beschreibung anzeigen', 'Afficher la description', 'Visa beskrivningen'),
      defaultValue: true,
    },
    {
      key: 'show_chips',
      type: 'boolean',
      label: L('Show category chips', 'إظهار أزرار التصنيفات', 'Kategori düğmelerini göster', 'Kategorie-Chips anzeigen', 'Afficher les pastilles de catégories', 'Visa kategoriknappar'),
      defaultValue: true,
      pageTypes: ['BLOG_INDEX_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE'],
    },
    {
      key: 'show_breadcrumb',
      type: 'boolean',
      label: showBreadcrumb,
      defaultValue: true,
      pageTypes: ['BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'],
    },
    {
      key: 'featured_style',
      type: 'select',
      label: L('Featured posts', 'المقالات المثبّتة', 'Sabitlenmiş yazılar', 'Angeheftete Beiträge', 'Articles épinglés', 'Fästa inlägg'),
      defaultValue: 'hero',
      options: [
        { value: 'hero', label: L('Large hero card', 'بطاقة كبيرة', 'Büyük öne çıkan kart', 'Große Titelkarte', 'Grande carte à la une', 'Stort framhävt kort') },
        { value: 'normal', label: L('Like other posts', 'مثل باقي المقالات', 'Diğer yazılar gibi', 'Wie die anderen Beiträge', 'Comme les autres articles', 'Som övriga inlägg') },
      ],
      pageTypes: ['BLOG_INDEX_TEMPLATE'],
    },
    {
      key: 'card_style',
      type: 'select',
      label: L('Card style', 'شكل البطاقات', 'Kart stili', 'Kartenstil', 'Style des cartes', 'Kortstil'),
      defaultValue: 'grid',
      options: [
        { value: 'grid', label: L('Grid', 'شبكة', 'Izgara', 'Raster', 'Grille', 'Rutnät') },
        { value: 'list', label: L('List', 'قائمة', 'Liste', 'Liste', 'Liste', 'Lista') },
        { value: 'magazine', label: L('Magazine', 'مجلة', 'Dergi', 'Magazin', 'Magazine', 'Magasin') },
      ],
    },
    {
      key: 'columns',
      type: 'number',
      label: L('Columns — desktop', 'الأعمدة — سطح المكتب', 'Sütunlar — masaüstü', 'Spalten — Desktop', 'Colonnes — ordinateur', 'Kolumner — dator'),
      description: L(
        'Tip: set "Posts per page" in the blog settings to a multiple of the columns so the last row is full.',
        'نصيحة: اجعل "عدد المقالات في الصفحة" في إعدادات المدونة من مضاعفات عدد الأعمدة كي يكتمل الصف الأخير.',
        'İpucu: Son satırın dolu olması için blog ayarlarındaki "Sayfa başına yazı" değerini sütun sayısının katı yapın.',
        'Tipp: Stellen Sie „Beiträge pro Seite“ in den Blog-Einstellungen auf ein Vielfaches der Spaltenzahl, damit die letzte Reihe voll ist.',
        'Astuce : réglez « Articles par page » dans les paramètres du blog sur un multiple du nombre de colonnes pour que la dernière rangée soit complète.',
        'Tips: ställ in ”Inlägg per sida” i blogginställningarna på en multipel av antalet kolumner så att sista raden blir full.',
      ),
      min: 2,
      max: 4,
      defaultValue: 3,
    },
    {
      key: 'columns_tablet',
      type: 'number',
      label: L('Columns — tablet', 'الأعمدة — تابلت', 'Sütunlar — tablet', 'Spalten — Tablet', 'Colonnes — tablette', 'Kolumner — surfplatta'),
      min: 1,
      max: 3,
      defaultValue: 2,
    },
    {
      key: 'columns_mobile',
      type: 'number',
      label: L('Columns — mobile', 'الأعمدة — جوال', 'Sütunlar — mobil', 'Spalten — Mobil', 'Colonnes — mobile', 'Kolumner — mobil'),
      min: 1,
      max: 2,
      defaultValue: 1,
    },
    {
      key: 'image_aspect',
      type: 'select',
      label: L('Image aspect ratio', 'نسبة أبعاد الصور', 'Görsel en-boy oranı', 'Seitenverhältnis der Bilder', 'Format des images', 'Bildformat'),
      defaultValue: 'landscape',
      options: [
        { value: 'landscape', label: L('Landscape (16:9)', 'عرضي (16:9)', 'Yatay (16:9)', 'Querformat (16:9)', 'Paysage (16:9)', 'Liggande (16:9)') },
        { value: 'classic', label: L('Classic (4:3)', 'كلاسيكي (4:3)', 'Klasik (4:3)', 'Klassisch (4:3)', 'Classique (4:3)', 'Klassisk (4:3)') },
        { value: 'square', label: L('Square (1:1)', 'مربّع (1:1)', 'Kare (1:1)', 'Quadratisch (1:1)', 'Carré (1:1)', 'Kvadratisk (1:1)') },
        { value: 'portrait', label: L('Portrait (4:5)', 'طولي (4:5)', 'Dikey (4:5)', 'Hochformat (4:5)', 'Portrait (4:5)', 'Stående (4:5)') },
      ],
    },
    {
      key: 'show_image',
      type: 'boolean',
      label: L('Show cover images', 'إظهار صور الغلاف', 'Kapak görsellerini göster', 'Titelbilder anzeigen', 'Afficher les images de couverture', 'Visa omslagsbilder'),
      defaultValue: true,
    },
    {
      key: 'show_category',
      type: 'boolean',
      label: L('Show category on cards', 'إظهار التصنيف على البطاقات', 'Kartlarda kategoriyi göster', 'Kategorie auf den Karten anzeigen', 'Afficher la catégorie sur les cartes', 'Visa kategori på korten'),
      defaultValue: true,
    },
    {
      key: 'show_excerpt',
      type: 'boolean',
      label: L('Show excerpt', 'إظهار المقتطف', 'Özeti göster', 'Auszug anzeigen', 'Afficher l’extrait', 'Visa utdrag'),
      defaultValue: true,
    },
    { key: 'show_date', type: 'boolean', label: showDate, defaultValue: true },
    { key: 'show_reading_time', type: 'boolean', label: showReadingTime, defaultValue: true },
    sidebarField(),
    {
      key: 'extra_sections',
      type: 'select',
      label: L('Other sections of this template', 'الأقسام الأخرى في هذا القالب', 'Bu şablondaki diğer bölümler', 'Weitere Abschnitte dieser Vorlage', 'Autres sections de ce modèle', 'Övriga sektioner i den här mallen'),
      description: L(
        'On page 2+ and on search results only the posts list is shown unless you pick every page. Keep text on category and tag designs short: it repeats on every category / tag.',
        'في الصفحة 2 وما بعدها وفي نتائج البحث تظهر قائمة المقالات فقط ما لم تختر كل الصفحات. اجعل النصوص في تصميم التصنيف والوسم قصيرة لأنها تتكرر في كل تصنيف / وسم.',
        '2. sayfa ve sonrasında ve arama sonuçlarında, her sayfayı seçmediğiniz sürece yalnızca yazı listesi gösterilir. Kategori ve etiket tasarımlarındaki metinleri kısa tutun: her kategoride / etikette tekrarlanır.',
        'Ab Seite 2 und in den Suchergebnissen erscheint nur die Beitragsliste, außer Sie wählen „Auf jeder Seite“. Halten Sie Texte im Kategorie- und Schlagwort-Design kurz: Sie wiederholen sich in jeder Kategorie / jedem Schlagwort.',
        'À partir de la page 2 et dans les résultats de recherche, seule la liste des articles s’affiche, sauf si vous choisissez toutes les pages. Gardez les textes des modèles de catégorie et d’étiquette courts : ils se répètent sur chaque catégorie / étiquette.',
        'Från sida 2 och i sökresultaten visas bara inläggslistan om du inte väljer alla sidor. Håll texterna i kategori- och taggdesignen korta: de upprepas på varje kategori / tagg.',
      ),
      defaultValue: 'first_page',
      options: [
        { value: 'first_page', label: L('Only on the first page', 'في الصفحة الأولى فقط', 'Yalnızca ilk sayfada', 'Nur auf der ersten Seite', 'Uniquement sur la première page', 'Bara på första sidan') },
        { value: 'all_pages', label: L('On every page', 'في كل الصفحات', 'Her sayfada', 'Auf jeder Seite', 'Sur toutes les pages', 'På alla sidor') },
      ],
    },
  ],
  // Equal to BLOG_LISTING_DEFAULT_SETTINGS (web templateDefaults.ts, API seed).
  defaultSettings: {
    header_style: 'band',
    header_align: 'start',
    show_description: true,
    show_chips: true,
    show_breadcrumb: true,
    featured_style: 'hero',
    card_style: 'grid',
    columns: 3,
    columns_tablet: 2,
    columns_mobile: 1,
    image_aspect: 'landscape',
    show_image: true,
    show_category: true,
    show_excerpt: true,
    show_date: true,
    show_reading_time: true,
    sidebar: 'end',
    extra_sections: 'first_page',
  },
  defaultContent: {},
};

const blogArticle: SectionSchema = {
  id: BLOG_ARTICLE_KEY,
  label: L('Blog post', 'المقال', 'Blog yazısı', 'Blogbeitrag', 'Article de blog', 'Blogginlägg'),
  icon: 'file-text',
  category: 'content',
  description: L(
    'The post itself: title, cover, text with product cards, table of contents, share, previous / next and related content.',
    'المقال نفسه: العنوان والغلاف والنص مع بطاقات المنتجات وفهرس المحتوى والمشاركة والسابق / التالي والمحتوى المرتبط.',
    'Yazının kendisi: başlık, kapak, ürün kartlı metin, içindekiler, paylaşım, önceki / sonraki ve ilgili içerik.',
    'Der Beitrag selbst: Titel, Titelbild, Text mit Produktkarten, Inhaltsverzeichnis, Teilen, vorheriger / nächster Beitrag und verwandte Inhalte.',
    'L’article lui-même : titre, couverture, texte avec fiches produit, table des matières, partage, précédent / suivant et contenus liés.',
    'Själva inlägget: rubrik, omslag, text med produktkort, innehållsförteckning, delning, föregående / nästa och relaterat innehåll.',
  ),
  pageTypes: ['BLOG_POST_TEMPLATE'],
  requiresApp: 'blog',
  translatable: [],
  schema: [
    {
      key: 'header_layout',
      type: 'select',
      label: L('Header layout', 'تخطيط رأس المقال', 'Başlık düzeni', 'Layout des Beitragskopfs', 'Mise en page de l’en-tête', 'Layout för inläggets sidhuvud'),
      defaultValue: 'classic',
      options: [
        { value: 'classic', label: L('Title, then cover', 'العنوان ثم الغلاف', 'Önce başlık, sonra kapak', 'Titel, dann Titelbild', 'Titre, puis couverture', 'Rubrik, sedan omslag') },
        { value: 'split', label: L('Title beside cover', 'العنوان بجانب الغلاف', 'Başlık kapağın yanında', 'Titel neben dem Titelbild', 'Titre à côté de la couverture', 'Rubrik bredvid omslaget') },
        { value: 'overlay', label: L('Title on the cover', 'العنوان فوق الغلاف', 'Başlık kapağın üzerinde', 'Titel auf dem Titelbild', 'Titre sur la couverture', 'Rubrik på omslaget') },
      ],
    },
    {
      key: 'cover_width',
      type: 'select',
      label: L('Cover width', 'عرض الغلاف', 'Kapak genişliği', 'Breite des Titelbilds', 'Largeur de la couverture', 'Omslagets bredd'),
      defaultValue: 'wide',
      options: [
        { value: 'wide', label: L('Wide', 'عريض', 'Geniş', 'Breit', 'Large', 'Bred') },
        { value: 'content', label: L('Text width', 'بعرض النص', 'Metin genişliğinde', 'Textbreite', 'Largeur du texte', 'Textbredd') },
      ],
    },
    {
      key: 'content_width',
      type: 'select',
      label: L('Text width', 'عرض النص', 'Metin genişliği', 'Textbreite', 'Largeur du texte', 'Textbredd'),
      defaultValue: 'medium',
      options: [
        { value: 'narrow', label: L('Narrow', 'ضيق', 'Dar', 'Schmal', 'Étroit', 'Smal') },
        { value: 'medium', label: L('Medium', 'متوسط', 'Orta', 'Mittel', 'Moyen', 'Medel') },
        { value: 'wide', label: L('Wide', 'عريض', 'Geniş', 'Breit', 'Large', 'Bred') },
      ],
    },
    {
      key: 'font_size',
      type: 'select',
      label: L('Text size', 'حجم الخط', 'Yazı boyutu', 'Schriftgröße', 'Taille du texte', 'Textstorlek'),
      defaultValue: 'md',
      options: [
        { value: 'sm', label: L('Small', 'صغير', 'Küçük', 'Klein', 'Petit', 'Liten') },
        { value: 'md', label: L('Medium', 'متوسط', 'Orta', 'Mittel', 'Moyen', 'Medel') },
        { value: 'lg', label: L('Large', 'كبير', 'Büyük', 'Groß', 'Grand', 'Stor') },
      ],
    },
    {
      key: 'show_progress',
      type: 'boolean',
      label: L('Reading progress bar', 'شريط تقدّم القراءة', 'Okuma ilerleme çubuğu', 'Lesefortschrittsbalken', 'Barre de progression de lecture', 'Förloppsindikator för läsning'),
      defaultValue: true,
    },
    {
      key: 'toc',
      type: 'select',
      label: L('Table of contents', 'فهرس المحتوى', 'İçindekiler', 'Inhaltsverzeichnis', 'Table des matières', 'Innehållsförteckning'),
      defaultValue: 'inline',
      options: [
        { value: 'inline', label: L('Box above the text', 'صندوق فوق النص', 'Metnin üstünde kutu', 'Kasten über dem Text', 'Encadré au-dessus du texte', 'Ruta ovanför texten') },
        { value: 'sticky', label: L('Side column on large screens', 'عمود جانبي على الشاشات الكبيرة', 'Büyük ekranlarda yan sütun', 'Seitenspalte auf großen Bildschirmen', 'Colonne latérale sur grand écran', 'Sidokolumn på stora skärmar') },
        { value: 'off', label: L('Off', 'إيقاف', 'Kapalı', 'Aus', 'Désactivée', 'Av') },
      ],
    },
    { key: 'show_breadcrumb', type: 'boolean', label: showBreadcrumb, defaultValue: true },
    {
      key: 'show_excerpt',
      type: 'boolean',
      label: L('Show excerpt under the title', 'إظهار المقتطف تحت العنوان', 'Özeti başlığın altında göster', 'Auszug unter dem Titel anzeigen', 'Afficher l’extrait sous le titre', 'Visa utdraget under rubriken'),
      defaultValue: true,
    },
    {
      key: 'show_author',
      type: 'boolean',
      label: L('Show author', 'إظهار الكاتب', 'Yazarı göster', 'Autor anzeigen', 'Afficher l’auteur', 'Visa författare'),
      defaultValue: true,
    },
    {
      // M186: "About the author" box after the body (entity authors only).
      key: 'show_author_box',
      type: 'boolean',
      label: L('Show "About the author" box', 'إظهار صندوق «عن الكاتب»', '"Yazar hakkında" kutusunu göster', 'Box „Über den Autor“ anzeigen', 'Afficher l’encadré « À propos de l’auteur »', 'Visa rutan "Om skribenten"'),
      defaultValue: true,
    },
    { key: 'show_date', type: 'boolean', label: showDate, defaultValue: true },
    { key: 'show_reading_time', type: 'boolean', label: showReadingTime, defaultValue: true },
    {
      key: 'show_tags',
      type: 'boolean',
      label: L('Show tags', 'إظهار الوسوم', 'Etiketleri göster', 'Schlagwörter anzeigen', 'Afficher les étiquettes', 'Visa taggar'),
      defaultValue: true,
    },
    {
      key: 'show_share',
      type: 'boolean',
      label: L('Show share buttons', 'إظهار أزرار المشاركة', 'Paylaşım düğmelerini göster', 'Teilen-Schaltflächen anzeigen', 'Afficher les boutons de partage', 'Visa delningsknappar'),
      defaultValue: true,
    },
    {
      key: 'show_prev_next',
      type: 'boolean',
      label: L('Show previous / next', 'إظهار السابق / التالي', 'Önceki / sonraki yazıyı göster', 'Vorherigen / nächsten Beitrag anzeigen', 'Afficher précédent / suivant', 'Visa föregående / nästa'),
      defaultValue: true,
    },
    {
      key: 'show_related_products',
      type: 'boolean',
      label: L('Show products of the post', 'إظهار منتجات المقال', 'Yazının ürünlerini göster', 'Produkte des Beitrags anzeigen', 'Afficher les produits de l’article', 'Visa inläggets produkter'),
      defaultValue: true,
    },
    {
      key: 'show_related_posts',
      type: 'boolean',
      label: L('Show more posts', 'إظهار مقالات أخرى', 'Diğer yazıları göster', 'Weitere Beiträge anzeigen', 'Afficher d’autres articles', 'Visa fler inlägg'),
      defaultValue: true,
    },
    sidebarField(),
  ],
  // Equal to BLOG_ARTICLE_DEFAULT_SETTINGS (web templateDefaults.ts, API seed).
  defaultSettings: {
    header_layout: 'classic',
    cover_width: 'wide',
    content_width: 'medium',
    font_size: 'md',
    show_progress: true,
    toc: 'inline',
    show_breadcrumb: true,
    show_excerpt: true,
    show_author: true,
    show_date: true,
    show_reading_time: true,
    show_tags: true,
    show_share: true,
    show_prev_next: true,
    show_related_products: true,
    show_related_posts: true,
    sidebar: 'end',
    // M186: last key so the M185 key order stays a prefix.
    show_author_box: true,
  },
  defaultContent: {},
};

/** The sections of the app, in the web registry's key order. */
export const BLOG_SECTION_SCHEMAS: SectionSchema[] = [latestPosts, blogListing, blogArticle];
