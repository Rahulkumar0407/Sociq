import { createCipheriv, createDecipheriv, randomBytes, createHash } from "crypto";

if (typeof window !== "undefined") {
  throw new Error("encryption module is server-only");
}

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12; // 96-bit nonce recommended for GCM
const AUTH_TAG_LENGTH_BYTES = 16;

/**
 * Resolves or derives a 32-byte encryption key for AES-256-GCM.
 * In production, SOCIQ_ENCRYPTION_KEY must be configured as a 64-character hex string
 * or a secure secret passphrase. In local development or isolated test environments,
 * a stable workspace key is derived to allow tests to run self-contained.
 */
function getEncryptionKey(): Buffer {
  const envKey = process.env.SOCIQ_ENCRYPTION_KEY || process.env.SECRET_KEY;
  if (!envKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SOCIQ_ENCRYPTION_KEY is required in production.");
    }
    // Isolated test/dev fallback only
    if (process.env.SOCIQ_ALLOW_TEST_ENCRYPTION_FALLBACK === "true") {
      return createHash("sha256").update("sociq_test_only_fallback").digest();
    }
    throw new Error("SOCIQ_ENCRYPTION_KEY is required.");
  }
  if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
    return Buffer.from(envKey, "hex");
  }
  return createHash("sha256").update(envKey).digest();
}

/**
 * Encrypts a plaintext secret using AES-256-GCM authenticated encryption.
 * Output format: `<iv_hex>:<authTag_hex>:<ciphertext_hex>`
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) {
    throw new Error("Cannot encrypt empty secret.");
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
}

/**
 * Decrypts an AES-256-GCM encrypted secret.
 * Throws if the ciphertext has been altered, corrupted, or if the authentication tag fails.
 */
export function decryptSecret(ciphertextWithTag: string): string {
  if (!ciphertextWithTag) {
    throw new Error("Cannot decrypt empty ciphertext.");
  }

  const parts = ciphertextWithTag.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format. Expected iv:authTag:ciphertext.");
  }

  const [ivHex, authTagHex, encryptedHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error(`Invalid IV length: expected ${IV_LENGTH_BYTES} bytes.`);
  }
  if (authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error(`Invalid auth tag length: expected ${AUTH_TAG_LENGTH_BYTES} bytes.`);
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encryptedHex, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

/**
 * Non-throwing capability probe: can this ciphertext be read with the key
 * currently configured in this environment?
 *
 * Diagnostics must distinguish "a token is stored" from "the token is usable".
 * A ciphertext written by a different deployment (or before a key rotation)
 * looks present but fails the GCM authentication tag, so a publish attempt
 * would fail at `AUTH_DECRYPTION_FAILED` — before any LinkedIn request. Callers
 * use this to report that honestly instead of claiming the account is ready.
 *
 * Never returns or logs the plaintext.
 */
export function canDecryptSecret(ciphertext: string | null | undefined): boolean {
  if (!ciphertext) return false;
  try {
    return decryptSecret(ciphertext).length > 0;
  } catch {
    return false;
  }
}
