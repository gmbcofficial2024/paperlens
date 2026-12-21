import type { VertexAccountRef } from "./types";
import { VERTEX_PROJECT_ID, VERTEX_TOKEN_URL } from "./vertex";

export interface VertexAccount extends VertexAccountRef {
  email: string;
  key: CryptoKey;
}

const STORE = "accounts";
const MAX_BYTES = 64 * 1024;

export async function importVertexAccount(file: Pick<File, "size" | "text">): Promise<VertexAccount> {
  if (file.size > MAX_BYTES) throw new Error("Choose a service account JSON file under 64 KB.");
  let account: Record<string, unknown>;
  try {
    account = JSON.parse(await file.text());
  } catch {
    throw new Error("Could not read JSON. Choose the Google Cloud service account key file.");
  }
  if (account?.type !== "service_account" ||
      typeof account.project_id !== "string" || !VERTEX_PROJECT_ID.test(account.project_id) ||
      typeof account.client_email !== "string" || account.client_email.length > 254 ||
      !/^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*gserviceaccount\.com$/i.test(account.client_email) ||
      typeof account.private_key !== "string" ||
      (account.token_uri !== undefined && account.token_uri !== VERTEX_TOKEN_URL &&
        account.token_uri !== "https://accounts.google.com/o/oauth2/token")) {
    throw new Error("Choose a Google Cloud service account JSON with project_id, client_email and private_key.");
  }
  const pem = /^-----BEGIN PRIVATE KEY-----([\s\S]+)-----END PRIVATE KEY-----$/.exec(account.private_key.trim());
  if (!pem) throw new Error("Expected a PKCS#8 private key in the service account JSON.");
  try {
    const bytes = Uint8Array.from(atob(pem[1].replace(/\s/g, "")), char => char.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      "pkcs8", bytes, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["sign"],
    );
    if ((key.algorithm as RsaHashedKeyAlgorithm).modulusLength < 2048) throw new Error();
    return { id: crypto.randomUUID(), projectId: account.project_id, email: account.client_email, key };
  } catch {
    throw new Error("Invalid service account signing key. Choose the original Google Cloud JSON.");
  }
}

// CryptoKey supports structured cloning in IndexedDB. The JSON, PEM and tokens
// must never be serialized through chrome.storage or runtime messages.
async function accountRequest<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("paperlens-vertex", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, {keyPath: "id"});
    open.onerror = () => reject(new Error("Cannot open Vertex credential storage."));
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(new Error("Cannot access the saved Vertex credential."));
    });
  } finally {
    db.close();
  }
}

export async function storeVertexAccount(account: VertexAccount): Promise<void> {
  await accountRequest("readwrite", store => store.put(account));
}

export async function removeVertexAccount(id: string): Promise<void> {
  await accountRequest("readwrite", store => store.delete(id));
}

export async function loadVertexAccount(ref: VertexAccountRef): Promise<VertexAccount> {
  const account = await accountRequest<VertexAccount | undefined>("readonly", store => store.get(ref.id));
  if (!account || account.projectId !== ref.projectId || account.key.extractable) {
    throw new Error("Vertex authentication failed. Import the service account JSON again in API Providers.");
  }
  return account;
}
