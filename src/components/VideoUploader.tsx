import React, { useRef, useState } from 'react';
import { Clapperboard, Film, Layers, Loader2, Plus, RefreshCw, Trash2, Upload, Video } from 'lucide-react';
import type { UploadedVideoAsset, VideoRole } from '../types/motion';

interface VideoUploaderProps {
  values: UploadedVideoAsset[];
  defaultRole: VideoRole;
  onChangeDefaultRole: (role: VideoRole) => void;
  onChange: (next: UploadedVideoAsset[]) => void;
  onSetVideoRole: (videoIndex: number, role: VideoRole) => void;
  onVideosUploaded: (nextList: UploadedVideoAsset[], firstNewIndex: number, role: VideoRole) => void;
  maxVideos?: number;
}

function isVideoFile(file: File): boolean {
  return (
    file.type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|avi|mkv|ogv)$/i.test(file.name)
  );
}

async function extractVideoMetadata(file: File, role: VideoRole): Promise<UploadedVideoAsset> {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    let settled = false;
    const finish = (duration: number, thumbnailDataUrl: string) => {
      if (settled) return;
      settled = true;
      resolve({
        id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        objectUrl,
        duration: Number.isFinite(duration) && duration > 0.5 ? Number(duration.toFixed(2)) : 6,
        thumbnailDataUrl,
        role,
      });
    };

    const failTimer = setTimeout(() => {
      finish(8, '');
    }, 6000);

    video.onerror = () => {
      clearTimeout(failTimer);
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر قراءة ملف الفيديو. تأكد من أن الصيغة مدعومة (MP4 / WebM / MOV).'));
    };

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 8;
      const seekTarget = Math.min(0.5, dur * 0.15);
      try {
        video.currentTime = seekTarget;
      } catch {
        clearTimeout(failTimer);
        finish(dur, '');
      }
    };

    video.onseeked = () => {
      clearTimeout(failTimer);
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 8;
      try {
        const w = Math.min(480, video.videoWidth || 480);
        const ratio = (video.videoHeight || 270) / (video.videoWidth || 480);
        const h = Math.max(1, Math.round(w * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx && video.videoWidth > 0) {
          ctx.drawImage(video, 0, 0, w, h);
          finish(dur, canvas.toDataURL('image/jpeg', 0.72));
          return;
        }
      } catch {
        // Fallback without thumbnail
      }
      finish(dur, '');
    };
  });
}

export const VideoUploader: React.FC<VideoUploaderProps> = ({
  values,
  defaultRole,
  onChangeDefaultRole,
  onChange,
  onSetVideoRole,
  onVideosUploaded,
  maxVideos = 4,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceIdxRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, maxVideos - values.length);
    if (remaining === 0) return;

    const files = Array.from(fileList).filter(isVideoFile).slice(0, remaining);
    if (files.length === 0) {
      setError('الرجاء اختيار ملف فيديو صالح (MP4 أو WebM أو MOV).');
      return;
    }

    setError(null);
    setIsProcessing(true);
    try {
      const assets = await Promise.all(files.map((f) => extractVideoMetadata(f, defaultRole)));
      const firstNewIndex = values.length;
      const nextList = [...values, ...assets];
      onVideosUploaded(nextList, firstNewIndex, defaultRole);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الفيديو.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReplace = async (file: File | undefined) => {
    const idx = replaceIdxRef.current;
    replaceIdxRef.current = null;
    if (idx === null || !file || !isVideoFile(file)) return;
    setError(null);
    setIsProcessing(true);
    try {
      const old = values[idx];
      const nextAsset = await extractVideoMetadata(file, old?.role || defaultRole);
      if (old?.objectUrl) URL.revokeObjectURL(old.objectUrl);
      onChange(values.map((v, i) => (i === idx ? nextAsset : v)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر استبدال الفيديو.');
    } finally {
      setIsProcessing(false);
    }
  };

  const removeAt = (idx: number) => {
    const target = values[idx];
    if (target?.objectUrl) URL.revokeObjectURL(target.objectUrl);
    onChange(values.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">رفع فيديو خارجي</span>
        <span className="font-mono-nums text-[11px] text-slate-400">
          {values.length > 0 ? `${values.length} / ${maxVideos} فيديو` : 'اختياري · MP4 / WebM'}
        </span>
      </div>

      {/* Role choice when uploading */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#141724] p-1">
        <button
          type="button"
          onClick={() => onChangeDefaultRole('main')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
            defaultRole === 'main'
              ? 'bg-[#FF5A36] text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Clapperboard className="h-3 w-3" />
          <span>الفيديو الرئيسي</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeDefaultRole('embedded')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
            defaultRole === 'embedded'
              ? 'bg-white text-[#090A0F]'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Layers className="h-3 w-3" />
          <span>داخل الفيديو المنشأ</span>
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={replaceInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          handleReplace(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {error && (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
          {error}
        </p>
      )}

      {values.length > 0 && (
        <div className="space-y-2">
          {values.map((vid, idx) => (
            <div
              key={vid.id}
              className="rounded-lg border border-white/10 bg-[#121521] p-2.5 space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md border border-white/10 bg-[#090A0F]">
                  {vid.thumbnailDataUrl ? (
                    <img
                      src={vid.thumbnailDataUrl}
                      alt={vid.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-500">
                      <Film className="h-4 w-4" />
                    </div>
                  )}
                  <span className="font-mono-nums absolute bottom-0.5 right-0.5 rounded bg-[#090A0F]/85 px-1 text-[9px] font-bold text-white">
                    {vid.duration.toFixed(1)}s
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-100">{vid.name}</p>
                  <p className="font-mono-nums mt-0.5 text-[11px] text-slate-400">
                    فيديو #{idx + 1} · {vid.duration.toFixed(1)} ثانية
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      replaceIdxRef.current = idx;
                      replaceInputRef.current?.click();
                    }}
                    title="تغيير الفيديو"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:border-[#FF5A36] hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeAt(idx)}
                    title="حذف الفيديو"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#171A28] text-slate-300 transition-colors hover:bg-rose-600 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetVideoRole(idx, 'main')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    vid.role === 'main'
                      ? 'border-[#FF5A36] bg-[#FF5A36]/20 text-white'
                      : 'border-white/10 bg-[#171A28] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Clapperboard className="h-3 w-3 text-[#FF5A36]" />
                  <span>هو الرئيسي (تعديل)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetVideoRole(idx, 'embedded')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    vid.role === 'embedded'
                      ? 'border-white/40 bg-white/15 text-white'
                      : 'border-white/10 bg-[#171A28] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Plus className="h-3 w-3 text-[#FF5A36]" />
                  <span>إضافة داخل الفيديو</span>
                </button>
              </div>
            </div>
          ))}

          {values.length < maxVideos && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isProcessing}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 bg-[#121521] py-2 text-[11px] font-semibold text-slate-300 transition-colors hover:border-[#FF5A36] hover:text-white disabled:opacity-50"
            >
              {isProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>إضافة فيديو خارجي آخر</span>
            </button>
          )}
        </div>
      )}

      {values.length === 0 && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isProcessing}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`flex w-full items-center gap-3 rounded-lg border border-dashed px-3.5 py-3 text-right transition-colors ${
            isDragging
              ? 'border-[#FF5A36] bg-[#FF5A36]/10'
              : 'border-white/15 bg-[#121521] hover:border-white/30 hover:bg-[#171A28]'
          }`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/5 text-slate-300">
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#FF5A36]" />
            ) : isDragging ? (
              <Upload className="h-4 w-4 text-[#FF5A36]" />
            ) : (
              <Video className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">
              {isProcessing ? 'جاري تجهيز الفيديو…' : 'ارفع فيديو للتعديل عليه أو دمجه'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {defaultRole === 'main'
                ? 'سيتم اعتماده كفيديو رئيسي للتعديل عليه مباشرة'
                : 'سيتم إدراجه كمقطع داخل الفيديو المنشأ'}
            </p>
          </div>
        </button>
      )}
    </div>
  );
};
