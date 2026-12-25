// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createAIConfigStore, SEALED_KEY } from '../services/aiConfigStore';

const PLAIN_KEY = 'aiConfig';
const SETTINGS = JSON.stringify({ providers: [{ provider: 'groq', model: 'm', apiKeys: ['gsk-secret'] }] });
const newKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (name) => map.get(name) ?? null,
    setItem: (name, value) => map.set(name, value),
    removeItem: (name) => map.delete(name),
    dump: () => JSON.stringify([...map]),
  };
}

let key;
const open = (disk, loadKey = async () => key) => createAIConfigStore({ getStorage: () => disk, loadKey });

describe('createAIConfigStore', () => {
  beforeEach(async () => {
    key = await newKey();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('stores settings unreadably and gives them back after a reload', async () => {
    const disk = memoryStorage();
    const before = open(disk);
    before.storage.setItem(PLAIN_KEY, SETTINGS);
    await before.settled();

    const after = open(disk);
    await after.unlock();

    expect(disk.dump()).not.toContain('gsk-secret');
    expect(after.storage.getItem(PLAIN_KEY)).toBe(SETTINGS);
  });

  it('encrypts settings an earlier version left readable, and removes the readable copy', async () => {
    const disk = memoryStorage({ [PLAIN_KEY]: SETTINGS });
    const store = open(disk);

    await store.unlock();

    expect([disk.dump().includes('gsk-secret'), store.storage.getItem(PLAIN_KEY)]).toEqual([false, SETTINGS]);
  });

  it.each([
    ['has no way to keep a key: settings stay as they were', { [PLAIN_KEY]: SETTINGS }, async () => { throw new Error('no IndexedDB'); }, SETTINGS],
    ['lost its key: asks for the API key again', { [SEALED_KEY]: '{"iv":"AAAAAAAAAAAAAAAA","data":"AAAA"}' }, async () => key, null],
    ['holds a damaged value', { [SEALED_KEY]: 'not json' }, async () => key, null],
    ['has nothing saved', {}, async () => key, null],
  ])('when the browser %s', async (_case, stored, loadKey, expected) => {
    const store = open(memoryStorage(stored), loadKey);

    await store.unlock();

    expect(store.storage.getItem(PLAIN_KEY)).toBe(expected);
  });

  it('keeps the newest of several quick changes, and one made while still unlocking', async () => {
    const disk = memoryStorage({ [PLAIN_KEY]: 'old' });
    const store = open(disk);
    const unlocking = store.unlock();
    store.storage.setItem(PLAIN_KEY, 'first');
    store.storage.setItem(PLAIN_KEY, 'second');
    await unlocking;
    await store.settled();

    const reloaded = open(disk);
    await reloaded.unlock();

    expect([store.storage.getItem(PLAIN_KEY), reloaded.storage.getItem(PLAIN_KEY)]).toEqual(['second', 'second']);
  });

  it.each([
    ['is stored', () => {}, true],
    ['does not fit', () => { throw new Error('QuotaExceededError'); }, false],
  ])('reports whether a change %s', async (_case, setItem, expected) => {
    const store = open({ ...memoryStorage(), setItem });

    store.storage.setItem(PLAIN_KEY, SETTINGS);

    expect(await store.settled()).toBe(expected);
  });

  it('forgets everything on remove', async () => {
    const disk = memoryStorage({ [PLAIN_KEY]: SETTINGS });
    const store = open(disk);
    await store.unlock();

    store.storage.removeItem(PLAIN_KEY);

    expect([store.storage.getItem(PLAIN_KEY), disk.dump()]).toEqual([null, '[]']);
  });
});
