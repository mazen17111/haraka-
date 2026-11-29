import type { MotionScene } from '../types/motion';

export function findSceneAtTime(scenes: MotionScene[], currentTime: number) {
  let elapsed = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const end = elapsed + scene.duration;
    if (currentTime <= end || i === scenes.length - 1) {
      return {
        activeIdx: i,
        activeScene: scene,
        localTime: Math.max(0, currentTime - elapsed),
        nextScene: i + 1 < scenes.length ? scenes[i + 1] : null,
        timeUntilNext: Math.max(0, end - currentTime),
      };
    }
    elapsed = end;
  }
  return null;
}

function getClipTargetTime(scene: MotionScene, localTime: number, videoDuration: number): number {
  const safeDur = Number.isFinite(videoDuration) && videoDuration > 0.2 ? videoDuration : 10;
  const start = Math.max(0, Math.min(safeDur - 0.1, scene.clipStart ?? 0));
  const raw = start + Math.max(0, localTime);
  if (raw < safeDur - 0.05) return raw;
  const loopSpan = Math.max(0.2, safeDur - start);
  return start + ((raw - start) % loopSpan);
}

export function syncVideoElements(
  videoEls: HTMLVideoElement[],
  scenes: MotionScene[],
  currentTime: number,
  isPlaying: boolean
) {
  if (videoEls.length === 0 || scenes.length === 0) return;
  const info = findSceneAtTime(scenes, currentTime);
  if (!info) return;

  const activeVidIdx =
    info.activeScene.type === 'video_clip'
      ? Math.max(0, info.activeScene.videoIndex ?? 0) % videoEls.length
      : -1;

  const nextVidIdx =
    info.nextScene?.type === 'video_clip' && info.timeUntilNext <= 0.65
      ? Math.max(0, info.nextScene.videoIndex ?? 0) % videoEls.length
      : -1;

  videoEls.forEach((vid, idx) => {
    if (!vid) return;

    if (idx === activeVidIdx) {
      const target = getClipTargetTime(info.activeScene, info.localTime, vid.duration);
      if (vid.readyState >= 1) {
        const drift = Math.abs((vid.currentTime || 0) - target);
        if (drift > (isPlaying ? 0.28 : 0.04)) {
          try {
            vid.currentTime = target;
          } catch {
            // ignore seek before ready
          }
        }
      }
      if (isPlaying) {
        if (vid.paused) {
          vid.play().catch(() => {});
        }
      } else if (!vid.paused) {
        vid.pause();
      }
      return;
    }

    if (idx === nextVidIdx && info.nextScene) {
      if (!vid.paused) vid.pause();
      const target = getClipTargetTime(info.nextScene, 0, vid.duration);
      if (vid.readyState >= 1 && Math.abs((vid.currentTime || 0) - target) > 0.15) {
        try {
          vid.currentTime = target;
        } catch {
          // ignore
        }
      }
      return;
    }

    if (!vid.paused) {
      vid.pause();
    }
  });
}

export async function createExportVideoElements(objectUrls: string[]): Promise<HTMLVideoElement[]> {
  if (!objectUrls || objectUrls.length === 0) return [];
  return Promise.all(
    objectUrls.map(
      (url) =>
        new Promise<HTMLVideoElement>((resolve) => {
          const vid = document.createElement('video');
          vid.muted = true;
          vid.playsInline = true;
          vid.preload = 'auto';
          vid.src = url;

          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            resolve(vid);
          };

          const timer = setTimeout(done, 4000);
          vid.onloadeddata = () => {
            clearTimeout(timer);
            done();
          };
          vid.onerror = () => {
            clearTimeout(timer);
            done();
          };
        })
    )
  );
}
