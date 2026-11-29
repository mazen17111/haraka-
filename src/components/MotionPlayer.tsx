import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Captions, Download, Pause, Play, RotateCcw, X } from 'lucide-react';
import type {
  AspectRatio,
  ExportQuality,
  StoryboardPlan,
  TransitionType,
  VideoColors,
  VideoLanguage,
} from '../types/motion';
import { getCanvasResolution, renderMotionFrame } from '../engine/motionRenderer';
import { syncVideoElements } from '../utils/videoSync';

interface MotionPlayerProps {
  plan: StoryboardPlan;
  colors: VideoColors;
  language: VideoLanguage;
  aspectRatio: AspectRatio;
  transition: TransitionType;
  exportQuality: ExportQuality;
  onChangeExportQuality: (q: ExportQuality) => void;
  durationSeconds: number;
  logoDataUrl: string | null;
  screenshotDataUrls: string[];
  videoObjectUrls: string[];
  showSubtitles: boolean;
  onToggleSubtitles: () => void;
  onExportVideo: () => void;
  onCancelExport: () => void;
  isExporting: boolean;
  exportProgress: number;
  seekToTime: number | null;
  onSeekHandled: () => void;
  autoPlayTick: number;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const MotionPlayer: React.FC<MotionPlayerProps> = ({
  plan,
  colors,
  language,
  aspectRatio,
  transition,
  exportQuality,
  onChangeExportQuality,
  durationSeconds,
  logoDataUrl,
  screenshotDataUrls,
  videoObjectUrls,
  showSubtitles,
  onToggleSubtitles,
  onExportVideo,
  onCancelExport,
  isExporting,
  exportProgress,
  seekToTime,
  onSeekHandled,
  autoPlayTick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [uiTime, setUiTime] = useState(0);
  const [activeSceneTitle, setActiveSceneTitle] = useState('');
  const [fontsLoaded, setFontsLoaded] = useState(false);

  const currentTimeRef = useRef(0);
  const logoImageRef = useRef<HTMLImageElement | null>(null);
  const screenshotImagesRef = useRef<HTMLImageElement[]>([]);
  const videoElementsRef = useRef<HTMLVideoElement[]>([]);
  const [assetTick, setAssetTick] = useState(0);

  const effectiveDuration = useMemo(() => {
    const sceneTotal = plan.scenes.reduce((acc, s) => acc + s.duration, 0);
    return sceneTotal > 0 ? sceneTotal : durationSeconds;
  }, [plan.scenes, durationSeconds]);

  useEffect(() => {
    document.fonts.ready.then(() => {
      setFontsLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!logoDataUrl) {
      logoImageRef.current = null;
      setAssetTick((t) => t + 1);
      return;
    }
    const img = new Image();
    img.onload = () => {
      logoImageRef.current = img;
      setAssetTick((t) => t + 1);
    };
    img.src = logoDataUrl;
  }, [logoDataUrl]);

  useEffect(() => {
    if (!screenshotDataUrls || screenshotDataUrls.length === 0) {
      screenshotImagesRef.current = [];
      setAssetTick((t) => t + 1);
      return;
    }

    let cancelled = false;
    const loaded: HTMLImageElement[] = new Array(screenshotDataUrls.length);
    let remaining = screenshotDataUrls.length;

    screenshotDataUrls.forEach((src, idx) => {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        loaded[idx] = img;
        remaining--;
        if (remaining === 0) {
          screenshotImagesRef.current = loaded.filter(Boolean);
          setAssetTick((t) => t + 1);
        }
      };
      img.onerror = () => {
        if (cancelled) return;
        remaining--;
        if (remaining === 0) {
          screenshotImagesRef.current = loaded.filter(Boolean);
          setAssetTick((t) => t + 1);
        }
      };
      img.src = src;
    });

    return () => {
      cancelled = true;
    };
  }, [screenshotDataUrls]);

  // Preload hidden HTMLVideoElement instances for uploaded external videos
  useEffect(() => {
    if (!videoObjectUrls || videoObjectUrls.length === 0) {
      videoElementsRef.current.forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
        } catch {
          // ignore
        }
      });
      videoElementsRef.current = [];
      setAssetTick((t) => t + 1);
      return;
    }

    const els = videoObjectUrls.map((url) => {
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      vid.src = url;
      vid.onloadeddata = () => setAssetTick((t) => t + 1);
      vid.onseeked = () => setAssetTick((t) => t + 1);
      return vid;
    });
    videoElementsRef.current = els;
    setAssetTick((t) => t + 1);

    return () => {
      els.forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
        } catch {
          // ignore
        }
      });
    };
  }, [videoObjectUrls]);

  const resolution = useMemo(() => getCanvasResolution(aspectRatio, 'preview'), [aspectRatio]);

  const drawAtTime = useCallback(
    (timeSec: number, playingState = false) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      syncVideoElements(videoElementsRef.current, plan.scenes, timeSec, playingState);

      const scene = renderMotionFrame({
        ctx,
        width: resolution.width,
        height: resolution.height,
        currentTime: timeSec,
        totalDuration: effectiveDuration,
        plan,
        colors,
        language,
        aspectRatio,
        transition,
        logoImage: logoImageRef.current,
        screenshotImages: screenshotImagesRef.current,
        videoElements: videoElementsRef.current,
        showSubtitles,
      });
      return scene;
    },
    [
      resolution,
      effectiveDuration,
      plan,
      colors,
      language,
      aspectRatio,
      transition,
      showSubtitles,
    ]
  );

  // Redraw when static props or assets change
  useEffect(() => {
    const scene = drawAtTime(currentTimeRef.current, isPlaying);
    if (scene) setActiveSceneTitle(scene.headline);
  }, [drawAtTime, fontsLoaded, assetTick, isPlaying]);

  // Auto-play whenever a new video storyboard is generated
  useEffect(() => {
    if (autoPlayTick > 0) {
      currentTimeRef.current = 0;
      setUiTime(0);
      setIsPlaying(true);
    }
  }, [autoPlayTick]);

  // Handle external seek requests
  useEffect(() => {
    if (seekToTime === null) return;
    const clamped = Math.max(0, Math.min(effectiveDuration, seekToTime));
    currentTimeRef.current = clamped;
    setUiTime(clamped);
    const scene = drawAtTime(clamped, isPlaying);
    if (scene) setActiveSceneTitle(scene.headline);
    onSeekHandled();
  }, [seekToTime, effectiveDuration, drawAtTime, onSeekHandled, isPlaying]);

  // Zero-jank 60fps Canvas loop (syncs React slider/timecode every ~100ms)
  useEffect(() => {
    if (!isPlaying) {
      syncVideoElements(videoElementsRef.current, plan.scenes, currentTimeRef.current, false);
      return;
    }

    let rafId = 0;
    let lastPerf = performance.now();
    let lastUiSync = lastPerf;

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastPerf) / 1000);
      lastPerf = now;

      const next = currentTimeRef.current + dt;
      if (next >= effectiveDuration) {
        currentTimeRef.current = 0;
        setUiTime(0);
        setIsPlaying(false);
        const s = drawAtTime(0, false);
        if (s) setActiveSceneTitle(s.headline);
        return;
      }

      currentTimeRef.current = next;
      const scene = drawAtTime(next, true);

      if (now - lastUiSync >= 95) {
        lastUiSync = now;
        setUiTime(next);
        if (scene) {
          setActiveSceneTitle((prev) => (prev === scene.headline ? prev : scene.headline));
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, effectiveDuration, drawAtTime, plan.scenes]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      setUiTime(currentTimeRef.current);
      syncVideoElements(videoElementsRef.current, plan.scenes, currentTimeRef.current, false);
    } else {
      if (currentTimeRef.current >= effectiveDuration - 0.1) {
        currentTimeRef.current = 0;
        setUiTime(0);
      }
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    currentTimeRef.current = 0;
    setUiTime(0);
    setIsPlaying(true);
  };

  const handleScrub = (val: number) => {
    currentTimeRef.current = val;
    setUiTime(val);
    const scene = drawAtTime(val, isPlaying);
    if (scene) setActiveSceneTitle(scene.headline);
  };

  const sceneMarkers = useMemo(() => {
    let acc = 0;
    return plan.scenes.map((scene) => {
      const start = acc;
      acc += scene.duration;
      return {
        id: scene.id,
        headline: scene.headline,
        start,
      };
    });
  }, [plan.scenes]);

  return (
    <div className="flex flex-col gap-4">
      {/* Stage Header Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-200">{plan.brandName}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-nums">
            {resolution.width}×{resolution.height}
          </span>
          <span aria-hidden="true">·</span>
          <span>{aspectRatio}</span>
          {activeSceneTitle && (
            <>
              <span aria-hidden="true">·</span>
              <span className="max-w-[240px] truncate text-slate-300">{activeSceneTitle}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#121521] p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => onChangeExportQuality('720p')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                exportQuality === '720p' ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              720p سريع
            </button>
            <button
              type="button"
              onClick={() => onChangeExportQuality('1080p')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                exportQuality === '1080p' ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              1080p فائق
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleSubtitles}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showSubtitles
                ? 'border-[#FF5A36]/50 bg-[#FF5A36]/15 text-white'
                : 'border-white/10 bg-[#121521] text-slate-300 hover:bg-white/5'
            }`}
          >
            <Captions className="h-3.5 w-3.5" />
            <span>النصوص السفلية</span>
          </button>
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="relative flex min-h-[380px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#050609] p-4 lg:min-h-[460px]">
        <canvas
          ref={canvasRef}
          width={resolution.width}
          height={resolution.height}
          onClick={togglePlay}
          className={`cursor-pointer rounded-lg shadow-2xl transition-all ${
            aspectRatio === '9:16'
              ? 'h-[430px] w-auto'
              : aspectRatio === '1:1'
                ? 'h-[420px] w-auto'
                : 'max-h-[460px] w-full max-w-[820px] object-contain'
          }`}
        />

        {/* Export Progress Overlay */}
        {isExporting && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#090A0F]/88 backdrop-blur-sm">
            <div className="w-72 space-y-3 text-center">
              <p className="font-display text-base font-bold text-white">
                جاري تصدير الفيديو ({exportQuality})
              </p>
              <p className="text-xs text-slate-300">يتم الآن تسجيل جميع المشاهد والانتقالات…</p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#FF5A36] transition-all duration-150"
                  style={{ width: `${Math.round(exportProgress * 100)}%` }}
                />
              </div>
              <p className="font-mono-nums text-xs font-semibold text-[#FF5A36]">
                {Math.round(exportProgress * 100)}%
              </p>
              <button
                type="button"
                onClick={onCancelExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
                <span>إلغاء التصدير</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Transport & Timeline Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#11131C] p-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FF5A36] text-white transition-colors hover:bg-[#e84b28]"
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleRestart}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#171A28] text-slate-200 transition-colors hover:bg-white/10"
            title="إعادة من البداية"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          {/* Scrubbable Timeline */}
          <div className="relative flex-1 px-1">
            <input
              type="range"
              min={0}
              max={effectiveDuration}
              step={0.05}
              value={uiTime}
              onChange={(e) => handleScrub(parseFloat(e.target.value))}
              dir="ltr"
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-[#FF5A36]"
            />
            <div className="mt-1.5 flex items-center gap-2 overflow-x-auto text-[11px] text-slate-400">
              {sceneMarkers.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleScrub(m.start)}
                  className="whitespace-nowrap text-[11px] text-slate-400 transition-colors hover:text-white"
                >
                  {i + 1}. {m.headline}
                </button>
              ))}
            </div>
          </div>

          {/* Timecode */}
          <div className="font-mono-nums shrink-0 text-xs text-slate-200" dir="ltr">
            {formatTimecode(uiTime)} / {formatTimecode(effectiveDuration)}
          </div>

          <button
            type="button"
            onClick={onExportVideo}
            disabled={isExporting}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-white px-4 text-xs font-bold text-[#090A0F] transition-colors hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>تصدير على الجهاز</span>
          </button>
        </div>
      </div>
    </div>
  );
};
