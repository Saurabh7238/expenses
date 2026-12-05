import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { Contact } from "@/server/models/contact";
import { requireUserId } from "@/server/security/session";

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  mobileNumber: z.string().trim().max(30).optional().default(""),
  email: z.union([z.email(), z.literal("")]).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
});

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    await connectDatabase();
    const search = new URL(request.url).searchParams.get("search")?.trim();
    const query: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    };
    if (search) query.normalizedName = { $regex: search.toLowerCase(), $options: "i" };
    const contacts = await Contact.find(query).sort({ name: 1 }).limit(100).lean();
    return NextResponse.json({ contacts });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load contacts" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid contact details" }, { status: 400 });
    await connectDatabase();

    const normalizedName = parsed.data.name.toLowerCase().replace(/\s+/g, " ").trim();
    const normalizedMobile = parsed.data.mobileNumber.replace(/\D/g, "");
    const existing = await Contact.findOne({
      userId,
      deletedAt: null,
      $or: [
        { normalizedName },
        ...(normalizedMobile ? [{ normalizedMobile }] : []),
      ],
    });
    if (existing) return NextResponse.json({ contact: existing, duplicate: true }, { status: 200 });

    const contact = await Contact.create({
      ...parsed.data,
      userId,
      normalizedName,
      normalizedMobile,
      email: parsed.data.email ?? "",
    });
    return NextResponse.json({ contact }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not create contact" }, { status: 500 });
  }
}
