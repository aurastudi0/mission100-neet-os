import { Suspense } from "react";
import { PhoneQuizRemote } from "@/components/PhoneQuizRemote";

export const dynamic = "force-dynamic";

export default function TvRemotePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F6F5F0] text-[#23271E] flex items-center justify-center text-sm font-semibold">
          Fire TV Remote লোড হচ্ছে...
        </div>
      }
    >
      <PhoneQuizRemote />
    </Suspense>
  );
}
