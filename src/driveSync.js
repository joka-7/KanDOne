import { Capacitor } from '@capacitor/core';
import { createDriveSync as createKitDriveSync, formatSignInError } from '@joka-07/drive-sync';
import { createNativeGoogleAuth } from '@joka-07/capacitor-auth';
import { getCollectionName } from './statuses';
import { clearPendingIds } from './utils/pendingSync';

/**
 * Optional cloud sync to the user's own Google Drive.
 *
 * Data lives in the Drive *appDataFolder* — a hidden folder only this OAuth
 * client can read. The browser talks to Google directly; there is no KanDOne
 * server or database in the path, so the app's operator has no copy of anyone's
 * tasks. That is the reason this replaced Firestore.
 *
 * The sync engine itself (one file per device, newest record wins, sign-in,
 * retries, idle-file cleanup) is `@joka-07/drive-sync`; this file names
 * KanDOne's files and keys and speaks its vocabulary: tasks and labels.
 */

// These names are where existing users' data and sessions already live.
const KANDONE_SYNC = {
  filePrefix: 'kandone-',
  lockName: 'kandone-drive-write',
  storageKeys: { session: 'kandone_drive_session_v1', device: 'kandone_drive_device_v1' },
};

/** @param {object} deps `clientId`, `fetchImpl` and any other `@joka-07/drive-sync` option a test needs to replace. */
export function createDriveSync(deps) {
  const kit = createKitDriveSync({ ...KANDONE_SYNC, onWritesLanded: clearPendingIds, ...deps });
  const {
    isCloudConfigured, hasRestorableSession, onAuthChange, signInWithGoogle, signOut, deleteAllSyncedData,
  } = kit;

  return {
    isCloudConfigured,
    hasRestorableSession,
    onAuthChange,
    signInWithGoogle,
    signOut,
    deleteAllSyncedData,

    saveUserProfile: (_uid, data) => kit.saveProfile(data),

    async loadTaskLabels() {
      const { tasksLabels } = await kit.loadProfile();
      return Array.isArray(tasksLabels) ? tasksLabels : null;
    },

    saveTaskLabels: (_uid, labels) => kit.saveProfile({ tasksLabels: labels, appMode: 'tasks' }),

    /**
     * Live records plus the ids whose newest version is a delete, or null when
     * Drive has never held a record of this mode (first sign-in).
     */
    loadAllItems: (_uid, mode) => kit.pullCollection(getCollectionName(mode)),
    updateItem: (_uid, mode, item) => kit.upsert(getCollectionName(mode), item),
    deleteItem: (_uid, mode, id) => kit.remove(getCollectionName(mode), id),
    batchSaveItems: (_uid, mode, items) => kit.upsertMany(getCollectionName(mode), items),
  };
}

export { formatSignInError };

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
const fetchImpl = (...args) => fetch(...args);

const driveSync = createDriveSync({
  clientId: GOOGLE_CLIENT_ID,
  fetchImpl,
  nativeAuth: Capacitor.isNativePlatform()
    ? createNativeGoogleAuth({ webClientId: GOOGLE_CLIENT_ID, fetchImpl })
    : null,
});

export const {
  isCloudConfigured, hasRestorableSession, onAuthChange, signInWithGoogle, signOut, deleteAllSyncedData,
  saveUserProfile, loadTaskLabels, saveTaskLabels,
  loadAllItems, updateItem, deleteItem, batchSaveItems,
} = driveSync;
