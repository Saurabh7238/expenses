import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { User } from "@/server/models/user";
import { requireUserId } from "@/server/security/session";
import { createTotpSecret, createTotpUri, decryptTwoFactorSecret, encryptTwoFactorSecret, getTotpCounter } from "@/server/security/two-factor";

const enrollmentSchema = z.object({
  password: z.string().min(8).max(128),
});

const disableSchema = z.object({
  password: z.string().min(8).max(128),
  code: z.string().min(6).max(64),
});

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

function errorResponse(error: unknown) {
  if (error instanceof Error && error.message === "UNAUTHORIZED") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (error instanceof Error && error.message.includes("AUTH_SECRET")) {
    return NextResponse.json({ error: "Two-factor authentication needs the server authentication secret to be configured." }, { status: 503 });
  }
  return NextResponse.json({ error: "Could not update two-factor authentication." }, { status: 500 });
}

export async function GET() {
  try {
    const userId = await requireUserId();
    await connectDatabase();
    const user = await User.findOne({ _id: userId, deletedAt: null }).select("twoFactorEnabled").lean();
    if (!user) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    return NextResponse.json({ enabled: user.twoFactorEnabled });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    if (!isSameOrigin(request)) return NextResponse.json({ error: "Request must come from this Ledger app." }, { status: 403 });
    const parsed = enrollmentSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Enter your current password to begin enrollment." }, { status: 400 });

    await connectDatabase();
    const user = await User.findOne({ _id: userId, deletedAt: null }).select("+passwordHash");
    if (!user?.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
    }
    if (user.twoFactorEnabled) return NextResponse.json({ error: "Two-factor authentication is already enabled." }, { status: 409 });

    const secret = createTotpSecret();
    user.twoFactorPendingEncrypted = encryptTwoFactorSecret(secret);
    await user.save();
    return NextResponse.json({
      secret,
      authenticatorUri: createTotpUri(secret, user.email),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = await requireUserId();
    if (!isSameOrigin(request)) return NextResponse.json({ error: "Request must come from this Ledger app." }, { status: 403 });
    const parsed = disableSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Enter your current password and authenticator code." }, { status: 400 });

    await connectDatabase();
    const user = await User.findOne({ _id: userId, deletedAt: null }).select("+passwordHash +twoFactorSecretEncrypted");
    if (!user?.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
    }
    if (!user.twoFactorEnabled || !user.twoFactorSecretEncrypted) {
      return NextResponse.json({ error: "Two-factor authentication is not enabled." }, { status: 409 });
    }
    const matchingCounter = getTotpCounter(decryptTwoFactorSecret(user.twoFactorSecretEncrypted), parsed.data.code);
    if (matchingCounter === null) {
      return NextResponse.json({ error: "Authenticator code is invalid." }, { status: 400 });
    }

    const disabled = await User.updateOne(
      {
        _id: user._id,
        twoFactorEnabled: true,
        twoFactorSecretEncrypted: user.twoFactorSecretEncrypted,
        $or: [
          { twoFactorLastCounter: { $lt: matchingCounter } },
          { twoFactorLastCounter: { $exists: false } },
        ],
      },
      {
        $set: {
          twoFactorEnabled: false,
          twoFactorSecretEncrypted: null,
          twoFactorPendingEncrypted: null,
          twoFactorRecoveryCodeHashes: [],
          twoFactorLastCounter: matchingCounter,
        },
      },
    );
    if (disabled.modifiedCount !== 1) {
      return NextResponse.json({ error: "Authenticator code was already used. Enter a fresh code." }, { status: 409 });
    }
    await AuditLog.create({
      userId: new mongoose.Types.ObjectId(userId),
      action: "update",
      entityType: "UserSecurity",
      entityId: user._id,
      after: { twoFactorEnabled: false },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}
