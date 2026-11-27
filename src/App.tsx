import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  Globe,
  Layers,
  Loader2,
  Palette,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { AssetUploader } from './components/AssetUploader';
import { MotionPlayer } from './components/MotionPlayer';
import { MultiImageUploader } from './components/MultiImageUploader';
import { SceneEditor } from './components/SceneEditor';
import {
  COLOR_PALETTES,
  DEFAULT_PREVIEW_STORYBOARD,
  PROJECT_TEMPLATES,
  TRANSITION_OPTIONS,
} from './constants/presets';
import { exportMotionVideo } from './engine/videoExporter';
import type {
  AspectRatio,
  ExportQuality,
  ProjectTemplate,
  StoryboardPlan,
  TransitionType,
  VideoColors,
  VideoLanguage,
} from './types/motion';
import { createAiThumbnail } from './utils/imageUtils';

type StudioTab = 'workspace' | 'editor' | 'templates';

function formatDurationArabic(sec: number): string {
  if (sec < 60) return `${sec} ثانية`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const minLabel = mins === 1 ? 'دقيقة' : 'دقيقتان';
  return rem === 0 ? minLabel : `${minLabel} و${rem} ث`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('workspace');

  // Form & Creative Controls
  const [prompt, setPrompt] = useState<string>(PROJECT_TEMPLATES[0].prompt);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [screenshotDataUrls, setScreenshotDataUrls] = useState<string[]>([]);
  const [language, setLanguage] = useState<VideoLanguage>('auto');

  const [colors, setColors] = useState<VideoColors>(COLOR_PALETTES[0]);
  const [durationSeconds, setDurationSeconds] = useState<number>(20);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [transition, setTransition] = useState<TransitionType>('mixed');
  const [exportQuality, setExportQuality] = useState<ExportQuality>('720p');
  const [showSubtitles, setShowSubtitles] = useState<boolean>(true);

  // Generated Output State
  const [plan, setPlan] = useState<StoryboardPlan>(DEFAULT_PREVIEW_STORYBOARD);
  const [autoPlayTick, setAutoPlayTick] = useState<number>(0);

  // Generation & Export Progress States
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [lastExportFile, setLastExportFile] = useState<{ url: string; filename: string } | null>(null);

  const [seekToTime, setSeekToTime] = useState<number | null>(null);

  // Image elements cached for exporter
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const screenImgsRef = useRef<HTMLImageElement[]>([]);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!logoDataUrl) {
      logoImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      logoImgRef.current = img;
    };
    img.src = logoDataUrl;
  }, [logoDataUrl]);

  useEffect(() => {
    if (screenshotDataUrls.length === 0) {
      screenImgsRef.current = [];
      return;
    }
    let cancelled = false;
    const loaded: HTMLImageElement[] = new Array(screenshotDataUrls.length);
    let left = screenshotDataUrls.length;
    screenshotDataUrls.forEach((src, i) => {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        loaded[i] = img;
        left--;
        if (left === 0) screenImgsRef.current = loaded.filter(Boolean);
      };
      img.onerror = () => {
        if (cancelled) return;
        left--;
        if (left === 0) screenImgsRef.current = loaded.filter(Boolean);
      };
      img.src = src;
    });
    return () => {
      cancelled = true;
    };
  }, [screenshotDataUrls]);

  useEffect(() => {
    return () => {
      if (lastExportFile?.url) {
        URL.revokeObjectURL(lastExportFile.url);
      }
    };
  }, [lastExportFile]);

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setErrorMessage('الرجاء كتابة وصف أو برومت للفيديو أولاً.');
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      // Compress thumbnails for ultra-fast Gemini API upload while keeping HD images for Canvas
      const [aiLogo, aiScreenshots] = await Promise.all([
        logoDataUrl ? createAiThumbnail(logoDataUrl, 384) : Promise.resolve(null),
        Promise.all(screenshotDataUrls.map((s) => createAiThumbnail(s, 512))),
      ]);

      const sbRes = await fetch('/api/generate-storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          language,
          durationSeconds,
          aspectRatio,
          transitionStyle: transition,
          colors,
          logoDataUrl: aiLogo,
          screenshotDataUrls: aiScreenshots,
        }),
      });

      const sbData = await sbRes.json();
      if (!sbRes.ok) {
        throw new Error(sbData.error || 'تعذر إنشاء مشاهد الفيديو.');
      }

      const generatedPlan = sbData as StoryboardPlan;
      setPlan(generatedPlan);
      setAutoPlayTick((t) => t + 1);
      setActiveTab('workspace');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء إنشاء الفيديو.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportVideo = async () => {
    if (isExporting) return;
    setErrorMessage(null);
    setIsExporting(true);
    setExportProgress(0);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportMotionVideo({
        plan,
        colors,
        language,
        aspectRatio,
        transition,
        exportQuality,
        durationSeconds,
        logoImage: logoImgRef.current,
        screenshotImages: screenImgsRef.current,
        showSubtitles,
        onProgress: (p) => setExportProgress(p),
        signal: controller.signal,
      });

      const url = URL.createObjectURL(result.blob);
      setLastExportFile({ url, filename: result.filename });

      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تصدير الفيديو على الجهاز.';
      if (msg !== 'تم إلغاء تصدير الفيديو.') {
        setErrorMessage(msg);
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const applyTemplate = (tpl: ProjectTemplate) => {
    setPrompt(tpl.prompt);
    setLanguage(tpl.language);
    setDurationSeconds(tpl.durationSeconds);
    setAspectRatio(tpl.aspectRatio);
    const preset = COLOR_PALETTES.find((c) => c.id === tpl.colorPresetId);
    if (preset) setColors(preset);
    setActiveTab('workspace');
  };

  const handleSeekHandled = useCallback(() => {
    setSeekToTime(null);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#090A0F] text-[#F4F6FB]">
      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090A0F]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-6">
          {/* Zone 1: Brand Title */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('workspace');
            }}
            className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            حَرَكة ستوديو
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden items-center gap-7 md:flex">
            <button
              type="button"
              onClick={() => setActiveTab('workspace')}
              className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'workspace'
                  ? 'border-[#FF5A36] text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              مساحة العمل
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'editor'
                  ? 'border-[#FF5A36] text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              محرر المشاهد
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'templates'
                  ? 'border-[#FF5A36] text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              نماذج جاهزة
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <button
            type="button"
            onClick={handleExportVideo}
            disabled={isExporting || isGenerating}
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF5A36] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#e84b28] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تصدير الفيديو</span>
          </button>
        </div>
      </header>

      {/* Mobile Nav Switcher */}
      <div className="flex border-b border-white/[0.08] bg-[#0E1018] px-4 py-2 md:hidden">
        <div className="flex w-full items-center gap-1 rounded-lg bg-[#141724] p-1">
          {(
            [
              { id: 'workspace', label: 'الاستوديو' },
              { id: 'editor', label: 'المشاهد' },
              { id: 'templates', label: 'نماذج' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === t.id ? 'bg-[#FF5A36] text-white' : 'text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Studio Grid */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)]">
        {/* Right Controls Sidebar (in RTL) */}
        <aside className="border-b border-white/[0.08] bg-[#0D0F16] p-6 lg:border-b-0 lg:border-l lg:border-white/[0.08]">
          <div className="space-y-6">
            {/* 1. Prompt Input */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="video-prompt" className="flex items-center gap-2 text-sm font-bold text-white">
                  <Clapperboard className="h-4 w-4 text-[#FF5A36]" />
                  <span>البرومت وفكرة الفيديو</span>
                </label>
                <button
                  type="button"
                  onClick={() => setPrompt('')}
                  className="text-xs text-slate-400 transition-colors hover:text-white"
                >
                  مسح
                </button>
              </div>
              <textarea
                id="video-prompt"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="اكتب البرومت وفكرة الفيديو: اسم المشروع، المميزات، العروض، أو خطوات العرض..."
                className="w-full rounded-lg border border-white/10 bg-[#121521] p-3 text-sm leading-relaxed text-slate-100 placeholder-slate-500 focus:border-[#FF5A36] focus:outline-none"
              />
            </section>

            <hr className="border-white/[0.08]" />

            {/* 2. Optional Brand Assets (Logo + Multiple Website Screenshots) */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Layers className="h-4 w-4 text-[#FF5A36]" />
                <span>ملفات الهوية والموقع</span>
              </div>

              <AssetUploader
                label="صورة الشعار (Logo)"
                helperText="اسحب الشعار هنا أو اضغط للاختيار"
                value={logoDataUrl}
                onChange={setLogoDataUrl}
              />

              <MultiImageUploader
                label="صور من داخل الموقع"
                helperText="ارفع صورة أو أكثر من صفحات موقعك"
                values={screenshotDataUrls}
                onChange={setScreenshotDataUrls}
                maxImages={6}
              />
            </section>

            <hr className="border-white/[0.08]" />

            {/* 3. Scene Transitions Selector */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Sparkles className="h-4 w-4 text-[#FF5A36]" />
                <span>حركة الانتقال بين المشاهد</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {TRANSITION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTransition(opt.id)}
                    className={`rounded-lg border px-2 py-2 text-center transition-colors ${
                      transition === opt.id
                        ? 'border-[#FF5A36] bg-[#FF5A36]/15 text-white'
                        : 'border-white/10 bg-[#121521] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-bold whitespace-nowrap">{opt.label}</div>
                    <div className="mt-0.5 truncate text-[10px] text-slate-400">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            <hr className="border-white/[0.08]" />

            {/* 4. Video Text Language */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Globe className="h-4 w-4 text-[#FF5A36]" />
                <span>لغة النصوص داخل الفيديو</span>
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#141724] p-1">
                {(
                  [
                    { id: 'auto', label: 'حسب البرومت' },
                    { id: 'ar', label: 'العربية' },
                    { id: 'en', label: 'English' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLanguage(opt.id)}
                    className={`rounded-md py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                      language === opt.id ? 'bg-white text-[#090A0F]' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            <hr className="border-white/[0.08]" />

            {/* 5. Video Colors */}
            <section className="space-y-3.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Palette className="h-4 w-4 text-[#FF5A36]" />
                <span>ألوان الفيديو</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {COLOR_PALETTES.map((palette) => {
                  const active = colors.id === palette.id;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      onClick={() => setColors(palette)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-right transition-colors ${
                        active
                          ? 'border-[#FF5A36] bg-[#FF5A36]/12 text-white'
                          : 'border-white/10 bg-[#121521] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span
                        className="flex h-4 w-4 shrink-0 overflow-hidden rounded-full border border-white/20"
                        style={{
                          background: `linear-gradient(135deg, ${palette.background} 50%, ${palette.primary} 50%)`,
                        }}
                      />
                      <span className="truncate text-[11px] font-medium">{palette.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Color Pickers */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#121521] px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-300">الخلفية</span>
                  <input
                    type="color"
                    value={colors.background}
                    onChange={(e) => setColors({ ...colors, id: 'custom', background: e.target.value })}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#121521] px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-300">الأساسي</span>
                  <input
                    type="color"
                    value={colors.primary}
                    onChange={(e) => setColors({ ...colors, id: 'custom', primary: e.target.value })}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#121521] px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-300">النصوص</span>
                  <input
                    type="color"
                    value={colors.text}
                    onChange={(e) => setColors({ ...colors, id: 'custom', text: e.target.value })}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </section>

            <hr className="border-white/[0.08]" />

            {/* 6. Duration (up to 120s / 2 minutes) & Aspect Ratio */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <SlidersHorizontal className="h-4 w-4 text-[#FF5A36]" />
                  <span>المدة والأبعاد</span>
                </div>
                <span className="font-mono-nums text-xs font-bold text-[#FF5A36]">
                  {formatDurationArabic(durationSeconds)}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {[15, 30, 60, 90, 120].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationSeconds(sec)}
                    className={`font-mono-nums rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      durationSeconds === sec
                        ? 'border-[#FF5A36] bg-[#FF5A36]/15 text-white'
                        : 'border-white/10 bg-[#121521] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {sec === 60 ? '1م' : sec === 120 ? '2م' : `${sec}s`}
                  </button>
                ))}
              </div>

              <input
                type="range"
                min={10}
                max={120}
                step={5}
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(parseInt(e.target.value, 10))}
                dir="ltr"
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-[#FF5A36]"
              />

              {/* Aspect Ratio */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: '16:9', label: '16:9 عرضي', desc: 'يوتيوب ومواقع' },
                    { id: '9:16', label: '9:16 طولي', desc: 'ريلز وتيك توك' },
                    { id: '1:1', label: '1:1 مربع', desc: 'إنستغرام وإكس' },
                  ] as const
                ).map((ratio) => (
                  <button
                    key={ratio.id}
                    type="button"
                    onClick={() => setAspectRatio(ratio.id)}
                    className={`rounded-lg border px-2 py-2 text-center transition-colors ${
                      aspectRatio === ratio.id
                        ? 'border-white/40 bg-white/10 text-white'
                        : 'border-white/10 bg-[#121521] text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-mono-nums text-xs font-bold">{ratio.id}</div>
                    <div className="mt-0.5 text-[10px]">{ratio.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* Primary Generate Action */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating || isExporting}
                className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#FF5A36] px-5 text-sm font-bold text-white shadow-lg shadow-[#FF5A36]/20 transition-all hover:bg-[#e84b28] disabled:opacity-60"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري تصميم الفيديو…</span>
                  </>
                ) : (
                  <>
                    <Film className="h-4 w-4" />
                    <span>إنشاء الفيديو</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>

        {/* Left Main Stage & Inspector Viewport */}
        <section className="flex flex-col gap-6 p-6 lg:p-8">
          {/* Error Banner */}
          {errorMessage && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-rose-300 hover:text-white"
              >
                إغلاق
              </button>
            </div>
          )}

          {/* Export Complete Banner */}
          {lastExportFile && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>تم تصدير الفيديو وحفظه بنجاح: {lastExportFile.filename}</span>
              </div>
              <a
                href={lastExportFile.url}
                download={lastExportFile.filename}
                className="font-bold text-emerald-300 underline hover:text-white"
              >
                تحميل الملف مرة أخرى
              </a>
            </div>
          )}

          {activeTab === 'templates' ? (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-xl font-bold text-white">نماذج وقوالب سريعة</h1>
                <p className="mt-1 text-sm text-slate-400">
                  اختر قالباً جاهزاً لتعبئة البرومت والألوان والمدة مباشرة ثم اضغط إنشاء الفيديو.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {PROJECT_TEMPLATES.map((tpl) => {
                  const palette = COLOR_PALETTES.find((c) => c.id === tpl.colorPresetId) || COLOR_PALETTES[0];
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className="group flex flex-col justify-between rounded-xl border border-white/10 bg-[#11131C] p-5 text-right transition-colors hover:border-[#FF5A36]/60 hover:bg-[#151825]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                          <span>{tpl.category}</span>
                          <span className="font-mono-nums">
                            {tpl.durationSeconds}s · {tpl.aspectRatio}
                          </span>
                        </div>
                        <h3 className="font-display mt-2 text-base font-bold text-white group-hover:text-[#FF5A36]">
                          {tpl.title}
                        </h3>
                        <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-300">{tpl.prompt}</p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3 text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/20"
                            style={{ backgroundColor: palette.primary }}
                          />
                          <span className="text-slate-400">{palette.name}</span>
                        </div>
                        <span className="font-semibold text-[#FF5A36]">استخدام القالب</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <MotionPlayer
                plan={plan}
                colors={colors}
                language={language}
                aspectRatio={aspectRatio}
                transition={transition}
                exportQuality={exportQuality}
                onChangeExportQuality={setExportQuality}
                durationSeconds={durationSeconds}
                logoDataUrl={logoDataUrl}
                screenshotDataUrls={screenshotDataUrls}
                showSubtitles={showSubtitles}
                onToggleSubtitles={() => setShowSubtitles((s) => !s)}
                onExportVideo={handleExportVideo}
                onCancelExport={handleCancelExport}
                isExporting={isExporting}
                exportProgress={exportProgress}
                seekToTime={seekToTime}
                onSeekHandled={handleSeekHandled}
                autoPlayTick={autoPlayTick}
              />

              {activeTab === 'editor' ? (
                <SceneEditor
                  plan={plan}
                  screenshotCount={screenshotDataUrls.length}
                  onChangePlan={setPlan}
                  onJumpToTime={(t) => setSeekToTime(t)}
                />
              ) : (
                /* Clean Workspace Summary Strip under Player */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-white">
                      خط زمني للمشاهد ({plan.scenes.length} مشاهد)
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('editor')}
                      className="text-xs font-semibold text-[#FF5A36] hover:underline"
                    >
                      تعديل نصوص ومشاهد الفيديو
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {plan.scenes.map((scene, idx) => {
                      const startSec = plan.scenes
                        .slice(0, idx)
                        .reduce((acc, item) => acc + item.duration, 0);
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() => setSeekToTime(startSec)}
                          className="rounded-xl border border-white/10 bg-[#11131C] p-3.5 text-right transition-colors hover:border-white/25 hover:bg-[#151825]"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span className="font-mono-nums font-bold text-[#FF5A36]">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="font-mono-nums">{scene.duration.toFixed(1)}s</span>
                          </div>
                          <p className="font-display mt-1.5 truncate text-xs font-bold text-white">
                            {scene.headline}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                            {scene.caption || scene.subheadline}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
