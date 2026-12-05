import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { User } from "@/server/models/user";
import { requireUserId } from "@/server/security/session";
import { createRecoveryCodes, decryptTwoFactorSecret, getTotpCounter, hashRecoveryCode } from "@/server/security/two-factor";

const schema = z.object({ code: z.string().regex(/^\d{6}$/) });

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    if (!isSameOrigin(request)) return NextResponse.json({ error: "Request must come from this Ledger app." }, { status: 403 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid six-digit authenticator code." }, { status: 400 });

    await connectDatabase();
    const user = await User.findOne({ _id: userId, deletedAt: null }).select("+twoFactorPendingEncrypted");
    if (!user?.twoFactorPendingEncrypted || user.twoFactorEnabled) {
      return NextResponse.json({ error: "Start two-factor enrollment before verifying a code." }, { status: 409 });
    }
    const pendingEncrypted = user.twoFactorPendingEncrypted;
    const secret = decryptTwoFactorSecret(pendingEncrypted);
    const matchingCounter = getTotpCounter(secret, parsed.data.code);
    if (matchingCounter === null) {
      return NextResponse.json({ error: "Authenticator code is invalid. Check the code and try again." }, { status: 400 });
    }

    const recoveryCodes = createRecoveryCodes();
    const result = await User.updateOne(
      { _id: user._id, twoFactorEnabled: false, twoFactorPendingEncrypted: pendingEncrypted },
      {
        $set: {
          twoFactorEnabled: true,
          twoFactorSecretEncrypted: pendingEncrypted,
          twoFactorPendingEncrypted: null,
          twoFactorRecoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
          twoFactorLastCounter: matchingCounter,
        },
      },
    );
    if (result.modifiedCount !== 1) {
      return NextResponse.json({ error: "Enrollment changed. Start setup again." }, { status: 409 });
    }
    await AuditLog.create({
      userId: new mongoose.Types.ObjectId(userId),
      action: "update",
      entityType: "UserSecurity",
      entityId: user._id,
      after: { twoFactorEnabled: true },
    });
    return NextResponse.json({ success: true, recoveryCodes });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof Error && error.message.includes("AUTH_SECRET")) {
      return NextResponse.json({ error: "Two-factor authentication needs the server authentication secret to be configured." }, { status: 503 });
    }
    return NextResponse.json({ error: "Could not verify two-factor enrollment." }, { status: 500 });
  }
}
