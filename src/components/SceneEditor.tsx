import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, ImagePlus, Palette, Play, Plus, Trash2 } from 'lucide-react';
import { DESIGN_VARIANT_NAMES, SCENE_COLOR_THEMES } from '../constants/presets';
import type {
  MotionScene,
  SceneType,
  StoryboardPlan,
  UploadedVideoAsset,
  VideoColors,
} from '../types/motion';
import { compressImageFile } from '../utils/imageUtils';
import { AssetUploader } from './AssetUploader';
import { MultiImageUploader } from './MultiImageUploader';

interface SceneEditorProps {
  plan: StoryboardPlan;
  screenshotDataUrls: string[];
  onChangeScreenshots: (next: string[]) => void;
  logoDataUrl: string | null;
  onChangeLogo: (next: string | null) => void;
  uploadedVideos: UploadedVideoAsset[];
  multiColorMode: boolean;
  defaultColors: VideoColors;
  onChangePlan: (updated: StoryboardPlan) => void;
  onJumpToTime: (sec: number) => void;
}

export const SCENE_TYPE_LABELS: Record<SceneType, string> = {
  logo_intro: 'ظهور الشعار والافتتاحية',
  kinetic_typography: 'تايبوجرافي حركي',
  website_showcase: 'استعراض صورة / موقع',
  feature_cards: 'بطاقات المميزات',
  metric_impact: 'إبراز رقم أو إنجاز',
  video_clip: 'مقطع فيديو خارجي',
  cta_outro: 'الخاتمة والدعوة للإجراء',
};

export function createBlankDesignScene(
  type: SceneType,
  plan: StoryboardPlan,
  screenshotCount: number,
  videoCount: number,
  multiColorMode = false
): MotionScene {
  const idx = plan.scenes.length;
  const id = `scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const sceneColors = multiColorMode
    ? SCENE_COLOR_THEMES[idx % SCENE_COLOR_THEMES.length]
    : undefined;
  const designVariant = multiColorMode ? idx % DESIGN_VARIANT_NAMES.length : undefined;

  return {
    id,
    type,
    duration: type === 'video_clip' ? 5 : 4,
    headline: '',
    subheadline: '',
    caption: '',
    badgeText: '',
    bullets: type === 'feature_cards' ? ['', '', ''] : undefined,
    statValue: type === 'metric_impact' ? '' : undefined,
    statLabel: type === 'metric_impact' ? '' : undefined,
    imageIndex: screenshotCount > 0 ? idx % screenshotCount : 0,
    frameStyle: type === 'website_showcase' ? 'clean' : undefined,
    videoIndex: videoCount > 0 ? 0 : 0,
    clipStart: 0,
    showLogo: true,
    sceneColors,
    designVariant,
    focusPoint: { x: 0.5, y: 0.45 },
  };
}

export const SceneEditor: React.FC<SceneEditorProps> = ({
  plan,
  screenshotDataUrls,
  onChangeScreenshots,
  logoDataUrl,
  onChangeLogo,
  uploadedVideos,
  multiColorMode,
  defaultColors,
  onChangePlan,
  onJumpToTime,
}) => {
  const defaultNewType: SceneType =
    uploadedVideos.length > 0
      ? 'video_clip'
      : screenshotDataUrls.length > 0
        ? 'website_showcase'
        : 'kinetic_typography';
  const [newSceneType, setNewSceneType] = useState<SceneType>(defaultNewType);
  const scenePhotoInputRef = useRef<HTMLInputElement>(null);
  const scenePhotoTargetRef = useRef<{ sceneIdx: number; asOverlay: boolean } | null>(null);

  const handleScenePhotoPicked = async (file: File | undefined) => {
    const target = scenePhotoTargetRef.current;
    scenePhotoTargetRef.current = null;
    if (!target || !file) return;
    const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(file.name);
    if (!isImg) return;
    try {
      const compressed = await compressImageFile(file, 1440, 0.86);
      if (!compressed) return;
      const nextImages = [...screenshotDataUrls, compressed].slice(0, 12);
      const newImageIndex = nextImages.length - 1;
      onChangeScreenshots(nextImages);
      const nextScenes = plan.scenes.map((s, i) =>
        i === target.sceneIdx
          ? target.asOverlay
            ? { ...s, overlayImageIndex: newImageIndex }
            : { ...s, imageIndex: newImageIndex, frameStyle: s.frameStyle || 'clean' }
          : s
      );
      onChangePlan({ ...plan, scenes: nextScenes });
    } catch {
      // Ignore invalid image
    }
  };

  const updateScene = (idx: number, patch: Partial<MotionScene>) => {
    const nextScenes = plan.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChangePlan({ ...plan, scenes: nextScenes });
  };

  const deleteScene = (idx: number) => {
    if (plan.scenes.length <= 1) return;
    onChangePlan({
      ...plan,
      scenes: plan.scenes.filter((_, i) => i !== idx),
    });
  };

  const duplicateScene = (idx: number) => {
    const source = plan.scenes[idx];
    if (!source) return;
    const clone: MotionScene = {
      ...source,
      id: `scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      bullets: source.bullets ? [...source.bullets] : undefined,
      sceneColors: source.sceneColors ? { ...source.sceneColors } : undefined,
      focusPoint: source.focusPoint ? { ...source.focusPoint } : undefined,
    };
    const nextScenes = [...plan.scenes];
    nextScenes.splice(idx + 1, 0, clone);
    onChangePlan({ ...plan, scenes: nextScenes });
  };

  const moveScene = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= plan.scenes.length) return;
    const nextScenes = [...plan.scenes];
    const [moved] = nextScenes.splice(idx, 1);
    nextScenes.splice(target, 0, moved);
    onChangePlan({ ...plan, scenes: nextScenes });
  };

  const insertBlankSceneAt = (idx: number, type: SceneType) => {
    const created = createBlankDesignScene(
      type,
      plan,
      screenshotDataUrls.length,
      uploadedVideos.length,
      multiColorMode
    );
    const nextScenes = [...plan.scenes];
    nextScenes.splice(idx, 0, created);
    onChangePlan({ ...plan, scenes: nextScenes });
  };

  let runningStart = 0;

  return (
    <div className="space-y-6">
      <input
        ref={scenePhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleScenePhotoPicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Brand Metadata & Quick Logo/Images Editor */}
      <div className="space-y-4 rounded-xl border border-white/10 bg-[#11131C] p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">اسم العلامة التجارية</label>
            <input
              type="text"
              value={plan.brandName}
              onChange={(e) => onChangePlan({ ...plan, brandName: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-sm text-white focus:border-[#FF5A36] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">الشعار اللفظي (Tagline)</label>
            <input
              type="text"
              value={plan.tagline}
              onChange={(e) => onChangePlan({ ...plan, tagline: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-sm text-white focus:border-[#FF5A36] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 md:grid-cols-2">
          <AssetUploader
            label="تغيير الشعار المرفوع"
            helperText="اضغط لتغيير أو رفع الشعار"
            value={logoDataUrl}
            onChange={onChangeLogo}
          />
          <MultiImageUploader
            label="تغيير أو إضافة صور داخل الفيديو"
            helperText="أضف أو استبدل الصور المجمعة"
            values={screenshotDataUrls}
            onChange={onChangeScreenshots}
            maxImages={12}
          />
        </div>
      </div>

      {/* Quick Add Blank Scene Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11131C] px-5 py-3.5">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-white">إضافة مقطع فارغ بنفس التصميم</p>
          <p className="text-[11px] text-slate-400">
            يُنشئ مقطعاً جاهزاً (من الفيديو أو الصور أو التصميم) بدون نصوص مسبقة لتضيف عليه ما تريد
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={newSceneType}
            onChange={(e) => setNewSceneType(e.target.value as SceneType)}
            className="rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
          >
            {Object.entries(SCENE_TYPE_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => insertBlankSceneAt(plan.scenes.length, newSceneType)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A36] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#e84b28] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>إضافة مقطع بنفس التصميم</span>
          </button>
        </div>
      </div>

      {/* Scenes Timeline List */}
      <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/10 bg-[#11131C]">
        {plan.scenes.map((scene, idx) => {
          const startAt = runningStart;
          runningStart += scene.duration;
          const activePalette = scene.sceneColors || defaultColors;
          const activeVariant = scene.designVariant ?? 0;

          return (
            <div key={scene.id} className="p-5 transition-colors hover:bg-white/[0.015]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span
                    className="h-3 w-3 rounded-full border border-white/30 shrink-0"
                    style={{ background: `linear-gradient(135deg, ${activePalette.background} 45%, ${activePalette.primary} 55%)` }}
                  />
                  <span className="font-mono-nums font-semibold text-[#FF5A36]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-200">{SCENE_TYPE_LABELS[scene.type]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">{scene.duration.toFixed(1)}s</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {scene.type === 'website_showcase' && (
                    <>
                      {screenshotDataUrls.length > 0 && (
                        <select
                          value={scene.imageIndex ?? 0}
                          onChange={(e) => updateScene(idx, { imageIndex: parseInt(e.target.value, 10) })}
                          className="rounded-md border border-white/10 bg-[#090A0F] px-2.5 py-1 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                        >
                          {screenshotDataUrls.map((_, i) => (
                            <option key={i} value={i}>
                              صورة #{i + 1}
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        value={scene.frameStyle || 'browser'}
                        onChange={(e) =>
                          updateScene(idx, { frameStyle: e.target.value as 'clean' | 'browser' })
                        }
                        className="rounded-md border border-white/10 bg-[#090A0F] px-2 py-1 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                      >
                        <option value="clean">إطار صور سينمائي</option>
                        <option value="browser">إطار متصفح</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          scenePhotoTargetRef.current = { sceneIdx: idx, asOverlay: false };
                          scenePhotoInputRef.current?.click();
                        }}
                        title="رفع صورة جديدة لهذا المشهد"
                        className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#171A28] px-2 py-1 text-xs text-slate-200 transition-colors hover:border-[#FF5A36] hover:text-white"
                      >
                        <ImagePlus className="h-3 w-3 text-[#FF5A36]" />
                        <span>رفع صورة</span>
                      </button>
                    </>
                  )}

                  {scene.type !== 'website_showcase' && (
                    <>
                      {screenshotDataUrls.length > 0 && (
                        <select
                          value={scene.overlayImageIndex ?? -1}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            updateScene(idx, { overlayImageIndex: val >= 0 ? val : undefined });
                          }}
                          className="rounded-md border border-white/10 bg-[#090A0F] px-2 py-1 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                        >
                          <option value={-1}>بدون صورة مدمجة</option>
                          {screenshotDataUrls.map((_, i) => (
                            <option key={i} value={i}>
                              صورة مدمجة #{i + 1}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          scenePhotoTargetRef.current = { sceneIdx: idx, asOverlay: true };
                          scenePhotoInputRef.current?.click();
                        }}
                        title="إضافة صورة داخل هذا المشهد"
                        className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#171A28] px-2 py-1 text-xs text-slate-200 transition-colors hover:border-[#FF5A36] hover:text-white"
                      >
                        <ImagePlus className="h-3 w-3 text-[#FF5A36]" />
                        <span>+ صورة جوا المشهد</span>
                      </button>
                    </>
                  )}

                  {scene.type === 'video_clip' && uploadedVideos.length > 0 && (
                    <select
                      value={scene.videoIndex ?? 0}
                      onChange={(e) => updateScene(idx, { videoIndex: parseInt(e.target.value, 10) })}
                      className="rounded-md border border-white/10 bg-[#090A0F] px-2.5 py-1 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                    >
                      {uploadedVideos.map((v, i) => (
                        <option key={v.id} value={i}>
                          فيديو #{i + 1} ({v.duration.toFixed(1)}s)
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={scene.type}
                    onChange={(e) => updateScene(idx, { type: e.target.value as SceneType })}
                    className="rounded-md border border-white/10 bg-[#090A0F] px-2.5 py-1 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                  >
                    {Object.entries(SCENE_TYPE_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => updateScene(idx, { showLogo: scene.showLogo === false })}
                    title={scene.showLogo === false ? 'إظهار الشعار في المشهد' : 'إخفاء الشعار في المشهد'}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                      scene.showLogo !== false
                        ? 'border-white/15 bg-[#171A28] text-slate-200'
                        : 'border-white/10 bg-[#090A0F] text-slate-500'
                    }`}
                  >
                    {scene.showLogo !== false ? <Eye className="h-3 w-3 text-[#FF5A36]" /> : <EyeOff className="h-3 w-3" />}
                    <span>الشعار</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onJumpToTime(startAt)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#171A28] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
                  >
                    <Play className="h-3 w-3" />
                    <span>معاينة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => moveScene(idx, -1)}
                    disabled={idx === 0}
                    title="تحريك للأعلى"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => moveScene(idx, 1)}
                    disabled={idx === plan.scenes.length - 1}
                    title="تحريك للأسفل"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => duplicateScene(idx)}
                    title="تكرار المقطع"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:border-[#FF5A36]/60 hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => insertBlankSceneAt(idx + 1, newSceneType)}
                    title="إضافة مقطع فارغ بعد هذا المقطع"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:border-[#FF5A36]/60 hover:text-[#FF5A36]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteScene(idx)}
                    disabled={plan.scenes.length <= 1}
                    title="حذف المقطع"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:bg-rose-600 hover:text-white disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Per-Scene Design & Color Controls */}
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] bg-[#090A0F]/60 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <Palette className="h-3.5 w-3.5 text-[#FF5A36]" />
                  <span>شكل المشهد:</span>
                </div>
                <select
                  value={activeVariant}
                  onChange={(e) => updateScene(idx, { designVariant: parseInt(e.target.value, 10) })}
                  className="rounded-md border border-white/10 bg-[#121521] px-2 py-1 text-[11px] text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                >
                  {DESIGN_VARIANT_NAMES.map((name, vIdx) => (
                    <option key={vIdx} value={vIdx}>
                      {name}
                    </option>
                  ))}
                </select>

                <span className="text-[11px] text-slate-400">ألوان المشهد:</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SCENE_COLOR_THEMES.map((theme) => {
                    const selected = scene.sceneColors?.id === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => updateScene(idx, { sceneColors: theme })}
                        title={theme.name}
                        className={`h-5 w-5 rounded-full border transition-transform ${
                          selected ? 'scale-110 border-white ring-1 ring-[#FF5A36]' : 'border-white/25 hover:scale-105'
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${theme.background} 50%, ${theme.primary} 50%)`,
                        }}
                      />
                    );
                  })}
                  {scene.sceneColors && (
                    <button
                      type="button"
                      onClick={() => updateScene(idx, { sceneColors: undefined })}
                      className="text-[10px] text-slate-400 hover:text-white"
                    >
                      اللون الموحد
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">العنوان الرئيسي في المشهد</label>
                  <input
                    type="text"
                    placeholder="اكتب العنوان الرئيسي (أو اتركه فارغاً)"
                    value={scene.headline}
                    onChange={(e) => updateScene(idx, { headline: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">العنوان الفرعي</label>
                  <input
                    type="text"
                    placeholder="اكتب العنوان الفرعي (اختياري)"
                    value={scene.subheadline}
                    onChange={(e) => updateScene(idx, { subheadline: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-4">
                <div className="space-y-1 md:col-span-2">
                  <label className="text-[11px] text-slate-400">النص التوضيحي أسفل المشهد</label>
                  <input
                    type="text"
                    placeholder="نص سفلي اختياري"
                    value={scene.caption}
                    onChange={(e) => updateScene(idx, { caption: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">الوسم / نص الزر</label>
                  <input
                    type="text"
                    value={scene.badgeText || ''}
                    placeholder="اختياري"
                    onChange={(e) => updateScene(idx, { badgeText: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">مدة المشهد (ثانية)</label>
                  <input
                    type="number"
                    min={1.5}
                    max={60}
                    step={0.5}
                    value={scene.duration}
                    onChange={(e) =>
                      updateScene(idx, { duration: Math.max(1.5, Math.min(60, parseFloat(e.target.value) || 2)) })
                    }
                    className="font-mono-nums w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-white focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
              </div>

              {scene.type === 'video_clip' && (
                <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-white/[0.06] bg-[#090A0F]/60 p-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">بداية القص من الفيديو الخارجي (ثانية)</label>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, (uploadedVideos[scene.videoIndex ?? 0]?.duration ?? 120) - 0.5)}
                      step={0.5}
                      value={scene.clipStart ?? 0}
                      onChange={(e) =>
                        updateScene(idx, { clipStart: Math.max(0, parseFloat(e.target.value) || 0) })
                      }
                      className="font-mono-nums w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-white focus:border-[#FF5A36] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-end pb-2 text-[11px] text-slate-400">
                    <span>
                      سيتم عرض اللقطة من الثانية{' '}
                      <strong className="font-mono-nums text-slate-200">{(scene.clipStart ?? 0).toFixed(1)}</strong>{' '}
                      ولمدة{' '}
                      <strong className="font-mono-nums text-[#FF5A36]">{scene.duration.toFixed(1)}</strong>{' '}
                      ثانية.
                    </span>
                  </div>
                </div>
              )}

              {scene.type === 'feature_cards' && (
                <div className="mt-3 space-y-1">
                  <label className="text-[11px] text-slate-400">نقاط المميزات (مفصولة بفاصلة)</label>
                  <input
                    type="text"
                    value={(scene.bullets || []).join('، ')}
                    onChange={(e) =>
                      updateScene(idx, {
                        bullets: e.target.value
                          .split(/[،,]/)
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 3),
                      })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
              )}

              {scene.type === 'metric_impact' && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">القيمة الرقمية</label>
                    <input
                      type="text"
                      value={scene.statValue || ''}
                      onChange={(e) => updateScene(idx, { statValue: e.target.value })}
                      className="font-mono-nums w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-white focus:border-[#FF5A36] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">وصف الإحصائية</label>
                    <input
                      type="text"
                      value={scene.statLabel || ''}
                      onChange={(e) => updateScene(idx, { statLabel: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-white focus:border-[#FF5A36] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
