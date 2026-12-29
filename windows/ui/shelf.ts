// The inbox kept on this computer, still scrambled. The key is kept apart, encrypted by Windows.
type Row = { id: string; rev: number; data: string | null };
const NAME = "everwood", VERSION = 1, ITEMS = "items", META = "meta", FILES = "files";

const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const finished = (work: IDBTransaction) => new Promise<void>((resolve, reject) => { work.oncomplete = () => resolve(); work.onerror = work.onabort = () => reject(work.error); });

export class Shelf {
  private opening: Promise<IDBDatabase> | null = null;
  private open() {
    return (this.opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(NAME, VERSION);
      request.onupgradeneeded = () => { request.result.createObjectStore(ITEMS, { keyPath: "id" }); request.result.createObjectStore(META); request.result.createObjectStore(FILES); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { this.opening = null; reject(request.error); };
    }));
  }
  /** What was kept for this pairing. Anything from an older one is ignored. */
  async read(generation: string): Promise<{ rows: Row[]; rev: number; local: string | null }> {
    try {
      const work = (await this.open()).transaction([ITEMS, META]);
      const [owner, rev, local, rows] = await Promise.all([done(work.objectStore(META).get("generation")), done(work.objectStore(META).get("rev")),
        done(work.objectStore(META).get("local")), done(work.objectStore(ITEMS).getAll())]);
      return owner === generation ? { rows: rows as Row[], rev: Number(rev) || 0, local: local ?? null } : { rows: [], rev: 0, local: null };
    } catch { return { rows: [], rev: 0, local: null }; }
  }
  async save(generation: string, rows: Row[], rev: number) {
    const work = (await this.open()).transaction([ITEMS, META], "readwrite");
    for (const row of rows) if (row.data === null) work.objectStore(ITEMS).delete(row.id); else work.objectStore(ITEMS).put(row);
    work.objectStore(META).put(generation, "generation");
    work.objectStore(META).put(rev, "rev");
    await finished(work);
  }
  async saveLocal(generation: string, sealed: string) {
    const work = (await this.open()).transaction(META, "readwrite");
    work.objectStore(META).put(generation, "generation");
    work.objectStore(META).put(sealed, "local");
    await finished(work);
  }
  async file(generation: string, id: string): Promise<string | null> {
    try { return (await done((await this.open()).transaction(FILES).objectStore(FILES).get(`${generation}:${id}`))) ?? null; } catch { return null; }
  }
  async saveFile(generation: string, id: string, sealed: string) {
    const work = (await this.open()).transaction(FILES, "readwrite");
    work.objectStore(FILES).put(sealed, `${generation}:${id}`);
    await finished(work);
  }
  /** Removes these items and every kept file. */
  async forget(ids: string[]) {
    const work = (await this.open()).transaction([ITEMS, FILES], "readwrite");
    for (const id of ids) work.objectStore(ITEMS).delete(id);
    work.objectStore(FILES).clear();
    await finished(work);
  }
  async clear() {
    const work = (await this.open()).transaction([ITEMS, META, FILES], "readwrite");
    for (const name of [ITEMS, META, FILES]) work.objectStore(name).clear();
    await finished(work);
  }
}
