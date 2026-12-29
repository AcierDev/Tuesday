import type { Area, Role } from "./access-map";

export type AccountRecord = {
  id: string;
  name: string;
  /** Lowercase; unique. */
  username: string;
  passwordHash: string;
  /** The password is too short for an admin. Missing on accounts from when every password was long enough. */
  shortPassword?: boolean;
  role: Role;
  areas: Area[];
  active: boolean;
  /** Goes up when the password changes, which signs out older sessions. */
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type AccountChanges = Partial<Pick<AccountRecord, "name" | "passwordHash" | "shortPassword" | "role" | "areas" | "active" | "version">>;
export type AccountSettings = { sharedPassword: boolean };

export interface AccountStore {
  findById(id: string): Promise<AccountRecord | null>;
  findByUsername(username: string): Promise<AccountRecord | null>;
  list(): Promise<AccountRecord[]>;
  /** False when the username is taken. */
  insert(account: AccountRecord): Promise<boolean>;
  update(id: string, changes: AccountChanges, updatedAt: string): Promise<AccountRecord | null>;
  remove(id: string): Promise<boolean>;
  readSettings(): Promise<AccountSettings>;
  writeSettings(settings: AccountSettings): Promise<void>;
}

export const DEFAULT_ACCOUNT_SETTINGS: AccountSettings = { sharedPassword: true };
const DUPLICATE_KEY = 11000;
const SETTINGS_ID = "site-access";

export function mongoAccountStore(): AccountStore {
  const mode = process.env.NEXT_PUBLIC_MODE;
  if (!mode) throw new Error("NEXT_PUBLIC_MODE is not set.");
  const db = async () => (await import("../../app/api/db/connect")).getDb();
  const accounts = async () => (await db()).collection<AccountRecord>(`accounts-${mode}`);
  const settings = async () => (await db()).collection<AccountSettings & { id: string }>(`account-settings-${mode}`);
  const projection = { _id: 0 } as const;

  return {
    async findById(id) { return (await accounts()).findOne({ id }, { projection }); },
    async findByUsername(username) { return (await accounts()).findOne({ username }, { projection }); },
    async list() { return (await accounts()).find({}, { projection, sort: { name: 1 } }).toArray(); },
    async insert(account) {
      const collection = await accounts();
      await collection.createIndex({ username: 1 }, { unique: true });
      try {
        await collection.insertOne({ ...account });
        return true;
      } catch (error) {
        if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
        throw error;
      }
    },
    async update(id, changes, updatedAt) {
      return (await accounts()).findOneAndUpdate({ id }, { $set: { ...changes, updatedAt } }, { projection, returnDocument: "after" });
    },
    async remove(id) { return (await (await accounts()).deleteOne({ id })).deletedCount > 0; },
    async readSettings() {
      const saved = await (await settings()).findOne({ id: SETTINGS_ID }, { projection });
      return { sharedPassword: saved?.sharedPassword ?? DEFAULT_ACCOUNT_SETTINGS.sharedPassword };
    },
    async writeSettings(next) {
      await (await settings()).updateOne({ id: SETTINGS_ID }, { $set: { ...next } }, { upsert: true });
    },
  };
}

/** For tests. */
export function memoryAccountStore(initial: AccountRecord[] = []): AccountStore {
  const accounts = new Map(initial.map((account) => [account.id, structuredClone(account)]));
  let settings = { ...DEFAULT_ACCOUNT_SETTINGS };
  const copy = (account: AccountRecord | undefined) => (account ? structuredClone(account) : null);
  return {
    async findById(id) { return copy(accounts.get(id)); },
    async findByUsername(username) { return copy([...accounts.values()].find((account) => account.username === username)); },
    async list() { return [...accounts.values()].map((account) => structuredClone(account)); },
    async insert(account) {
      if ([...accounts.values()].some((existing) => existing.username === account.username)) return false;
      accounts.set(account.id, structuredClone(account));
      return true;
    },
    async update(id, changes, updatedAt) {
      const existing = accounts.get(id);
      if (!existing) return null;
      accounts.set(id, { ...existing, ...structuredClone(changes), updatedAt });
      return copy(accounts.get(id));
    },
    async remove(id) { return accounts.delete(id); },
    async readSettings() { return { ...settings }; },
    async writeSettings(next) { settings = { ...next }; },
  };
}

let store: AccountStore | undefined;
export function accountStore(): AccountStore { return (store ??= mongoAccountStore()); }
export function setAccountStoreForTests(next: AccountStore | undefined) { store = next; }
