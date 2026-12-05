import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireUserId } from "@/server/security/session";
import { connectDatabase } from "@/server/db/mongodb";

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

function detectImageType(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Select a receipt image to upload." }, { status: 400 });
    }
    if (file.size < 1 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "Receipt images must be 4 MB or smaller." }, { status: 413 });
    }

    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const mimeType = detectImageType(bytes);
    if (!mimeType || !allowedTypes.has(mimeType)) {
      return NextResponse.json({ error: "Only valid JPEG, PNG, and WEBP images are supported." }, { status: 415 });
    }

    await connectDatabase();
    const db = mongoose.connection.db;
    if (!db) throw new Error("MongoDB connection is not available");

    const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1];
    const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "receipts" });
    const upload = bucket.openUploadStream(`receipt-${randomUUID()}.${extension}`, {
      metadata: {
        userId,
        mimeType,
        fileSize: file.size,
        uploadedAt: new Date(),
      },
    });
    const storageKey = upload.id.toString();
    const buffer = Buffer.from(await file.arrayBuffer());

    await new Promise<void>((resolve, reject) => {
      upload.once("error", reject);
      upload.once("finish", resolve);
      upload.end(buffer);
    });

    return NextResponse.json({
      receipt: {
        provider: "gridfs",
        url: `/api/receipts/${storageKey}`,
        storageKey,
        mimeType,
        fileSize: file.size,
      },
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Receipt upload failed", error);
    return NextResponse.json({ error: "Could not store receipt image" }, { status: 500 });
  }
}
