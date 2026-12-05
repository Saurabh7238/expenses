import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { Category } from "@/server/models/category";
import { requireUserId } from "@/server/security/session";

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(["income", "expense", "transfer", "other"]).default("other"),
  color: z.string().trim().max(20).default("#64748b"),
});

export async function GET() {
  try {
    const userId = await requireUserId();
    await connectDatabase();
    const categories = await Category.find({
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    }).sort({ name: 1 }).lean();
    return NextResponse.json({ categories });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load categories" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid category details" }, { status: 400 });
    await connectDatabase();
    const normalizedName = parsed.data.name.toLowerCase();
    const category = await Category.findOneAndUpdate(
      { userId, normalizedName, deletedAt: null },
      { ...parsed.data, userId, normalizedName },
      { upsert: true, new: true, runValidators: true },
    );
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not create category" }, { status: 500 });
  }
}
