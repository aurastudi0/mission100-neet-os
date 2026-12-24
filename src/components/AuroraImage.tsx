"use client";

import React, { useEffect, useRef, useState } from "react";

interface AuroraImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  containerClassName?: string;
  priority?: boolean;
  onClick?: () => void;
}

/**
 * Psychologically fast image loader:
 * - Shows a luminous Midnight Aurora Shimmer Skeleton while loading (zero jarring blank state)
 * - Smoothly reveals with an Apple-style blur-up + micro-scale settle on load
 * - Handles already-cached browser images instantaneously via imgRef.complete
 */
export const AuroraImage: React.FC<AuroraImageProps> = ({
  src,
  alt,
  className = "w-full h-full object-cover",
  containerClassName = "relative w-full h-full overflow-hidden",
  priority = false,
  onClick,
}) => {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const isLoaded = Boolean(src && loadedSrc === src);
  const isError = Boolean(src && erroredSrc === src);

  useEffect(() => {
    if (!src) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  return (
    <div className={containerClassName}>
      {/* Animated Midnight Aurora Shimmer Skeleton */}
      {(!src || !isLoaded) && !isError && (
        <div
          aria-hidden="true"
          className="absolute inset-0 aurora-shimmer flex items-center justify-center"
        >
          <div className="w-8 h-8 rounded-full border-2 border-cyan-400/25 border-t-cyan-300/80 animate-spin" />
        </div>
      )}

      {src && !isError && (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          onClick={onClick}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setErroredSrc(src)}
          className={`${className} transition-all duration-500 ease-out will-change-transform ${
            isLoaded ? "opacity-100 scale-100 blur-0" : "opacity-0 scale-[1.03] blur-sm"
          }`}
        />
      )}

      {isError && (
        <div className="absolute inset-0 bg-[#0a0f24] flex items-center justify-center font-mono text-[10px] text-indigo-300/60">
          Preview unavailable
        </div>
      )}
    </div>
  );
};
