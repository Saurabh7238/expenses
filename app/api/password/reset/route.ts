import bcrypt from "bcryptjs";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { User } from "@/server/models/user";

const schema = z.object({
  token: z.string().min(32),
  password: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid reset request" }, { status: 400 });
  await connectDatabase();
  const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
    deletedAt: null,
  }).select("+passwordResetTokenHash +passwordResetExpiresAt");

  if (!user) return NextResponse.json({ error: "Reset link is invalid or expired" }, { status: 400 });

  user.passwordHash = await bcrypt.hash(parsed.data.password, 12);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  await user.save();

  return NextResponse.json({ success: true });
}
