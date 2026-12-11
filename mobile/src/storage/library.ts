import type { CardStore } from "@/review/deck";
import { MemoryLibraryStore } from "./memoryStore";
import { MobileSqliteStore } from "./sqliteStore";

export interface LibraryStore extends CardStore {
  init(): Promise<void>;
  indexSourceAndChunks: MobileSqliteStore["indexSourceAndChunks"];
  listSources: MobileSqliteStore["listSources"];
  getSourceChunks: MobileSqliteStore["getSourceChunks"];
  deleteSource: MobileSqliteStore["deleteSource"];
  searchBM25: MobileSqliteStore["searchBM25"];
}

export interface Library {
  store: LibraryStore;
  /** False when notes and cards only last until the app closes (web preview). */
  persistent: boolean;
}

let opened: Promise<Library> | null = null;

async function open(): Promise<Library> {
  const sqlite = new MobileSqliteStore();
  try {
    await Promise.race([
      sqlite.init(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("SQLite timed out")), 4000)),
    ]);
    return { store: sqlite, persistent: true };
  } catch {
    const memory = new MemoryLibraryStore();
    await memory.init();
    return { store: memory, persistent: false };
  }
}

/** One library shared by every screen. */
export function openLibrary(): Promise<Library> {
  return (opened ??= open());
}
