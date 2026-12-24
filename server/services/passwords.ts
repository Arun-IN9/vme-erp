import { pbkdf2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";

const pbkdf2Async = promisify(pbkdf2);
const BCRYPT_ROUNDS = 10;
/** Shortest password the current screens accept. */
export const MIN_PASSWORD_LENGTH = 5;
/** bcrypt ignores everything after byte 72. */
export const MAX_PASSWORD_BYTES = 72;

export const isBcryptHash = (v: string): boolean => /^\$2[aby]\$/.test(v);

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checks a stored employee or portal password: bcrypt, or old plain text. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  if (isBcryptHash(stored)) return bcrypt.compare(password, stored);
  // Any other "$..." value is a hash we do not know; never compare it as text.
  if (stored.startsWith("$")) return false;
  return safeEqual(password, stored);
}

let dummyHash: Promise<string> | undefined;
/** Spends the time of a real check, so a fast answer does not reveal that a login does not exist. */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  await bcrypt.compare(password, await dummyHash);
}

/** Labour billing logins: PBKDF2-SHA256, as in client/src/lib/nmr-auth.ts. */
export async function hashLabourPassword(password: string, salt: string): Promise<string> {
  return (await pbkdf2Async(password, salt, 100_000, 32, "sha256")).toString("hex");
}
export async function verifyLabourPassword(password: string, salt: string, storedHash: string): Promise<boolean> {
  return safeEqual(await hashLabourPassword(password, salt), storedHash.toLowerCase());
}
export const newSalt = (): string => randomBytes(16).toString("hex");
