import { Readable } from "node:stream";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { Transaction } from "@/server/models/transaction";
import { requireUserId } from "@/server/security/session";

const mimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    await connectDatabase();
    const objectId = new mongoose.Types.ObjectId(id);
    const transaction = await Transaction.findOne({
      userId,
      deletedAt: null,
      "receipts.storageKey": id,
    }).select("_id").lean();
    if (!transaction) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });

    const db = mongoose.connection.db;
    if (!db) throw new Error("MongoDB connection is not available");
    const file = await db.collection("receipts.files").findOne({ _id: objectId });
    if (!file || file.metadata?.userId !== userId) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    const mimeType = mimeTypes.has(file.metadata?.mimeType) ? file.metadata.mimeType : "application/octet-stream";
    const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "receipts" });
    const stream = bucket.openDownloadStream(objectId);

    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(file.length),
        "Content-Disposition": `inline; filename="${file.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Receipt download failed", error);
    return NextResponse.json({ error: "Could not retrieve receipt" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    await connectDatabase();
    const db = mongoose.connection.db;
    if (!db) throw new Error("MongoDB connection is not available");
    const objectId = new mongoose.Types.ObjectId(id);
    const files = db.collection("receipts.files");
    const file = await files.findOne({ _id: objectId, "metadata.userId": userId });
    if (!file) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });

    const attachedTransaction = await Transaction.exists({
      userId,
      deletedAt: null,
      "receipts.storageKey": id,
    });
    if (attachedTransaction) {
      return NextResponse.json({ error: "Receipt is attached to a transaction." }, { status: 409 });
    }

    const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "receipts" });
    await bucket.delete(objectId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Receipt cleanup failed", error);
    return NextResponse.json({ error: "Could not remove receipt upload" }, { status: 500 });
  }
}
