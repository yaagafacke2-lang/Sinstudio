import { CaptionProject, PlannerItem, ScriptItem, VoiceoverItem } from "../types";
import { INITIAL_PLANNER_ITEMS, INITIAL_SCRIPTS } from "../data/presets";

const KEYS = {
  projects: "sinstudio_projects_v1",
  scripts: "sinstudio_scripts_v1",
  voiceovers: "sinstudio_voiceovers_v1",
  planner: "sinstudio_planner_v1",
};

const DB_NAME = "sinstudio_media_db";
const DB_VERSION = 1;
const BLOB_STORE = "media_blobs";

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("Local storage quota reached:", err);
  }
}

export function loadProjects(): CaptionProject[] {
  return safeRead<CaptionProject[]>(KEYS.projects, []);
}

export function saveProjects(projects: CaptionProject[]): void {
  safeWrite(KEYS.projects, projects);
}

export function loadScripts(): ScriptItem[] {
  const existing = safeRead<ScriptItem[] | null>(KEYS.scripts, null);
  if (existing === null) {
    safeWrite(KEYS.scripts, INITIAL_SCRIPTS);
    return INITIAL_SCRIPTS;
  }
  return existing;
}

export function saveScripts(scripts: ScriptItem[]): void {
  safeWrite(KEYS.scripts, scripts);
}

export function loadVoiceovers(): VoiceoverItem[] {
  return safeRead<VoiceoverItem[]>(KEYS.voiceovers, []);
}

export function saveVoiceovers(items: VoiceoverItem[]): void {
  safeWrite(KEYS.voiceovers, items);
}

export function loadPlannerItems(): PlannerItem[] {
  const existing = safeRead<PlannerItem[] | null>(KEYS.planner, null);
  if (existing === null) {
    safeWrite(KEYS.planner, INITIAL_PLANNER_ITEMS);
    return INITIAL_PLANNER_ITEMS;
  }
  return existing;
}

export function savePlannerItems(items: PlannerItem[]): void {
  safeWrite(KEYS.planner, items);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putMediaBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, "readwrite");
    tx.objectStore(BLOB_STORE).put(blob, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getMediaBlob(id: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, "readonly");
    const req = tx.objectStore(BLOB_STORE).get(id);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as Blob) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function deleteMediaBlob(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, "readwrite");
    tx.objectStore(BLOB_STORE).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function estimateStorageUsage(): Promise<{ usedMB: number; quotaMB: number }> {
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usedMB: Number(((est.usage ?? 0) / (1024 * 1024)).toFixed(1)),
        quotaMB: Number(((est.quota ?? 0) / (1024 * 1024)).toFixed(0)),
      };
    }
  } catch {
    // Fallback quietly
  }
  return { usedMB: 0, quotaMB: 0 };
}
