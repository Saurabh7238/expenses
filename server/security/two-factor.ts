import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function encryptionKey() {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET must be configured to use two-factor authentication.");
  return createHash("sha256").update(secret).update(":ledger-two-factor-v1").digest();
}

export function encryptTwoFactorSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function decryptTwoFactorSecret(value: string) {
  const [ivValue, tagValue, ciphertextValue] = value.split(".");
  if (!ivValue || !tagValue || !ciphertextValue) throw new Error("Stored two-factor secret is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(bytes: Buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += base32Alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += base32Alphabet[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(value: string) {
  let bits = 0;
  let current = 0;
  const bytes: number[] = [];
  for (const character of value.toUpperCase().replace(/=+$/, "")) {
    const digit = base32Alphabet.indexOf(character);
    if (digit < 0) throw new Error("Invalid two-factor secret encoding.");
    current = (current << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((current >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function createTotpSecret() {
  return base32Encode(randomBytes(20));
}

export function createTotpUri(secret: string, email: string) {
  const label = encodeURIComponent(`Ledger:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Ledger&algorithm=SHA1&digits=6&period=30`;
}

export function getTotpCounter(secret: string, token: string, now = Date.now()) {
  const normalized = token.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  const key = base32Decode(secret);
  const counter = Math.floor(now / 30_000);
  const input = Buffer.from(normalized);
  for (let offset = -1; offset <= 1; offset += 1) {
    const counterBytes = Buffer.alloc(8);
    counterBytes.writeBigUInt64BE(BigInt(counter + offset));
    const digest = createHmac("sha1", key).update(counterBytes).digest();
    const index = digest[digest.length - 1] & 0x0f;
    const code = (((digest[index] & 0x7f) << 24) |
      ((digest[index + 1] & 0xff) << 16) |
      ((digest[index + 2] & 0xff) << 8) |
      (digest[index + 3] & 0xff)) % 1_000_000;
    const expected = Buffer.from(String(code).padStart(6, "0"));
    if (timingSafeEqual(input, expected)) return counter + offset;
  }
  return null;
}

export function createRecoveryCodes() {
  return Array.from({ length: 10 }, () => {
    const code = randomBytes(6).toString("hex").toUpperCase();
    return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
  });
}

export function hashRecoveryCode(code: string) {
  return createHash("sha256").update(code.replace(/-/g, "").toUpperCase()).digest("hex");
}
