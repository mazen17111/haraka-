import React, { useRef, useState } from 'react';
import { Clapperboard, ImagePlus, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { compressImageFile } from '../utils/imageUtils';

interface MultiImageUploaderProps {
  label: string;
  helperText: string;
  values: string[];
  onChange: (nextValues: string[]) => void;
  onAssemblePhotosVideo?: () => void;
  maxImages?: number;
}

export const MultiImageUploader: React.FC<MultiImageUploaderProps> = ({
  label,
  helperText,
  values,
  onChange,
  onAssemblePhotosVideo,
  maxImages = 12,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceIndexRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isImageFile = (f: File) =>
    f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(f.name);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, maxImages - values.length);
    if (remaining === 0) return;

    const imageFiles = Array.from(fileList).filter(isImageFile).slice(0, remaining);
    if (imageFiles.length === 0) return;

    try {
      const compressed = await Promise.all(
        imageFiles.map((file) => compressImageFile(file, 1440, 0.86))
      );
      onChange([...values, ...compressed.filter(Boolean)]);
    } catch {
      // Keep existing images intact if a file fails to decode
    }
  };

  const handleReplaceFile = async (file: File | undefined) => {
    const idx = replaceIndexRef.current;
    replaceIndexRef.current = null;
    if (idx === null || !file || !isImageFile(file)) return;
    try {
      const compressed = await compressImageFile(file, 1440, 0.86);
      if (compressed) {
        onChange(values.map((v, i) => (i === idx ? compressed : v)));
      }
    } catch {
      // Ignore invalid replacement
    }
  };

  const removeAt = (idx: number) => {
    onChange(values.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">{label}</span>
        <span className="font-mono-nums text-[11px] text-slate-400">
          {values.length > 0 ? `${values.length} / ${maxImages} صور` : `اختياري · حتى ${maxImages} صورة`}
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleReplaceFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {values.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {values.map((src, idx) => (
            <div
              key={`${idx}-${src.slice(0, 24)}`}
              className="group relative aspect-video overflow-hidden rounded-lg border border-white/10 bg-[#090A0F]"
            >
              <img
                src={src}
                alt={`صورة الموقع ${idx + 1}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <span className="font-mono-nums absolute right-1 top-1 rounded bg-[#090A0F]/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                0{idx + 1}
              </span>
              <div className="absolute left-1 top-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    replaceIndexRef.current = idx;
                    replaceInputRef.current?.click();
                  }}
                  title="تغيير الصورة"
                  className="flex h-6 w-6 items-center justify-center rounded bg-[#090A0F]/85 text-slate-200 transition-colors hover:bg-[#FF5A36] hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => removeAt(idx)}
                  title="حذف الصورة"
                  className="flex h-6 w-6 items-center justify-center rounded bg-[#090A0F]/85 text-slate-300 transition-colors hover:bg-rose-600 hover:text-white"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}

          {values.length < maxImages && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex aspect-video flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/20 bg-[#121521] text-slate-300 transition-colors hover:border-[#FF5A36] hover:text-white"
            >
              <Plus className="h-4 w-4" />
              <span className="text-[10px] font-semibold">إضافة صورة</span>
            </button>
          )}
        </div>
      )}

      {values.length > 0 && onAssemblePhotosVideo && (
        <button
          type="button"
          onClick={onAssemblePhotosVideo}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#FF5A36]/50 bg-[#FF5A36]/15 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#FF5A36]"
        >
          <Clapperboard className="h-3.5 w-3.5" />
          <span>تجميع الصور كفيديو موشن جرافيك</span>
        </button>
      )}

      {values.length === 0 && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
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
            {isDragging ? <Upload className="h-4 w-4 text-[#FF5A36]" /> : <ImagePlus className="h-4 w-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">{helperText}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">يمكنك اختيار أكثر من صورة معاً</p>
          </div>
        </button>
      )}
    </div>
  );
};
