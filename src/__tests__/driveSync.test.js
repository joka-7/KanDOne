import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDriveSync } from '../driveSync.js';
import { readPending, recordLocalChanges } from '../utils/pendingSync.js';

const NOW = 1_700_000_000_000;
const SESSION_KEY = 'kandone_drive_session_v1';

const deviceFile = (device, collections = {}, profile = {}) => ({
  name: `kandone-${device}.json`,
  body: JSON.stringify({ version: 1, device, profile, collections }),
});

/** In-memory stand-in for the Drive v3 endpoints. */
function fakeGoogle({ files = {} } = {}) {
  const state = { files: { ...files }, nextId: 1, deleted: [] };
  const json = (body, status = 200) => ({
    ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body), headers: { get: () => null },
  });
  const fetchImpl = vi.fn(async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const id = pathname.match(/\/files\/([^/]+)$/)?.[1];
    if (init.method === 'POST') {
      const parts = init.body.split('\r\n');
      const newId = `new-${state.nextId++}`;
      state.files[newId] = { name: JSON.parse(parts[3]).name, body: parts[7] };
      return json({ id: newId });
    }
    if (!id) {
      const exact = searchParams.get('q').match(/^name = '(.+)'$/)?.[1];
      return json({
        files: Object.entries(state.files)
          .filter(([, file]) => (exact ? file.name === exact : file.name.startsWith('kandone-')))
          .map(([fileId, { name }]) => ({ id: fileId, name })),
      });
    }
    if (init.method === 'PATCH') state.files[id].body = init.body;
    if (init.method === 'DELETE') {
      delete state.files[id];
      state.deleted.push(id);
      return json({});
    }
    return { ...json({}), text: async () => state.files[id].body };
  });
  return { state, fetchImpl, stored: (id) => JSON.parse(state.files[id].body) };
}

function fakeGis() {
  const revoke = vi.fn((token, done) => done({ successful: true }));
  return { accounts: { oauth2: { initTokenClient: vi.fn(), revoke } }, revoke };
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const signedIn = () => memoryStorage({
  [SESSION_KEY]: JSON.stringify({
    accessToken: 'token-1',
    expiresAt: NOW + 3_600_000,
    user: { uid: 'google-sub-1', email: 'user@example.com', displayName: 'Dana Levi' },
  }),
});

function build({
  google = fakeGoogle(), gis = fakeGis(), storage = memoryStorage(), clientId = 'client-id',
  withLock = (task) => task(),
} = {}) {
  const sync = createDriveSync({
    clientId,
    fetchImpl: google.fetchImpl,
    loadGis: async () => gis,
    storage,
    tabStorage: memoryStorage(),
    now: () => Date.now(),
    newDeviceId: () => 'this',
    withLock,
    persistDeviceId: true,
    flushDelayMs: 100,
  });
  return { sync, google, gis, storage };
}

/** Let the debounce fire and the queued Drive round-trips finish. */
async function settle() {
  await vi.advanceTimersByTimeAsync(150);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});
// The sync engine is tested in @joka-07/drive-sync. These cover what KanDOne adds:
// where its data lives, its task and label vocabulary, and releasing pending edits.
describe('createDriveSync', () => {
  describe('batchSaveItems', () => {
    it('coalesces a burst of writes into one upload of this device\'s own file', async () => {
      const google = fakeGoogle({ files: { other: deviceFile('other', { tasks: { 9: { item: { id: 9 }, at: 1 } } }) } });
      const { sync } = build({ google, storage: signedIn() });
      const otherBefore = google.state.files.other.body;

      const done = Promise.all([
        sync.batchSaveItems('uid', 'tasks', [{ id: 1, title: 'a' }]),
        sync.batchSaveItems('uid', 'tasks', [{ id: 2, title: 'b' }]),
      ]);
      await settle();
      await done;

      expect(google.state.files['new-1'].name).toBe('kandone-this.json');
      expect(Object.keys(google.stored('new-1').collections.tasks)).toEqual(['1', '2']);
      expect(google.state.files.other.body).toBe(otherBefore);
    });

    it('clears a pending id once its upload lands, but not while a newer edit of it is still queued', async () => {
      recordLocalChanges('tasks', { edited: ['1', '2'] });
      let openGate;
      const gate = new Promise((resolve) => { openGate = resolve; });
      const { sync } = build({ storage: signedIn(), withLock: (task) => gate.then(task) });

      const first = sync.batchSaveItems('uid', 'tasks', [{ id: 1, v: 1 }, { id: 2, v: 1 }]);
      await vi.advanceTimersByTimeAsync(100);
      const second = sync.updateItem('uid', 'tasks', { id: 1, v: 2 });
      second.catch(() => {});
      openGate();
      await first;
      const afterFirst = [...readPending('tasks').edited];
      await settle();
      await second;

      expect([afterFirst, [...readPending('tasks').edited]]).toEqual([['1'], []]);
    });
  });

  describe('deleteItem', () => {
    it('hides the record even though another device still holds an older copy', async () => {
      const google = fakeGoogle({ files: { other: deviceFile('other', { tasks: { 1: { item: { id: 1 }, at: NOW - 10 } } }) } });
      const { sync } = build({ google, storage: signedIn() });

      const done = sync.deleteItem('uid', 'tasks', 1);
      await settle();
      await done;

      expect(await sync.loadAllItems('uid', 'tasks')).toEqual({ items: [], deletedIds: ['1'] });
    });
  });

  describe('loadAllItems', () => {
    it.each([
      ['no files yet', {}, null],
      ['two devices', {
        a: deviceFile('a', { tasks: { 1: { item: { id: 1 }, at: 1 } } }),
        b: deviceFile('b', { tasks: { 2: { item: { id: 2 }, at: 1 } } }),
      }, { items: [{ id: 1 }, { id: 2 }], deletedIds: [] }],
      ['another device\'s file is corrupt or from a newer version', {
        a: deviceFile('a', { tasks: { 1: { item: { id: 1 }, at: 1 } } }),
        bad: { name: 'kandone-bad.json', body: 'not json' },
        newer: { name: 'kandone-newer.json', body: JSON.stringify({ version: 2, device: 'newer' }) },
      }, { items: [{ id: 1 }], deletedIds: [] }],
    ])('returns %s as %j', async (_name, files, expected) => {
      const { sync } = build({ google: fakeGoogle({ files }), storage: signedIn() });

      expect(await sync.loadAllItems('uid', 'tasks')).toEqual(expected);
    });
  });

  describe('loadTaskLabels', () => {
    it('round-trips labels saved with saveTaskLabels and is null before any are saved', async () => {
      const { sync } = build({ storage: signedIn() });
      const empty = await sync.loadTaskLabels('uid');

      const saved = sync.saveTaskLabels('uid', [{ id: 'l1', text: 'Home' }]);
      await settle();
      await saved;

      expect([empty, await sync.loadTaskLabels('uid')]).toEqual([null, [{ id: 'l1', text: 'Home' }]]);
    });
  });

  describe('signOut', () => {
    it('drops queued writes and forgets the session', async () => {
      const { sync, storage } = build({ storage: signedIn() });
      const queued = sync.updateItem('uid', 'tasks', { id: 1 });

      await sync.signOut();

      await expect(queued).rejects.toMatchObject({ code: 'signed-out' });
      expect(storage.getItem(SESSION_KEY)).toBeNull();
    });
  });

  describe('deleteAllSyncedData', () => {
    it('deletes every device file, revokes the Google grant and signs out, leaving unrelated files alone', async () => {
      const google = fakeGoogle({
        files: {
          a: deviceFile('this'),
          b: deviceFile('other'),
          c: { name: 'unrelated.json', body: '{}' },
        },
      });
      const { sync, storage, gis } = build({ google, storage: signedIn() });
      const queued = sync.updateItem('uid', 'tasks', { id: 1 });
      queued.catch(() => {});

      await sync.deleteAllSyncedData();

      expect(google.state.deleted.sort()).toEqual(['a', 'b']);
      expect(Object.keys(google.state.files)).toEqual(['c']);
      expect(gis.revoke).toHaveBeenCalledWith('token-1', expect.any(Function));
      expect(storage.getItem(SESSION_KEY)).toBeNull();
      await expect(queued).rejects.toMatchObject({ code: 'signed-out' });
    });
  });
});
