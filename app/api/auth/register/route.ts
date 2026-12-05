import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { User } from "@/server/models/user";

const registrationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let raw: unknown;
    if (contentType.includes("application/json")) {
      raw = await request.json();
    } else {
      const form = await request.formData();
      raw = {
        name: form.get("name"),
        email: form.get("email"),
        password: form.get("password"),
      };
    }

    const parsed = registrationSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid registration details", fields: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    await connectDatabase();

    const existing = await User.findOne({
      email: parsed.data.email,
      deletedAt: null,
    }).lean();

    if (existing) {
      return NextResponse.json({ error: "An account already exists for this email" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "MONGODB_URI is not configured") {
      return NextResponse.json(
        { error: "Database is not configured. Set MONGODB_URI in .env.local and restart the server." },
        { status: 503 },
      );
    }
    if (error && typeof error === "object" && "codeName" in error && error.codeName === "AtlasError") {
      return NextResponse.json(
        { error: "MongoDB Atlas rejected the database credentials. Check the Atlas database username and password in .env.local." },
        { status: 503 },
      );
    }
    console.error("Registration failed", error);
    return NextResponse.json({ error: "Registration could not be completed. Check the server logs." }, { status: 500 });
  }
}
