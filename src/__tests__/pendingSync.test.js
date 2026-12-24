import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearLocalSyncState, clearPendingIds, countPending, readDataOwner, readPending, recordLocalChanges, writeDataOwner,
} from '../utils/pendingSync';

// The bookkeeping itself is tested in @joka-07/drive-sync. These pin the
// localStorage format: renaming a key would drop edits a user has not synced yet.
describe('pendingSync', () => {
  beforeEach(() => localStorage.clear());

  it('picks up unsynced edits and the data owner recorded by earlier versions', () => {
    localStorage.setItem('kandone_pending_sync_v1:tasks', JSON.stringify({ edited: ['1', '2'], deleted: ['3'] }));
    localStorage.setItem('kandone_data_owner_v1', 'uid-1');

    expect([[...readPending('tasks').edited], [...readPending('tasks').deleted], countPending('tasks'), readDataOwner()])
      .toEqual([['1', '2'], ['3'], 3, 'uid-1']);
  });

  it('records, releases and forgets changes', () => {
    writeDataOwner('uid-1');
    recordLocalChanges('tasks', { edited: ['1', '2'], deleted: ['3'] });
    clearPendingIds('tasks', ['1']);
    const left = countPending('tasks');

    clearLocalSyncState(['tasks']);

    expect([left, countPending('tasks'), readDataOwner()]).toEqual([2, 0, null]);
  });
});
