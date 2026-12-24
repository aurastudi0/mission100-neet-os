import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createWorkoutPhotoReadUrl, uploadMediaAssetDirect } from "@/lib/b2";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

export async function POST(req: Request) {
  try {
    const contentTypeHeader = req.headers.get("content-type") || "";
    const supabase = getAdminSupabase();

    if (contentTypeHeader.includes("multipart/form-data")) {
      const formData = await req.formData();
      const userId = String(formData.get("userId") || "mission100-owner");
      const dateISO = String(formData.get("dateISO") || "");
      const itemType = String(formData.get("itemType") || "pdf");
      const title = String(formData.get("title") || "").trim().slice(0, 180);
      const contentText = String(formData.get("contentText") || "").trim().slice(0, 4000);
      const subjectTag = String(formData.get("subjectTag") || "General").trim().slice(0, 40);
      const file = formData.get("file");

      if (!dateISO || !title) {
        return NextResponse.json({ error: "Missing dateISO or title" }, { status: 400, headers: NO_STORE_HEADERS });
      }

      const lockReason = getDateLockReasonIST(dateISO);
      if (lockReason !== "today") {
        return NextResponse.json(
          { error: lockReason === "past" ? "DATE_CLOSED_PAST: Past tasks are read-only." : "DATE_LOCKED_FUTURE: Future tasks are locked." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Attachment file is required" }, { status: 400, headers: NO_STORE_HEADERS });
      }

      let resolvedMime = file.type;
      if (itemType === "pdf") {
        if (resolvedMime !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
          return NextResponse.json({ error: "Only PDF files are allowed for PDF tasks." }, { status: 400, headers: NO_STORE_HEADERS });
        }
        resolvedMime = "application/pdf";
        if (file.size > MAX_PDF_BYTES) {
          return NextResponse.json({ error: "PDF exceeds 15MB limit." }, { status: 413, headers: NO_STORE_HEADERS });
        }
      } else if (itemType === "image") {
        resolvedMime = ALLOWED_IMAGE_MIMES.has(resolvedMime) ? resolvedMime : "image/jpeg";
        if (file.size > MAX_IMAGE_BYTES) {
          return NextResponse.json({ error: "Image exceeds 6MB limit." }, { status: 413, headers: NO_STORE_HEADERS });
        }
      } else {
        return NextResponse.json({ error: "Invalid file task type" }, { status: 400, headers: NO_STORE_HEADERS });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const { objectKey } = await uploadMediaAssetDirect({
        userId,
        dateISO,
        folder: "tasks",
        tag: itemType,
        contentType: resolvedMime,
        body: buffer,
      });

      const { data, error } = await supabase
        .from("daily_tasks")
        .insert({
          user_id: userId,
          schedule_date: dateISO,
          item_type: itemType,
          title,
          content_text: contentText || null,
          subject_tag: subjectTag || "General",
          b2_key: objectKey,
          file_name: file.name.slice(0, 140),
          mime_type: resolvedMime,
          file_size_bytes: file.size,
          is_done: false,
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
      }

      const signedUrl = await createWorkoutPhotoReadUrl(objectKey).catch(() => null);
      return NextResponse.json({ data, signedUrl }, { headers: NO_STORE_HEADERS });
    }

    // JSON payload for text questions / study tasks
    const body = (await req.json()) as {
      userId?: string;
      dateISO?: string;
      title?: string;
      contentText?: string;
      subjectTag?: string;
    };
    const userId = body.userId || "mission100-owner";
    const dateISO = body.dateISO || "";
    const title = (body.title || "").trim().slice(0, 180);
    const contentText = (body.contentText || "").trim().slice(0, 4000);
    const subjectTag = (body.subjectTag || "General").trim().slice(0, 40);

    if (!dateISO || !title) {
      return NextResponse.json({ error: "Missing dateISO or title" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason !== "today") {
      return NextResponse.json(
        { error: lockReason === "past" ? "DATE_CLOSED_PAST: Past tasks are read-only." : "DATE_LOCKED_FUTURE: Future tasks are locked." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { data, error } = await supabase
      .from("daily_tasks")
      .insert({
        user_id: userId,
        schedule_date: dateISO,
        item_type: "text",
        title,
        content_text: contentText || null,
        subject_tag: subjectTag || "General",
        is_done: false,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ data }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Daily tasks POST error:", err);
    const message = err instanceof Error ? err.message : "Failed to save daily task";
    return NextResponse.json({ error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      userId?: string;
      dateISO?: string;
      isDone?: boolean;
    };
    const { id, userId = "mission100-owner", dateISO = "", isDone } = body;

    if (!id || !dateISO || typeof isDone !== "boolean") {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason !== "today") {
      return NextResponse.json(
        { error: "DATE_LOCKED: Only today's tasks can be modified." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("daily_tasks")
      .update({ is_done: isDone, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .eq("schedule_date", dateISO)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ data }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Daily tasks PATCH error:", err);
    return NextResponse.json({ error: "Failed to update task" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const userId = searchParams.get("userId") || "mission100-owner";
    const dateISO = searchParams.get("dateISO") || "";

    if (!id || !dateISO) {
      return NextResponse.json({ error: "Missing id or dateISO" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason !== "today") {
      return NextResponse.json(
        { error: "DATE_LOCKED: Only today's tasks can be deleted." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = getAdminSupabase();
    const { error } = await supabase
      .from("daily_tasks")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("schedule_date", dateISO);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ deletedId: id }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Daily tasks DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete task" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
