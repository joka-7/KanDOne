import { resolveOnPull } from '@joka-07/drive-sync';
import { sanitizeTaskLabels, sanitizeTaskRecords } from '../sanitize.js';

/** Pick labels after sign-in/reconnect: union by id, cloud wins on a shared id. */
export function resolveLabelsOnSignIn(localLabels, cloudLabels) {
  const cloud = sanitizeTaskLabels(Array.isArray(cloudLabels) ? cloudLabels : []);
  const local = sanitizeTaskLabels(Array.isArray(localLabels) ? localLabels : []);
  const { merged, pushToCloud } = resolveOnPull(local, cloud);
  return { labels: merged, pushToCloud };
}

/**
 * Pick tasks after sign-in/reconnect. Cloud wins on a shared id unless `pending`
 * says the local copy is still waiting to reach the cloud. `cloudDeletedIds`
 * are records the cloud holds a newer delete for; a local copy of one is dropped.
 */
export function resolveTasksOnSignIn(localTasks, cloudTasks, pending, cloudDeletedIds = []) {
  const cloud = sanitizeTaskRecords(Array.isArray(cloudTasks) ? cloudTasks : []);
  const local = sanitizeTaskRecords(Array.isArray(localTasks) ? localTasks : []);
  const { merged, pushToCloud, pushIds, deleteFromCloud } =
    resolveOnPull(local, cloud, pending, cloudDeletedIds);
  return { tasks: merged, pushToCloud, pushIds, deleteFromCloud };
}
