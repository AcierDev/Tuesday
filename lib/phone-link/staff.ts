import { randomUUID } from "node:crypto";
import { macAreas, type Area } from "../accounts/access-map";
import { AccountInputError } from "../accounts/admin";
import type { AccountRecord, AccountStore } from "../accounts/store";
import type { PhoneLinkStore } from "./store";

// Each employee with one of the Mac's sections gets a copy of their own, sealed with a key of
// its own and kept under their own id. The Mac fills it, and only with the sections that are on.

const ACCOUNT_ID = /^[A-Za-z0-9-]{1,64}$/;
export type StaffPerson = { id: string; name: string; areas: Area[] };

const sections = (account: AccountRecord | null): Area[] => (account?.active && account.role === "employee" ? macAreas(account.areas) : []);

/** Everyone who may have a copy, and what it may hold. */
export async function staffPeople(accounts: AccountStore): Promise<StaffPerson[]> {
  return (await accounts.list()).map((account) => ({ id: account.id, name: account.name, areas: sections(account) })).filter((person) => person.areas.length);
}

/** The employee an admin's Mac is writing for. Null once that person may see nothing. */
export async function staffPerson(accounts: AccountStore, id: string): Promise<StaffPerson | null> {
  if (!ACCOUNT_ID.test(id)) throw new AccountInputError("Invalid person.");
  const account = await accounts.findById(id), areas = sections(account);
  return account && areas.length ? { id: account.id, name: account.name, areas } : null;
}

/** After a change to an account: what the person may no longer read goes right away, even while the Mac is off. */
export async function tidyCopy(copies: () => PhoneLinkStore, before: AccountRecord | null, after: AccountRecord | null): Promise<void> {
  if (!before) return;
  const left = sections(after), changedRole = !!after && before.role !== after.role;
  const gone = sections(before).filter((area) => !left.includes(area));
  if (!gone.length && !changedRole) return;
  const store = copies();
  if (!left.length) return store.wipe(before.id);
  const meta = await store.meta(before.id);
  if (!meta) return;
  const rev = meta.rev + 1;
  await store.clearAreas(before.id, gone, rev);
  await store.saveMeta({ ...meta, rev, reset: randomUUID() });
}
