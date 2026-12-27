"use client";

import React, { useEffect, useState } from "react";
import { ImagePlus, Sparkles, Trash2 } from "lucide-react";

const STORAGE_KEY = "mission100_vision_board_photo_v15";

export function VisionBoardCard() {
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && saved.startsWith("data:image/")) {
        setPhotoDataUrl(saved);
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }, []);

  function handleSelectPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : null;
      if (!src) return;

      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL("image/jpeg", 0.78);
          window.localStorage.setItem(STORAGE_KEY, compressed);
          setPhotoDataUrl(compressed);
        } catch {
          setErrorMsg("Photo too large for local browser cache. Try a smaller image.");
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  }

  function handleClearPhoto() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    setPhotoDataUrl(null);
  }

  return (
    <div className="v15-card rounded-2xl p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A5D23]">
          Vision Board · Clarity Anchor
        </span>
        <div className="flex items-center gap-2">
          {photoDataUrl && (
            <button
              type="button"
              onClick={handleClearPhoto}
              className="text-[11px] font-medium text-[#CC1D24] hover:underline inline-flex items-center gap-1"
              title="Remove pinned photo"
            >
              <Trash2 className="w-3 h-3" /> Clear
            </button>
          )}
          <label className="cursor-pointer text-[11px] font-semibold text-[#5A5D54] hover:text-[#18181B] inline-flex items-center gap-1">
            <ImagePlus className="w-3.5 h-3.5" />
            <span>{photoDataUrl ? "Change" : "Add Photo"}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleSelectPhoto}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {photoDataUrl ? (
        <div className="relative h-44 rounded-xl overflow-hidden border border-[#E6E4DC] bg-[#F2F1EC]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoDataUrl}
            alt="NEET 2027 Vision Board"
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className="h-40 rounded-xl bg-gradient-to-br from-[#F4F3EC] via-[#EEF1E6] to-[#E5E9D8] border border-dashed border-[#C7D0B3] flex flex-col items-center justify-center text-center p-4">
          <Sparkles className="w-6 h-6 text-[#4A5D23] mb-1.5" />
          <div className="font-editorial text-sm font-semibold text-[#2C3618]">
            NEET 2027 · MBBS White Coat Anchor
          </div>
          <p className="text-[11px] text-[#5A5D54] mt-1 max-w-[240px]">
            Pin your target medical college or daily study proof collage here.
          </p>
        </div>
      )}

      {errorMsg && <p className="text-[11px] text-[#CC1D24] mt-2">{errorMsg}</p>}
    </div>
  );
}
