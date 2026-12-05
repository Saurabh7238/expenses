import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { User } from "@/server/models/user";
import { decryptTwoFactorSecret, getTotpCounter, hashRecoveryCode } from "@/server/security/two-factor";

const credentialsSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(128),
  twoFactorCode: z.string().max(64).optional(),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        await connectDatabase();
        const user = await User.findOne({
          email: parsed.data.email,
          deletedAt: null,
        }).select("+passwordHash +twoFactorSecretEncrypted +twoFactorRecoveryCodeHashes");

        if (!user || !user.passwordHash) return null;
        const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!valid) return null;
        if (user.twoFactorEnabled) {
          const suppliedCode = parsed.data.twoFactorCode?.trim() ?? "";
          const secret = user.twoFactorSecretEncrypted
            ? decryptTwoFactorSecret(user.twoFactorSecretEncrypted)
            : "";
          if (!secret) return null;
          const matchingCounter = getTotpCounter(secret, suppliedCode);
          if (matchingCounter !== null) {
            const accepted = await User.updateOne(
              {
                _id: user._id,
                twoFactorEnabled: true,
                $or: [
                  { twoFactorLastCounter: { $lt: matchingCounter } },
                  { twoFactorLastCounter: { $exists: false } },
                ],
              },
              { $set: { twoFactorLastCounter: matchingCounter } },
            );
            if (accepted.modifiedCount !== 1) return null;
          } else {
            const recoveryHash = hashRecoveryCode(suppliedCode);
            if (!user.twoFactorRecoveryCodeHashes.includes(recoveryHash)) return null;
            const consumed = await User.updateOne(
              { _id: user._id, twoFactorRecoveryCodeHashes: recoveryHash },
              { $pull: { twoFactorRecoveryCodeHashes: recoveryHash } },
            );
            if (consumed.modifiedCount !== 1) return null;
          }
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "user" | "admin";
      }
      return session;
    },
  },
});
