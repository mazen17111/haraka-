import type {
  AspectRatio,
  ExportQuality,
  StoryboardPlan,
  TransitionType,
  VideoColors,
  VideoLanguage,
} from '../types/motion';
import { getCanvasResolution, renderMotionFrame } from '../engine/motionRenderer';
import { createExportVideoElements, syncVideoElements } from '../utils/videoSync';

export interface ExportVideoParams {
  plan: StoryboardPlan;
  colors: VideoColors;
  language: VideoLanguage;
  aspectRatio: AspectRatio;
  transition: TransitionType;
  exportQuality: ExportQuality;
  durationSeconds: number;
  logoImage: HTMLImageElement | null;
  screenshotImages: HTMLImageElement[];
  videoObjectUrls?: string[];
  showSubtitles: boolean;
  onProgress: (progress: number) => void;
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function createSafeRecorder(
  stream: MediaStream,
  exportQuality: ExportQuality
): { recorder: MediaRecorder; mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];

  const bps = exportQuality === '1080p' ? 8_000_000 : 4_500_000;

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      try {
        const recorder = new MediaRecorder(stream, {
          mimeType: c.mimeType,
          videoBitsPerSecond: bps,
        });
        return { recorder, mimeType: c.mimeType, ext: c.ext };
      } catch {
        // Try next codec candidate
      }
    }
  }

  // Ultimate browser default fallback
  const fallbackRecorder = new MediaRecorder(stream);
  const actualMime = fallbackRecorder.mimeType || 'video/webm';
  const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
  return { recorder: fallbackRecorder, mimeType: actualMime, ext };
}

export async function exportMotionVideo(params: ExportVideoParams): Promise<ExportVideoResult> {
  const {
    plan,
    colors,
    language,
    aspectRatio,
    transition,
    exportQuality,
    durationSeconds,
    logoImage,
    screenshotImages,
    videoObjectUrls = [],
    showSubtitles,
    onProgress,
    signal,
  } = params;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('متصفحك الحالي لا يدعم تصدير الفيديو المباشر. يرجى استخدام Chrome أو Edge أو Safari الحديث.');
  }

  await document.fonts.ready;
  const videoElements = await createExportVideoElements(videoObjectUrls);

  const { width, height } = getCanvasResolution(aspectRatio, 'export', exportQuality);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير الفيديو.');
  }

  const sceneTotal = plan.scenes.reduce((acc, s) => acc + s.duration, 0);
  const actualDuration = sceneTotal > 0 ? sceneTotal : durationSeconds;

  const videoStream = canvas.captureStream(30);
  const { recorder, mimeType, ext } = createSafeRecorder(videoStream, exportQuality);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  return new Promise<ExportVideoResult>((resolve, reject) => {
    let rafId = 0;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let aborted = false;
    let finished = false;
    let lastDrawPerf = 0;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
      videoElements.forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
        } catch {
          // ignore
        }
      });
      videoStream.getTracks().forEach((t) => t.stop());
    };

    const onAbort = () => {
      aborted = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
      reject(new Error('تم إلغاء تصدير الفيديو.'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    recorder.onerror = () => {
      cleanup();
      reject(new Error('حدث خطأ أثناء تسجيل ملف الفيديو.'));
    };

    recorder.onstop = () => {
      cleanup();
      if (aborted) return;
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0) {
        reject(new Error('لم يتم تسجيل بيانات الفيديو. يرجى المحاولة مرة أخرى بجودة 720p.'));
        return;
      }
      const safeName =
        (plan.brandName || 'motion-video')
          .trim()
          .replace(/[^\p{L}\p{N}_-]+/gu, '-')
          .replace(/^-+|-+$/g, '') || 'haraka-motion';
      resolve({
        blob,
        filename: `${safeName}-${aspectRatio.replace(':', 'x')}-${exportQuality}.${ext}`,
        mimeType,
      });
    };

    syncVideoElements(videoElements, plan.scenes, 0, true);
    renderMotionFrame({
      ctx,
      width,
      height,
      currentTime: 0,
      totalDuration: actualDuration,
      plan,
      colors,
      language,
      aspectRatio,
      transition,
      logoImage,
      screenshotImages,
      videoElements,
      showSubtitles,
    });

    recorder.start(250);
    const startTime = performance.now();
    lastDrawPerf = startTime;

    const stepFrame = (now: number) => {
      if (aborted || finished) return;
      lastDrawPerf = now;
      const elapsedSec = (now - startTime) / 1000;
      const current = Math.min(elapsedSec, actualDuration);

      syncVideoElements(videoElements, plan.scenes, current, true);
      renderMotionFrame({
        ctx,
        width,
        height,
        currentTime: current,
        totalDuration: actualDuration,
        plan,
        colors,
        language,
        aspectRatio,
        transition,
        logoImage,
        screenshotImages,
        videoElements,
        showSubtitles,
      });

      onProgress(Math.min(1, current / actualDuration));

      if (elapsedSec >= actualDuration) {
        finished = true;
        onProgress(1);
        setTimeout(() => {
          if (recorder.state !== 'inactive') {
            try {
              recorder.requestData();
            } catch {
              // ignore if unsupported
            }
            recorder.stop();
          }
        }, 160);
        return;
      }

      rafId = requestAnimationFrame(stepFrame);
    };

    // Keep export progressing even if browser throttles requestAnimationFrame in background tabs
    fallbackTimer = setInterval(() => {
      const now = performance.now();
      if (!aborted && !finished && now - lastDrawPerf > 180) {
        stepFrame(now);
      }
    }, 200);

    rafId = requestAnimationFrame(stepFrame);
  });
}
