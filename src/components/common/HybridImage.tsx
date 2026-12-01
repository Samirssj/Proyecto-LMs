import React, { useEffect, useState } from 'react';
import {
  getCachedBinaryBlobUrl,
  resolveBinaryBlobUrl,
} from '../../services/hybridFileService';

interface HybridImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  archivoId?: string | null;
  nombreUnico?: string | null;
  fallbackUrl?: string | null;
  placeholderText?: string;
}

function extractArchivoKeys(
  archivoId?: string | null,
  nombreUnico?: string | null,
  fallbackUrl?: string | null
): { extractedId: string | null; extractedNombre: string | null } {
  let extractedId = archivoId || null;
  let extractedNombre = nombreUnico || null;
  if (!extractedId && fallbackUrl?.includes('/descargar-archivo')) {
    try {
      const qIndex = fallbackUrl.indexOf('?');
      if (qIndex !== -1) {
        const params = new URLSearchParams(fallbackUrl.slice(qIndex + 1));
        extractedId = params.get('id');
        extractedNombre = params.get('nombre');
      }
    } catch {
      // ignore
    }
  }
  return { extractedId, extractedNombre };
}

export const HybridImage: React.FC<HybridImageProps> = ({
  archivoId,
  nombreUnico,
  fallbackUrl,
  placeholderText = 'OpenLMS',
  alt = '',
  className = '',
  ...rest
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    const { extractedId, extractedNombre } = extractArchivoKeys(
      archivoId,
      nombreUnico,
      fallbackUrl
    );
    const cached =
      getCachedBinaryBlobUrl(extractedId) || getCachedBinaryBlobUrl(extractedNombre);
    if (cached) return cached;

    if (!extractedId && !extractedNombre && fallbackUrl && !fallbackUrl.includes('/descargar-archivo')) {
      return fallbackUrl;
    }
    return null;
  });
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let active = true;
    setHasError(false);

    const { extractedId, extractedNombre } = extractArchivoKeys(
      archivoId,
      nombreUnico,
      fallbackUrl
    );

    const memCached =
      getCachedBinaryBlobUrl(extractedId) || getCachedBinaryBlobUrl(extractedNombre);
    if (memCached) {
      setResolvedSrc(memCached);
      return;
    }

    resolveBinaryBlobUrl({
      archivoId: extractedId,
      nombreUnico: extractedNombre,
      fallbackUrl,
    }).then((url) => {
      if (active) {
        setResolvedSrc(url);
      }
    });

    return () => {
      active = false;
    };
  }, [archivoId, nombreUnico, fallbackUrl]);

  if (!resolvedSrc || hasError) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#26282B] via-[#1E1F20] to-[#161719] text-white/80 font-semibold select-none ${className}`}
        aria-label={alt || placeholderText}
      >
        <span className="text-xs tracking-wider uppercase px-2 text-center truncate">
          {placeholderText}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setHasError(true)}
      {...rest}
    />
  );
};

