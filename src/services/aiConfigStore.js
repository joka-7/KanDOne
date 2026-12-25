import { DEFAULT_CONFIG_KEYS } from 'modeldispatcher-browser-agent';

/**
 * Keeps the AI settings, API keys included, encrypted in localStorage.
 *
 * The AES-GCM key lives in IndexedDB as a *non-extractable* CryptoKey: the page
 * can use it but nobody can read it out, so a copied localStorage (a backup, a
 * synced profile, a glance at DevTools) holds no usable API key. It does not
 * stop code running inside the page, or someone using this unlocked browser.
 *
 * The agent package reads its settings synchronously and decryption is not, so
 * `unlock()` decrypts once into memory and `storage` serves that copy.
 */

const PLAIN_KEY = DEFAULT_CONFIG_KEYS.config;
export const SEALED_KEY = 'kandone_ai_config_sealed_v1';

const DB_NAME = 'kandone-keys';
const STORE_NAME = 'keys';
const KEY_ID = 'ai-config';
const ALGORITHM = 'AES-GCM';
const IV_BYTES = 12;

const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** This browser's key, created on first use. One transaction, so two tabs starting together agree on it. */
export async function loadBrowserKey() {
  const candidate = await crypto.subtle.generateKey({ name: ALGORITHM, length: 256 }, false, ['encrypt', 'decrypt']);
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const existing = store.get(KEY_ID);
      existing.onsuccess = () => { if (!existing.result) store.put(candidate, KEY_ID); };
      transaction.oncomplete = () => resolve(existing.result ?? candidate);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function encrypt(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = await crypto.subtle.encrypt({ name: ALGORITHM, iv }, key, new TextEncoder().encode(text));
  return JSON.stringify({ iv: toBase64(iv), data: toBase64(new Uint8Array(data)) });
}

async function decrypt(key, sealed) {
  const { iv, data } = JSON.parse(sealed);
  const plain = await crypto.subtle.decrypt({ name: ALGORITHM, iv: fromBase64(iv) }, key, fromBase64(data));
  return new TextDecoder().decode(plain);
}

/**
 * @param {object} deps
 * @param {() => Storage} deps.getStorage
 * @param {() => Promise<CryptoKey>} deps.loadKey rejects where the browser has
 *   no usable IndexedDB or Web Crypto; settings then stay unencrypted, as before.
 */
export function createAIConfigStore({ getStorage = () => localStorage, loadKey = loadBrowserKey } = {}) {
  let memory;
  let revision = 0;
  let keyPromise = null;
  let writes = Promise.resolve(true);

  const getKey = () => {
    keyPromise ??= loadKey().catch((err) => {
      console.warn('KanDOne: this browser cannot encrypt the AI settings; they are stored as they are.', err?.name);
      return null;
    });
    return keyPromise;
  };

  async function seal(text) {
    const key = await getKey();
    const store = getStorage();
    if (!key) {
      store.setItem(PLAIN_KEY, text);
      return;
    }
    store.setItem(SEALED_KEY, await encrypt(key, text));
    store.removeItem(PLAIN_KEY);
  }

  /** One at a time, so the last change made is the last one stored. */
  function save(text) {
    writes = writes.then(() => seal(text)).then(() => true, (err) => {
      console.warn('KanDOne: could not save the AI settings.', err?.name);
      return false;
    });
    return writes;
  }

  async function readStored() {
    const plain = getStorage().getItem(PLAIN_KEY);
    if (plain) {
      await save(plain);
      return plain;
    }
    const sealed = getStorage().getItem(SEALED_KEY);
    const key = sealed && await getKey();
    if (!key) return null;
    return decrypt(key, sealed).catch((err) => {
      // The browser dropped the key (cleared site data): the API key must be entered again.
      console.warn('KanDOne: the saved AI settings can no longer be read.', err?.name);
      return null;
    });
  }

  return {
    /** Web Storage shape for the agent package. Before `unlock()` it can only see settings that were never encrypted. */
    storage: {
      getItem: (name) => (memory === undefined ? getStorage().getItem(name) : memory),
      setItem: (_name, text) => {
        memory = text;
        revision += 1;
        save(text);
      },
      removeItem: (name) => {
        memory = null;
        revision += 1;
        getStorage().removeItem(name);
        getStorage().removeItem(SEALED_KEY);
      },
    },

    /** Decrypt the stored settings into memory, encrypting any left from before. Never rejects. */
    async unlock() {
      const startedAt = revision;
      const text = await readStored();
      // A change made while decrypting is newer than what was stored.
      if (revision === startedAt) memory = text;
    },

    /** Resolves once every change made so far is handled: true when the last one was stored. */
    settled: () => writes,
  };
}
