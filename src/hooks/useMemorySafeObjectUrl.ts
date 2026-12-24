"use client";
import { useEffect, useState } from "react";

/**
 * Prevents browser memory leaks when previewing uploaded workout photos.
 * Automatically calls URL.revokeObjectURL() whenever the file changes or component unmounts.
 */
export function useMemorySafeObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  return url;
}
