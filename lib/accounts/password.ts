import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_BYTES = 64;
const SALT_BYTES = 16;
const COST = 16_384;
const BLOCK_SIZE = 8;
const PARALLEL = 5;
const MAX_MEMORY_BYTES = 64 * 1024 * 1024;
const SCHEME = "scrypt";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, { N: COST, r: BLOCK_SIZE, p: PARALLEL, maxmem: MAX_MEMORY_BYTES },
      (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  return `${SCHEME}$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`;
}

/** With no stored hash it still does the work, so timing doesn't reveal which usernames exist. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [scheme, salt, key] = (stored ?? "").split("$");
  const expected = Buffer.from(key ?? "", "base64");
  const valid = scheme === SCHEME && !!salt && expected.length === KEY_BYTES;
  const actual = await derive(password, valid ? Buffer.from(salt, "base64") : Buffer.alloc(SALT_BYTES));
  return valid && timingSafeEqual(actual, expected);
}
