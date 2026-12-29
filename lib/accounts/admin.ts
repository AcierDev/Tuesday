import { randomUUID } from "node:crypto";
import { EMPLOYEE_DEFAULT_AREAS, isArea, type Area, type Role } from "./access-map";
import { ACCOUNT_LIMITS } from "./config";
import { hashPassword } from "./password";
import type { AccountChanges, AccountRecord, AccountStore } from "./store";

const FIRST_VERSION = 1;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._@+-]*$/;

/** Shown to the person as is. */
export class AccountInputError extends Error {}

export type AccountSummary = Omit<AccountRecord, "passwordHash" | "shortPassword" | "version">;
export function summarize({ passwordHash: _hash, shortPassword: _short, version: _version, ...account }: AccountRecord): AccountSummary {
  return account;
}

type Input = Record<string, unknown>;
const fields = (input: unknown): Input => {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new AccountInputError("Invalid request.");
  return input as Input;
};

function readName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > ACCOUNT_LIMITS.maxNameLength) throw new AccountInputError("Enter a name.");
  return name;
}
function readUsername(value: unknown): string {
  const username = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (username.length < ACCOUNT_LIMITS.minUsernameLength || username.length > ACCOUNT_LIMITS.maxUsernameLength || !USERNAME_PATTERN.test(username)) {
    throw new AccountInputError("Usernames use letters, numbers, dots and dashes, with no spaces.");
  }
  return username;
}
const tooShortForAdmin = (password: string) => password.length < ACCOUNT_LIMITS.minPasswordLength.admin;
function readPassword(value: unknown, role: Role): string {
  const shortest = ACCOUNT_LIMITS.minPasswordLength[role];
  if (typeof value !== "string" || value.length < shortest) {
    throw new AccountInputError(`Use a password of at least ${shortest} characters${role === "admin" ? " for an admin" : ""}.`);
  }
  if (value.length > ACCOUNT_LIMITS.maxPasswordLength) throw new AccountInputError("That password is too long.");
  return value;
}
function readRole(value: unknown): Role {
  if (value !== "admin" && value !== "employee") throw new AccountInputError("Choose admin or employee.");
  return value;
}
function readAreas(value: unknown): Area[] {
  if (!Array.isArray(value) || !value.every(isArea)) throw new AccountInputError("Unknown access choice.");
  return [...new Set(value)];
}

export async function createAccount(store: AccountStore, input: unknown, now = new Date()): Promise<AccountRecord> {
  const { name, username, password, role = "employee", areas = EMPLOYEE_DEFAULT_AREAS } = fields(input);
  const details = { name: readName(name), username: readUsername(username), role: readRole(role), areas: readAreas(areas) };
  const secret = readPassword(password, details.role);
  if ((await store.list()).length >= ACCOUNT_LIMITS.maxAccounts) throw new AccountInputError("There are too many accounts.");
  const at = now.toISOString();
  const account: AccountRecord = { id: randomUUID(), ...details, passwordHash: await hashPassword(secret), shortPassword: tooShortForAdmin(secret),
    active: true, version: FIRST_VERSION, createdAt: at, updatedAt: at };
  if (!(await store.insert(account))) throw new AccountInputError("That username is already taken.");
  return account;
}

async function keepAnAdmin(store: AccountStore, account: AccountRecord) {
  if (account.role !== "admin" || !account.active) return;
  const others = (await store.list()).some((other) => other.id !== account.id && other.role === "admin" && other.active);
  if (!others) throw new AccountInputError("This is the only admin. Make someone else an admin first.");
}

export async function updateAccount(store: AccountStore, id: string, input: unknown, now = new Date()): Promise<AccountRecord | null> {
  const requested = fields(input);
  const account = await store.findById(id);
  if (!account) return null;
  const changes: AccountChanges = {};
  if ("name" in requested) changes.name = readName(requested.name);
  if ("role" in requested) changes.role = readRole(requested.role);
  if ("areas" in requested) changes.areas = readAreas(requested.areas);
  if ("active" in requested) {
    if (typeof requested.active !== "boolean") throw new AccountInputError("Invalid request.");
    changes.active = requested.active;
  }
  if ("password" in requested) {
    const secret = readPassword(requested.password, changes.role ?? account.role);
    changes.passwordHash = await hashPassword(secret);
    changes.shortPassword = tooShortForAdmin(secret);
    changes.version = account.version + 1;
  } else if (changes.role === "admin" && account.shortPassword) {
    throw new AccountInputError(`Admins need a password of at least ${ACCOUNT_LIMITS.minPasswordLength.admin} characters. Set a new password for ${account.name} first.`);
  }
  if (changes.role === "employee" || changes.active === false) await keepAnAdmin(store, account);
  return store.update(id, changes, now.toISOString());
}

export async function removeAccount(store: AccountStore, id: string): Promise<boolean> {
  const account = await store.findById(id);
  if (!account) return false;
  await keepAnAdmin(store, account);
  return store.remove(id);
}
