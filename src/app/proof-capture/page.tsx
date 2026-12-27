"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Camera, CheckCircle2, RefreshCw, ShieldCheck, UploadCloud } from "lucide-react";

interface SessionInfo {
  dateISO: string;
  caption: string;
  category: string;
  expiresAt: number;
}

async function compressToJpegBlob(source: HTMLVideoElement | File): Promise<Blob> {
  const maxDim = 1600;
  const canvas = document.createElement("canvas");

  if (source instanceof HTMLVideoElement) {
    const vw = source.videoWidth || 1280;
    const vh = source.videoHeight || 720;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  } else {
    const imgUrl = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not read photo"));
        el.src = imgUrl;
      });
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1280, img.naturalHeight || 720));
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 1280) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 720) * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Failed to encode JPEG"));
      },
      "image/jpeg",
      0.82
    );
  });
}

function ProofCaptureInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("t") || "";

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraBlocked, setCameraBlocked] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadedPreview, setUploadedPreview] = useState<string>("");
  const [uploadedCount, setUploadedCount] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraBlocked(false);
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraBlocked(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setCameraBlocked(true);
    }
  }, [stopCamera]);

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!token) {
        setError("Missing QR token. Please scan the QR code from your Mission 100 dashboard.");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/proof-capture?t=${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          dateISO?: string;
          caption?: string;
          category?: string;
          expiresAt?: number;
        };
        if (!active) return;
        if (!res.ok || !data.ok || !data.dateISO) {
          setError(data.error || "Invalid or expired QR link.");
        } else {
          setSession({
            dateISO: data.dateISO,
            caption: data.caption || "Study Proof",
            category: data.category || "Study",
            expiresAt: data.expiresAt || Date.now(),
          });
        }
      } catch {
        if (active) setError("Network error while verifying QR link.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void verify();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (session && !uploadedPreview) {
      void startCamera();
    }
    return () => stopCamera();
  }, [session, uploadedPreview, startCamera, stopCamera]);

  async function uploadBlob(blob: Blob) {
    setUploading(true);
    setError("");
    try {
      const file = new File([blob], `mission100-proof-${Date.now()}.jpg`, {
        type: "image/jpeg",
      });
      const fd = new FormData();
      fd.append("token", token);
      fd.append("file", file);

      const res = await fetch("/api/proof-capture", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; signedUrl?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Upload failed. Please try again.");
        return;
      }
      const localUrl = URL.createObjectURL(blob);
      setUploadedPreview(json.signedUrl || localUrl);
      setUploadedCount((c) => c + 1);
      stopCamera();
    } catch {
      setError("Network error while uploading proof photo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleLiveShutter() {
    if (!videoRef.current || uploading) return;
    try {
      const blob = await compressToJpegBlob(videoRef.current);
      await uploadBlob(blob);
    } catch {
      setError("Could not capture camera frame. Try the Phone Camera button below.");
    }
  }

  async function handleNativeFile(files: FileList | null) {
    if (!files || files.length === 0 || uploading) return;
    try {
      const blob = await compressToJpegBlob(files[0]);
      await uploadBlob(blob);
    } catch {
      setError("Could not process selected photo.");
    }
  }

  return (
    <main className="min-h-screen bg-[#11130E] text-[#F5F4EE] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#1B1F16] border border-[#2F3725] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2B3322] flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider font-bold text-[#A5C663]">
              Mission 100 · Live Proof Camera
            </p>
            <h1 className="text-base font-bold text-white leading-snug mt-0.5">
              {session ? session.caption : "Verifying QR Link..."}
            </h1>
          </div>
          <ShieldCheck className="w-6 h-6 text-[#A5C663] shrink-0" />
        </div>

        <div className="p-5 space-y-4">
          {loading && (
            <div className="py-12 text-center text-sm text-[#B8BDAF]">
              Connecting to Mission 100...
            </div>
          )}

          {!loading && error && (
            <div className="rounded-2xl bg-[#3A1618] border border-[#CC1D24]/50 p-4 text-sm text-[#FFD5D7]">
              {error}
            </div>
          )}

          {!loading && session && uploadedPreview && (
            <div className="space-y-4 text-center">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#243817] text-[#B8F07A] text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Uploaded ✓ Synced to Laptop Daily Proofs ({uploadedCount})</span>
              </div>
              <div className="rounded-2xl overflow-hidden border border-[#323B28] bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={uploadedPreview}
                  alt="Uploaded Study Proof"
                  className="w-full max-h-72 object-cover"
                />
              </div>
              <button
                type="button"
                onClick={() => setUploadedPreview("")}
                className="w-full py-3 rounded-2xl bg-[#2A3222] hover:bg-[#35402B] text-sm font-semibold text-white flex items-center justify-center gap-2 transition"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Capture Another Proof Photo</span>
              </button>
            </div>
          )}

          {!loading && session && !uploadedPreview && (
            <div className="space-y-4">
              <div className="text-xs text-[#B8BDAF] flex items-center justify-between">
                <span>Date: {session.dateISO} (IST)</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#2B3421] text-[#C5DF8C] font-semibold">
                  {session.category} Proof
                </span>
              </div>

              {!cameraBlocked && (
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] border border-[#323B28]">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                  {!cameraReady && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-[#B8BDAF] bg-black/70">
                      Starting rear camera...
                    </div>
                  )}
                </div>
              )}

              {cameraReady && !cameraBlocked && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void handleLiveShutter()}
                  className="w-full py-3.5 rounded-2xl bg-[#CC1D24] hover:bg-[#A8141B] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg active:scale-95 transition"
                >
                  {uploading ? (
                    <>
                      <UploadCloud className="w-5 h-5 animate-bounce" />
                      <span>Uploading Proof...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-5 h-5" />
                      <span>Capture & Auto-Upload Proof</span>
                    </>
                  )}
                </button>
              )}

              <label className="w-full py-3 rounded-2xl bg-[#4A5D23] hover:bg-[#3B4B1B] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition">
                <Camera className="w-4 h-4" />
                <span>
                  {uploading
                    ? "Uploading..."
                    : cameraBlocked
                    ? "Open Phone Camera & Auto-Upload"
                    : "Use Native Phone Camera Instead"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploading}
                  onChange={(e) => {
                    void handleNativeFile(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ProofCapturePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#11130E] text-[#F5F4EE] flex items-center justify-center text-sm">
          Loading Live Camera...
        </main>
      }
    >
      <ProofCaptureInner />
    </Suspense>
  );
}
