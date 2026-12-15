
import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  X,
  Image as ImageIcon,
  RefreshCw,
  AlertCircle,
  Loader2
} from 'lucide-react';

interface ImageUploaderProps {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  aspectRatio?: 'square' | 'banner' | 'avatar';
  className?: string;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
];

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  value,
  onChange,
  label = 'Upload Image',
  aspectRatio = 'square',
  className = ''
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<FileReader | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [error, setError] = useState('');

  const isAvatar = aspectRatio === 'avatar';
  const hasImage = Boolean(value) && !imageError;

  // Reset preview error whenever the image changes.
  useEffect(() => {
    setImageError(false);
  }, [value]);

  // Cancel pending file reading when unmounted.
  useEffect(() => {
    return () => {
      const reader = readerRef.current;

      if (reader?.readyState === FileReader.LOADING) {
        reader.onload = null;
        reader.onerror = null;
        reader.onabort = null;
        reader.abort();
      }
    };
  }, []);

  // =====================================================
  // FILE VALIDATION AND PROCESSING
  // =====================================================

  const handleFile = (file?: File) => {
    if (!file || isProcessing) return;

    setError('');

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError(
        'Please select a valid JPG, JPEG, PNG or WebP image.'
      );
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setError('Image size must not exceed 5 MB.');
      return;
    }

    if (file.size === 0) {
      setError('The selected image is empty.');
      return;
    }

    setIsProcessing(true);

    const reader = new FileReader();

    readerRef.current = reader;

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageError(false);
        onChange(reader.result);
      } else {
        setError('Unable to process the selected image.');
      }

      setIsProcessing(false);
      readerRef.current = null;
    };

    reader.onerror = () => {
      setError('Unable to read the image. Please try again.');
      setIsProcessing(false);
      readerRef.current = null;
    };

    reader.onabort = () => {
      setIsProcessing(false);
      readerRef.current = null;
    };

    reader.readAsDataURL(file);
  };

  // =====================================================
  // FILE INPUT
  // =====================================================

  const openFilePicker = () => {
    if (isProcessing) return;

    fileInputRef.current?.click();
  };

  const handleInputChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    handleFile(file);

    // Allow the same file to be selected again.
    event.target.value = '';
  };

  // =====================================================
  // DRAG AND DROP
  // =====================================================

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();

    setIsDragging(false);

    if (isProcessing) return;

    const file = event.dataTransfer.files?.[0];

    handleFile(file);
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();

    if (isProcessing) return;

    event.dataTransfer.dropEffect = 'copy';

    setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();

    if (
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }

    setIsDragging(false);
  };

  // =====================================================
  // REMOVE IMAGE
  // =====================================================

  const handleRemove = () => {
    if (isProcessing) return;

    onChange('');

    setError('');
    setImageError(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // =====================================================
  // RESPONSIVE IMAGE SIZES
  // =====================================================

  const containerSize = isAvatar
    ? 'w-24 h-24 rounded-full mx-auto'
    : aspectRatio === 'banner'
      ? 'w-full h-32 rounded-xl'
      : 'w-full h-36 rounded-xl';

  return (
    <div className={`space-y-2 ${className}`}>

      {/* Field Label */}
      {label && (
        <p className="text-xs font-semibold text-[#49372F] dark:text-[#E8D9CB]">
          {label}
        </p>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleInputChange}
        disabled={isProcessing}
        className="hidden"
      />

      {/* ============================================= */}
      {/* EXISTING IMAGE PREVIEW                        */}
      {/* ============================================= */}

      {hasImage ? (
        <div className="space-y-2">

          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`
              relative
              overflow-hidden
              border
              bg-[#F8F3E9]
              dark:bg-[#241916]
              transition-all
              ${containerSize}
              ${
                isDragging
                  ? 'border-[#900910] ring-2 ring-[#900910]/20'
                  : 'border-[#E5D8C5] dark:border-[#49352C]'
              }
            `}
          >
            <img
              src={value}
              alt="Uploaded image preview"
              onError={() => setImageError(true)}
              className={`
                w-full h-full
                ${isAvatar ? 'object-cover' : 'object-contain'}
              `}
            />

            {/* Processing Overlay */}
            {isProcessing && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 className="w-6 h-6 animate-spin text-white" />
              </div>
            )}

            {/* Drag Overlay */}
            {isDragging && !isProcessing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#65090D]/85 text-white">
                <Upload className="w-6 h-6" />

                {!isAvatar && (
                  <span className="text-xs font-semibold">
                    Drop image to replace
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Image Actions */}
          <div
            className={`
              flex items-center gap-2
              ${isAvatar ? 'justify-center' : 'justify-end'}
            `}
          >
            <button
              type="button"
              onClick={openFilePicker}
              disabled={isProcessing}
              className="
                inline-flex items-center justify-center gap-1.5
                px-3 py-1.5
                rounded-lg
                border border-[#E5D8C5]
                bg-[#F8F3E9]
                text-[#790B10]
                text-[11px] font-semibold
                hover:bg-[#F0E4D0]
                dark:bg-[#30211B]
                dark:border-[#49352C]
                dark:text-[#E5BE65]
                dark:hover:bg-[#422C22]
                disabled:opacity-50
                disabled:cursor-not-allowed
                cursor-pointer
                transition-colors
              "
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Replace
            </button>

            <button
              type="button"
              onClick={handleRemove}
              disabled={isProcessing}
              className="
                inline-flex items-center justify-center gap-1.5
                px-3 py-1.5
                rounded-lg
                border border-red-200
                bg-red-50
                text-red-700
                text-[11px] font-semibold
                hover:bg-red-100
                dark:bg-red-950/30
                dark:border-red-900
                dark:text-red-400
                disabled:opacity-50
                disabled:cursor-not-allowed
                cursor-pointer
                transition-colors
              "
            >
              <X className="w-3.5 h-3.5" />
              Remove
            </button>
          </div>
        </div>
      ) : (

        /* =========================================== */
        /* EMPTY IMAGE UPLOAD AREA                     */
        /* =========================================== */

        <button
          type="button"
          onClick={openFilePicker}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          disabled={isProcessing}
          aria-label={label || 'Upload image'}
          className={`
            relative
            flex flex-col items-center justify-center
            gap-2
            border-2 border-dashed
            text-center
            cursor-pointer
            transition-all duration-200
            disabled:cursor-wait
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-[#900910]/30
            ${containerSize}
            ${isAvatar ? 'p-2' : 'p-4'}
            ${
              isDragging
                ? `
                  border-[#900910]
                  bg-[#900910]/10
                  dark:bg-[#900910]/20
                `
                : `
                  border-[#DCCBB0]
                  bg-[#FAF6EE]
                  hover:border-[#B78A39]
                  hover:bg-[#F5EDDC]
                  dark:border-[#584034]
                  dark:bg-[#241916]
                  dark:hover:border-[#D4A94F]
                  dark:hover:bg-[#30211B]
                `
            }
          `}
        >

          {/* Upload Icon */}
          <div
            className={`
              flex items-center justify-center
              rounded-xl
              bg-[#900910]/10
              text-[#900910]
              dark:bg-[#D4A94F]/10
              dark:text-[#E5BE65]
              ${isAvatar ? 'w-8 h-8' : 'w-10 h-10'}
            `}
          >
            {isProcessing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isAvatar ? (
              <ImageIcon className="w-4 h-4" />
            ) : (
              <Upload className="w-5 h-5" />
            )}
          </div>

          {/* Upload Instructions */}
          {isAvatar ? (
            <span className="text-[10px] font-semibold text-[#790B10] dark:text-[#E5BE65]">
              {isProcessing ? 'Loading...' : 'Upload'}
            </span>
          ) : (
            <div className="space-y-1">

              <p className="text-xs font-semibold text-[#49372F] dark:text-[#E8D9CB]">
                {isProcessing ? (
                  'Processing image...'
                ) : isDragging ? (
                  'Drop your image here'
                ) : (
                  <>
                    <span className="text-[#900910] dark:text-[#E5BE65]">
                      Click to upload
                    </span>

                    <span className="font-normal">
                      {' '}or drag & drop
                    </span>
                  </>
                )}
              </p>

              <p className="text-[10px] font-medium text-[#998879] dark:text-[#A99485]">
                JPG, PNG or WebP · Max 5 MB
              </p>

            </div>
          )}
        </button>
      )}

      {/* ============================================= */}
      {/* BROKEN IMAGE MESSAGE                          */}
      {/* ============================================= */}

      {imageError && !error && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E5D8C5] bg-[#FAF6EE] px-3 py-2 dark:border-[#49352C] dark:bg-[#241916]">
          <AlertCircle className="mt-0.5 w-3.5 h-3.5 shrink-0 text-[#B78A39]" />

          <p className="text-[11px] text-[#806A52] dark:text-[#D4B98C]">
            Image unavailable. Please upload a replacement.
          </p>

          <button
            type="button"
            onClick={handleRemove}
            disabled={isProcessing}
            className="ml-auto text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50"
          >
            Remove
          </button>
        </div>
      )}

      {/* ============================================= */}
      {/* VALIDATION ERROR MESSAGE                      */}
      {/* ============================================= */}

      {error && (
        <div
          role="alert"
          className="
            flex items-start gap-2
            rounded-lg
            border border-red-200
            bg-red-50
            px-3 py-2
            dark:border-red-900
            dark:bg-red-950/30
          "
        >
          <AlertCircle className="mt-0.5 w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />

          <p className="flex-1 text-[11px] font-medium text-red-700 dark:text-red-400">
            {error}
          </p>

          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
            className="text-red-500 hover:text-red-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

    </div>
  );
};
