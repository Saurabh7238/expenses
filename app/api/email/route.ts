import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";
import { requireUserId } from "@/server/security/session";

const schema = z.object({
  to: z.email(),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(10000),
});

export async function POST(request: Request) {
  try {
    await requireUserId();
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid email details" }, { status: 400 });

    const required = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"];
    if (required.some((key) => !process.env[key])) {
      return NextResponse.json({ error: "SMTP is not configured" }, { status: 503 });
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
    await transporter.sendMail({
      from: process.env.SMTP_FROM,
      to: parsed.data.to,
      subject: parsed.data.subject,
      text: parsed.data.message,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px">${parsed.data.message.replace(/\n/g, "<br>")}</div>`,
    });
    return NextResponse.json({ sent: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not send email" }, { status: 500 });
  }
}
