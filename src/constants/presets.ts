import type { ProjectTemplate, StoryboardPlan, TransitionType, VideoColors } from '../types/motion';

export const COLOR_PALETTES: VideoColors[] = [
  {
    id: 'obsidian-coral',
    name: 'مرجاني استوديو',
    background: '#0B0D14',
    surface: '#161A29',
    primary: '#FF5A36',
    accent: '#FFB547',
    text: '#F8FAFC',
  },
  {
    id: 'tech-cobalt',
    name: 'أزرق تقني',
    background: '#080E1E',
    surface: '#111C38',
    primary: '#3B82F6',
    accent: '#38BDF8',
    text: '#F8FAFC',
  },
  {
    id: 'modern-emerald',
    name: 'زمردي عصري',
    background: '#071310',
    surface: '#0E241E',
    primary: '#10B981',
    accent: '#6EE7B7',
    text: '#F0FDF4',
  },
  {
    id: 'royal-gold',
    name: 'ذهبي فاخر',
    background: '#0F0D0A',
    surface: '#1E1912',
    primary: '#D4A853',
    accent: '#F5E1A4',
    text: '#FAF8F5',
  },
  {
    id: 'clean-paper',
    name: 'أبيض نظيف',
    background: '#F4F5F7',
    surface: '#FFFFFF',
    primary: '#111827',
    accent: '#2563EB',
    text: '#0F172A',
  },
  {
    id: 'deep-crimson',
    name: 'قرمزي جريء',
    background: '#13090D',
    surface: '#231018',
    primary: '#F43F5E',
    accent: '#FB923C',
    text: '#FFF1F2',
  },
];

export const TRANSITION_OPTIONS: Array<{ id: TransitionType; label: string; desc: string }> = [
  { id: 'mixed', label: 'متنوع ذكي', desc: 'تنويع تلقائي بين الحركات' },
  { id: 'slide', label: 'انزلاق', desc: 'انتقال أفقي انسيابي' },
  { id: 'zoom', label: 'تكبير سينمائي', desc: 'اندفاع وتكبير للعمق' },
  { id: 'wipe', label: 'مسح هندسي', desc: 'كشف مائل مع وميض لوني' },
  { id: 'flip', label: 'التفاف ثلاثي', desc: 'طي وتدوير أفقي سريع' },
  { id: 'fade', label: 'تلاشي ناعم', desc: 'مزج شفاف هادئ' },
];

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'saudi-fintech',
    title: 'منصة تقنية مالية — عرض متكامل',
    category: 'التقنية المالية',
    prompt:
      'فيديو موشن جرافيك لمنصة "مِيزان" لإدارة المصاريف والفواتير للشركات، يعرض سهولة إصدار الفواتير الإلكترونية، متابعة التدفقات النقدية لحظياً، ونمو الأرباح بنسبة 40% مع أمان بنكي عالٍ.',
    language: 'ar',
    durationSeconds: 20,
    aspectRatio: '16:9',
    colorPresetId: 'tech-cobalt',
  },
  {
    id: 'egyptian-edtech',
    title: 'منصة تعليمية تفاعلية — ريلز',
    category: 'التعليم الرقمي',
    prompt:
      'فيديو موشن جرافيك لمنصة "خطوة" للتعليم التفاعلي والدورات المباشرة في التصميم والبرمجة، يبرز التمارين العملية، الشهادات المعتمدة، وأكثر من 50 ألف متدرب نشط.',
    language: 'ar',
    durationSeconds: 30,
    aspectRatio: '9:16',
    colorPresetId: 'obsidian-coral',
  },
  {
    id: 'specialty-coffee',
    title: 'متجر قهوة مختصة — عرض تعريفي',
    category: 'التجارة الإلكترونية',
    prompt:
      'فيديو تعريفي أنيق لمتجر "سُمرة" للقهوة المختصة والمحمصات الطازجة، يسلط الضوء على جودة الحبوب المختارة، التحميص اليومي، والتوصيل خلال 30 دقيقة لباب البيت.',
    language: 'ar',
    durationSeconds: 15,
    aspectRatio: '1:1',
    colorPresetId: 'royal-gold',
  },
  {
    id: 'en-saas',
    title: 'SaaS Full Product Tour — 60s',
    category: 'Software Launch',
    prompt:
      'Comprehensive 60-second motion graphics tour for PulseFlow, a workflow automation platform connecting team calendars, analytics dashboards, instant alerts, and automated reporting with 10x faster velocity.',
    language: 'en',
    durationSeconds: 60,
    aspectRatio: '16:9',
    colorPresetId: 'modern-emerald',
  },
];

export const DEFAULT_PREVIEW_STORYBOARD: StoryboardPlan = {
  brandName: 'حَرَكة ستوديو',
  tagline: 'صناعة فيديوهات الموشن جرافيك بضغطة زر',
  detectedLanguage: 'ar',
  scenes: [
    {
      id: 'preview-1',
      type: 'logo_intro',
      duration: 3.5,
      headline: 'حَرَكة ستوديو',
      subheadline: 'حوّل فكرتك إلى موشن جرافيك بصري احترافي',
      caption: 'ارفع شعارك وصور موقعك واكتب البرومت المطلوب',
      badgeText: 'تصميم موشن جرافيك',
    },
    {
      id: 'preview-2',
      type: 'website_showcase',
      duration: 4.5,
      headline: 'استعراض تفاعلي لموقعك',
      subheadline: 'أبرز عدة صفحات من موقعك داخل إطارات متحركة',
      caption: 'تحريك وتكبير سلس لإبراز تفاصيل صفحات موقعك',
      badgeText: 'عرض الواجهة',
      imageIndex: 0,
      focusPoint: { x: 0.5, y: 0.42 },
    },
    {
      id: 'preview-3',
      type: 'feature_cards',
      duration: 4,
      headline: 'تحكم كامل بالمدة والانتقالات',
      subheadline: 'فيديوهات حتى دقيقتين مع حركات انتقال احترافية',
      caption: 'رفع عدة صور · مدة حتى 120 ثانية · تصدير سريع',
      bullets: ['رفع أكثر من صورة لموقعك', 'حركات انتقال متعددة بين المشاهد', 'تصدير مباشر على جهازك'],
    },
    {
      id: 'preview-4',
      type: 'cta_outro',
      duration: 3,
      headline: 'ابدأ إنتاج فيديوك الآن',
      subheadline: 'جاهز للنشر على الويب ومنصات التواصل',
      caption: 'اكتب البرومت واضغط إنشاء ثم صدّر الفيديو',
      badgeText: 'صدّر الفيديو الآن',
    },
  ],
};
