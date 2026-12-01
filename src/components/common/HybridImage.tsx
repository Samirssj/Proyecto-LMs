import React, { useEffect, useState } from 'react';
import { resolveBinaryBlobUrl } from '../../services/hybridFileService';

interface HybridImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  archivoId?: string | null;
  nombreUnico?: string | null;
  fallbackUrl?: string | null;
  placeholderText?: string;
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
    if (!archivoId && !nombreUnico && fallbackUrl && !fallbackUrl.includes('/descargar-archivo')) {
      return fallbackUrl;
    }
    return null;
  });
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let active = true;
    setHasError(false);

    // Extraer archivoId si fallbackUrl tiene el formato /descargar-archivo?id=...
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

