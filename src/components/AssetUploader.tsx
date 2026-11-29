import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2, Upload } from 'lucide-react';
import { compressImageFile } from '../utils/imageUtils';

interface AssetUploaderProps {
  label: string;
  helperText: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  accept?: string;
}

export const AssetUploader: React.FC<AssetUploaderProps> = ({
  label,
  helperText,
  value,
  onChange,
  accept = 'image/png,image/jpeg,image/webp,image/svg+xml',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const isImage =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(file.name);
    if (!isImage) return;
    try {
      const compressed = await compressImageFile(file, 768, 0.9);
      onChange(compressed);
    } catch {
      // Fallback ignored cleanly
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">{label}</span>
        <span className="text-[11px] text-slate-400">اختياري</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {value ? (
        <div className="group relative flex items-center gap-3 rounded-lg border border-white/10 bg-[#141724] p-2.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-[#090A0F]">
            <img
              src={value}
              alt={label}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">تم رفع الشعار بنجاح</p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-1 text-[11px] text-[#FF5A36] hover:underline"
            >
              تغيير الشعار
            </button>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            title="حذف الشعار"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/5 hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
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
            handleFile(e.dataTransfer.files?.[0]);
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
            <p className="mt-0.5 text-[11px] text-slate-400">PNG · JPG · SVG · WebP</p>
          </div>
        </button>
      )}
    </div>
  );
};
