import type {
  AspectRatio,
  ExportQuality,
  StoryboardPlan,
  TransitionType,
  VideoColors,
  VideoLanguage,
} from '../types/motion';
import { getCanvasResolution, renderMotionFrame } from '../engine/motionRenderer';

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
  showSubtitles: boolean;
  onProgress: (progress: number) => void;
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function selectBestMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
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
    showSubtitles,
    onProgress,
    signal,
  } = params;

  await document.fonts.ready;

  const { width, height } = getCanvasResolution(aspectRatio, 'export', exportQuality);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير الفيديو.');
  }

  const sceneTotal = plan.scenes.reduce((acc, s) => acc + s.duration, 0);
  const actualDuration = sceneTotal > 0 ? sceneTotal : durationSeconds;

  const videoStream = canvas.captureStream(30);
  const { mimeType, ext } = selectBestMimeType();
  const recorder = new MediaRecorder(videoStream, {
    mimeType,
    videoBitsPerSecond: exportQuality === '1080p' ? 8_000_000 : 4_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  return new Promise<ExportVideoResult>((resolve, reject) => {
    let rafId = 0;
    let aborted = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      videoStream.getTracks().forEach((t) => t.stop());
    };

    const onAbort = () => {
      aborted = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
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
      showSubtitles,
    });

    recorder.start(250);
    const startTime = performance.now();

    const tick = (now: number) => {
      if (aborted) return;
      const elapsedSec = (now - startTime) / 1000;
      const current = Math.min(elapsedSec, actualDuration);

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
        showSubtitles,
      });

      onProgress(Math.min(1, current / actualDuration));

      if (elapsedSec >= actualDuration) {
        onProgress(1);
        setTimeout(() => {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 120);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
