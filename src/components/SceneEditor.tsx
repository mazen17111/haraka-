import React from 'react';
import { Play } from 'lucide-react';
import type { MotionScene, SceneType, StoryboardPlan } from '../types/motion';

interface SceneEditorProps {
  plan: StoryboardPlan;
  screenshotCount: number;
  onChangePlan: (updated: StoryboardPlan) => void;
  onJumpToTime: (sec: number) => void;
}

const SCENE_TYPE_LABELS: Record<SceneType, string> = {
  logo_intro: 'ظهور الشعار والافتتاحية',
  kinetic_typography: 'تايبوجرافي حركي',
  website_showcase: 'استعراض الموقع',
  feature_cards: 'بطاقات المميزات',
  metric_impact: 'إبراز رقم أو إنجاز',
  cta_outro: 'الخاتمة والدعوة للإجراء',
};

export const SceneEditor: React.FC<SceneEditorProps> = ({
  plan,
  screenshotCount,
  onChangePlan,
  onJumpToTime,
}) => {
  const updateScene = (idx: number, patch: Partial<MotionScene>) => {
    const nextScenes = plan.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChangePlan({ ...plan, scenes: nextScenes });
  };

  let runningStart = 0;

  return (
    <div className="space-y-6">
      {/* Brand Metadata Row */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-white/10 bg-[#11131C] p-5 md:grid-cols-2">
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

      {/* Scenes Timeline List */}
      <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/10 bg-[#11131C]">
        {plan.scenes.map((scene, idx) => {
          const startAt = runningStart;
          runningStart += scene.duration;

          return (
            <div key={scene.id} className="p-5 transition-colors hover:bg-white/[0.015]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono-nums font-semibold text-[#FF5A36]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-200">{SCENE_TYPE_LABELS[scene.type]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums">{scene.duration.toFixed(1)}s</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {scene.type === 'website_showcase' && screenshotCount > 1 && (
                    <select
                      value={scene.imageIndex ?? 0}
                      onChange={(e) => updateScene(idx, { imageIndex: parseInt(e.target.value, 10) })}
                      className="rounded-md border border-white/10 bg-[#090A0F] px-2.5 py-1 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                    >
                      {Array.from({ length: screenshotCount }).map((_, i) => (
                        <option key={i} value={i}>
                          صورة الموقع #{i + 1}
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
                    onClick={() => onJumpToTime(startAt)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#171A28] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
                  >
                    <Play className="h-3 w-3" />
                    <span>معاينة</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">العنوان الرئيسي في المشهد</label>
                  <input
                    type="text"
                    value={scene.headline}
                    onChange={(e) => updateScene(idx, { headline: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-sm text-white focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">العنوان الفرعي</label>
                  <input
                    type="text"
                    value={scene.subheadline}
                    onChange={(e) => updateScene(idx, { subheadline: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-sm text-white focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="space-y-1 md:col-span-2">
                  <label className="text-[11px] text-slate-400">النص التوضيحي أسفل المشهد</label>
                  <input
                    type="text"
                    value={scene.caption}
                    onChange={(e) => updateScene(idx, { caption: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-slate-200 focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">مدة المشهد (ثانية)</label>
                  <input
                    type="number"
                    min={1.5}
                    max={20}
                    step={0.5}
                    value={scene.duration}
                    onChange={(e) =>
                      updateScene(idx, { duration: Math.max(1.5, Math.min(20, parseFloat(e.target.value) || 2)) })
                    }
                    className="font-mono-nums w-full rounded-lg border border-white/10 bg-[#090A0F] px-3 py-2 text-xs text-white focus:border-[#FF5A36] focus:outline-none"
                  />
                </div>
              </div>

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
