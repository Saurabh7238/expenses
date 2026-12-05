import crypto from "crypto";
import nodemailer from "nodemailer";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { User } from "@/server/models/user";

const schema = z.object({ email: z.email().trim().toLowerCase() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ success: true });

  await connectDatabase();
  const user = await User.findOne({ email: parsed.data.email, deletedAt: null });
  if (user) {
    const token = crypto.randomBytes(32).toString("hex");
    user.passwordResetTokenHash = crypto.createHash("sha256").update(token).digest("hex");
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    if (process.env.SMTP_HOST && process.env.SMTP_FROM) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      });
      const resetUrl = `${process.env.AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL}/reset-password?token=${token}`;
      await transporter.sendMail({
        from: process.env.SMTP_FROM,
        to: user.email,
        subject: "Reset your Ledger password",
        text: `Reset your password using this link: ${resetUrl}`,
        html: `<p>Reset your password using this link:</p><p><a href="${resetUrl}">Reset password</a></p>`,
      });
    }
  }

  return NextResponse.json({ success: true });
}
