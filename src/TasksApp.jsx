import { useState, useMemo, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus, Search, Download, Upload, Layout, List, BarChart2, Activity,
  Trash2, Edit2, ArrowLeft, ArrowRight, CheckCircle2, CheckCircle, Circle,
  Clock, AlertCircle, Calendar, Cloud, CloudOff, RefreshCw, WifiOff,
  ClipboardList, X, Languages, MoreVertical, Settings, Smartphone, Sparkles,
  Repeat, Bell, Zap, Tag, Globe, Sun, SlidersHorizontal, ChevronDown, BookOpen, Target, Lightbulb
} from 'lucide-react';
import { getGoalsTasksSystemPrompt } from './services/coachPrompts';
import { TASK_TEMPLATES } from './data/taskTemplates';
import {
  getLocalizedQuestions, getLocalizedCategoryLabel, formatQuestionList,
} from './utils/templateQuestions';
import { delimUserField } from './utils/promptSafety';
import {
  signInWithGoogle, signOut, onAuthChange, loadAllItems, formatSignInError,
  updateItem, deleteItem, batchSaveItems, saveUserProfile,
  loadTaskLabels, saveTaskLabels, isCloudConfigured, hasRestorableSession, deleteAllSyncedData,
} from './driveSync';
import { getStorageKey, STATUSES_TASKS, filterItemsForMode } from './statuses';
import { usePwaInstall } from './usePwaInstall';
import { ANDROID_APK_URL } from './utils/androidApk';
import { useStorageSync } from './hooks/useStorageSync';
import { isFocusPullDue } from './utils/focusPull';
import AppBrandMark from './components/AppBrandMark';
import KanbanBoard from './components/KanbanBoard';
import { STORAGE_KEYS, TASKS_LABELS_KEY, TASKS_EFFORT_TIERS_KEY } from './storageKeys.js';
import {
  sanitizeTaskRecords, parseTaskStoragePayload, generateId,
  parseTaskLabelsStoragePayload,
  sanitizeTaskLabels,
  MAX_TITLE_LEN, MAX_LONG_TEXT_LEN, MAX_STEP_NOTES_LEN,
} from './sanitize';
import { saveJsonFile } from './utils/saveFile';
import LabelPicker, { LabelChipsReadOnly } from './components/LabelPicker';
import CardColorPicker from './components/CardColorPicker';
import RoutineReminderFields from './components/RoutineReminderFields';
import { LABEL_COLOR_PALETTE, readableTextColor } from './utils/labelColors';
import { applyTaskStatusChange, formatDateOnly } from './utils/recurrence';
import {
  buildReminderKey, formatDueDateTime, requestReminderPermission, shouldNotifyTask,
  showReminderNotification,
  snoozeTaskReminder, isReminderSnoozed, SNOOZE_MINUTES,
} from './utils/reminders';
import { pullTasks, pullLabels } from './utils/cloudPull';
import { deriveSyncStatus } from './utils/syncStatus';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useBackClose, consumeProgrammaticPop, isOverlayState } from './hooks/useBackClose';
import {
  fingerprintItems, diffFingerprints, readPending, recordLocalChanges,
  readDataOwner, writeDataOwner, clearLocalSyncState, countPending,
} from './utils/pendingSync';
import {
  applyBoardDrag, ensureBoardOrders, nextBoardOrder, sanitizeBoardOrder, sortByBoardOrder, BOARD_ORDER_GAP,
} from './utils/boardOrder';
import {
  safeStr, cycleStepStatus, makeInitialDuration, makeInitialEffort, makeInitialTask,
  getProgress, formatDate, isTaskOverdue,
  buildCalendarEvents, buildTimelineEvents, mergeTaskIntoList,
} from './utils/taskHelpers';
import EffortPicker, { EffortChip } from './components/EffortPicker';
import PriorityBadge from './components/PriorityBadge';
import {
  scoreTask, sortByScore, sortByDueDate, urgencyToDueDate, getBandStyle,
  IMPACT_LEVELS, URGENCY_CHOICES,
} from './utils/taskPriority';
import { parseEffortTiersPayload, sanitizeEffortTiers } from './utils/effortScale';
import { TASK_TYPES, sortByType } from './utils/taskTypes';
import TypePicker from './components/TypePicker';
import TypeBadge from './components/TypeBadge';
import QuickAddBar from './components/QuickAddBar';
import TodayView from './components/TodayView';
import CompleteButton from './components/CompleteButton';
import { useViewPrefs } from './hooks/useViewPrefs';
import { useTaskLink } from './hooks/useTaskLink';
import { getVisibleViews } from './utils/viewPrefs';
import { applyAssistantActions } from './utils/assistantActions';

// Modal / tab-scoped views — keep them out of the initial board paint.
/** A screen that needs the AI settings: shown once they are decrypted. */
const lazyWithAIConfig = (load) => lazy(async () => {
  const [screen, { unlockAIConfig }] = await Promise.all([load(), import('./services/aiAssistant')]);
  await unlockAIConfig();
  return screen;
});
const ChatModal = lazyWithAIConfig(() => import('./components/ChatModal'));
const CalendarView = lazy(() => import('./components/CalendarView'));
const TemplateLibrary = lazy(() => import('./components/TemplateLibrary'));
const APIKeySettings = lazyWithAIConfig(() => import('./components/APIKeySettings'));
const LinkedTasksDialog = lazy(() => import('./components/LinkedTasksDialog'));
const Onboarding = lazy(() => import('./components/Onboarding'));
const PriorityView = lazy(() => import('./components/PriorityView'));
const TypeView = lazy(() => import('./components/TypeView'));
const DisplaySettings = lazy(() => import('./components/DisplaySettings'));

const MODE = 'tasks';
/** First wait before a failed sync retries itself; it doubles up to the cap. */
const SYNC_RETRY_BASE_MS = 15_000;
const SYNC_RETRY_MAX_MS = 5 * 60_000;
/** How often an open app looks for changes made on another device. */
const BACKGROUND_PULL_MS = 60_000;
/** Views that fit in the phone's bottom bar; the rest are under "More". */
const BOTTOM_BAR_VIEWS = 4;

/** Whether a task uses any field the form keeps under "More options". */
const usesMoreOptions = (task) => Boolean(
  task.type || task.effort?.value || task.cardColor || task.notes
  || task.routine?.enabled || task.reminder?.enabled || (task.impact && task.impact !== 'medium'),
);

const PRIORITY_COLORS = {
  high: 'bg-red-100 text-red-700 border-red-200',
  medium: 'bg-orange-100 text-orange-700 border-orange-200',
  low: 'bg-blue-100 text-blue-700 border-blue-200',
};

const STEP_STATUS_CONFIG = {
  todo: { icon: Circle, color: 'text-gray-400', bg: 'bg-gray-50', label: 'todo' },
  in_progress: { icon: Clock, color: 'text-blue-500', bg: 'bg-blue-50', label: 'in_progress' },
  done: { icon: CheckCircle2, color: 'text-green-500', bg: 'bg-green-50', label: 'done' },
  blocked: { icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-50', label: 'blocked' },
};

export default function TasksApp() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'he';
  const lang = i18n.language;

  // Keep <html lang/dir> in sync with the UI language (WCAG 3.1.1). The
  // root div's dir= alone is not enough for assistive tech / browser defaults.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === 'he' ? 'he' : lang === 'fr' ? 'fr' : 'en';
    root.dir = isRTL ? 'rtl' : 'ltr';
  }, [lang, isRTL]);

  // Stable across renders (only changes when `t` itself changes, e.g. language
  // switch) — several effects below key their deps on `tt` and would otherwise
  // tear down and rebuild on every render.
  const tt = useCallback((key, fb) => t(`tasks.${key}`, fb), [t]);
  const BackArrow = isRTL ? ArrowRight : ArrowLeft;

  const [tasks, setTasks] = useState(() => {
    const sanitized = parseTaskStoragePayload(localStorage.getItem(getStorageKey(MODE)));
    return ensureBoardOrders(filterItemsForMode(sanitized, MODE));
  });
  const [labels, setLabels] = useState(
    () => parseTaskLabelsStoragePayload(localStorage.getItem(TASKS_LABELS_KEY)),
  );
  // Where small/medium/large fall on the effort ladder — a local preference,
  // so it is not synced to Drive alongside the tasks themselves.
  const [effortTiers, setEffortTiers] = useState(
    () => parseEffortTiersPayload(localStorage.getItem(TASKS_EFFORT_TIERS_KEY)),
  );
  const [sortMode, setSortMode] = useState('manual');

  const [selectedId, setSelectedId] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState(makeInitialTask());
  const [viewPrefs, updateViewPrefs] = useViewPrefs();
  const [initialView] = useState(viewPrefs.startView);
  const [activeTab, setActiveTab] = useState(initialView);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [labelFilter, setLabelFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [toast, setToast] = useState(null);
  const [reminderPrompt, setReminderPrompt] = useState(null);
  const [isSaved, setIsSaved] = useState(true);
  const [localStorageError, setLocalStorageError] = useState(false);
  const [user, setUser] = useState(null);
  // The persisted-session check is async (see
  // onAuthChange), so `user` stays null for a beat even for someone who is
  // already signed in. Without this flag the header can't tell "definitely
  // signed out" from "haven't heard back yet" and shows a false "disconnected"
  // Connect button, which is exactly what invited the reported bug: a user
  // works assuming they're offline, then the real session resolves seconds
  // later and pulls cloud data on top of what they just typed.
  const [authResolved, setAuthResolved] = useState(false);
  // null while the cheap local probe is still running; true means a persisted
  // session exists and the SDK is still confirming it, so the header must not
  // claim the user is disconnected.
  const [sessionRestorable, setSessionRestorable] = useState(null);
  const [syncing, setSyncing] = useState(false);
  // True once a cloud write/read has failed and not yet succeeded since —
  // drives the header's error state and blocks the focus-triggered pull
  // below from clobbering local changes that haven't made it to Drive.
  const [syncError, setSyncError] = useState(false);
  // The last Drive request could not reach Google at all (as opposed to Google
  // refusing it). Together with the browser's own online flag this is what the
  // header calls "Offline": the work is safe on this device and goes up later.
  const [unreachable, setUnreachable] = useState(false);
  const online = useOnlineStatus();
  // False until the first pull after sign-in has merged the cloud labels. The
  // label effect must not push before then: on a fresh device it would write
  // an empty library over the cloud copy before that copy had been read.
  const [cloudReady, setCloudReady] = useState(false);
  const [newStepTitle, setNewStepTitle] = useState('');
  const [visibleCount, setVisibleCount] = useState(25);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showAISettings, setShowAISettings] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPrompt, setChatPrompt] = useState('');
  const [conversations] = useState(() => new Map());
  const [showDisplaySettings, setShowDisplaySettings] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showGoalsFinder, setShowGoalsFinder] = useState(false);
  const { linkedTasks, clearLinkedTasks } = useTaskLink();
  const [simulationData, setSimulationData] = useState(null);
  const [showTasksWelcome, setShowTasksWelcome] = useState(
    () => !localStorage.getItem(STORAGE_KEYS.tasksWelcome),
  );
  const { canInstall, canOfferApk, runInstall } = usePwaInstall();

  const fileInputRef = useRef(null);
  const quickAddRef = useRef(null);
  const searchRef = useRef(null);
  const toastTimerRef = useRef(null);
  const toastRef = useRef(null);

  // `undo` is optional: { label, onUndo }. Undo toasts stay up longer since
  // the user needs a moment to notice and react before the action is lost.
  const showToast = useCallback((msg, undo) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const next = { message: msg, undo };
    toastRef.current = next;
    setToast(next);
    toastTimerRef.current = setTimeout(() => {
      toastRef.current = null;
      setToast(null);
    }, undo ? 6000 : 3000);
  }, []);

  // Run undo outside the setState updater — React may invoke updaters twice
  // in Strict Mode, which would restore the deleted item twice.
  const dismissToastAndUndo = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const current = toastRef.current;
    toastRef.current = null;
    setToast(null);
    current?.undo?.onUndo();
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  useEffect(() => {
    try {
      if (tasks.length > 0 || localStorage.getItem(getStorageKey(MODE))) {
        setIsSaved(false);
        // Skip an identical write: it would fire a `storage` event in every other
        // tab, and two tabs handing the same list back and forth never settle.
        const serialized = JSON.stringify(tasks);
        if (localStorage.getItem(getStorageKey(MODE)) !== serialized) {
          localStorage.setItem(getStorageKey(MODE), serialized);
        }
        setLocalStorageError(false);
        const timer = setTimeout(() => setIsSaved(true), 800);
        return () => clearTimeout(timer);
      }
    } catch (e) {
      // localStorage IS the source of truth for signed-out users — a quota or
      // private-mode failure here means silent, total data loss if unnoticed.
      console.error('Failed to save tasks to localStorage', e);
      setLocalStorageError(true);
      setIsSaved(false);
    }
  }, [tasks]);

  // One place that notices every local task change, whatever mutated it, and
  // records the touched ids as not-yet-in-the-cloud. Hooking the state instead
  // of the individual mutation call sites is what makes it impossible to add a
  // new one that silently forgets to protect its own writes.
  const syncedSnapshotRef = useRef(null);
  useEffect(() => {
    const next = fingerprintItems(tasks);
    const previous = syncedSnapshotRef.current;
    syncedSnapshotRef.current = next;
    // First run establishes the baseline. What is already in localStorage was
    // either pulled from the cloud or is already recorded as pending from an
    // earlier session; re-flagging it here would push stale copies over newer
    // cloud ones on the next sign-in.
    if (previous === null) return;
    recordLocalChanges(MODE, diffFingerprints(previous, next));
  }, [tasks]);

  const markSyncError = useCallback((e) => {
    const lostNetwork = e?.code === 'offline';
    if (lostNetwork) console.warn('KanDOne: Google Drive is unreachable', e?.message);
    else console.error(e);
    setUnreachable(lostNetwork);
    setSyncError(true);
  }, []);
  const clearSyncError = useCallback(() => {
    setUnreachable(false);
    setSyncError(false);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_LABELS_KEY, JSON.stringify(labels));
      setLocalStorageError(false);
    } catch (e) {
      console.error('Failed to save labels to localStorage', e);
      setLocalStorageError(true);
    }
    if (user && cloudReady) {
      saveTaskLabels(user.uid, labels).then(clearSyncError).catch(markSyncError);
    }
  }, [labels, user, cloudReady, clearSyncError, markSyncError]);

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_EFFORT_TIERS_KEY, JSON.stringify(effortTiers));
    } catch (e) {
      console.error('Failed to save effort tiers to localStorage', e);
    }
  }, [effortTiers]);

  const handleEffortTiersChange = useCallback((next) => {
    setEffortTiers(sanitizeEffortTiers(next));
  }, []);

  const userRef = useRef(null);
  useEffect(() => { userRef.current = user; }, [user]);

  const labelsRef = useRef(labels);
  useEffect(() => { labelsRef.current = labels; }, [labels]);

  const tasksRef = useRef(tasks);
  useEffect(() => { tasksRef.current = tasks; }, [tasks]);

  // Another tab of this browser writes the same localStorage. Adopt its list
  // instead of overwriting it with this tab's older copy on the next save.
  const adoptTasksFromOtherTab = useCallback((incoming) => {
    const next = ensureBoardOrders(filterItemsForMode(incoming, MODE));
    if (JSON.stringify(next) === JSON.stringify(tasksRef.current)) return;
    // The other tab already recorded these changes as pending (that key is
    // shared) and uploads them itself, so they are not this tab's edits.
    syncedSnapshotRef.current = fingerprintItems(next);
    setTasks(next);
  }, []);
  const adoptLabelsFromOtherTab = useCallback((incoming) => {
    setLabels((current) => (JSON.stringify(current) === JSON.stringify(incoming) ? current : incoming));
  }, []);
  // Sign-out and data deletion in another tab clear these keys. Staying open
  // would let this tab write its copy back and hand it to the next account.
  const reloadAfterOtherTabClears = useCallback(() => window.location.reload(), []);
  useStorageSync(getStorageKey(MODE), parseTaskStoragePayload, adoptTasksFromOtherTab, reloadAfterOtherTabClears);
  useStorageSync(TASKS_LABELS_KEY, parseTaskLabelsStoragePayload, adoptLabelsFromOtherTab, reloadAfterOtherTabClears);


  // One merge path for sign-in, tab focus and "Sync now", so a fix to how a
  // pull reconciles with local state lands in all three at once.
  // Records waiting for a Drive write. Only meaningful on a device that has been
  // connected: a never-connected one has everything "pending" and nothing to wait for.
  // Re-read when sync state changes, not only when the tasks do: an upload landing clears ids without touching `tasks`.
  const syncLabel = syncing
    ? t('header.driveSyncing')
    : syncError ? t('header.syncErrorBadge', 'Sync issue') : t('header.synced', 'Synced');
  const pendingCount = useMemo(
    () => (readDataOwner() ? countPending(MODE) : 0),
    [tasks, user, syncing, syncError], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const lastPullAtRef = useRef(null);
  const pullTasksFromCloud = useCallback(async (uid) => {
    const count = await pullTasks({
      mode: MODE,
      load: () => loadAllItems(uid, MODE),
      getLocal: () => tasksRef.current,
      getPending: () => readPending(MODE),
      apply: (ordered) => {
        // The pull is the new baseline: without reseating the snapshot the
        // tracking effect would read every record the pull changed as a fresh
        // local edit and pin it against all future pulls.
        syncedSnapshotRef.current = fingerprintItems(ordered);
        tasksRef.current = ordered;
        setTasks(ordered);
      },
      save: (changed) => batchSaveItems(uid, MODE, changed),
      remove: (id) => deleteItem(uid, MODE, id),
    });
    lastPullAtRef.current = Date.now();
    return count;
  }, []);

  const pullLabelsFromCloud = useCallback((uid) => pullLabels({
    load: () => loadTaskLabels(uid),
    getLocal: () => labelsRef.current,
    apply: (merged) => { labelsRef.current = merged; setLabels(merged); },
    save: (merged) => saveTaskLabels(uid, merged),
  }), []);

  useEffect(() => {
    let cancelled = false;
    // Cheap, local, never a network round-trip: for a fresh visitor with nothing
    // to restore we know immediately that no session is coming and can drop the
    // placeholder right away instead of waiting on the fallback timer below.
    hasRestorableSession().then((restorable) => {
      if (cancelled) return;
      setSessionRestorable(restorable);
      if (!restorable) setAuthResolved(true);
    }).catch(() => { if (!cancelled) setSessionRestorable(false); });

    const unsub = onAuthChange(async (driveUser) => {
      // onAuthChange always calls back at least once with the definitive state
      // (signed in or genuinely signed out) — that first call is the signal
      // the header needs to stop showing a "checking…" placeholder instead
      // of a false "disconnected" Connect button. It is also the answer to
      // whether the persisted session the probe found is still valid.
      setAuthResolved(true);
      setSessionRestorable(Boolean(driveUser));
      setUser(driveUser);
      if (!driveUser) {
        setCloudReady(false);
        return;
      }
      setSyncing(true);
      try {
        await saveUserProfile(driveUser.uid, { appMode: MODE });
        // Data left behind by a different account must never be merged into
        // this one's cloud. Sign-out clears it; this covers sessions that
        // ended without one (expired token, cleared cookies, older builds).
        const owner = readDataOwner();
        if (owner && owner !== driveUser.uid) {
          clearLocalSyncState([MODE]);
          setCloudReady(false);
          syncedSnapshotRef.current = fingerprintItems([]);
          tasksRef.current = [];
          setTasks([]);
          localStorage.removeItem(TASKS_LABELS_KEY);
          labelsRef.current = [];
          setLabels([]);
        }
        writeDataOwner(driveUser.uid);
        const [cloudTaskCount, labelCount] = await Promise.all([
          pullTasksFromCloud(driveUser.uid),
          pullLabelsFromCloud(driveUser.uid),
        ]);
        setCloudReady(true);
        clearSyncError();
        if (cloudTaskCount > 0 || labelCount > 0) {
          showToast(tt('toast.imported', 'Data loaded from cloud!'));
        }
      } catch (e) { markSyncError(e); }
      setSyncing(false);
    });
    // Belt-and-suspenders: if the first auth callback never arrives, don't
    // leave the header stuck on "checking…" forever. Where the probe found a persisted session
    // this resolves into "reconnecting", not "disconnected" — the session is
    // real and still loading, and telling the user otherwise is what led them
    // to work believing their data was local-only.
    const fallbackTimer = setTimeout(() => setAuthResolved(true), 4000);
    return () => { cancelled = true; unsub(); clearTimeout(fallbackTimer); };
  }, [clearSyncError, markSyncError, showToast, tt, pullTasksFromCloud, pullLabelsFromCloud]);

  useEffect(() => {
    const pullIfDue = async ({ quiet = false } = {}) => {
      const driveUser = userRef.current;
      // Skip the auto-pull while a previous write is known to have failed —
      // that write may still only exist locally, and overwriting local state
      // with a stale cloud snapshot would silently discard it. The header's
      // sync-error indicator lets the user retry manually instead.
      if (document.visibilityState === 'visible' && driveUser && !syncError
        && isFocusPullDue(lastPullAtRef.current, Date.now())) {
        // Claimed now, not when the pull finishes: a second focus while this one
        // is still reading would otherwise start a second full read.
        lastPullAtRef.current = Date.now();
        if (!quiet) setSyncing(true);
        try {
          // Union-merge rather than overwrite: anything typed into this
          // tab since the last pull (e.g. while it was backgrounded) must
          // survive, even though its id isn't in the snapshot we just read.
          await pullTasksFromCloud(driveUser.uid);
          clearSyncError();
        } catch (e) { markSyncError(e); }
        if (!quiet) setSyncing(false);
      }
    };
    const handleVisibility = () => pullIfDue();
    document.addEventListener('visibilitychange', handleVisibility);
    // Two devices open side by side never change focus, so also look now and then.
    const timer = setInterval(() => pullIfDue({ quiet: true }), BACKGROUND_PULL_MS);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(timer);
    };
  }, [syncError, clearSyncError, markSyncError, pullTasksFromCloud]);

  const saveTasks = useCallback(async (newTasks) => {
    setTasks(newTasks);
    if (user) {
      try {
        await batchSaveItems(user.uid, MODE, newTasks);
        clearSyncError();
      } catch (e) { markSyncError(e); }
    }
  }, [user, clearSyncError, markSyncError]);

  const saveTask = useCallback(async (task) => {
    setTasks(prev => mergeTaskIntoList(prev, task));
    if (user) {
      try {
        await updateItem(user.uid, MODE, task);
        clearSyncError();
      } catch (e) { markSyncError(e); }
    }
  }, [user, clearSyncError, markSyncError]);

  const deleteTask = useCallback(async (id) => {
    setTasks(prev => prev.filter(t => t.id !== id));
    if (user) {
      try {
        await deleteItem(user.uid, MODE, id);
        clearSyncError();
      } catch (e) { markSyncError(e); }
    }
  }, [user, clearSyncError, markSyncError]);

  /** Write new or changed records to the list and to Drive. */
  const commitTasks = useCallback((changed, removedIds = []) => {
    const kept = tasksRef.current.filter((task) => !removedIds.includes(task.id));
    const next = changed.reduce(mergeTaskIntoList, kept);
    tasksRef.current = next;
    setTasks(next);
    const uid = userRef.current?.uid;
    if (!uid) return;
    Promise.all([
      changed.length > 0 && batchSaveItems(uid, MODE, changed),
      ...removedIds.map((id) => deleteItem(uid, MODE, id)),
    ]).then(clearSyncError).catch(markSyncError);
  }, [clearSyncError, markSyncError]);

  /** Same, with a toast that can take the whole change back. */
  const commitWithUndo = useCallback((changed, message) => {
    if (changed.length === 0) return;
    const before = new Map(tasksRef.current.map((task) => [task.id, task]));
    const previous = changed.map(({ id }) => before.get(id)).filter(Boolean);
    const addedIds = changed.map(({ id }) => id).filter((id) => !before.has(id));
    commitTasks(changed);
    showToast(message, {
      label: tt('toast.undo', 'Undo'),
      onUndo: () => commitTasks(previous, addedIds),
    });
  }, [commitTasks, showToast, tt]);

  const changeStatus = useCallback((task, status) => {
    const next = applyTaskStatusChange(task, status);
    if (next.status === task.status) return next;
    return { ...next, boardOrder: nextBoardOrder(tasksRef.current.filter((other) => other.status === next.status)) };
  }, []);

  const handleStatusChange = useCallback((id, status) => {
    const task = tasksRef.current.find((candidate) => candidate.id === id);
    if (!task || task.status === status) return;
    const next = changeStatus(task, status);
    const repeats = status === 'completed' && next.status !== 'completed';
    const message = repeats
      ? `${tt('toast.nextRound', 'Done! Next time:')} ${formatDate(next.dueDate, lang)}`
      : `${safeStr(task.name)} — ${tt(`status.${next.status}`, next.status)}`;
    commitWithUndo([next], message);
  }, [changeStatus, commitWithUndo, lang, tt]);

  const handleToggleComplete = useCallback((id) => {
    const task = tasksRef.current.find((candidate) => candidate.id === id);
    if (task) handleStatusChange(id, task.status === 'completed' ? 'active' : 'completed');
  }, [handleStatusChange]);

  const handlePostpone = useCallback((id, days) => {
    const task = tasksRef.current.find((candidate) => candidate.id === id);
    if (!task) return;
    const now = new Date();
    const dueDate = formatDateOnly(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
    // A hand-picked "Now" or "Today" would keep the task urgent on its old day.
    commitWithUndo([{ ...task, dueDate, urgency: '', lastReminderKey: '' }], `${safeStr(task.name)} — ${formatDate(dueDate, lang)}`);
  }, [commitWithUndo, lang]);

  const handleQuickAdd = useCallback(({ name, dueDate, dueTime, priority, labelIds, newLabels }) => {
    const created = newLabels.map((text, index) => ({
      id: generateId(), text, color: LABEL_COLOR_PALETTE[(labelsRef.current.length + index) % LABEL_COLOR_PALETTE.length],
    }));
    if (created.length > 0) setLabels((current) => [...current, ...created]);
    const initial = makeInitialTask();
    const [first] = sortByBoardOrder(tasksRef.current.filter((task) => task.status === initial.status));
    commitWithUndo([{
      ...initial,
      id: generateId(),
      name,
      dueDate,
      dueTime,
      priority: priority || initial.priority,
      labelIds: [...labelIds, ...created.map((label) => label.id)],
      // On top, where the person who just typed it can see it.
      boardOrder: (sanitizeBoardOrder(first?.boardOrder) ?? BOARD_ORDER_GAP) - BOARD_ORDER_GAP,
    }], tt('toast.added', 'Added.'));
  }, [commitWithUndo, tt]);

  const handleAddLinkedTasks = useCallback((linked) => {
    const initial = makeInitialTask();
    const [first] = sortByBoardOrder(tasksRef.current.filter((task) => task.status === initial.status));
    const top = (sanitizeBoardOrder(first?.boardOrder) ?? BOARD_ORDER_GAP) - linked.length * BOARD_ORDER_GAP;
    commitWithUndo(
      linked.map((task, index) => ({ ...initial, ...task, id: generateId(), boardOrder: top + index * BOARD_ORDER_GAP })),
      tt('toast.added', 'Added.'),
    );
    clearLinkedTasks();
  }, [clearLinkedTasks, commitWithUndo, tt]);

  const handleApplyAssistantActions = useCallback((actions) => {
    const changed = applyAssistantActions(tasksRef.current, actions);
    const known = new Map(tasksRef.current.map((task) => [task.id, task.status]));
    let order = 0;
    const placed = changed.map((task) => {
      if (known.get(task.id) === task.status) return task;
      const column = tasksRef.current.filter((other) => other.status === task.status);
      const boardOrder = nextBoardOrder(column) + order * BOARD_ORDER_GAP;
      order += 1;
      return { ...task, boardOrder };
    });
    commitWithUndo(placed, tt('toast.assistantApplied', 'The assistant\'s changes are in.'));
  }, [commitWithUndo, tt]);

  const handleSyncNow = useCallback(async () => {
    if (!user) return false;
    setSyncing(true);
    try {
      await Promise.all([pullTasksFromCloud(user.uid), pullLabelsFromCloud(user.uid)]);
      setCloudReady(true);
      clearSyncError();
      return true;
    } catch (e) {
      markSyncError(e);
      return false;
    } finally {
      setSyncing(false);
    }
  }, [user, pullTasksFromCloud, pullLabelsFromCloud, clearSyncError, markSyncError]);

  const handleSyncNowRef = useRef(handleSyncNow);
  useEffect(() => { handleSyncNowRef.current = handleSyncNow; }, [handleSyncNow]);

  const offline = !online || unreachable;
  const syncStatus = deriveSyncStatus({
    configured: isCloudConfigured(), authResolved, user, sessionRestorable, syncing, syncError, offline,
  });

  // Say so once when the connection is lost, including at app start: the
  // header used to sit on "Reconnecting…" and users kept working unaware
  // that nothing was reaching Drive.
  const offlineToldRef = useRef(false);
  useEffect(() => {
    if (syncStatus !== 'offline') {
      offlineToldRef.current = false;
      return;
    }
    if (offlineToldRef.current) return;
    offlineToldRef.current = true;
    showToast(tt('toast.offline', "You're offline — your changes are saved on this device."));
  }, [syncStatus, showToast, tt]);

  // A failed sync used to wait for a click: the focus pull skips while an error
  // is showing, so one transient failure (a rate limit at start-up, Wi-Fi up
  // but DNS not yet) left the app unsynced until the user pressed Sync. Retry
  // quietly, backing off so a failure that will not clear does not hammer Drive.
  const retryCountRef = useRef(0);
  useEffect(() => {
    if (!syncError) {
      retryCountRef.current = 0;
      return undefined;
    }
    if (!online || !user || syncing) return undefined;
    const wait = Math.min(SYNC_RETRY_BASE_MS * 2 ** retryCountRef.current, SYNC_RETRY_MAX_MS);
    const timer = setTimeout(() => {
      retryCountRef.current += 1;
      handleSyncNowRef.current();
    }, wait);
    return () => clearTimeout(timer);
  }, [online, syncError, user, syncing]);

  // Coming back online pulls and pushes at once. The merge keeps what was
  // added meanwhile and uploads it; it never replaces the local list.
  const wasOnlineRef = useRef(online);
  useEffect(() => {
    const returned = online && !wasOnlineRef.current;
    wasOnlineRef.current = online;
    if (!returned) return;
    handleSyncNowRef.current().then((synced) => {
      if (synced) showToast(tt('toast.backOnline', 'Back online — your changes were synced.'));
    });
  }, [online, showToast, tt]);

  // Sign-out leaves the device clean: the next person to sign in here must
  // neither see this account's tasks nor have them merged into their own.
  const handleSignOut = async () => {
    // Signing out removes this device's copy, so it always asks: the header's
    // cloud button is one tap, and the copy in Drive only helps if it is current.
    const message = countPending(MODE) > 0
      ? tt('alert.unsyncedSignOut', 'Some changes have not reached the cloud yet and will be lost. Sign out anyway?')
      : tt('alert.signOutConfirm', "Disconnect from Google Drive and remove this device's copy of your tasks? They stay in your Drive and come back when you reconnect.");
    if (!window.confirm(message)) return;
    try {
      await signOut();
    } catch (e) {
      markSyncError(e);
      return;
    }
    [getStorageKey(MODE), TASKS_LABELS_KEY].forEach((key) => localStorage.removeItem(key));
    clearLocalSyncState([MODE]);
    window.location.reload();
  };

  const handleDeleteSyncedData = async () => {
    if (!user || !window.confirm(tt('alert.deleteSyncedDataConfirm', 'Permanently delete all KanDOne data from your Google Drive and disconnect? Tasks on this device are removed too. This cannot be undone.'))) {
      return;
    }
    try {
      await deleteAllSyncedData();
    } catch (e) {
      console.error('Deleting synced data failed', e);
      showToast(tt('alert.deleteSyncedDataFailed', 'Could not delete the synced data. Nothing was removed — please try again.'));
      return;
    }
    [getStorageKey(MODE), TASKS_LABELS_KEY].forEach((key) => localStorage.removeItem(key));
    clearLocalSyncState([MODE]);
    window.location.reload();
  };

  // What the form held when it opened, to tell an edited form from an untouched one.
  const formBaselineRef = useRef('');
  const formDataRef = useRef(formData);
  useEffect(() => { formDataRef.current = formData; }, [formData]);
  const isEditingRef = useRef(isEditing);
  useEffect(() => { isEditingRef.current = isEditing; }, [isEditing]);

  // Every way out of the form (Cancel, Back, Escape, another tab) comes through
  // here, so typing is never lost without a way to get it back.
  const leaveForm = useCallback(() => {
    if (!isEditingRef.current) return;
    isEditingRef.current = false;
    setIsEditing(false);
    const draft = formDataRef.current;
    if (JSON.stringify(draft) === formBaselineRef.current) return;
    showToast(tt('toast.discarded', 'Changes were not saved.'), {
      label: tt('toast.keepEditing', 'Keep editing'),
      onUndo: () => {
        setFormData(draft);
        setSelectedId(draft.id || null);
        setActiveTab('list');
        setIsEditing(true);
      },
    });
  }, [showToast, tt]);

  const openNewForm = useCallback(() => {
    const blank = makeInitialTask();
    formBaselineRef.current = JSON.stringify(blank);
    setFormData(blank);
    setShowMoreOptions(false);
    setSelectedId(null);
    setIsEditing(true);
    setNewStepTitle('');
    setActiveTab('list');
  }, []);

  const openEditForm = useCallback((task) => {
    const copy = { ...task, steps: Array.isArray(task.steps) ? [...task.steps] : [] };
    formBaselineRef.current = JSON.stringify(copy);
    setFormData(copy);
    setShowMoreOptions(usesMoreOptions(task));
    setIsEditing(true);
    setNewStepTitle('');
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]')) return;
      // By physical key: on a Hebrew layout the N key types "מ".
      const focusOnly = (ref) => { e.preventDefault(); ref.current?.focus(); };
      if (e.code === 'KeyN') { e.preventDefault(); openNewForm(); }
      if (e.code === 'KeyQ') focusOnly(quickAddRef);
      if (e.code === 'Slash') { setFiltersOpen(true); focusOnly(searchRef); }
      if (e.key === 'Escape') { setSelectedId(null); leaveForm(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [openNewForm, leaveForm]);

  // Browser back/forward support
  const navigateTo = useCallback((tab, taskId = null) => {
    setActiveTab(tab);
    if (taskId) {
      setSelectedId(taskId);
      leaveForm();
    } else if (tab !== 'list') {
      setSelectedId(null);
      leaveForm();
    }
    window.history.pushState({ tab, selectedId: taskId }, '');
  }, [leaveForm]);

  useEffect(() => {
    // The first entry has no state, so Back to it used to do nothing and the
    // next Back left the app. Give it one.
    if (!window.history.state) window.history.replaceState({ tab: initialView, selectedId: null }, '');
    const onPop = (e) => {
      // Overlays remove their own entries; that is not a move between views.
      if (consumeProgrammaticPop() || isOverlayState(e.state)) return;
      const view = e.state ?? {};
      setActiveTab(view.tab || initialView);
      setSelectedId(view.selectedId || null);
      setIsEditing(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [initialView]);

  // Back closes the open form, dialog or menu before it leaves the view.
  const closeTemplates = useCallback(() => setShowTemplates(false), []);
  const closeAISettings = useCallback(() => setShowAISettings(false), []);
  const closeChat = useCallback(() => setChatOpen(false), []);
  const closeGoalsFinder = useCallback(() => setShowGoalsFinder(false), []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);
  const closeSimulation = useCallback(() => setSimulationData(null), []);
  const closeDisplaySettings = useCallback(() => setShowDisplaySettings(false), []);
  // Closing the menu steps back over its history entry. Whatever it opens pushes
  // an entry of its own, so it waits for that step or the step would close it.
  const openFromMenu = (action) => {
    window.addEventListener('popstate', () => action(), { once: true });
    setMobileMenuOpen(false);
  };
  const openChat = (prompt = '') => { setChatPrompt(prompt); setChatOpen(true); };
  useBackClose(isEditing, leaveForm, 'editing');
  useBackClose(showTemplates, closeTemplates, 'templates');
  useBackClose(showAISettings, closeAISettings, 'ai-settings');
  useBackClose(chatOpen, closeChat, 'chat');
  useBackClose(showGoalsFinder, closeGoalsFinder, 'goals-finder');
  useBackClose(mobileMenuOpen, closeMobileMenu, 'mobile-menu');
  useBackClose(showDisplaySettings, closeDisplaySettings, 'display-settings');
  useBackClose(linkedTasks !== null, clearLinkedTasks, 'linked-tasks');

  const isSavingRef = useRef(false);
  const handleSave = async () => {
    if (isSavingRef.current) return;
    if (!safeStr(formData.name).trim()) {
      showToast(tt('form.requiredName', 'Task name is required'));
      return;
    }
    isSavingRef.current = true;
    try {
      const rawTask = {
        ...formData,
        id: formData.id || generateId(),
        name: safeStr(formData.name).trim(),
      };
      const withStatus = rawTask.status === 'completed'
        ? applyTaskStatusChange(rawTask, 'completed')
        : rawTask;
      const existing = tasks.find((t) => t.id === withStatus.id);
      const statusChanged = existing && existing.status !== withStatus.status;
      const peers = tasks.filter((t) => t.status === withStatus.status && t.id !== withStatus.id);
      const boardOrder = (!existing || statusChanged)
        ? nextBoardOrder(peers)
        : (sanitizeBoardOrder(existing.boardOrder) ?? nextBoardOrder(peers));
      const task = { ...withStatus, boardOrder };
      await saveTask(task);
      setSelectedId(task.id);
      setIsEditing(false);
      showToast(tt('toast.saved', 'Task saved!'));
    } finally {
      isSavingRef.current = false;
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(tt('alert.deleteConfirm', 'Delete this task?'))) return;
    const removedIndex = tasks.findIndex(t => t.id === id);
    const removedTask = tasks[removedIndex];
    await deleteTask(id);
    setSelectedId(null);
    setIsEditing(false);
    showToast(tt('toast.deleted', 'Task deleted.'), removedTask ? {
      label: tt('toast.undo', 'Undo'),
      onUndo: () => {
        setTasks(prev => {
          const next = [...prev];
          next.splice(Math.min(removedIndex, next.length), 0, removedTask);
          return next;
        });
        if (userRef.current) {
          updateItem(userRef.current.uid, MODE, removedTask).then(clearSyncError).catch(markSyncError);
        }
      },
    } : undefined);
  };

  const handleStepStatusToggle = useCallback((taskId, stepId) => {
    const task = tasksRef.current.find((candidate) => candidate.id === taskId);
    if (!task) return;
    commitTasks([{
      ...task,
      steps: (task.steps || []).map((step) => (
        step.id === stepId ? { ...step, status: cycleStepStatus(step.status) } : step
      )),
    }]);
  }, [commitTasks]);

  const handleFormStepToggle = (stepId) => {
    setFormData(prev => ({
      ...prev,
      steps: (prev.steps || []).map(s =>
        s.id === stepId ? { ...s, status: cycleStepStatus(s.status) } : s
      ),
    }));
  };

  const handleAddStep = () => {
    const title = newStepTitle.trim();
    if (!title) return;
    const newStep = {
      id: generateId(), title, status: 'todo', notes: '', dueDate: '',
      duration: makeInitialDuration(), effort: makeInitialEffort(), labelIds: [],
    };
    setFormData(prev => ({ ...prev, steps: [...(prev.steps || []), newStep] }));
    setNewStepTitle('');
  };

  const handleDeleteStep = (stepId) => {
    const steps = formData.steps || [];
    const removedIndex = steps.findIndex(s => s.id === stepId);
    const removedStep = steps[removedIndex];
    setFormData(prev => ({ ...prev, steps: (prev.steps || []).filter(s => s.id !== stepId) }));
    if (removedStep) {
      showToast(tt('toast.stepDeleted', 'Step deleted.'), {
        label: tt('toast.undo', 'Undo'),
        onUndo: () => {
          setFormData(prev => {
            const nextSteps = [...(prev.steps || [])];
            nextSteps.splice(Math.min(removedIndex, nextSteps.length), 0, removedStep);
            return { ...prev, steps: nextSteps };
          });
        },
      });
    }
  };

  const handleCreateLabel = useCallback((text) => {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const id = generateId();
    const color = LABEL_COLOR_PALETTE[labels.length % LABEL_COLOR_PALETTE.length];
    setLabels(prev => [...prev, { id, text: trimmed, color }]);
    return id;
  }, [labels]);

  const handleLabelColorChange = useCallback((id, color) => {
    setLabels(prev => prev.map(l => l.id === id ? { ...l, color } : l));
  }, []);

  const handleDeleteLabel = useCallback((id) => {
    const labelIndex = labels.findIndex(l => l.id === id);
    const removedLabel = labels[labelIndex];
    if (!removedLabel) return;
    // Snapshot everything the deletion can touch so Undo can restore it
    // exactly, including labelIds stripped from the currently open form.
    const previousTasks = tasksRef.current;
    const previousFormLabelIds = formData.labelIds;
    const previousFormSteps = formData.steps;

    setLabels(prev => prev.filter(l => l.id !== id));
    setFormData(prev => ({
      ...prev,
      labelIds: (prev.labelIds || []).filter(x => x !== id),
      steps: (prev.steps || []).map(s => (Array.isArray(s.labelIds) && s.labelIds.includes(id)
        ? { ...s, labelIds: s.labelIds.filter(x => x !== id) }
        : s)),
    }));
    setTasks(prev => {
      const changed = [];
      const updated = prev.map(task => {
        const hasTaskLabel = Array.isArray(task.labelIds) && task.labelIds.includes(id);
        const hasStepLabel = Array.isArray(task.steps)
          && task.steps.some(s => Array.isArray(s.labelIds) && s.labelIds.includes(id));
        if (!hasTaskLabel && !hasStepLabel) return task;
        const next = {
          ...task,
          labelIds: hasTaskLabel ? task.labelIds.filter(x => x !== id) : task.labelIds,
          steps: hasStepLabel
            ? task.steps.map(s => (Array.isArray(s.labelIds) && s.labelIds.includes(id)
              ? { ...s, labelIds: s.labelIds.filter(x => x !== id) }
              : s))
            : task.steps,
        };
        changed.push(next);
        return next;
      });
      // Keep Drive in sync — otherwise tasks referencing the deleted label
      // only lose it locally, and a synced device sees the orphaned id again.
      if (userRef.current && changed.length > 0) {
        batchSaveItems(userRef.current.uid, MODE, changed).then(clearSyncError).catch(markSyncError);
      }
      return updated;
    });

    showToast(tt('toast.labelDeleted', 'Label deleted.'), {
      label: tt('toast.undo', 'Undo'),
      onUndo: () => {
        setLabels(prev => {
          const next = [...prev];
          next.splice(Math.min(labelIndex, next.length), 0, removedLabel);
          return next;
        });
        setFormData(prev => ({ ...prev, labelIds: previousFormLabelIds, steps: previousFormSteps }));
        setTasks(previousTasks);
        if (userRef.current) {
          batchSaveItems(userRef.current.uid, MODE, previousTasks).then(clearSyncError).catch(markSyncError);
        }
      },
    });
  }, [labels, formData, clearSyncError, markSyncError, showToast, tt]);

  const handleTaskLabelToggle = useCallback((id) => {
    setFormData(prev => {
      const current = prev.labelIds || [];
      return {
        ...prev,
        labelIds: current.includes(id) ? current.filter(x => x !== id) : [...current, id],
      };
    });
  }, []);

  const handleStepLabelToggle = useCallback((stepId, id) => {
    setFormData(prev => ({
      ...prev,
      steps: (prev.steps || []).map(s => {
        if (s.id !== stepId) return s;
        const current = s.labelIds || [];
        return {
          ...s,
          labelIds: current.includes(id) ? current.filter(x => x !== id) : [...current, id],
        };
      }),
    }));
  }, []);

  const handleBoardDragEnd = useCallback(({ activeId, overId, toStatus }) => {
    const prev = tasksRef.current;
    const { tasks: next, changed } = applyBoardDrag(prev, {
      activeId,
      overId,
      toStatus,
      applyStatusChange: applyTaskStatusChange,
    });
    if (!changed) return;
    setTasks(next);
    const changedTasks = next.filter((task) => {
      const old = prev.find((p) => p.id === task.id);
      return !old || old.status !== task.status || old.boardOrder !== task.boardOrder;
    });
    const uid = userRef.current?.uid;
    if (uid && changedTasks.length > 0) {
      const persist = changedTasks.length === 1
        ? updateItem(uid, MODE, changedTasks[0])
        : batchSaveItems(uid, MODE, changedTasks);
      persist.then(clearSyncError).catch(markSyncError);
    }
    showToast(tt('toast.saved', 'Saved!'));
  }, [clearSyncError, markSyncError, showToast, tt]);

  // Tracked as state so granting permission starts the reminder loop at once
  // instead of only after the next reload.
  const [notifyPermission, setNotifyPermission] = useState(
    () => ('Notification' in window ? Notification.permission : 'unsupported'),
  );
  const handleReminderEnable = useCallback(async () => {
    const result = await requestReminderPermission();
    setNotifyPermission(result);
    if (result === 'denied') {
      showToast(tt('reminder.permissionDenied', 'Enable notifications in your browser settings to use reminders.'));
    }
  }, [showToast, tt]);

  const applyTaskUpdate = useCallback(async (updated) => {
    setTasks(prev => prev.map(t => (t.id === updated.id ? updated : t)));
    if (user) {
      try {
        await updateItem(user.uid, MODE, updated);
        clearSyncError();
      } catch (e) { markSyncError(e); }
    }
  }, [user, clearSyncError, markSyncError]);

  const handleSnoozeReminder = useCallback(async (taskId, minutes) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;
    const updated = snoozeTaskReminder(task, minutes);
    await applyTaskUpdate(updated);
    setReminderPrompt(null);
    showToast(tt('reminder.snoozed', 'Reminder snoozed.'));
  }, [tasks, applyTaskUpdate, showToast, tt]);

  useEffect(() => {
    if (notifyPermission !== 'granted') return undefined;
    // Side effects (notifications, prompt, Drive writes) run here, outside
    // any setState updater — updaters must stay pure since React may invoke
    // them more than once per commit.
    const runReminders = () => {
      const pending = tasksRef.current.filter(shouldNotifyTask);
      if (pending.length === 0) return;
      const pendingIds = new Set(pending.map(p => p.id));

      const first = pending[0];
      setReminderPrompt({ taskId: first.id, name: first.name || tt('reminder.defaultTitle', 'Task reminder') });
      pending.forEach(task => {
        showReminderNotification(task.name || tt('reminder.defaultTitle', 'Task reminder'), {
          body: formatDueDateTime(task.dueDate, task.dueTime, lang, formatDate)
            || tt('reminder.body', 'Your task is coming up.'),
          tag: `kandone-reminder-${task.id}-${buildReminderKey(task)}`,
        }).catch((e) => console.error('Reminder notification failed', e));
      });

      setTasks(prev => prev.map(task => (
        pendingIds.has(task.id)
          ? { ...task, lastReminderKey: buildReminderKey(task) }
          : task
      )));

      const currentUser = userRef.current;
      if (currentUser) {
        pending.forEach(task => {
          updateItem(currentUser.uid, MODE, { ...task, lastReminderKey: buildReminderKey(task) })
            .then(clearSyncError).catch(markSyncError);
        });
      }
    };
    runReminders();
    const timer = setInterval(runReminders, 30_000);
    return () => clearInterval(timer);
  }, [notifyPermission, lang, tt, clearSyncError, markSyncError]);

  const handleExport = async () => {
    const payload = { version: 2, tasks, labels };
    const saved = await saveJsonFile(`tasks-backup-${Date.now()}.json`, payload);
    if (saved) showToast(tt('toast.exported', 'Backup downloaded!'));
  };

  const handleImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    // Import fully overwrites tasks (and labels, if the file has them) with
    // no merge option — snapshot both so an accidental import over real data
    // can be undone.
    const previousTasks = tasksRef.current;
    const previousLabels = labels;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        let rawTasks;
        let rawLabels = null;
        if (Array.isArray(data)) {
          rawTasks = data;
        } else if (data && Array.isArray(data.tasks)) {
          rawTasks = data.tasks;
          if (Array.isArray(data.labels)) rawLabels = data.labels;
        } else {
          throw new Error('invalid format');
        }
        const sanitized = sanitizeTaskRecords(rawTasks);
        if (sanitized.length === 0) throw new Error('empty');
        const nextTasks = ensureBoardOrders(filterItemsForMode(sanitized, MODE));
        // Import already fully replaces the local task list (no merge option
        // is offered) — bring the cloud copy to the same state, or restoring
        // an older backup would leave tasks it doesn't mention resurrected on
        // the next sync.
        const nextIds = new Set(nextTasks.map(t => t.id));
        const staleIds = tasksRef.current.map(t => t.id).filter(id => !nextIds.has(id));
        saveTasks(nextTasks);
        if (userRef.current && staleIds.length > 0) {
          Promise.all(staleIds.map(id => deleteItem(userRef.current.uid, MODE, id)))
            .then(clearSyncError)
            .catch(markSyncError);
        }
        if (rawLabels !== null) setLabels(sanitizeTaskLabels(rawLabels));
        showToast(tt('toast.imported', 'File loaded!'), {
          label: tt('toast.undo', 'Undo'),
          onUndo: () => {
            saveTasks(previousTasks);
            // The import wrote its own records to the cloud too; without
            // removing them they would come back on the next pull.
            const previousIds = new Set(previousTasks.map(t => t.id));
            const importedOnly = nextTasks.map(t => t.id).filter(id => !previousIds.has(id));
            if (userRef.current && importedOnly.length > 0) {
              Promise.all(importedOnly.map(id => deleteItem(userRef.current.uid, MODE, id)))
                .then(clearSyncError)
                .catch(markSyncError);
            }
            setLabels(previousLabels);
            if (userRef.current) {
              saveTaskLabels(userRef.current.uid, previousLabels).then(clearSyncError).catch(markSyncError);
            }
          },
        });
      } catch {
        showToast(tt('alert.importError', 'Error importing file.'));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const selectedTask = selectedId ? tasks.find(t => t.id === selectedId) : null;

  const handleSaveToTask = useCallback((taskId, text) => {
    const task = tasksRef.current.find(t => t.id === taskId);
    if (!task) return;
    const notes = task.notes ? `${task.notes}\n\n---\n${text}` : text;
    saveTask({ ...task, notes: notes.slice(0, MAX_LONG_TEXT_LEN) });
  }, [saveTask]);

  const handleStartSimulation = useCallback((categoryKey) => {
    const cat = TASK_TEMPLATES[categoryKey];
    if (!cat) return;
    const label = getLocalizedCategoryLabel(t, categoryKey, cat.label);
    const questions = getLocalizedQuestions(t, categoryKey, cat.questions);
    const questionList = formatQuestionList(questions);
    const taskCtx = selectedTask
      ? `The user is working on task ${delimUserField(selectedTask.name)} (status: ${delimUserField(selectedTask.status || '', 40)}${selectedTask.dueDate ? `, due ${delimUserField(selectedTask.dueDate, 40)}` : ''}).`
      : 'No specific task is selected — general task-management practice.';
    const systemPrompt = `You are a supportive productivity coach running a ${label} coaching session.
${taskCtx}

Work through these prompts one at a time:
${questionList}

Rules:
- Ask ONE prompt at a time
- After the user responds, reflect in 2-3 sentences and suggest one concrete next action
- Then move to the next prompt
- Keep tone practical and encouraging
- When the user says "begin", welcome them briefly and ask prompt 1`;

    setSimulationData({ systemPrompt, title: `${cat.icon} ${label}` });
    setShowTemplates(false);
  }, [selectedTask, t]);

  const filteredTasks = useMemo(() => {
    let result = tasks;
    if (statusFilter !== 'all') result = result.filter(t => t.status === statusFilter);
    if (labelFilter !== 'all') {
      result = result.filter(t => {
        const taskLabels = t.labelIds || [];
        const stepLabels = (t.steps || []).flatMap(s => s.labelIds || []);
        return taskLabels.includes(labelFilter) || stepLabels.includes(labelFilter);
      });
    }
    if (typeFilter !== 'all') {
      result = result.filter(t => (typeFilter === 'untyped' ? !t.type : t.type === typeFilter));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(t =>
        safeStr(t.name).toLowerCase().includes(q) ||
        safeStr(t.description).toLowerCase().includes(q)
      );
    }
    if (sortMode === 'score') return sortByScore(result, { tiers: effortTiers });
    if (sortMode === 'due') return sortByDueDate(result);
    if (sortMode === 'type') return sortByType(result);
    return result;
  }, [tasks, statusFilter, labelFilter, typeFilter, searchQuery, sortMode, effortTiers]);

  const hasFilters = statusFilter !== 'all' || labelFilter !== 'all' || typeFilter !== 'all' || Boolean(searchQuery.trim());
  const clearFilters = () => {
    setStatusFilter('all');
    setLabelFilter('all');
    setTypeFilter('all');
    setSearchQuery('');
  };

  const stats = useMemo(() => {
    const total = tasks.length;
    const active = tasks.filter(t => t.status === 'active').length;
    const completed = tasks.filter(t => t.status === 'completed').length;
    const allSteps = tasks.flatMap(t => t.steps || []);
    const totalSteps = allSteps.length;
    const doneSteps = allSteps.filter(s => s.status === 'done').length;
    const byStatus = {};
    STATUSES_TASKS.forEach(s => { byStatus[s.id] = tasks.filter(t => t.status === s.id).length; });
    const byLabel = {};
    labels.forEach(l => {
      byLabel[l.id] = tasks.filter(t => {
        const ids = new Set([...(t.labelIds || []), ...(t.steps || []).flatMap(s => s.labelIds || [])]);
        return ids.has(l.id);
      }).length;
    });
    return { total, active, completed, totalSteps, doneSteps, byStatus, byLabel };
  }, [tasks, labels]);

  const calendarEvents = useMemo(() => buildCalendarEvents(tasks), [tasks]);

  const timelineEvents = useMemo(() => buildTimelineEvents(tasks), [tasks]);

  const timelineBorder = isRTL ? 'border-r-2 pr-6' : 'border-l-2 pl-6';
  const timelineDot = isRTL ? '-right-[31px]' : '-left-[31px]';

  const renderStepStatusBadge = (status) => {
    const cfg = STEP_STATUS_CONFIG[status] || STEP_STATUS_CONFIG.todo;
    const Icon = cfg.icon;
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color}`}>
        <Icon size={11} />
        {tt(`stepStatus.${status}`, status)}
      </span>
    );
  };

  const renderProgressBar = (task) => {
    const prog = getProgress(task);
    if (!prog) return null;
    const pct = prog.total === 0 ? 0 : Math.round((prog.done / prog.total) * 100);
    return (
      <div className="mt-2">
        <div className="flex justify-between text-xs text-gray-500 mb-1">
          <span>{prog.done}/{prog.total} {tt('detail.progress', 'steps')}</span>
          <span>{pct}%</span>
        </div>
        <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-green-500' : 'bg-blue-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  };

  const renderBoard = () => {
    if (tasks.length === 0) {
      return (
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-slate-50 min-h-0 flex flex-col">
          <div className="flex items-center justify-center flex-1 min-h-[200px]">
            <div className="text-center max-w-sm px-4">
              <div className="mx-auto mb-4 w-14 h-14 flex items-center justify-center">
                <AppBrandMark size={56} />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-gray-700 mb-2">{tt('board.emptyTitle', 'Welcome to KanDOne')}</h2>
              <p className="text-sm text-gray-500 mb-6">{tt('board.emptyDesc', 'Add your first task to get started.')}</p>
              <button
                onClick={openNewForm}
                className="bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-semibold hover:bg-emerald-800 transition-colors mb-3"
              >
                {tt('board.addFirstButton', 'Add your first task')}
              </button>
              <button
                type="button"
                onClick={() => setShowTasksWelcome(true)}
                className="text-sm text-emerald-700 hover:text-emerald-900 font-medium"
              >
                💡 {tt('board.viewTutorial', 'Quick Tour')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    if (filteredTasks.length === 0) {
      return (
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-slate-50 min-h-0 flex flex-col">
          <div className="flex items-center justify-center flex-1 min-h-[200px]">
            <div className="text-center max-w-sm px-4">
              <p className="text-sm text-gray-500 mb-3">{tt('board.noResults', 'No tasks match your filters.')}</p>
              <button type="button" onClick={clearFilters} className="min-h-[40px] px-4 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-emerald-700">
                {tt('list.clearFilters', 'Clear filters')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <KanbanBoard
        tasks={filteredTasks}
        labels={labels}
        lang={lang}
        t={t}
        tt={tt}
        onOpenTask={(id) => navigateTo('list', id)}
        onBoardDragEnd={handleBoardDragEnd}
        renderProgressBar={renderProgressBar}
        tiers={effortTiers}
        hiddenColumns={viewPrefs.hiddenColumns}
        compact={viewPrefs.compactCards}
        onToggleComplete={handleToggleComplete}
      />
    );
  };

  const renderStepRow = (step, editable, taskId, taskDueDate) => {
    const cfg = STEP_STATUS_CONFIG[step.status] || STEP_STATUS_CONFIG.todo;
    const Icon = cfg.icon;
    return (
      <div key={step.id} className={`flex items-start gap-3 p-3 rounded-xl border ${cfg.bg} border-gray-100 group`}>
        <button
          onClick={() => editable ? handleFormStepToggle(step.id) : handleStepStatusToggle(taskId, step.id)}
          className={`mt-0.5 shrink-0 ${cfg.color} hover:opacity-70 transition-opacity`}
          title={tt(`stepStatus.${step.status}`, step.status)}
        >
          <Icon size={18} />
        </button>
        <div className="flex-1 min-w-0">
          {editable ? (
            <input
              value={safeStr(step.title)}
              maxLength={MAX_TITLE_LEN}
              onChange={e => setFormData(prev => ({
                ...prev,
                steps: prev.steps.map(s => s.id === step.id ? { ...s, title: e.target.value } : s),
              }))}
              className="w-full text-sm font-medium bg-transparent border-0 outline-none text-gray-800 placeholder-gray-400"
              placeholder={tt('form.addStepPlaceholder', 'Describe the step...')}
            />
          ) : (
            <p className={`text-sm font-medium ${step.status === 'done' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
              {safeStr(step.title)}
            </p>
          )}
          {step.notes && !editable && (
            <p className="text-xs text-gray-500 mt-0.5">{safeStr(step.notes)}</p>
          )}
          {step.dueDate && !editable && (
            <div className="flex items-center gap-1 text-xs text-gray-400 mt-0.5">
              <Calendar size={10} />
              {formatDate(step.dueDate, lang)}
            </div>
          )}
          {editable && (
            <input
              value={safeStr(step.notes)}
              maxLength={MAX_STEP_NOTES_LEN}
              onChange={e => setFormData(prev => ({
                ...prev,
                steps: prev.steps.map(s => s.id === step.id ? { ...s, notes: e.target.value } : s),
              }))}
              className="w-full text-xs text-gray-500 bg-transparent border-0 outline-none mt-1 placeholder-gray-400"
              placeholder={tt('form.stepNotesPlaceholder', 'Add description...')}
            />
          )}
          {editable && (
            <div className="flex items-center gap-1 mt-1">
              <Calendar size={10} className="text-gray-400 shrink-0" />
              <input
                type="date"
                value={safeStr(step.dueDate)}
                max={taskDueDate || undefined}
                onChange={e => setFormData(prev => ({
                  ...prev,
                  steps: prev.steps.map(s => s.id === step.id ? { ...s, dueDate: e.target.value } : s),
                }))}
                className={`text-xs bg-transparent border-0 outline-none ${step.dueDate && taskDueDate && step.dueDate > taskDueDate ? 'text-red-500 font-semibold' : 'text-gray-500'}`}
              />
            </div>
          )}
          {editable && step.dueDate && taskDueDate && step.dueDate > taskDueDate && (
            <div className="flex items-center gap-1 mt-1 text-xs text-red-500">
              <AlertCircle size={11} />
              {tt('form.stepDateAfterTask', 'Date is after the task due date')}
            </div>
          )}
          {editable && (
            <details className="mt-1.5">
              <summary className="text-xs text-gray-500 cursor-pointer py-1">{tt('form.stepMore', 'Size and labels')}</summary>
            <div className="mt-1.5">
              <EffortPicker
                label={tt('form.stepEffort', 'Step size')}
                value={step.effort}
                onChange={next => setFormData(prev => ({
                  ...prev,
                  steps: prev.steps.map(s => s.id === step.id ? { ...s, effort: next } : s),
                }))}
                tiers={effortTiers}
                tt={tt}
                size="sm"
                noneLabel={tt('effort.none', 'No estimate')}
              />
            </div>
            <div className="mt-1.5">
              <LabelPicker
                labels={labels}
                selectedIds={step.labelIds || []}
                onToggle={(id) => handleStepLabelToggle(step.id, id)}
                onCreate={(text) => {
                  const id = handleCreateLabel(text);
                  if (id) handleStepLabelToggle(step.id, id);
                }}
                onColorChange={handleLabelColorChange}
                onDelete={handleDeleteLabel}
                t={tt}
                compact
              />
            </div>
            </details>
          )}
          {!editable && (
            <div className="mt-0.5">
              <EffortChip effort={step.effort?.value ? step.effort : step.duration} tt={tt} tiers={effortTiers} />
            </div>
          )}
          {!editable && (step.labelIds || []).length > 0 && (
            <div className="mt-1.5">
              <LabelChipsReadOnly labels={labels} labelIds={step.labelIds} />
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!editable && renderStepStatusBadge(step.status)}
          {editable && (
            <button
              onClick={() => handleDeleteStep(step.id)}
              className="text-gray-400 hover:text-red-500 transition-colors"
              title={tt('form.deleteStep', 'Delete step')}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderDetailPanel = () => {
    if (isEditing) {
      const steps = formData.steps || [];
      return (
        <div className="flex-1 overflow-y-auto px-3 sm:px-5 pt-3 sm:pt-5 custom-scrollbar">
          <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-4 sm:mb-5">
            <h2 className="text-base sm:text-lg font-bold text-gray-800">
              {formData.id ? tt('form.editTitle', 'Edit Task') : tt('form.addTitle', 'Add New Task')}
            </h2>
            <button
              type="button"
              onClick={leaveForm}
              className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors text-sm font-semibold"
              title={tt('form.cancel', 'Cancel')}
              aria-label={tt('form.cancel', 'Cancel')}
            >
              <X size={18} />
              {tt('form.cancel', 'Cancel')}
            </button>
          </div>
          <div className="space-y-4">
            <div>
              <label htmlFor="task-form-name" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                {tt('form.taskName', 'Task Name *')}
              </label>
              <input
                id="task-form-name"
                value={safeStr(formData.name)}
                maxLength={MAX_TITLE_LEN}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm"
                placeholder={tt('form.taskNamePlaceholder', 'What needs to be done?')}
                autoFocus
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                {tt('form.when', 'When')}
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={tt('form.when', 'When')}>
                {URGENCY_CHOICES.map(choice => {
                  const selected = formData.urgency === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setFormData(prev => {
                        // Toggling off clears only the urgency; the date the
                        // user can see stays put rather than vanishing on them.
                        if (prev.urgency === choice) return { ...prev, urgency: '' };
                        const due = urgencyToDueDate(choice);
                        return due
                          ? { ...prev, urgency: choice, dueDate: due.dueDate, dueTime: due.dueTime || prev.dueTime }
                          : { ...prev, urgency: choice };
                      })}
                      className={`text-xs px-2.5 py-1.5 rounded-full border font-medium transition-colors min-h-[34px] ${
                        selected
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-emerald-400'
                      }`}
                    >
                      {tt(`urgency.${choice}`, choice)}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {tt('form.whenHint', 'Sets the due date below. You can still edit it by hand.')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-form-due-date" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  {tt('form.dueDate', 'Due Date')}
                </label>
                <input
                  id="task-form-due-date"
                  type="date"
                  value={safeStr(formData.dueDate)}
                  onChange={e => setFormData(prev => ({ ...prev, dueDate: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm"
                />
              </div>
              <div>
                <label htmlFor="task-form-due-time" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  {tt('form.dueTime', 'Due Time')}
                </label>
                <input
                  id="task-form-due-time"
                  type="time"
                  value={formData.dueTime || ''}
                  onChange={e => setFormData(prev => ({ ...prev, dueTime: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-form-status" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  {tt('form.status', 'Status')}
                </label>
                <select
                id="task-form-status"
                  value={formData.status}
                  onChange={e => setFormData(prev => ({ ...prev, status: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm"
                >
                  {STATUSES_TASKS.map(s => (
                    <option key={s.id} value={s.id}>{tt(`status.${s.id}`, s.id)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="task-form-priority" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  {tt('form.priority', 'Priority')}
                </label>
                <select
                id="task-form-priority"
                  value={formData.priority}
                  onChange={e => setFormData(prev => ({ ...prev, priority: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm"
                >
                  {['high', 'medium', 'low'].map(p => (
                    <option key={p} value={p}>{t(`priority.${p}`, p)}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                {tt('form.labels', 'Labels')}
              </span>
              <LabelPicker
                labels={labels}
                selectedIds={formData.labelIds || []}
                onToggle={handleTaskLabelToggle}
                onCreate={(text) => {
                  const id = handleCreateLabel(text);
                  if (id) handleTaskLabelToggle(id);
                }}
                onColorChange={handleLabelColorChange}
                onDelete={handleDeleteLabel}
                t={tt}
              />
            </div>

            <div>
              <label htmlFor="task-form-description" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                {tt('form.description', 'Description')}
              </label>
              <textarea
                id="task-form-description"
                value={safeStr(formData.description)}
                maxLength={MAX_LONG_TEXT_LEN}
                onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
                rows={3}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm resize-none"
                placeholder={tt('form.descriptionPlaceholder', 'Goal, context...')}
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                {tt('form.steps', 'Steps')} ({steps.length})
              </span>
              <div className="space-y-2 mb-3">
                {steps.length === 0 && (
                  <p className="text-sm text-gray-400 italic py-2">{tt('form.noSteps', 'No steps yet.')}</p>
                )}
                {steps.map(step => renderStepRow(step, true, null, formData.dueDate))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newStepTitle}
                  maxLength={MAX_TITLE_LEN}
                  onChange={e => setNewStepTitle(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddStep(); } }}
                  placeholder={tt('form.addStepPlaceholder', 'Describe the step...')}
                  aria-label={tt('form.addStepPlaceholder', 'Describe the step...')}
                  className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
                <button
                  type="button"
                  aria-label={tt('form.addStep', 'Add step')}
                  onClick={handleAddStep}
                  className="px-3 py-2 bg-emerald-100 text-emerald-700 rounded-xl hover:bg-emerald-200 transition-colors"
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="border border-gray-200 rounded-xl">
              <button
                type="button"
                aria-expanded={showMoreOptions}
                onClick={() => setShowMoreOptions((open) => !open)}
                className="w-full min-h-[44px] px-4 flex items-center justify-between gap-2 text-sm font-semibold text-gray-700"
              >
                {tt('form.moreOptions', 'More options')}
                <span className="flex items-center gap-2 text-xs font-normal text-gray-500">
                  <span className="hidden sm:inline">{tt('form.moreOptionsHint', 'repeat, reminder, effort, type, color, notes')}</span>
                  <ChevronDown size={16} aria-hidden className={`transition-transform ${showMoreOptions ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {showMoreOptions && (
                <div className="p-4 pt-1 space-y-4">
            <RoutineReminderFields
              formData={formData}
              setFormData={setFormData}
              tt={tt}
              onReminderEnable={handleReminderEnable}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-form-impact" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  {tt('form.impact', 'Impact')}
                </label>
                <select
                id="task-form-impact"
                  value={formData.impact || 'medium'}
                  onChange={e => setFormData(prev => ({ ...prev, impact: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm"
                >
                  {IMPACT_LEVELS.map(level => (
                    <option key={level} value={level}>{tt(`impact.${level}`, level)}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <p className="text-xs text-gray-400 pb-2.5">
                  {tt('form.impactHint', 'How much does finishing this actually move things?')}
                </p>
              </div>
            </div>

            <EffortPicker
              label={tt('form.effort', 'Effort')}
              value={formData.effort}
              onChange={next => setFormData(prev => ({ ...prev, effort: next }))}
              tiers={effortTiers}
              tt={tt}
              noneLabel={tt('effort.none', 'No estimate')}
            />

            <TypePicker
              label={tt('form.type', 'Type')}
              value={formData.type}
              onChange={next => setFormData(prev => ({ ...prev, type: next }))}
              tt={tt}
            />

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                {tt('form.cardColor', 'Card Color')}
              </label>
              <CardColorPicker
                value={formData.cardColor || ''}
                onChange={(color) => setFormData(prev => ({ ...prev, cardColor: color }))}
                noneLabel={tt('form.cardColorNone', 'None')}
              />
            </div>

            <div>
              <label htmlFor="task-form-notes" className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                {tt('form.notes', 'Notes')}
              </label>
              <textarea
                id="task-form-notes"
                value={safeStr(formData.notes)}
                maxLength={MAX_LONG_TEXT_LEN}
                onChange={e => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                rows={3}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 text-sm resize-none"
                placeholder={tt('form.notesPlaceholder', 'Any additional notes...')}
              />
            </div>

                </div>
              )}
            </div>

            <div className="sticky bottom-0 -mx-3 sm:mx-0 px-3 sm:px-0 py-3 bg-slate-50 flex gap-3 z-10">
              <button
                onClick={handleSave}
                className="flex-1 bg-emerald-700 text-white py-2.5 rounded-xl font-semibold hover:bg-emerald-800 transition-colors text-sm"
              >
                {tt('form.save', 'Save Changes')}
              </button>
              <button
                onClick={leaveForm}
                className="px-4 py-2.5 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-colors text-sm"
              >
                {tt('form.cancel', 'Cancel')}
              </button>
            </div>
          </div>
          </div>
        </div>
      );
    }

    if (!selectedTask) {
      return (
        <div className="flex-1 flex items-center justify-center text-center p-6">
          <div>
            <ClipboardList className="mx-auto text-gray-300 mb-3" size={48} />
            <p className="text-gray-400">{tt('list.selectTask', 'Select a task from the list')}</p>
          </div>
        </div>
      );
    }

    const task = selectedTask;
    const steps = Array.isArray(task.steps) ? task.steps : [];
    const prog = getProgress(task);
    const statusDef = STATUSES_TASKS.find(s => s.id === task.status);
    const overdue = isTaskOverdue(task);

    return (
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 custom-scrollbar">
        <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3 mb-3 sm:mb-4">
          <div className="pt-1">
            <CompleteButton
              done={task.status === 'completed'}
              taskName={safeStr(task.name)}
              onToggle={() => handleToggleComplete(task.id)}
              tt={tt}
            />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-gray-800 leading-tight">{safeStr(task.name)}</h2>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <select
                value={task.status}
                onChange={(e) => handleStatusChange(task.id, e.target.value)}
                aria-label={tt('form.status', 'Status')}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer ${statusDef?.color ?? ''}`}
              >
                {STATUSES_TASKS.map((option) => (
                  <option key={option.id} value={option.id} className="bg-white text-gray-800">{tt(`status.${option.id}`, option.id)}</option>
                ))}
              </select>
              {task.priority && (
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${PRIORITY_COLORS[task.priority]}`}>
                  {t(`priority.${task.priority}`, task.priority)}
                </span>
              )}
              <TypeBadge type={task.type} tt={tt} />
              {(() => {
                const priority = scoreTask(task, { tiers: effortTiers });
                return (
                  <>
                    <PriorityBadge priority={priority} tt={tt} />
                    <span className="text-xs px-2 py-0.5 rounded-full border border-gray-200 text-gray-500">
                      {tt('form.impact', 'Impact')}: {tt(`impact.${priority.impact}`, priority.impact)}
                    </span>
                    <EffortChip
                      effort={task.effort?.value ? task.effort : task.duration}
                      tt={tt}
                      tiers={effortTiers}
                    />
                    {priority.urgency && (
                      <span className="text-xs px-2 py-0.5 rounded-full border border-gray-200 text-gray-500">
                        {tt(`urgency.${priority.urgency}`, priority.urgency)}
                      </span>
                    )}
                  </>
                );
              })()}
              {task.dueDate && (
                <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${overdue ? 'text-red-700 bg-red-50 font-bold' : 'text-gray-500'}`}>
                  {overdue ? <AlertCircle size={11} /> : <Calendar size={11} />}
                  {formatDueDateTime(task.dueDate, task.dueTime, lang, formatDate)}
                  {overdue && ` · ${tt('overdue', 'Overdue')}`}
                </span>
              )}
              {task.routine?.enabled && (
                <span className="flex items-center gap-1 text-xs text-violet-600">
                  <Repeat size={11} />
                  {tt('routine.badge', 'Routine')}
                </span>
              )}
              {task.reminder?.enabled && (
                <span className="flex items-center gap-1 text-xs text-amber-600">
                  <Bell size={11} />
                  {isReminderSnoozed(task.reminder)
                    ? tt('reminder.snoozedBadge', 'Snoozed')
                    : tt('reminder.badge', 'Reminder')}
                </span>
              )}
              {task.routine?.enabled && task.routine?.endDate && (
                <span className="flex items-center gap-1 text-xs text-violet-500">
                  <Repeat size={11} />
                  {tt('routine.until', 'Until')} {formatDate(task.routine.endDate, lang)}
                </span>
              )}
            </div>
            {(task.labelIds || []).length > 0 && (
              <div className="mt-2">
                <LabelChipsReadOnly labels={labels} labelIds={task.labelIds} size="sm" />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => openEditForm(task)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm font-medium"
            >
              <Edit2 size={13} />
              {tt('detail.editDetails', 'Edit')}
            </button>
            <button
              onClick={() => handleDelete(task.id)}
              aria-label={tt('detail.deleteTask', 'Delete task')}
              title={tt('detail.deleteTask', 'Delete task')}
              className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {task.description && (
          <p className="text-sm text-gray-600 mb-4 whitespace-pre-wrap">{safeStr(task.description)}</p>
        )}

        {task.reminder?.enabled && (
          <div className="mb-4 p-3 rounded-xl border border-amber-100 bg-amber-50/60">
            <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-2">
              {tt('reminder.snoozeTitle', 'Reminder')}
            </p>
            <div className="flex flex-wrap gap-2">
              {SNOOZE_MINUTES.map(minutes => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => handleSnoozeReminder(task.id, minutes)}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-white border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors"
                >
                  {tt(`reminder.snooze${minutes}`, `${minutes} min`)}
                </button>
              ))}
            </div>
          </div>
        )}

        {prog && (
          <div className="mb-4">
            {renderProgressBar(task)}
          </div>
        )}

        <div className="mb-4">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            {tt('form.steps', 'Steps')} ({steps.length})
          </h3>
          {steps.length === 0 ? (
            <div className="py-2 space-y-2">
              <p className="text-sm text-gray-500">{tt('detail.noSteps', 'No steps. Click "Edit Details" to add.')}</p>
              <button
                type="button"
                onClick={() => openChat(t('chat.prompts.breakDown', 'Break this task into steps'))}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-emerald-100 text-emerald-800 text-sm font-semibold hover:bg-emerald-200"
              >
                <Sparkles size={14} aria-hidden /> {tt('detail.breakDown', 'Break it into steps with AI')}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {steps.map(step => renderStepRow(step, false, task.id))}
            </div>
          )}
        </div>

        {task.notes && (
          <div>
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{tt('detail.notes', 'Notes')}</h3>
            <p className="text-sm text-gray-600 whitespace-pre-wrap bg-gray-50 rounded-xl p-3">{safeStr(task.notes)}</p>
          </div>
        )}
      </div>
    );
  };

  const renderList = () => {
    const visible = filteredTasks.slice(0, visibleCount);
    const remaining = filteredTasks.length - visible.length;
    const showDetailOnMobile = selectedId || isEditing;

    return (
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className={`w-full md:w-72 shrink-0 flex flex-col border-gray-200 ${isRTL ? 'border-l' : 'border-r'} bg-white ${showDetailOnMobile ? 'hidden md:flex' : 'flex'}`}>
          <div className="p-2 sm:p-3 border-b border-gray-100 grid grid-cols-2 md:grid-cols-1 gap-2 [&>:first-child]:col-span-full">
            <div className="relative">
              <Search size={14} className={`absolute ${isRTL ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 text-gray-400`} />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={tt('list.searchPlaceholder', 'Search tasks...')}
                className={`w-full border border-gray-200 rounded-lg py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 ${isRTL ? 'pr-9 pl-3' : 'pl-9 pr-3'}`}
              />
            </div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              aria-label={tt('form.status', 'Status')}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <option value="all">{tt('list.allStatuses', 'All Statuses')}</option>
              {STATUSES_TASKS.map(s => (
                <option key={s.id} value={s.id}>{tt(`status.${s.id}`, s.id)}</option>
              ))}
            </select>
            <select
              value={sortMode}
              onChange={e => setSortMode(e.target.value)}
              aria-label={tt('list.sortBy', 'Sort by')}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <option value="manual">{tt('list.sortManual', 'Sort: Manual order')}</option>
              <option value="score">{tt('list.sortScore', 'Sort: Priority score')}</option>
              <option value="due">{tt('list.sortDue', 'Sort: Due date')}</option>
              <option value="type">{tt('list.sortType', 'Sort: Type')}</option>
            </select>
            <select
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              aria-label={tt('form.type', 'Type')}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <option value="all">{tt('list.allTypes', 'All Types')}</option>
              {TASK_TYPES.map(type => (
                <option key={type} value={type}>{tt(`type.${type}`, type)}</option>
              ))}
              <option value="untyped">{tt('type.untyped', 'No type')}</option>
            </select>
            {labels.length > 0 && (
              <select
                value={labelFilter}
                onChange={e => setLabelFilter(e.target.value)}
                aria-label={tt('form.labels', 'Labels')}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <option value="all">{tt('list.allLabels', 'All Labels')}</option>
                {labels.map(l => (
                  <option key={l.id} value={l.id}>{l.text}</option>
                ))}
              </select>
            )}
            {hasFilters && (
              <button type="button" onClick={clearFilters} className="w-full min-h-[36px] text-sm font-semibold text-emerald-700 hover:bg-emerald-50 rounded-lg">
                {tt('list.clearFilters', 'Clear filters')}
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {visible.length === 0 ? (
              <div className="p-4 text-center text-gray-400 text-sm">
                {tasks.length === 0 ? tt('list.noTasks', 'No tasks yet.') : tt('list.noResults', 'No results found.')}
              </div>
            ) : (
              <>
                {visible.map(task => {
                  const prog = getProgress(task);
                  const statusDef = STATUSES_TASKS.find(s => s.id === task.status);
                  const isSelected = selectedId === task.id;
                  const overdue = isTaskOverdue(task);
                  const priority = scoreTask(task, { tiers: effortTiers });
                  return (
                    <button
                      key={task.id}
                      onClick={() => navigateTo('list', task.id)}
                      style={task.cardColor ? { backgroundColor: task.cardColor } : undefined}
                      className={`w-full text-start px-3 sm:px-4 py-3 min-h-[52px] border-b border-gray-50 transition-colors border-s-4 ${getBandStyle(priority.band).stripe} ${task.cardColor ? 'theme-light' : 'hover:bg-emerald-50 active:bg-emerald-100'} ${isSelected ? 'ring-2 ring-inset ring-emerald-500' : ''} ${isSelected && !task.cardColor ? 'bg-emerald-50' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-gray-800 text-xs sm:text-sm truncate flex-1">{safeStr(task.name)}</p>
                        <PriorityBadge priority={priority} tt={tt} />
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        {statusDef && (
                          <span className={`text-xs px-1.5 py-0.5 rounded border font-medium ${statusDef.color}`}>
                            {tt(`status.${task.status}`, task.status)}
                          </span>
                        )}
                        <TypeBadge type={task.type} tt={tt} />
                        {overdue && (
                          <span className="flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded border font-medium text-red-700 bg-red-50 border-red-200">
                            <AlertCircle size={10} />
                            {tt('overdue', 'Overdue')}
                          </span>
                        )}
                        {prog && (
                          <span className="text-xs text-gray-400">{prog.done}/{prog.total}</span>
                        )}
                      </div>
                      {(() => {
                        const taskLabelIds = [...new Set([
                          ...(task.labelIds || []),
                          ...(task.steps || []).flatMap(s => s.labelIds || []),
                        ])];
                        return taskLabelIds.length > 0 ? (
                          <div className="mt-1.5">
                            <LabelChipsReadOnly labels={labels} labelIds={taskLabelIds} />
                          </div>
                        ) : null;
                      })()}
                    </button>
                  );
                })}
                {remaining > 0 && (
                  <button
                    onClick={() => setVisibleCount(v => v + 25)}
                    className="w-full py-3 text-sm text-blue-600 hover:bg-blue-50 transition-colors font-medium"
                  >
                    {tt('list.loadMore', 'Load more')} ({remaining} {tt('list.remaining', 'remaining')})
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <div className={`flex-1 flex flex-col min-h-0 bg-slate-50 ${!showDetailOnMobile ? 'hidden md:flex' : 'flex'}`}>
          {showDetailOnMobile && (
            <div className="md:hidden sticky top-0 bg-white/90 backdrop-blur-sm p-2.5 border-b border-gray-200 z-10 shrink-0">
              <button
                type="button"
                onClick={() => { setSelectedId(null); leaveForm(); }}
                className="flex items-center gap-2 text-emerald-700 font-bold text-sm"
              >
                <BackArrow size={18} /> {tt('list.backToList', 'Back to List')}
              </button>
            </div>
          )}
          {renderDetailPanel()}
        </div>
      </div>
    );
  };

  const renderStats = () => (
    <div tabIndex={0} role="region" aria-label={viewLabels[activeTab]} className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-50 min-h-0 custom-scrollbar">
      <div className="max-w-3xl mx-auto space-y-4 sm:space-y-6">
        <h2 className="text-xl sm:text-2xl font-bold text-gray-800 flex items-center gap-2">
          <BarChart2 className="text-emerald-600" /> {tt('stats.title', 'Statistics')}
        </h2>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: tt('stats.total', 'Tasks'), value: stats.total, color: 'text-emerald-600' },
            { label: tt('stats.active', 'Active'), value: stats.active, color: 'text-blue-600' },
            { label: tt('stats.completed', 'Completed'), value: stats.completed, color: 'text-green-600' },
            { label: tt('stats.doneSteps', 'Steps Done'), value: `${stats.doneSteps}/${stats.totalSteps}`, color: 'text-purple-600' },
          ].map(card => (
            <div key={card.label} className="bg-white rounded-xl shadow-sm border border-gray-100 p-3 sm:p-5 text-center">
              <div className={`text-2xl sm:text-3xl font-black mb-1 ${card.color}`}>{card.value}</div>
              <div className="text-xs sm:text-sm text-gray-500 font-medium">{card.label}</div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
          <h3 className="font-bold text-gray-800 mb-4">{tt('stats.byStatus', 'By Status')}</h3>
          <div className="space-y-3">
            {STATUSES_TASKS.map(s => {
              const count = stats.byStatus[s.id] || 0;
              const pct = stats.total === 0 ? 0 : Math.round((count / stats.total) * 100);
              return (
                <div key={s.id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className={`px-2 py-0.5 rounded-md text-xs font-bold border ${s.color}`}>
                      {tt(`status.${s.id}`, s.id)}
                    </span>
                    <span className="text-gray-600 font-semibold">{count}</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
          <h3 className="font-bold text-gray-800 mb-4">{tt('stats.byLabel', 'By Label')}</h3>
          {labels.length === 0 ? (
            <p className="text-sm text-gray-400 italic">{tt('form.noLabels', 'No labels yet.')}</p>
          ) : (
            <div className="space-y-3">
              {labels.map(l => {
                const count = stats.byLabel[l.id] || 0;
                const pct = stats.total === 0 ? 0 : Math.round((count / stats.total) * 100);
                return (
                  <div key={l.id}>
                    <div className="flex justify-between text-sm mb-1">
                      <span
                        className="px-2 py-0.5 rounded-full text-xs font-semibold"
                        style={{ backgroundColor: l.color, color: readableTextColor(l.color) }}
                      >
                        {l.text}
                      </span>
                      <span className="text-gray-600 font-semibold">{count}</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: l.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {stats.total > 0 && stats.totalSteps > 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
            <h3 className="font-bold text-gray-800 mb-3">{tt('stats.doneSteps', 'Steps Done')}</h3>
            <div className="flex items-center gap-4">
              <div className="text-4xl font-black text-emerald-600">
                {stats.totalSteps === 0 ? 0 : Math.round((stats.doneSteps / stats.totalSteps) * 100)}%
              </div>
              <div className="flex-1">
                <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${stats.totalSteps === 0 ? 0 : Math.round((stats.doneSteps / stats.totalSteps) * 100)}%` }}
                  />
                </div>
                <p className="text-sm text-gray-500 mt-1">{stats.doneSteps} / {stats.totalSteps} {tt('form.steps', 'steps')}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderTimeline = () => (
    <div tabIndex={0} role="region" aria-label={viewLabels[activeTab]} className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-50 min-h-0 custom-scrollbar">
      <div className="max-w-3xl mx-auto">
        <h2 className="text-2xl font-bold text-gray-800 mb-8 flex items-center gap-2">
          <Activity className="text-emerald-600" /> {t('timeline.title')}
        </h2>
        {timelineEvents.length === 0 ? (
          <div className="text-center text-gray-500 mt-10">{t('timeline.empty')}</div>
        ) : (
          <div className={`relative ${timelineBorder} border-emerald-200 space-y-8`}>
            {timelineEvents.map((event, index) => (
              <div key={index} className="relative">
                <div className={`absolute ${timelineDot} top-1 w-4 h-4 rounded-full border-4 border-white shadow-sm ${event.overdue ? 'bg-red-500' : event.isStep ? 'bg-blue-400' : 'bg-emerald-500'}`} />
                <button
                  type="button"
                  onClick={() => navigateTo('list', event.parentId)}
                  className={`w-full text-start bg-white p-5 rounded-xl shadow-sm border hover:shadow-md transition-shadow ${event.overdue ? 'border-red-200' : 'border-gray-100'}`}
                >
                  <div className="flex justify-between items-start mb-2 gap-2">
                    <span className={`px-2 py-1 text-xs font-bold rounded-md ${event.isStep ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {event.isStep ? tt('timeline.step', 'Step') : tt('timeline.dueDate', 'Due date')}
                    </span>
                    <span className="text-sm text-gray-500 font-medium bg-gray-50 px-2 py-1 rounded shrink-0">
                      {formatDate(event.date, lang)}
                    </span>
                  </div>
                  <h3 className="font-bold text-lg text-gray-800 mb-0.5">{event.taskName}</h3>
                  {event.isStep ? (
                    <p className="text-sm text-gray-600">{event.stepTitle}</p>
                  ) : (
                    <p className="text-sm text-gray-500 capitalize">{tt(`status.${event.status}`, event.status)}</p>
                  )}
                  {event.overdue && (
                    <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-red-600 bg-red-50 px-2 py-1 rounded-lg">
                      <AlertCircle size={13} />
                      {tt('timeline.stepOverdue', 'Step date is after task due date!')}
                    </div>
                  )}
                  {!event.isStep && event.notes && (
                    <p className="text-gray-600 text-sm mt-2 whitespace-pre-wrap line-clamp-3">{event.notes}</p>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const VIEWS = {
    board: { icon: Layout, label: t('tabs.board', 'Board') },
    today: { icon: Sun, label: t('tabs.today', 'My Day') },
    list: { icon: List, label: t('tabs.list', 'List & Edit') },
    priority: { icon: Zap, label: t('tabs.priority', 'Priority') },
    type: { icon: Tag, label: t('tabs.type', 'By Type') },
    timeline: { icon: Activity, label: t('tabs.timeline', 'Timeline') },
    calendar: { icon: Calendar, label: t('tabs.calendar', 'Calendar') },
    stats: { icon: BarChart2, label: t('tabs.stats', 'Statistics') },
  };
  const visibleViews = getVisibleViews(viewPrefs);
  const viewLabels = Object.fromEntries(Object.entries(VIEWS).map(([id, view]) => [id, view.label]));
  const speechPrefs = {
    speakReplies: viewPrefs.speakReplies,
    onSpeakRepliesChange: (speakReplies) => updateViewPrefs({ speakReplies }),
  };
  const contextTasks = viewPrefs.assistantSeesTasks ? tasks : [selectedTask].filter(Boolean);
  const showQuickAdd = ['board', 'today'].includes(activeTab) || (activeTab === 'list' && !isEditing && !selectedId);
  const showFilterBar = activeTab === 'board' && (filtersOpen || hasFilters);

  return (
    <div className="flex flex-col h-dvh bg-white" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Header */}
      <header className={`theme-light bg-gradient-to-r ${isRTL ? 'from-emerald-700 to-green-600' : 'from-green-600 to-emerald-700'} text-white shadow-md flex-shrink-0`}>
        <div className="px-3 sm:px-6 py-2 sm:py-3 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
              <div className="bg-white/20 p-1.5 sm:p-2 rounded-lg backdrop-blur-sm shrink-0">
                <AppBrandMark size={24} className="sm:w-7 sm:h-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-xl font-bold tracking-tight leading-tight">
                  {tt('header.title', 'KanDOne')}
                </h1>
                {tasks.length > 0 && (
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full flex w-fit items-center gap-1 transition-all ${
                      localStorageError
                        ? 'bg-red-500/60 text-red-50'
                        : isSaved ? 'bg-green-500/20 text-green-100' : 'bg-yellow-500/50 text-yellow-50'
                    }`}
                    title={localStorageError
                      ? tt('header.notSavedTooltip', 'Your browser storage is full or unavailable — changes are not being saved. Export a backup now.')
                      : undefined}
                  >
                    {localStorageError
                      ? <AlertCircle size={12} />
                      : isSaved ? <CheckCircle size={12} /> : <Clock size={12} />}
                    {localStorageError
                      ? tt('header.notSaved', 'Not saved!')
                      : isSaved ? tt('header.savedInBrowser', 'Saved') : tt('header.saving', 'Saving...')}
                  </span>
                )}
                <p className="text-green-100 text-xs sm:text-sm truncate hidden lg:block">{tt('header.subtitle', 'Your tasks, your way')}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
            <button onClick={openNewForm} className="flex items-center gap-1.5 bg-white text-emerald-700 hover:bg-green-50 active:bg-green-100 px-2 sm:px-4 py-2 rounded-lg font-bold shadow-sm transition-colors text-xs sm:text-sm min-h-[44px] touch-manipulation">
              <Plus size={16} className="shrink-0" />
              <span className="shrink-0">{tt('header.addTask', 'Add Task')}</span>
            </button>

            {!authResolved ? (
              // The session hasn't been confirmed yet — a returning
              // signed-in user is briefly indistinguishable from a signed-out
              // one. Show a neutral placeholder rather than "Connect Drive",
              // which would wrongly invite them to work as if offline.
              <span
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-bold bg-white/10 border border-white/20 text-green-100/70 min-h-[44px]"
                aria-live="polite"
              >
                <Cloud size={16} className="shrink-0 animate-pulse" />
                <span className="hidden sm:inline shrink-0">{t('header.checkingSession', 'Checking…')}</span>
              </span>
            ) : syncStatus === 'offline' ? (
              // No network: say so plainly instead of "Reconnecting…" or a sync
              // error. Clickable only where a retry can help (the browser
              // thinks it is online but Google was unreachable).
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={!user || !online || syncing}
                title={t('header.offlineTooltip', 'No connection to Google Drive. Your changes are saved on this device and will sync when you are back online.')}
                aria-label={t('header.offlineTooltip', 'No connection to Google Drive. Your changes are saved on this device and will sync when you are back online.')}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-bold bg-amber-500/20 border border-amber-400/40 text-amber-100 min-h-[44px] touch-manipulation disabled:cursor-default"
              >
                <WifiOff size={16} className="shrink-0" />
                <span className="hidden sm:inline shrink-0">{t('header.offline', 'Offline')}</span>
                {pendingCount > 0 && <span className="shrink-0 rounded-full bg-white/25 px-1.5 text-xs" title={t('header.pendingChanges', 'Waiting to sync: {{count}}', { count: pendingCount })}>{pendingCount}</span>}
              </button>
            ) : user ? (
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncing}
                  title={syncError ? t('header.syncNowRetry', 'Retry sync') : `${t('header.syncNow')} · ${user.email}`}
                  aria-label={`${syncLabel} — ${syncError ? t('header.syncNowRetry', 'Retry sync') : t('header.syncNow')}`}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-bold transition-colors border min-h-[44px] touch-manipulation ${
                    syncError && !syncing
                      ? 'bg-red-800 border-red-400/60 text-white'
                      : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
                  }`}
                >
                  {syncError && !syncing
                    ? <AlertCircle size={16} />
                    : syncing ? <RefreshCw size={16} className="animate-spin" /> : <Cloud size={16} />}
                  <span className="hidden sm:inline shrink-0">{syncLabel}</span>
                  {syncError && pendingCount > 0 && <span className="shrink-0 rounded-full bg-white/25 px-1.5 text-xs" title={t('header.pendingChanges', 'Waiting to sync: {{count}}', { count: pendingCount })}>{pendingCount}</span>}
                </button>
            ) : sessionRestorable ? (
              // A persisted session exists but the SDK hasn't confirmed it yet.
              // Showing "Connect Drive" here reads as "you are offline" and is
              // what led users to keep typing believing nothing was syncing.
              // Still a button, so a permanently blocked SDK leaves a way out.
              <button
                onClick={() => signInWithGoogle()
                  .catch((e) => {
                    console.error('Google sign-in failed:', e);
                    showToast(formatSignInError(e));
                  })}
                title={t('header.reconnectingTooltip', 'Restoring your session — click to sign in again')}
                aria-live="polite"
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-bold bg-yellow-500/20 border border-yellow-400/30 text-yellow-100 min-h-[44px] touch-manipulation"
              >
                <Cloud size={16} className="shrink-0 animate-pulse" />
                <span className="hidden sm:inline shrink-0">{t('header.reconnecting', 'Reconnecting…')}</span>
                {pendingCount > 0 && <span className="shrink-0 rounded-full bg-white/25 px-1.5 text-xs" title={t('header.pendingChanges', 'Waiting to sync: {{count}}', { count: pendingCount })}>{pendingCount}</span>}
              </button>
            ) : !isCloudConfigured() ? (
              // No Google OAuth client configured — the app still works fully on
              // localStorage, so offer nothing rather than a button that
              // cannot succeed.
              null
            ) : (
              <button
                onClick={() => signInWithGoogle()
                  .then((u) => { if (!u) return; })
                  .catch((e) => {
                    console.error('Google sign-in failed:', e);
                    showToast(formatSignInError(e));
                  })}
                title={t('header.connectDriveTooltip')}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-bold bg-white/10 hover:bg-white/20 border border-white/20 text-green-100 transition-colors min-h-[44px] touch-manipulation"
              >
                <CloudOff size={16} className="shrink-0" /> <span className="hidden sm:inline shrink-0 max-w-[5rem] truncate sm:max-w-none">{t('header.connectDrive')}</span>
                {pendingCount > 0 && <span className="shrink-0 rounded-full bg-white/25 px-1.5 text-xs" title={t('header.pendingChanges', 'Waiting to sync: {{count}}', { count: pendingCount })}>{pendingCount}</span>}
              </button>
            )}

            {canInstall && (
              <button
                type="button"
                onClick={() => runInstall(t)}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold bg-white text-emerald-700 shadow-sm min-h-[40px] transition-colors hover:bg-green-50 active:bg-green-100 shrink-0"
                title={t('header.installApp')}
              >
                <Smartphone size={16} className="shrink-0" />
                <span className="shrink-0 max-w-[5rem] truncate sm:max-w-none">{t('header.installApp')}</span>
              </button>
            )}
            {canOfferApk && (
              <a
                href={ANDROID_APK_URL}
                rel="noreferrer"
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold bg-white/10 border border-white/20 text-white min-h-[40px] transition-colors hover:bg-white/20 shrink-0"
                title={t('header.androidAppTooltip')}
              >
                <Download size={16} className="shrink-0" />
                <span className="shrink-0 max-w-[6rem] truncate sm:max-w-none">{t('header.androidApp')}</span>
              </a>
            )}

            {/* Desktop controls */}
            <div className="hidden md:flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/10 border border-white/20">
              <Languages size={16} className="text-green-100 flex-shrink-0" aria-hidden="true" />
              <select
                value={i18n.language}
                onChange={e => { i18n.changeLanguage(e.target.value); localStorage.setItem('appLanguage', e.target.value); }}
                aria-label={t('header.language', 'Language')}
                className="bg-transparent text-green-100 text-sm font-bold border-none outline-none cursor-pointer"
              >
                <option value="en" className="text-gray-800">English</option>
                <option value="he" className="text-gray-800">עברית</option>
                <option value="fr" className="text-gray-800">Français</option>
              </select>
            </div>

            <div className="hidden md:flex bg-white/10 rounded-lg p-1">
              <button onClick={handleExport} title={t('header.downloadTooltip')} aria-label={t('header.downloadTooltip')} className="p-2 bg-green-500/20 hover:bg-green-500/40 rounded text-white transition-colors border border-green-400/30">
                <Download size={18} />
              </button>
              <label className="p-2 hover:bg-white/20 rounded text-white transition-colors cursor-pointer" title={t('header.uploadTooltip')} aria-label={t('header.uploadTooltip')}>
                <Upload size={18} />
                <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
              </label>
              <button
                type="button"
                data-testid="open-templates"
                aria-label={t('templates.titleTasks', 'Task Planning Prompts')}
                onClick={() => setShowTemplates(true)}
                title={t('templates.titleTasks', 'Task Planning Prompts')}
                className="p-2 hover:bg-white/20 rounded text-white transition-colors"
              >
                <BookOpen size={18} aria-hidden />
              </button>
              <button
                onClick={() => setShowGoalsFinder(true)}
                title={t('ai.goalsAndTasks', 'Goals & Tasks')}
                aria-label={t('ai.goalsAndTasks', 'Goals & Tasks')}
                className="p-2 hover:bg-white/20 rounded text-white transition-colors"
              >
                <Target size={18} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setShowDisplaySettings(true)}
                title={tt('display.title', 'Make it yours')}
                aria-label={tt('display.title', 'Make it yours')}
                className="p-2 hover:bg-white/20 rounded text-white transition-colors"
              >
                <SlidersHorizontal size={18} />
              </button>
              <button
                onClick={() => setShowAISettings(true)}
                title={t('header.aiSettings', 'AI Settings')}
                aria-label={t('header.aiSettings', 'AI Settings')}
                className="p-2 hover:bg-white/20 rounded text-white transition-colors"
              >
                <Settings size={18} />
              </button>
              <button
                type="button"
                onClick={() => setShowTasksWelcome(true)}
                title={tt('board.viewTutorial', 'Quick Tour')}
                aria-label={tt('board.viewTutorial', 'Quick Tour')}
                className="p-2 hover:bg-white/20 rounded text-white transition-colors"
              >
                <Lightbulb size={18} aria-hidden />
              </button>
            </div>

          </div>
        </div>
        </div>

      </header>

      {/* One nav: a tab strip under the header, or a bottom bar on a phone. */}
      <nav
        aria-label={tt('nav.label', 'Screens')}
        className="order-last md:order-none shrink-0 flex md:gap-1 md:px-6 bg-white border-t md:border-t-0 md:border-b border-gray-200 pb-[env(safe-area-inset-bottom)] md:pb-0 md:overflow-x-auto scrollbar-none"
      >
        {visibleViews.map((id, index) => {
          const { icon: Icon, label } = VIEWS[id];
          const current = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateTo(id)}
              aria-current={current ? 'page' : undefined}
              className={`${index >= BOTTOM_BAR_VIEWS ? 'hidden md:flex' : 'flex'} flex-1 md:flex-none min-w-0 flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 px-1 md:px-4 min-h-[54px] md:min-h-[44px] text-[11px] md:text-sm font-semibold whitespace-nowrap border-t-2 md:border-t-0 md:border-b-2 touch-manipulation transition-colors ${
                current ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <Icon size={18} aria-hidden className="shrink-0" />
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-expanded={mobileMenuOpen}
          className={`md:hidden flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[54px] text-[11px] font-semibold border-t-2 touch-manipulation ${
            visibleViews.indexOf(activeTab) >= BOTTOM_BAR_VIEWS ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-600'
          }`}
        >
          <MoreVertical size={18} aria-hidden /> {tt('nav.more', 'More')}
        </button>
      </nav>

      {showQuickAdd && (
        <div className="shrink-0 flex items-stretch bg-white border-b border-gray-200">
          <div className="flex-1 min-w-0">
            <QuickAddBar labels={labels} lang={lang} tt={tt} onAdd={handleQuickAdd} inputRef={quickAddRef} />
          </div>
          {activeTab === 'board' && (
            <button
              type="button"
              aria-pressed={showFilterBar}
              onClick={() => { if (showFilterBar) clearFilters(); setFiltersOpen(!showFilterBar); }}
              aria-label={tt('board.search', 'Search and filter')}
              title={tt('board.search', 'Search and filter')}
              className={`shrink-0 self-start w-11 h-11 my-2 me-3 sm:me-6 rounded-xl border flex items-center justify-center ${
                showFilterBar ? 'bg-emerald-100 border-emerald-200 text-emerald-800' : 'border-gray-200 text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Search size={18} aria-hidden />
            </button>
          )}
        </div>
      )}

      {showFilterBar && (
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 sm:px-6 py-2 bg-white border-b border-gray-200">
          <input
            ref={searchRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus={filtersOpen}
            aria-label={tt('list.searchPlaceholder', 'Search tasks...')}
            placeholder={tt('list.searchPlaceholder', 'Search tasks...')}
            className="flex-1 min-w-[10rem] border border-gray-200 rounded-lg px-3 py-2 text-base sm:text-sm bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          {labels.length > 0 && (
            <select
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
              aria-label={tt('form.labels', 'Labels')}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white text-gray-700"
            >
              <option value="all">{tt('list.allLabels', 'All Labels')}</option>
              {labels.map((l) => <option key={l.id} value={l.id}>{l.text}</option>)}
            </select>
          )}
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="min-h-[36px] px-3 text-sm font-semibold text-emerald-700">
              {tt('list.clearFilters', 'Clear filters')}
            </button>
          )}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'board' && renderBoard()}
        {activeTab === 'today' && (
          <TodayView
            tasks={tasks}
            labels={labels}
            tiers={effortTiers}
            lang={lang}
            t={t}
            tt={tt}
            onOpenTask={(id) => navigateTo('list', id)}
            onComplete={handleToggleComplete}
            onPostpone={handlePostpone}
            onPlanWithAI={() => openChat(t('chat.prompts.planDay', 'Plan my day'))}
          />
        )}
        {activeTab === 'list' && renderList()}
        {activeTab === 'priority' && (
          <Suspense fallback={<div className="p-8 text-center text-sm text-gray-400">…</div>}>
            <PriorityView
              tasks={tasks}
              labels={labels}
              tiers={effortTiers}
              onTiersChange={handleEffortTiersChange}
              onOpenTask={(id) => navigateTo('list', id)}
            />
          </Suspense>
        )}
        {activeTab === 'type' && (
          <Suspense fallback={<div className="p-8 text-center text-sm text-gray-400">…</div>}>
            <TypeView
              tasks={tasks}
              labels={labels}
              tiers={effortTiers}
              onOpenTask={(id) => navigateTo('list', id)}
            />
          </Suspense>
        )}
        {activeTab === 'timeline' && renderTimeline()}
        {activeTab === 'stats' && renderStats()}
        {activeTab === 'calendar' && (
          <div className="flex-1 overflow-auto calendar-page theme-light min-h-0">
            <Suspense fallback={<div className="p-8 text-center text-sm text-gray-400">…</div>}>
              <CalendarView
                events={calendarEvents}
                legendTypes={['task', 'step']}
                isRTL={isRTL}
                onEventClick={ev => { navigateTo('list', ev.parentId); }}
              />
            </Suspense>
          </div>
        )}
      </div>

      {mobileMenuOpen && (
        <>
          <div className="md:hidden fixed inset-0 z-40 bg-black/40" onClick={closeMobileMenu} />
          <div className="md:hidden fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-2xl shadow-2xl max-h-[80dvh] overflow-y-auto py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]" data-testid="mobile-menu">
            {visibleViews.slice(BOTTOM_BAR_VIEWS).map((id) => {
              const { icon: Icon, label } = VIEWS[id];
              return (
                <button key={id} type="button" onClick={() => openFromMenu(() => navigateTo(id))} className="w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 active:bg-gray-100">
                  <Icon size={16} className="text-emerald-600" aria-hidden /> {label}
                </button>
              );
            })}
            <button type="button" onClick={() => openFromMenu(() => setShowDisplaySettings(true))} className="w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 active:bg-gray-100 border-t border-gray-100">
              <SlidersHorizontal size={16} className="text-emerald-600" aria-hidden /> {tt('display.title', 'Make it yours')}
            </button>
            <div className="px-3 py-2 border-b border-gray-100">
              <div className="flex items-center gap-1.5">
                <Languages size={14} className="text-gray-400" />
                <select
                  value={i18n.language}
                  onChange={e => { i18n.changeLanguage(e.target.value); localStorage.setItem('appLanguage', e.target.value); setMobileMenuOpen(false); }}
                  aria-label={t('header.language', 'Language')}
                  className="text-gray-700 text-sm font-bold border-none outline-none cursor-pointer bg-transparent flex-1"
                >
                  <option value="en">English</option>
                  <option value="he">עברית</option>
                  <option value="fr">Français</option>
                </select>
              </div>
            </div>
            {user && (
              <button onClick={() => openFromMenu(() => handleSyncNow())} disabled={syncing} className={`w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-gray-50 active:bg-gray-100 disabled:opacity-50 ${syncError ? 'text-red-600 font-semibold' : 'text-gray-700'}`}>
                {syncError
                  ? <AlertCircle size={16} className="text-red-500" />
                  : <RefreshCw size={16} className={`text-blue-500 ${syncing ? 'animate-spin' : ''}`} />}
                {syncError ? t('header.syncNowRetry', 'Retry sync') : t('header.syncNow')}
              </button>
            )}
            <button onClick={() => openFromMenu(() => handleExport())} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 active:bg-gray-100">
              <Download size={16} className="text-green-600" /> {t('header.downloadTooltip')}
            </button>
            <label className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 active:bg-gray-100 cursor-pointer">
              <Upload size={16} className="text-blue-600" /> {t('header.uploadTooltip')}
              <input type="file" accept=".json" onChange={e => { handleImport(e); setMobileMenuOpen(false); }} className="hidden" />
            </label>
            <button type="button" data-testid="open-templates" onClick={() => openFromMenu(() => setShowTemplates(true))} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 active:bg-gray-100">
              <BookOpen size={16} className="text-gray-500" aria-hidden /> {t('templates.titleTasks', 'Task Planning Prompts')}
            </button>
            <button onClick={() => openFromMenu(() => setShowGoalsFinder(true))} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 active:bg-gray-100">
              <Target size={16} className="text-gray-500" aria-hidden /> {t('ai.goalsAndTasks', 'Goals & Tasks')}
            </button>
            <button onClick={() => openFromMenu(() => setShowAISettings(true))} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 active:bg-gray-100">
              <Settings size={16} className="text-gray-500" /> {t('header.aiSettings', 'AI Settings')}
            </button>
            <button onClick={() => openFromMenu(() => setShowTasksWelcome(true))} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 active:bg-gray-100">
              <Lightbulb size={16} className="text-gray-500" aria-hidden /> {tt('board.viewTutorial', 'Quick Tour')}
            </button>
            {canInstall && (
              <button
                type="button"
                onClick={() => openFromMenu(() => runInstall(t))}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-emerald-700 hover:bg-emerald-50 active:bg-emerald-100 border-t border-gray-100"
              >
                <Smartphone size={16} className="text-emerald-600" /> {t('header.installApp')}
              </button>
            )}
            {canOfferApk && (
              <a
                href={ANDROID_APK_URL}
                rel="noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                title={t('header.androidAppTooltip')}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-emerald-700 hover:bg-emerald-50 active:bg-emerald-100"
              >
                <Download size={16} className="text-emerald-600" /> {t('header.androidApp')}
              </a>
            )}
            <a href="/privacy.html" className="block px-4 py-3 text-xs text-gray-600 underline border-t border-gray-100">
                {t('settings.privacy', 'Privacy')}
              </a>
            </div>
        </>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] w-max bg-gray-900 text-white border border-gray-700 ps-5 pe-2.5 py-2.5 rounded-xl shadow-xl text-sm font-medium z-[70] animate-fade-in flex items-center gap-3"
        >
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={dismissToastAndUndo}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-bold text-emerald-300 transition-colors shrink-0"
            >
              {toast.undo.label}
            </button>
          )}
        </div>
      )}

      {reminderPrompt && (
        <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 w-[min(calc(100%-1.5rem),24rem)] bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-xl shadow-xl z-50">
          <p className="text-sm font-semibold mb-1">{reminderPrompt.name}</p>
          <p className="text-xs text-amber-800 mb-3">{tt('reminder.prompt', 'Snooze this reminder?')}</p>
          <div className="flex flex-wrap gap-2">
            {SNOOZE_MINUTES.map(minutes => (
              <button
                key={minutes}
                type="button"
                onClick={() => handleSnoozeReminder(reminderPrompt.taskId, minutes)}
                className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white border border-amber-300 hover:bg-amber-100"
              >
                {tt(`reminder.snooze${minutes}`, `${minutes} min`)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setReminderPrompt(null)}
              className="px-2.5 py-1 text-xs font-bold rounded-lg text-amber-700 hover:bg-amber-100"
            >
              {tt('reminder.dismiss', 'Dismiss')}
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {linkedTasks && (
          <LinkedTasksDialog
            tasks={linkedTasks}
            lang={lang}
            tt={tt}
            onAdd={handleAddLinkedTasks}
            onClose={clearLinkedTasks}
          />
        )}

        {/* A first visit through a link answers the link first. */}
        {showTasksWelcome && !linkedTasks && (
          <Onboarding
            t={t}
            i18n={i18n}
            isRTL={isRTL}
            onClose={() => setShowTasksWelcome(false)}
            openNewForm={() => { setShowTasksWelcome(false); openNewForm(); }}
            openAISettings={() => { setShowTasksWelcome(false); setShowAISettings(true); }}
          />
        )}

        {showAISettings && (
          <APIKeySettings
            t={t}
            language={lang}
            onClose={closeAISettings}
          />
        )}

        {showDisplaySettings && (
          <DisplaySettings
            prefs={viewPrefs}
            onChange={updateViewPrefs}
            viewLabels={viewLabels}
            user={user}
            onSignOut={handleSignOut}
            onDeleteSyncedData={handleDeleteSyncedData}
            onClose={closeDisplaySettings}
            t={t}
            tt={tt}
          />
        )}

        {showTemplates && (
          <TemplateLibrary
            t={t}
            onClose={closeTemplates}
            onStartSimulation={handleStartSimulation}
          />
        )}

        {chatOpen && !simulationData && (
          <ChatModal
            {...speechPrefs}
            key={`task-chat-${selectedTask?.id || 'general'}`}
            t={t}
            task={selectedTask}
            language={lang}
            contextTasks={contextTasks}
            onApplyActions={handleApplyAssistantActions}
            conversations={conversations}
            initialPrompt={chatPrompt}
            sessionKey={`task-chat-${selectedTask?.id || 'general'}`}
            onClose={closeChat}
            onOpenSettings={() => { setChatOpen(false); setShowAISettings(true); }}
            onSaveToTask={selectedTask ? handleSaveToTask : null}
          />
        )}

        {simulationData && (
          <ChatModal
            {...speechPrefs}
            key={`task-sim-${simulationData.title}`}
            t={t}
            task={selectedTask}
            language={lang}
            sessionKey={simulationData.title}
            systemPromptOverride={simulationData.systemPrompt}
            simulationTitle={simulationData.title}
            autoStart={true}
            contextTasks={contextTasks}
            onApplyActions={handleApplyAssistantActions}
            onClose={closeSimulation}
            onOpenSettings={() => setShowAISettings(true)}
            onSaveToTask={selectedTask ? handleSaveToTask : null}
          />
        )}

        {showGoalsFinder && (
          <ChatModal
            {...speechPrefs}
            key="goals-tasks-finder"
            t={t}
            language={lang}
            sessionKey="goals-tasks-finder"
            systemPromptOverride={getGoalsTasksSystemPrompt(contextTasks, lang)}
            simulationTitle={t('ai.goalsAndTasks', 'Goals & Tasks')}
            autoStart={true}
            contextTasks={contextTasks}
            onApplyActions={handleApplyAssistantActions}
            onClose={closeGoalsFinder}
            onOpenSettings={() => { setShowGoalsFinder(false); setShowAISettings(true); }}
          />
        )}
      </Suspense>

      {!chatOpen && !simulationData && !showGoalsFinder && !isEditing && (
        <button
          type="button"
          onClick={() => openChat()}
          title={t('chat.titleTasks', 'Task Coach')}
          aria-label={t('chat.titleTasks', 'Task Coach')}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 end-4 z-30 w-12 h-12 rounded-full shadow-lg flex items-center justify-center bg-gradient-to-br from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 text-white hover:scale-110 transition-all"
        >
          <Sparkles size={20} />
        </button>
      )}

      <div className="hidden md:flex items-center justify-center gap-1.5 py-1.5 border-t border-gray-100">
        <span className="text-[11px] text-gray-600">{t('settings.credit', 'Built by joka-7')}</span>
        <a href="/privacy.html" className="text-[11px] text-gray-600 underline hover:text-gray-800 px-1">
          {t('settings.privacy', 'Privacy')}
        </a>
        <a
          href="https://jk-dev-7.vercel.app"
          target="_blank"
          rel="noreferrer"
          aria-label="jk.dev portfolio"
          title="jk.dev portfolio"
          className="tap-fx text-gray-400 hover:text-gray-600"
        >
          <Globe size={14} aria-hidden />
        </a>
      </div>
    </div>
  );
}
