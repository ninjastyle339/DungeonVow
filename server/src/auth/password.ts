import { randomBytes } from "node:crypto";
import { compare, hash, hashSync } from "bcrypt";

// Lab 5 used 10; 12 is a reasonable current cost for interactive logins.
const SALT_ROUNDS = 12;

// Comparing against a dummy hash keeps the response time for unknown accounts
// close to the time for a wrong password, so sign-in does not reveal which
// emails or usernames exist.
const DUMMY_HASH = hashSync(randomBytes(32).toString("hex"), SALT_ROUNDS);

export function hashPassword(password: string): Promise<string> {
  return hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  storedHash: string | null,
): Promise<boolean> {
  const matches = await compare(password, storedHash ?? DUMMY_HASH);
  return storedHash !== null && matches;
}
