import { createPendingTracker, fingerprintItems, diffFingerprints } from '@joka-07/drive-sync';

/**
 * Tracks which locally-changed records have not been confirmed written to the
 * cloud yet, so a later pull can tell "the user edited this while we believed
 * we were offline" apart from "this is just an older copy of a record another
 * device has since changed". Without that distinction a pull overwrote
 * everything typed before a session resolved or while a write was failing.
 *
 * The bookkeeping is `@joka-07/drive-sync`'s; the keys below are where existing
 * users' unsynced edits are already recorded.
 */

export const {
  readPending, countPending, recordLocalChanges, clearPendingIds, readDataOwner, writeDataOwner, clearLocalSyncState,
} = createPendingTracker({ keyPrefix: 'kandone_pending_sync_v1', ownerKey: 'kandone_data_owner_v1' });

export { fingerprintItems, diffFingerprints };
