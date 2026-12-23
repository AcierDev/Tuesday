// Creates the first admin account (or another one). Run it where Tuesday's
// .env.local is, in a terminal:  npm run create-admin
// The password is typed at a hidden prompt, never passed as an argument.
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), "../.env.local") });

const ENTER = new Set(["\r", "\n"]);
const CTRL_C = "\u0003";
const BACKSPACE = new Set(["\u007f", "\b"]);

function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error("Run this in a terminal.");
  // Hide typing before asking, so nothing typed early is shown.
  stdin.setRawMode(true);
  stdout.write(question);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let typed = "";
    const finish = (done: () => void) => {
      stdin.off("data", read);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      done();
    };
    const read = (chunk: Buffer) => {
      for (const key of chunk.toString("utf8")) {
        if (key === CTRL_C) return finish(() => reject(new Error("Canceled.")));
        if (ENTER.has(key)) return finish(() => resolve(typed));
        typed = BACKSPACE.has(key) ? typed.slice(0, -1) : typed + key;
      }
    };
    stdin.on("data", read);
  });
}

async function main() {
  const { createAccount } = await import("@/lib/accounts/admin");
  const { accountStore } = await import("@/lib/accounts/store");
  const store = accountStore();
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  prompt.on("SIGINT", () => process.exit(1));
  const name = await prompt.question("Name: ");
  const username = await prompt.question("Username: ");
  prompt.close();
  const password = await askHidden("Password: ");
  if (password !== (await askHidden("Password again: "))) throw new Error("The passwords don't match.");
  const account = await createAccount(store, { name, username, password, role: "admin", areas: [] });
  console.log(`${account.name} is an admin. Sign in at /access with the username ${account.username}.`);
}

main().then(() => process.exit(0), (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not create the account.");
  process.exit(1);
});
