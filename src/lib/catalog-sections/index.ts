// Builder schemas of the sections of the store app `catalog_quote` (Namez
// Business phase 7, plans/namez-business/PHASE7-DESIGN.md, sections 4 and 5):
// the catalog header and four product blocks.
// Hand-made mirror of multi-stores-web/src/components/quoteRequest/sections/
// registry.ts: same keys, field order, types, option values, limits,
// defaults, translatable keys, page types and `requiresApp`, with every text
// in the six dashboard locales. lib/sectionRequiresApp.test.mjs compares the
// two files when the web checkout is present.
//
// Every schema carries `requiresApp`, so the "Add section" dialog offers it
// only while the app is on (lib/sectionRequiresApp.ts). The four product
// blocks are placed like the other product blocks (category 'product',
// PRODUCT_TEMPLATE only) but carry no layout-containers gate: that gate list
// mirrors the API (pages-v2 section-tree.ts, lib/layoutBlocksFlag.test.mjs),
// and `requiresApp` already hides them from every other store.
//
// Type-only import: section-schemas.ts imports this file.

import type { LocalizedString, SectionSchema } from '../section-schemas';

/** Six-locale text, in the order en, ar, tr, de, fr, sv. */
const L = (en: string, ar: string, tr: string, de: string, fr: string, sv: string): LocalizedString => ({
  en, ar, tr, de, fr, sv,
});

const APP = 'catalog_quote';
const PRODUCT_ONLY: SectionSchema['pageTypes'] = ['PRODUCT_TEMPLATE'];

const SHOW_HEADING = L('Show heading', 'إظهار العنوان', 'Başlığı göster', 'Überschrift anzeigen', 'Afficher le titre', 'Visa rubrik');
const HEADING = L('Heading', 'العنوان', 'Başlık', 'Überschrift', 'Titre', 'Rubrik');

const catalogGrid: SectionSchema = {
  id: 'catalog-grid',
  label: L('Size and quantity grid', 'جدول المقاسات والكميات', 'Beden ve adet tablosu', 'Größen- und Mengenraster', 'Grille tailles et quantités', 'Storleks- och antalsrutnät'),
  icon: 'grid-3x3',
  category: 'product',
  description: L(
    'Colour tiles and one quantity field per size, with the quantity discount and the estimated total. Adds to the quote request.',
    'مربعات الألوان وحقل كمية لكل مقاس، مع خصم الكمية والإجمالي التقديري. يضيف إلى طلب عرض السعر.',
    'Renk kutucukları ve her beden için bir adet alanı; adet indirimi ve tahmini toplamla birlikte. Teklif talebine ekler.',
    'Farbkacheln und ein Mengenfeld pro Größe, mit Mengenrabatt und geschätzter Summe. Fügt zur Angebotsanfrage hinzu.',
    'Pastilles de couleur et un champ de quantité par taille, avec la remise sur quantité et le total estimé. Ajoute à la demande de devis.',
    'Färgrutor och ett antalsfält per storlek, med mängdrabatt och uppskattad summa. Lägger till i offertförfrågan.',
  ),
  pageTypes: PRODUCT_ONLY,
  requiresApp: APP,
  translatable: [],
  schema: [
    {
      key: 'show_price_line',
      type: 'boolean',
      label: L('Show the "from" price line', 'إظهار سطر السعر "ابتداءً من"', '"Başlangıç" fiyat satırını göster', 'Zeile „ab“-Preis anzeigen', 'Afficher la ligne de prix « à partir de »', 'Visa raden med ”från”-pris'),
      defaultValue: true,
    },
    {
      key: 'show_article_numbers',
      type: 'boolean',
      label: L('Show article numbers (supplier data)', 'إظهار أرقام الأصناف (بيانات المورّد)', 'Ürün numaralarını göster (tedarikçi verisi)', 'Artikelnummern anzeigen (Lieferantendaten)', 'Afficher les références (données fournisseur)', 'Visa artikelnummer (leverantörsdata)'),
      defaultValue: false,
    },
    {
      key: 'sticky_summary',
      type: 'boolean',
      label: L('Keep the summary in view on phones', 'إبقاء الملخص ظاهراً على الجوال', 'Özeti telefonda görünür tut', 'Zusammenfassung auf dem Handy sichtbar halten', 'Garder le récapitulatif visible sur mobile', 'Håll sammanfattningen synlig på mobilen'),
      defaultValue: true,
    },
  ],
  defaultSettings: { show_price_line: true, show_article_numbers: false, sticky_summary: true },
};

const catalogTiers: SectionSchema = {
  id: 'catalog-tiers',
  label: L('Quantity discount table', 'جدول خصومات الكمية', 'Adet indirimi tablosu', 'Mengenrabatt-Tabelle', 'Tableau des remises sur quantité', 'Tabell för mängdrabatt'),
  icon: 'table',
  category: 'product',
  description: L(
    'The quantity bands with the unit price in each band. Follows the grid of the same page.',
    'شرائح الكمية مع سعر القطعة في كل شريحة. يتبع جدول المقاسات في الصفحة نفسها.',
    'Adet aralıkları ve her aralıktaki birim fiyat. Aynı sayfadaki tabloyu izler.',
    'Die Mengenstaffeln mit dem Stückpreis je Staffel. Folgt dem Raster derselben Seite.',
    'Les paliers de quantité avec le prix unitaire de chaque palier. Suit la grille de la même page.',
    'Antalsintervallen med styckpriset i varje intervall. Följer rutnätet på samma sida.',
  ),
  pageTypes: PRODUCT_ONLY,
  requiresApp: APP,
  translatable: ['heading', 'note'],
  schema: [
    { key: 'show_heading', type: 'boolean', label: SHOW_HEADING, defaultValue: true },
    { key: 'heading', type: 'text', label: HEADING },
    {
      key: 'note',
      type: 'text',
      label: L('Note under the table', 'ملاحظة تحت الجدول', 'Tablonun altındaki not', 'Hinweis unter der Tabelle', 'Note sous le tableau', 'Notering under tabellen'),
    },
  ],
  defaultSettings: { show_heading: true },
};

const catalogFacts: SectionSchema = {
  id: 'catalog-facts',
  label: L('Product facts', 'بيانات المنتج', 'Ürün bilgileri', 'Produktdaten', 'Caractéristiques du produit', 'Produktfakta'),
  icon: 'list',
  category: 'product',
  description: L(
    'Article number, brand, material, weight, pack size, standards and care, from the product and from the supplier data.',
    'رقم الصنف والعلامة والخامة والوزن وعدد القطع في العبوة والمعايير والعناية، من بيانات المنتج والمورّد.',
    'Ürün numarası, marka, malzeme, ağırlık, paket adedi, standartlar ve bakım; ürün ve tedarikçi verilerinden.',
    'Artikelnummer, Marke, Material, Gewicht, Packungsgröße, Normen und Pflege, aus dem Produkt und den Lieferantendaten.',
    'Référence, marque, matière, poids, conditionnement, normes et entretien, issus du produit et des données fournisseur.',
    'Artikelnummer, varumärke, material, vikt, förpackningsstorlek, standarder och skötsel, från produkten och leverantörsdatan.',
  ),
  pageTypes: PRODUCT_ONLY,
  requiresApp: APP,
  translatable: ['heading'],
  schema: [
    { key: 'show_heading', type: 'boolean', label: SHOW_HEADING, defaultValue: true },
    { key: 'heading', type: 'text', label: HEADING },
  ],
  defaultSettings: { show_heading: true },
};

const catalogVersions: SectionSchema = {
  id: 'catalog-versions',
  label: L('Other versions', 'نسخ أخرى', 'Diğer versiyonlar', 'Weitere Ausführungen', 'Autres versions', 'Andra versioner'),
  icon: 'users',
  category: 'product',
  description: L(
    'Links to the same model for other target groups (men, women, kids). Shown only when the supplier data names them.',
    'روابط إلى الموديل نفسه لفئات أخرى (رجالي، نسائي، أطفال). تظهر فقط عند توفرها في بيانات المورّد.',
    'Aynı modelin diğer hedef gruplar (erkek, kadın, çocuk) için bağlantıları. Yalnızca tedarikçi verisinde varsa gösterilir.',
    'Links zum selben Modell für andere Zielgruppen (Herren, Damen, Kinder). Nur sichtbar, wenn die Lieferantendaten sie nennen.',
    'Liens vers le même modèle pour d’autres publics (homme, femme, enfant). Affiché seulement si les données fournisseur les indiquent.',
    'Länkar till samma modell för andra målgrupper (herr, dam, barn). Visas bara när leverantörsdatan anger dem.',
  ),
  pageTypes: PRODUCT_ONLY,
  requiresApp: APP,
  translatable: [],
  schema: [
    {
      key: 'show_images',
      type: 'boolean',
      label: L('Show product images', 'إظهار صور المنتجات', 'Ürün görsellerini göster', 'Produktbilder anzeigen', 'Afficher les images des produits', 'Visa produktbilder'),
      defaultValue: true,
    },
  ],
  defaultSettings: { show_images: true },
};

const catalogHeader: SectionSchema = {
  id: 'catalog-header',
  label: L('Catalog header', 'ترويسة الكتالوج', 'Katalog üst bilgisi', 'Katalog-Kopfzeile', 'En-tête du catalogue', 'Katalogsidhuvud'),
  icon: 'menu',
  category: 'header',
  description: L(
    'Header of a store that sells by quote request: centred logo, category menu, search (also by article number), and the quote request button with its piece count. It has no cart button.',
    'ترويسة متجر يبيع عبر طلب عرض سعر: شعار في الوسط وقائمة الفئات وبحث (برقم الصنف أيضاً) وزر طلب عرض السعر مع عدد القطع. لا تحتوي زر سلة.',
    'Teklif talebiyle satış yapan bir mağazanın üst bilgisi: ortalanmış logo, kategori menüsü, arama (ürün numarasıyla da) ve adet sayısıyla teklif talebi düğmesi. Sepet düğmesi yoktur.',
    'Kopfzeile eines Shops, der per Angebotsanfrage verkauft: zentriertes Logo, Kategoriemenü, Suche (auch nach Artikelnummer) und der Button für die Angebotsanfrage mit Stückzahl. Ohne Warenkorb-Button.',
    'En-tête d’une boutique qui vend sur demande de devis : logo centré, menu des catégories, recherche (aussi par référence) et bouton de demande de devis avec le nombre de pièces. Sans bouton panier.',
    'Sidhuvud för en butik som säljer via offertförfrågan: centrerad logotyp, kategorimeny, sök (även på artikelnummer) och knappen för offertförfrågan med antal plagg. Ingen varukorgsknapp.',
  ),
  pageTypes: ['HEADER'],
  requiresApp: APP,
  translatable: ['notice'],
  schema: [
    {
      key: 'notice',
      type: 'text',
      label: L('Notice line above the bar (optional)', 'سطر تنبيه أعلى الشريط (اختياري)', 'Çubuğun üstündeki duyuru satırı (isteğe bağlı)', 'Hinweiszeile über der Leiste (optional)', 'Ligne d’annonce au-dessus de la barre (facultatif)', 'Meddelanderad ovanför fältet (valfritt)'),
    },
    {
      key: 'menu_key',
      type: 'menuPicker',
      label: L('Category menu', 'قائمة الفئات', 'Kategori menüsü', 'Kategoriemenü', 'Menu des catégories', 'Kategorimeny'),
    },
    {
      key: 'show_search',
      type: 'boolean',
      label: L('Show search', 'إظهار البحث', 'Aramayı göster', 'Suche anzeigen', 'Afficher la recherche', 'Visa sök'),
      defaultValue: true,
    },
    {
      key: 'show_account',
      type: 'boolean',
      label: L('Show account link', 'إظهار رابط الحساب', 'Hesap bağlantısını göster', 'Konto-Link anzeigen', 'Afficher le lien du compte', 'Visa kontolänk'),
      defaultValue: false,
    },
    {
      key: 'basket_action',
      type: 'select',
      label: L('Quote request button', 'زر طلب عرض السعر', 'Teklif talebi düğmesi', 'Button Angebotsanfrage', 'Bouton de demande de devis', 'Knapp för offertförfrågan'),
      defaultValue: 'drawer',
      options: [
        { value: 'drawer', label: L('Open the request panel', 'فتح لوحة الطلب', 'Talep panelini aç', 'Anfrage-Bereich öffnen', 'Ouvrir le panneau de demande', 'Öppna förfrågningspanelen') },
        { value: 'page', label: L('Go to the request page', 'الذهاب إلى صفحة الطلب', 'Talep sayfasına git', 'Zur Anfrageseite gehen', 'Aller à la page de demande', 'Gå till förfrågningssidan') },
      ],
    },
    {
      key: 'sticky_mode',
      type: 'select',
      label: L('Sticky on scroll', 'التثبيت عند التمرير', 'Kaydırırken sabit', 'Beim Scrollen fixiert', 'Fixe au défilement', 'Fäst vid rullning'),
      defaultValue: 'always',
      options: [
        { value: 'always', label: L('Always', 'دائماً', 'Her zaman', 'Immer', 'Toujours', 'Alltid') },
        { value: 'none', label: L('Never', 'أبداً', 'Asla', 'Nie', 'Jamais', 'Aldrig') },
      ],
    },
    {
      key: 'active_style',
      type: 'select',
      label: L('Active menu item style', 'نمط عنصر القائمة النشط', 'Etkin menü öğesi stili', 'Stil des aktiven Menüpunkts', 'Style de l’élément de menu actif', 'Stil för aktivt menyval'),
      defaultValue: 'pill',
      options: [
        { value: 'pill', label: L('Filled pill', 'كبسولة مملوءة', 'Dolgulu hap', 'Gefüllte Pille', 'Pastille pleine', 'Fylld kapsel') },
        { value: 'text', label: L('Accent text', 'نص بلون التمييز', 'Vurgu rengi metin', 'Text in Akzentfarbe', 'Texte en couleur d’accent', 'Text i accentfärg') },
      ],
    },
    {
      key: 'logo_url',
      type: 'image',
      label: L('Logo override (optional)', 'استبدال الشعار (اختياري)', 'Logo değiştirme (isteğe bağlı)', 'Logo ersetzen (optional)', 'Remplacer le logo (facultatif)', 'Ersätt logotypen (valfritt)'),
    },
    {
      key: 'logo_size',
      type: 'number',
      label: L('Logo size (px)', 'حجم الشعار (px)', 'Logo boyutu (px)', 'Logogröße (px)', 'Taille du logo (px)', 'Logotypens storlek (px)'),
      min: 16,
      max: 96,
      defaultValue: 40,
    },
    {
      key: 'logo_fit',
      type: 'select',
      label: L('Logo fit', 'ملاءمة الشعار', 'Logo sığdırma', 'Logo-Einpassung', 'Ajustement du logo', 'Logotypens anpassning'),
      defaultValue: 'height',
      options: [
        { value: 'height', label: L('Keep proportions', 'الحفاظ على النِّسب', 'Oranları koru', 'Proportionen beibehalten', 'Conserver les proportions', 'Behåll proportionerna') },
        { value: 'box', label: L('Inside a square', 'داخل مربع', 'Bir kare içinde', 'In einem Quadrat', 'Dans un carré', 'Inuti en kvadrat') },
      ],
    },
    { key: 'bg_color', type: 'color', label: L('Background colour', 'لون الخلفية', 'Arka plan rengi', 'Hintergrundfarbe', 'Couleur de fond', 'Bakgrundsfärg') },
    { key: 'text_color', type: 'color', label: L('Text colour', 'لون النص', 'Metin rengi', 'Textfarbe', 'Couleur du texte', 'Textfärg') },
    {
      key: 'accent_color',
      type: 'color',
      label: L('Accent colour (notice line, count)', 'لون التمييز (سطر التنبيه، العدّاد)', 'Vurgu rengi (duyuru satırı, sayaç)', 'Akzentfarbe (Hinweiszeile, Zähler)', 'Couleur d’accent (ligne d’annonce, compteur)', 'Accentfärg (meddelanderad, antal)'),
    },
    {
      key: 'menu_accent_color',
      type: 'color',
      label: L('Menu accent colour (optional)', 'لون تمييز القائمة (اختياري)', 'Menü vurgu rengi (isteğe bağlı)', 'Menü-Akzentfarbe (optional)', 'Couleur d’accent du menu (facultatif)', 'Menyns accentfärg (valfritt)'),
    },
    { key: 'border_color', type: 'color', label: L('Border colour', 'لون الحدود', 'Kenarlık rengi', 'Rahmenfarbe', 'Couleur de la bordure', 'Kantfärg') },
  ],
  defaultSettings: {
    show_search: true,
    show_account: false,
    basket_action: 'drawer',
    sticky_mode: 'always',
    active_style: 'pill',
    logo_size: 40,
    logo_fit: 'height',
  },
};

/** The five sections of the app, in the web registry's key order. */
export const CATALOG_SECTION_SCHEMAS: SectionSchema[] = [catalogHeader, catalogGrid, catalogTiers, catalogFacts, catalogVersions];
