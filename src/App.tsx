import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AssetUploader } from './components/AssetUploader';
import { MotionPlayer } from './components/MotionPlayer';
import { MultiImageUploader } from './components/MultiImageUploader';
import { createBlankDesignScene, SceneEditor } from './components/SceneEditor';
import { VideoUploader } from './components/VideoUploader';
import {
  COLOR_PALETTES,
  DEFAULT_PREVIEW_STORYBOARD,
  DESIGN_VARIANT_NAMES,
  PROJECT_TEMPLATES,
  SCENE_COLOR_THEMES,
  TRANSITION_OPTIONS,
} from './constants/presets';
import { exportMotionVideo } from './engine/videoExporter';
import type {
  AspectRatio,
  ExportQuality,
  MotionScene,
  ProjectTemplate,
  SceneType,
  StoryboardPlan,
  TransitionType,
  UploadedVideoAsset,
  VideoColors,
  VideoLanguage,
  VideoRole,
} from './types/motion';
import { compressImageFile, createAiThumbnail } from './utils/imageUtils';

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
  const [uploadedVideos, setUploadedVideos] = useState<UploadedVideoAsset[]>([]);
  const [defaultVideoRole, setDefaultVideoRole] = useState<VideoRole>('main');
  const [language, setLanguage] = useState<VideoLanguage>('auto');

  const videoObjectUrls = useMemo(
    () => uploadedVideos.map((v) => v.objectUrl),
    [uploadedVideos]
  );

  const [colors, setColors] = useState<VideoColors>(COLOR_PALETTES[0]);
  const [multiColorMode, setMultiColorMode] = useState<boolean>(false);
  const [colorShuffleTick, setColorShuffleTick] = useState<number>(0);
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
  const quickAddPhotoInputRef = useRef<HTMLInputElement | null>(null);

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

  const decodeImage = (src: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      if (screenshotDataUrls.length > 0) {
        handleAssembleImagesVideo(screenshotDataUrls);
        return;
      }
      if (uploadedVideos.length > 0) {
        const mainIdx = uploadedVideos.findIndex((v) => v.role === 'main');
        buildMainVideoPlan(uploadedVideos, mainIdx !== -1 ? mainIdx : 0);
        return;
      }
      setErrorMessage('الرجاء كتابة وصف للفيديو أو رفع صور لتجميعها في فيديو موشن جرافيك.');
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 50000);

    try {
      // Compress thumbnails for ultra-fast Gemini API upload while keeping HD images for Canvas
      const [aiLogo, aiScreenshots] = await Promise.all([
        logoDataUrl ? createAiThumbnail(logoDataUrl, 384) : Promise.resolve(null),
        Promise.all(screenshotDataUrls.map((s) => createAiThumbnail(s, 512))),
      ]);

      const sbRes = await fetch('/api/generate-storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          language,
          durationSeconds,
          aspectRatio,
          transitionStyle: transition,
          colors,
          logoDataUrl: aiLogo,
          screenshotDataUrls: aiScreenshots,
          externalVideos: uploadedVideos.map((v) => ({
            name: v.name,
            duration: v.duration,
            role: v.role,
            thumbnailDataUrl: v.thumbnailDataUrl || undefined,
          })),
        }),
      });

      const rawText = await sbRes.text();
      let sbData: Partial<StoryboardPlan> & { error?: string } = {};
      try {
        sbData = JSON.parse(rawText);
      } catch {
        throw new Error(
          sbRes.ok
            ? 'تعذر قراءة استجابة الخادم. يرجى المحاولة مرة أخرى.'
            : `تعذر الاتصال بالخادم (${sbRes.status}). يرجى المحاولة مرة أخرى.`
        );
      }

      if (!sbRes.ok || !Array.isArray(sbData.scenes) || sbData.scenes.length === 0) {
        throw new Error(sbData.error || 'تعذر إنشاء مشاهد الفيديو.');
      }

      const generatedPlan = sbData as StoryboardPlan;
      setPlan(
        multiColorMode
          ? {
              ...generatedPlan,
              scenes: applyDistinctDesigns(generatedPlan.scenes, colorShuffleTick),
            }
          : generatedPlan
      );
      setAutoPlayTick((t) => t + 1);
      setActiveTab('workspace');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMessage('استغرق الطلب وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى.');
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء إنشاء الفيديو.');
      }
    } finally {
      clearTimeout(timeoutId);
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
      // Ensure uploaded logo & screenshots are fully decoded before recording starts
      const [decodedLogo, decodedScreens] = await Promise.all([
        logoImgRef.current?.complete
          ? Promise.resolve(logoImgRef.current)
          : logoDataUrl
            ? decodeImage(logoDataUrl)
            : Promise.resolve(null),
        screenImgsRef.current.length === screenshotDataUrls.length
          ? Promise.resolve(screenImgsRef.current)
          : Promise.all(screenshotDataUrls.map(decodeImage)).then((imgs) =>
              imgs.filter((im): im is HTMLImageElement => im !== null)
            ),
      ]);

      const result = await exportMotionVideo({
        plan,
        colors,
        language,
        aspectRatio,
        transition,
        exportQuality,
        durationSeconds,
        logoImage: decodedLogo,
        screenshotImages: decodedScreens,
        videoObjectUrls,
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

  const applyDistinctDesigns = useCallback(
    (scenes: MotionScene[], offset = 0): MotionScene[] =>
      scenes.map((scene, idx) => ({
        ...scene,
        sceneColors: { ...SCENE_COLOR_THEMES[(idx + offset) % SCENE_COLOR_THEMES.length] },
        designVariant: (idx + offset) % DESIGN_VARIANT_NAMES.length,
      })),
    []
  );

  const clearDistinctDesigns = useCallback(
    (scenes: MotionScene[]): MotionScene[] =>
      scenes.map((scene) => ({
        ...scene,
        sceneColors: undefined,
        designVariant: undefined,
      })),
    []
  );

  const toggleMultiColorMode = () => {
    const next = !multiColorMode;
    setMultiColorMode(next);
    setPlan((prev) => ({
      ...prev,
      scenes: next
        ? applyDistinctDesigns(prev.scenes, colorShuffleTick)
        : clearDistinctDesigns(prev.scenes),
    }));
  };

  const shuffleSceneDesigns = () => {
    const nextTick = colorShuffleTick + 1;
    setColorShuffleTick(nextTick);
    setMultiColorMode(true);
    setPlan((prev) => ({
      ...prev,
      scenes: applyDistinctDesigns(prev.scenes, nextTick),
    }));
  };

  const insertEmbeddedVideoClip = useCallback(
    (videos: UploadedVideoAsset[], videoIndex: number) => {
      const vid = videos[videoIndex];
      if (!vid) return;
      const isEn = plan.detectedLanguage === 'en';
      const clipDuration = Math.max(3, Math.min(12, Math.round(vid.duration * 2) / 2));
      const nextIdx = plan.scenes.length;
      const clipScene: MotionScene = {
        id: `scene-${Date.now()}-vid`,
        type: 'video_clip',
        duration: clipDuration,
        headline: isEn ? plan.brandName : 'مقطع مدمج داخل الفيديو',
        subheadline: isEn ? 'Integrated into your motion video' : 'مضاف داخل الفيديو بنفس الهوية',
        caption: isEn ? 'Edit text, logo or trim anytime' : 'يمكنك تعديل النص أو الشعار أو القص من المحرر',
        badgeText: isEn ? 'Embedded Clip' : 'فيديو مدمج',
        videoIndex,
        clipStart: 0,
        showLogo: true,
        sceneColors: multiColorMode
          ? { ...SCENE_COLOR_THEMES[(nextIdx + colorShuffleTick) % SCENE_COLOR_THEMES.length] }
          : undefined,
        designVariant: multiColorMode
          ? (nextIdx + colorShuffleTick) % DESIGN_VARIANT_NAMES.length
          : undefined,
      };

      const nextScenes = [...plan.scenes];
      const outroIdx = nextScenes.findIndex((s) => s.type === 'cta_outro');
      const insertAt = outroIdx !== -1 ? outroIdx : nextScenes.length;
      nextScenes.splice(insertAt, 0, clipScene);

      const startSec = nextScenes.slice(0, insertAt).reduce((acc, s) => acc + s.duration, 0);
      setPlan({ ...plan, scenes: nextScenes });
      setSeekToTime(startSec);
    },
    [plan, multiColorMode, colorShuffleTick]
  );

  const buildMainVideoPlan = useCallback(
    (videos: UploadedVideoAsset[], videoIndex: number) => {
      const vid = videos[videoIndex];
      if (!vid) return;
      const isEn = language === 'en' || (language === 'auto' && plan.detectedLanguage === 'en');
      const segCount = vid.duration > 36 ? 4 : vid.duration > 18 ? 3 : vid.duration > 8 ? 2 : 1;
      const segDur = Math.max(3, Number((vid.duration / segCount).toFixed(1)));

      const builtScenes: MotionScene[] = [];
      for (let i = 0; i < segCount; i++) {
        const start = Number((i * segDur).toFixed(1));
        builtScenes.push({
          id: `main-vid-${Date.now()}-${i}`,
          type: 'video_clip',
          duration: segDur,
          headline: i === 0 ? plan.brandName || '' : '',
          subheadline: '',
          caption: '',
          badgeText: isEn ? `Part ${i + 1}` : `المقطع ${i + 1}`,
          videoIndex,
          clipStart: start,
          showLogo: true,
        });
      }

      const finalScenes = multiColorMode
        ? applyDistinctDesigns(builtScenes, colorShuffleTick)
        : builtScenes;
      const totalDur = Math.max(
        10,
        Math.min(120, Math.round(finalScenes.reduce((acc, s) => acc + s.duration, 0)))
      );

      setDurationSeconds(totalDur);
      setPlan((prev) => ({
        ...prev,
        detectedLanguage: isEn ? 'en' : 'ar',
        scenes: finalScenes,
      }));
      setSeekToTime(0);
      setAutoPlayTick((t) => t + 1);
    },
    [language, plan.detectedLanguage, plan.brandName, multiColorMode, colorShuffleTick, applyDistinctDesigns]
  );

  const handleAssembleImagesVideo = useCallback(
    (imagesList: string[] = screenshotDataUrls) => {
      if (imagesList.length === 0) {
        setErrorMessage('ارفع صورة واحدة على الأقل لتجميعها في فيديو موشن جرافيك.');
        return;
      }
      setErrorMessage(null);
      const isEn = language === 'en' || (language === 'auto' && plan.detectedLanguage === 'en');
      const hasLogo = Boolean(logoDataUrl);
      const photoScenesCount = imagesList.length;
      const introDur = hasLogo ? 2.5 : 0;
      const targetTotal = Math.max(
        photoScenesCount * 3.5 + introDur,
        Math.min(120, durationSeconds)
      );
      const perPhotoDur = Math.max(
        2.5,
        Math.min(10, Number(((targetTotal - introDur) / photoScenesCount).toFixed(1)))
      );

      const assembled: MotionScene[] = [];
      if (hasLogo) {
        assembled.push({
          id: `photos-intro-${Date.now()}`,
          type: 'logo_intro',
          duration: introDur,
          headline: plan.brandName || (isEn ? 'Featured Gallery' : 'عرض الصور المميزة'),
          subheadline: plan.tagline || '',
          caption: '',
          badgeText: '',
          showLogo: true,
        });
      }

      imagesList.forEach((_, idx) => {
        const focusPresets = [
          { x: 0.5, y: 0.45 },
          { x: 0.35, y: 0.4 },
          { x: 0.65, y: 0.48 },
          { x: 0.48, y: 0.35 },
        ];
        assembled.push({
          id: `photo-scene-${Date.now()}-${idx}`,
          type: 'website_showcase',
          duration: perPhotoDur,
          headline: '',
          subheadline: '',
          caption: '',
          badgeText: '',
          imageIndex: idx,
          frameStyle: 'clean',
          showLogo: true,
          focusPoint: focusPresets[idx % focusPresets.length],
        });
      });

      const finalScenes = multiColorMode
        ? applyDistinctDesigns(assembled, colorShuffleTick)
        : assembled;

      const totalDur = Math.max(
        10,
        Math.min(120, Math.round(finalScenes.reduce((acc, s) => acc + s.duration, 0)))
      );

      setDurationSeconds(totalDur);
      setPlan((prev) => ({
        ...prev,
        detectedLanguage: isEn ? 'en' : 'ar',
        scenes: finalScenes,
      }));
      setSeekToTime(0);
      setAutoPlayTick((t) => t + 1);
      setActiveTab('workspace');
    },
    [
      screenshotDataUrls,
      language,
      plan.detectedLanguage,
      plan.brandName,
      plan.tagline,
      logoDataUrl,
      durationSeconds,
      multiColorMode,
      colorShuffleTick,
      applyDistinctDesigns,
    ]
  );

  const handleAddPhotosInsideVideo = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const isImageFile = (f: File) =>
      f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(f.name);
    const remaining = Math.max(0, 12 - screenshotDataUrls.length);
    if (remaining === 0) {
      setErrorMessage('تم الوصول إلى الحد الأقصى للصور (12 صورة). يمكنك استبدال صورة من المحرر.');
      return;
    }

    const picked = Array.from(fileList).filter(isImageFile).slice(0, remaining);
    if (picked.length === 0) return;

    try {
      const compressed = (
        await Promise.all(picked.map((f) => compressImageFile(f, 1440, 0.86)))
      ).filter(Boolean);
      if (compressed.length === 0) return;

      const startIdx = screenshotDataUrls.length;
      const nextImages = [...screenshotDataUrls, ...compressed];
      setScreenshotDataUrls(nextImages);

      const newScenes: MotionScene[] = compressed.map((_, offset) => {
        const imgIdx = startIdx + offset;
        const sceneOrder = plan.scenes.length + offset;
        return {
          id: `photo-add-${Date.now()}-${offset}`,
          type: 'website_showcase',
          duration: 4,
          headline: '',
          subheadline: '',
          caption: '',
          badgeText: '',
          imageIndex: imgIdx,
          frameStyle: 'clean',
          showLogo: true,
          sceneColors: multiColorMode
            ? { ...SCENE_COLOR_THEMES[(sceneOrder + colorShuffleTick) % SCENE_COLOR_THEMES.length] }
            : undefined,
          designVariant: multiColorMode
            ? (sceneOrder + colorShuffleTick) % DESIGN_VARIANT_NAMES.length
            : undefined,
          focusPoint: { x: 0.5, y: 0.45 },
        };
      });

      const nextScenes = [...plan.scenes];
      const outroIdx = nextScenes.findIndex((s) => s.type === 'cta_outro');
      const insertAt = outroIdx !== -1 ? outroIdx : nextScenes.length;
      nextScenes.splice(insertAt, 0, ...newScenes);

      const startSec = nextScenes.slice(0, insertAt).reduce((acc, s) => acc + s.duration, 0);
      setPlan({ ...plan, scenes: nextScenes });
      setSeekToTime(startSec);
    } catch {
      setErrorMessage('تعذر قراءة إحدى الصور المحددة.');
    }
  };

  const handleVideosUploaded = (
    nextList: UploadedVideoAsset[],
    firstNewIndex: number,
    role: VideoRole
  ) => {
    if (role === 'main') {
      const normalized = nextList.map((v, i) => ({
        ...v,
        role: i === firstNewIndex ? ('main' as VideoRole) : ('embedded' as VideoRole),
      }));
      setUploadedVideos(normalized);
      buildMainVideoPlan(normalized, firstNewIndex);
    } else {
      setUploadedVideos(nextList);
      insertEmbeddedVideoClip(nextList, firstNewIndex);
    }
  };

  const handleSetVideoRole = (videoIndex: number, role: VideoRole) => {
    if (!uploadedVideos[videoIndex]) return;
    if (role === 'main') {
      const normalized = uploadedVideos.map((v, i) => ({
        ...v,
        role: i === videoIndex ? ('main' as VideoRole) : ('embedded' as VideoRole),
      }));
      setUploadedVideos(normalized);
      buildMainVideoPlan(normalized, videoIndex);
    } else {
      const updated = uploadedVideos.map((v, i) =>
        i === videoIndex ? { ...v, role: 'embedded' as VideoRole } : v
      );
      setUploadedVideos(updated);
      insertEmbeddedVideoClip(updated, videoIndex);
    }
  };

  const handleQuickAddBlankScene = (explicitType?: SceneType) => {
    const mainVidIndex = uploadedVideos.findIndex((v) => v.role === 'main');
    const chosenVideoIndex = mainVidIndex !== -1 ? mainVidIndex : 0;
    const defaultType: SceneType =
      explicitType ??
      (uploadedVideos.length > 0
        ? 'video_clip'
        : screenshotDataUrls.length > 0
          ? 'website_showcase'
          : 'kinetic_typography');

    const created = createBlankDesignScene(
      defaultType,
      plan,
      screenshotDataUrls.length,
      uploadedVideos.length,
      multiColorMode
    );
    if (defaultType === 'video_clip' && uploadedVideos.length > 0) {
      created.videoIndex = chosenVideoIndex;
    }

    const nextScenes = [...plan.scenes];
    const outroIdx = nextScenes.findIndex((s) => s.type === 'cta_outro');
    const insertAt = outroIdx !== -1 ? outroIdx : nextScenes.length;
    nextScenes.splice(insertAt, 0, created);
    setPlan({ ...plan, scenes: nextScenes });
    const startSec = nextScenes.slice(0, insertAt).reduce((acc, s) => acc + s.duration, 0);
    setSeekToTime(startSec);
    setActiveTab('editor');
  };

  const handleQuickDeleteScene = (idx: number) => {
    if (plan.scenes.length <= 1) return;
    setPlan({
      ...plan,
      scenes: plan.scenes.filter((_, i) => i !== idx),
    });
  };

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
                placeholder="اكتب البرومت وفكرة الفيديو (أو ارفع صوراً واضغط إنشاء لتجميعها مباشرة كفيديو موشن جرافيك)..."
                className="w-full rounded-lg border border-white/10 bg-[#121521] p-3 text-sm leading-relaxed text-slate-100 placeholder-slate-500 focus:border-[#FF5A36] focus:outline-none"
              />
            </section>

            <hr className="border-white/[0.08]" />

            {/* 2. Optional Brand Assets (Logo + Multiple Website/Gallery Images) */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Layers className="h-4 w-4 text-[#FF5A36]" />
                <span>ملفات الهوية والصور والفيديو</span>
              </div>

              <AssetUploader
                label="صورة الشعار (Logo)"
                helperText="اسحب الشعار هنا أو اضغط للاختيار"
                value={logoDataUrl}
                onChange={setLogoDataUrl}
              />

              <MultiImageUploader
                label="صور لتجميعها أو عرضها بالفيديو"
                helperText="ارفع صوراً لتجميعها في فيديو موشن جرافيك"
                values={screenshotDataUrls}
                onChange={setScreenshotDataUrls}
                onAssemblePhotosVideo={() => handleAssembleImagesVideo()}
                maxImages={12}
              />

              <VideoUploader
                values={uploadedVideos}
                defaultRole={defaultVideoRole}
                onChangeDefaultRole={setDefaultVideoRole}
                onChange={setUploadedVideos}
                onSetVideoRole={handleSetVideoRole}
                onVideosUploaded={handleVideosUploaded}
                maxVideos={4}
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

            {/* 5. Video Colors & Multi-Scene Styles */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Palette className="h-4 w-4 text-[#FF5A36]" />
                  <span>ألوان الفيديو</span>
                </div>
                {multiColorMode && (
                  <span className="text-[11px] font-semibold text-[#FF5A36]">متنوع تلقائياً</span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {COLOR_PALETTES.map((palette) => {
                  const active = !multiColorMode && colors.id === palette.id;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      onClick={() => {
                        setColors(palette);
                        if (multiColorMode) {
                          setMultiColorMode(false);
                          setPlan((prev) => ({
                            ...prev,
                            scenes: clearDistinctDesigns(prev.scenes),
                          }));
                        }
                      }}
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
                    onChange={(e) => {
                      setColors({ ...colors, id: 'custom', background: e.target.value });
                      if (multiColorMode) {
                        setMultiColorMode(false);
                        setPlan((prev) => ({ ...prev, scenes: clearDistinctDesigns(prev.scenes) }));
                      }
                    }}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#121521] px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-300">الأساسي</span>
                  <input
                    type="color"
                    value={colors.primary}
                    onChange={(e) => {
                      setColors({ ...colors, id: 'custom', primary: e.target.value });
                      if (multiColorMode) {
                        setMultiColorMode(false);
                        setPlan((prev) => ({ ...prev, scenes: clearDistinctDesigns(prev.scenes) }));
                      }
                    }}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#121521] px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-300">النصوص</span>
                  <input
                    type="color"
                    value={colors.text}
                    onChange={(e) => {
                      setColors({ ...colors, id: 'custom', text: e.target.value });
                      if (multiColorMode) {
                        setMultiColorMode(false);
                        setPlan((prev) => ({ ...prev, scenes: clearDistinctDesigns(prev.scenes) }));
                      }
                    }}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>

              {/* Per-Scene Distinct Colors & Layouts Mode */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={toggleMultiColorMode}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                    multiColorMode
                      ? 'border-[#FF5A36] bg-[#FF5A36]/15 text-white'
                      : 'border-white/15 bg-[#121521] text-slate-200 hover:border-[#FF5A36]/60'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-[#FF5A36]" />
                    <span>كل مقطع بألوان وتصميم مختلف</span>
                  </span>
                  <span className="flex items-center gap-1">
                    {SCENE_COLOR_THEMES.slice(0, 4).map((theme) => (
                      <span
                        key={theme.id}
                        className="h-2.5 w-2.5 rounded-full border border-white/25"
                        style={{ backgroundColor: theme.primary }}
                      />
                    ))}
                  </span>
                </button>

                {multiColorMode && (
                  <button
                    type="button"
                    onClick={shuffleSceneDesigns}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#141724] py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:border-[#FF5A36]/50 hover:text-white"
                  >
                    <RefreshCw className="h-3 w-3 text-[#FF5A36]" />
                    <span>تبديل وتنويع الألوان والأشكال</span>
                  </button>
                )}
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
                videoObjectUrls={videoObjectUrls}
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
                  screenshotDataUrls={screenshotDataUrls}
                  onChangeScreenshots={setScreenshotDataUrls}
                  logoDataUrl={logoDataUrl}
                  onChangeLogo={setLogoDataUrl}
                  uploadedVideos={uploadedVideos}
                  multiColorMode={multiColorMode}
                  defaultColors={colors}
                  onChangePlan={setPlan}
                  onJumpToTime={(t) => setSeekToTime(t)}
                />
              ) : (
                /* Clean Workspace Summary Strip under Player */
                <div className="space-y-4">
                  <input
                    ref={quickAddPhotoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleAddPhotosInsideVideo(e.target.files);
                      e.target.value = '';
                    }}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-white">
                      خط زمني للمشاهد ({plan.scenes.length} مشاهد)
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => quickAddPhotoInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FF5A36]/40 bg-[#FF5A36]/12 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#FF5A36]"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>إضافة صور داخل الفيديو</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAddBlankScene()}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#121521] px-2.5 py-1 text-xs font-semibold text-slate-200 transition-colors hover:border-[#FF5A36] hover:text-white"
                      >
                        <Plus className="h-3.5 w-3.5 text-[#FF5A36]" />
                        <span>إضافة مقطع بنفس التصميم</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('editor')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF5A36] hover:underline"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>تعديل الشعار والكلام والصور</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {plan.scenes.map((scene, idx) => {
                      const startSec = plan.scenes
                        .slice(0, idx)
                        .reduce((acc, item) => acc + item.duration, 0);
                      const scenePalette = scene.sceneColors || colors;
                      return (
                        <div
                          key={scene.id}
                          className="group relative flex flex-col justify-between rounded-xl border border-white/10 bg-[#11131C] p-3.5 text-right transition-colors hover:border-white/25 hover:bg-[#151825]"
                        >
                          <button
                            type="button"
                            onClick={() => setSeekToTime(startSec)}
                            className="w-full text-right"
                          >
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span className="flex items-center gap-1.5">
                                <span className="font-mono-nums font-bold text-[#FF5A36]">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span
                                  className="h-2.5 w-2.5 rounded-full border border-white/20"
                                  style={{ backgroundColor: scenePalette.primary }}
                                />
                              </span>
                              <span className="font-mono-nums">{scene.duration.toFixed(1)}s</span>
                            </div>
                            <p className="font-display mt-1.5 truncate text-xs font-bold text-white">
                              {scene.headline || 'مقطع فارغ جاهز للإضافة'}
                            </p>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                              {scene.caption || scene.subheadline || 'اضغط تعديل لإضافة نص أو صورة أو تغيير الشعار'}
                            </p>
                          </button>

                          <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSeekToTime(startSec);
                                setActiveTab('editor');
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-[#FF5A36]"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>تعديل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickDeleteScene(idx)}
                              disabled={plan.scenes.length <= 1}
                              title="حذف المقطع"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-rose-400 disabled:opacity-30"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>حذف</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => handleQuickAddBlankScene()}
                      className="flex min-h-[112px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-[#0D0F16] p-3.5 text-slate-400 transition-colors hover:border-[#FF5A36] hover:text-white"
                    >
                      <Plus className="h-5 w-5 text-[#FF5A36]" />
                      <span className="text-xs font-semibold">إضافة مقطع بنفس التصميم</span>
                      <span className="text-[10px] text-slate-500">مقطع فارغ لتضيف عليه ما تريد</span>
                    </button>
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
