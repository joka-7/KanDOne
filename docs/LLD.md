# KanDOne — Low Level Design (LLD)

| Field | Value |
| --- | --- |
| Document | Low Level Design |
| Product | KanDOne — standalone Kanban task manager |
| Status | Living document |
| Parent | [HLD](./HLD.md) |
| Scope | Module, function, data-structure and flow detail |

> This LLD explains **how** each module is implemented and how control/data flow
> through them. Read the [HLD](./HLD.md) first for the big picture.

---

## 1. Source Layout

```
src/
├── main.jsx                    # React root, AppErrorBoundary, SW, i18n
├── App.jsx                     # renders TasksApp
├── TasksApp.jsx                # stateful container: tasks, views, handlers
├── driveSync.js                # KanDOne's setup of @joka-07/drive-sync
├── statuses.js                 # status defs, collection/keys, mode filtering
├── sanitize.js                 # ID gen, whitelisting, import parsing
├── storageKeys.js              # localStorage key constants + helpers
├── i18n.js                     # i18next init + syncDocumentLang/dir
├── usePwaInstall.js            # PWA install prompt hook
├── hooks/
│   ├── useModalA11y.js         # dialog role, focus trap, Escape, restore focus
│   ├── useTaskLink.js          # tasks offered by a link, on arrival and while open
│   ├── useViewPrefs.js         # this device's display preferences + theme on <html>
│   ├── useBackClose.js         # Back closes an open overlay instead of leaving the app
│   ├── useSpeechInput.js       # dictation through the browser's speech recognition
│   ├── useSpeechOutput.js      # read replies aloud with the device's voices
│   ├── useOnlineStatus.js      # the browser's online/offline flag
│   └── useStorageSync.js       # follow another tab's localStorage writes and removals
├── services/
│   ├── aiAssistant.js          # AI config state, rate limit, streaming via modeldispatcher-browser-agent
│   ├── aiConfigStore.js        # AI settings and keys, encrypted in localStorage
│   └── coachPrompts.js         # goals-finder system prompt (no provider imports)
├── components/
│   ├── AppErrorBoundary.jsx    # root crash UI: reload + export local data
│   ├── ChatModal.jsx           # AI chat/coach UI + streaming state machine
│   ├── AssistantSuggestions.jsx # proposals the user ticks and applies
│   ├── TodayView.jsx           # My Day: overdue, today, next 7 days
│   ├── QuickAddBar.jsx         # one-line task entry with rejectable chips
│   ├── CompleteButton.jsx      # the round done/reopen button
│   ├── LinkedTasksDialog.jsx   # tasks from a link, to tick and add (lazy)
│   ├── DisplaySettings.jsx     # "Make it yours": theme, screens, board, assistant, account (lazy)
│   ├── CalendarView.jsx        # month grid + day detail (lazy-loaded)
│   ├── APIKeySettings.jsx      # AI provider/key settings (lazy)
│   ├── TemplateLibrary.jsx     # coaching prompt catalog (lazy)
│   ├── Onboarding.jsx          # welcome/tour modal (lazy)
│   ├── LabelPicker.jsx         # label library & chips
│   ├── CardColorPicker.jsx     # card background tint
│   ├── RoutineReminderFields.jsx
│   └── AppBrandMark.jsx        # logo SVG
├── utils/
│   ├── androidApk.js           # latest-APK URL and the Android-browser check
│   ├── taskHelpers.js          # pure task/display helpers (tested)
│   ├── quickAdd.js             # typed line → name, date, time, priority, labels (en/he/fr)
│   ├── dayPlan.js              # which tasks belong to each My Day section
│   ├── speech.js               # speech locales, voice choice, reply → sentences to read
│   ├── taskLink.js             # `#tasks=1` link → tasks to offer, read as untrusted text
│   ├── viewPrefs.js            # display preference shape, sanitising, view order
│   ├── assistantActions.js     # AI proposal protocol: parse, validate, apply
│   ├── labelSync.js            # merge local/cloud label & task libraries
│   ├── pendingSync.js          # record ids changed locally but not yet in the cloud
│   ├── focusPull.js            # minimum gap between tab-focus pulls
│   ├── cloudPull.js            # pull the cloud into the local tasks/labels without dropping new local items
│   ├── syncStatus.js           # the header's Drive state (offline, syncing, error, ...)
│   ├── promptSafety.js         # delimUserField() prompt hardening
│   ├── recurrence.js           # routine schedule logic
│   ├── reminders.js            # notification timing
│   ├── labelColors.js
│   ├── saveFile.js
│   └── templateQuestions.js    # localized question helpers
├── data/
│   └── taskTemplates.js        # coaching prompt sets
└── locales/                    # en/he/fr JSON + templateQuestions/*.js
```

Unit tests live under `src/__tests__/` (taskHelpers, sanitize, localeParity,
labelSync, phaseB, AppErrorBoundary, storage key e2e parity, …).
---

## 2. Entry Points

### 2.1 `main.jsx`
- Creates the React root and renders `<AppErrorBoundary><App/></AppErrorBoundary>`
  inside `<StrictMode>`.
- On a render crash, `AppErrorBoundary` offers reload and an “export my data”
  button that reads `localStorage` directly (no dependency on the broken tree).
- Registers the service worker **only in production** (`import.meta.env.PROD`)
  and **not in the Android app** (`Capacitor.isNativePlatform()`), via
  `registerSW({ immediate: true })`. The APK carries its own files; a service
  worker there would serve the previous version's cache after an update.
- Imports `./i18n` for its init side effect and `./index.css`.

### 2.2 `App.jsx`
- Renders `<TasksApp/>`.
- Deliberately thin — the multi-mode selector from the parent project is gone;
  the app boots straight into tasks.

---

## 3. `TasksApp.jsx` — the container

`MODE = 'tasks'` is a module constant used for storage keys and collection names.

### 3.1 State

| State | Purpose |
| --- | --- |
| `tasks` | The task array; lazily initialised from `localStorage` via `parseTaskStoragePayload` + `filterItemsForMode`. |
| `selectedId` / `isEditing` | Which task is open and whether the form is in edit mode. |
| `formData` | Working copy for the add/edit form (`makeInitialTask()` default). |
| `activeTab` | Current view: `board \| today \| list \| calendar \| priority \| type \| timeline \| stats`; starts on `viewPrefs.startView`. |
| `searchQuery` / `statusFilter` | List filters. |
| `toast` / `isSaved` / `syncing` | Transient UI feedback; `toast` is `{ message, undo? }` for optional Undo. |
| `user` | `{ uid, email, displayName }` from `driveSync.js` (or `null`). |
| `newStepTitle` | Buffer for the "add step" input. |
| `visibleCount` | List pagination window (starts at 25). |
| `mobileMenuOpen`, `showTemplates`, `showAISettings`, `chatOpen`, `showGoalsFinder`, `simulationData`, `showTasksWelcome` | Modal/menu toggles. |

Refs: `dragTaskId` (current drag), `fileInputRef` (import), `isSavingRef`
(re-entrancy guard for save).

### 3.2 Effects

| Effect (deps) | Behaviour |
| --- | --- |
| persist (`[tasks]`) | Writes `JSON.stringify(tasks)` to the tasks key; flips `isSaved` false→true after 800ms to drive the header badge. |
| AI init (`[]`) | Reads `aiProvider/aiApiKey/aiModel/ollamaUrl` from `localStorage` and calls `initAI`. |
| auth (`[]`) | Subscribes via `onAuthChange`; on login saves profile, loads cloud tasks, merges into state, toasts. Returns unsub. |
| keyboard (`[openNewForm]`) | Global shortcuts by physical key (`event.code`), so they work on a Hebrew layout: `Q`=quick add, `N`=new task, `/`=search, `Esc`=close (ignored while typing in inputs). |
| history (`[]`) | `popstate` listener restores `activeTab`/`selectedId` for browser back/forward. |

### 3.3 Persistence & CRUD helpers

- `saveTasks(newTasks)` — replace whole list + best-effort `batchSaveItems` to cloud.
- `saveTask(task)` — insert-or-replace by `id` (prepends new tasks) + `updateItem`.
- `deleteTask(id)` — filter out by id + `deleteItem`.
- `handleSave()` — validates non-empty name (guarded by `isSavingRef`), assigns
  `id` (`formData.id || Date.now().toString()`), calls `saveTask`, closes form.
- `handleDelete(id)` — `window.confirm` then `deleteTask`, with toast **Undo**
  that restores the deleted task.

All cloud calls are wrapped in `try/catch` and swallow errors so local editing
never breaks offline.

### 3.4 Step operations

- `cycleStepStatus(current)` (from `utils/taskHelpers.js`) advances
  `todo → in_progress → done → blocked → todo`.
- `handleStepStatusToggle(taskId, stepId)` — cycles a saved task's step and best-effort cloud-updates that task.
- `handleFormStepToggle(stepId)` / `handleAddStep()` / `handleDeleteStep(stepId)` — operate on `formData.steps` during editing; step delete offers Undo.

### 3.5 Drag-and-drop (Board)

`handleDragStart(taskId)` stores the id in `dragTaskId`; `handleDragOver`
`preventDefault`s; `handleDrop(statusId)` calls `applyTaskStatusChange` (routine
tasks advance to the next due date when dropped on `completed`), best-effort
cloud-updates, clears the ref, toasts.

### 3.6 Import / export

- `handleExport()` — `{ version: 2, tasks, labels }` via `saveJsonFile`.
- `handleImport(e)` — accepts legacy task arrays **or** v2 objects with optional
  `labels` → `sanitizeTaskRecords` / `sanitizeTaskLabels` → `saveTasks` /
  `setLabels`. Empty/invalid → alert. Overwrite path snapshots prior state for Undo.

### 3.7 Derived data (memoised)

| Memo | Contents |
| --- | --- |
| `filteredTasks` | `tasks` filtered by `statusFilter`, optional `labelFilter`, and case-insensitive `searchQuery`. |
| `stats` | totals, active/completed counts, step totals, `byStatus` and `byLabel` maps. |
| `timelineEvents` | task + step events sorted by date; steps flagged `overdue` when after the task due date (`buildTimelineEvents`). |
| `calendarEvents` | built via `buildCalendarEvents` in `taskHelpers.js`. |

Board/list/detail also call `isTaskOverdue(task)` to style past-due, non-terminal tasks.

### 3.8 Rendering

`TasksApp` returns a header (brand, save badge, add, auth, install, language,
export/import, template/goals/settings/welcome buttons + mobile overflow menu),
one `<nav>` (a tab strip from `md` up, a bottom bar with four screens and More on
a phone), the quick-add bar, and the active view. Render helpers:

- `renderBoard()` — one column per non-empty status; draggable cards showing
  priority, due date/time (overdue styling), label chips, routine/reminder icons,
  card color, `renderProgressBar`, and next pending step.
- `<TodayView/>` — sections from `buildDayPlan`; complete, do today, move to tomorrow.
- `renderList()` — master/detail: searchable/filterable list (paginated with
  "Load more") + `renderDetailPanel()`. Mobile shows list *or* detail with a
  back button.
- `renderDetailPanel()` — edit form when `isEditing`, else read-only task detail
  (status/priority/due badges, description, progress, steps via `renderStepRow`,
  notes), else empty prompt.
- `renderStepRow(step, editable, taskId, taskDueDate)` — shared step renderer;
  editable variant exposes title/notes/dueDate inputs and an over-due-date
  warning when a step date exceeds the task due date.
- `renderStats()` — summary cards + per-status bars + per-label bars + overall step completion.
- `renderTimeline()` — vertical timeline (RTL-aware borders/dots) of task/step
  events; overdue steps highlighted.
- Calendar tab delegates to `<CalendarView/>` with `calendarEvents`.

Modals are `React.lazy`-loaded and mounted conditionally: `Onboarding`,
`APIKeySettings`, `TemplateLibrary`, and `ChatModal` instances (general coach,
template simulation, goals finder). A floating Sparkles button opens the general
coach. Toast is an `aria-live` region with an optional Undo control.

### 3.9 Navigation

`navigateTo(tab, taskId?)` sets tab/selection and `history.pushState`; the
`popstate` effect restores state, giving working browser back/forward.

---

## 4. Data Structures

### 4.1 Task (canonical, produced by `sanitizeTaskRecords`)
```js
{
  id: string,          // <=64 chars; generated if absent
  name: string,        // 'Unnamed' if empty
  description: string,
  status: 'active' | 'on_hold' | 'completed' | 'cancelled',   // default 'active'
  priority: 'high' | 'medium' | 'low',                        // default 'medium'
  dueDate: string,     // 'YYYY-MM-DD' or ''
  dueTime: string,     // 'HH:mm' or '' (Phase B)
  duration: { value: string, unit: 'minute'|'hour'|'day'|'month' },
  labelIds: string[],  // references tasksLabelsV1 library
  cardColor: string,   // '#RRGGBB' or ''
  routine: {
    enabled: boolean,
    frequency: 'daily' | 'weekly' | 'monthly',
    interval: number,  // 1–30
    weekdays: number[], // 0=Sun … 6=Sat (weekly only)
  },
  reminder: {
    enabled: boolean,
    minutesBefore: 0 | 15 | 30 | 60 | 120 | 1440,
  },
  lastReminderKey: string, // dedupe key for notifications
  steps: Step[],       // capped at 200
  notes: string,
}
```

### 4.1.1 Label library entry (`sanitizeTaskLabels`, key `tasksLabelsV1`)
```js
{ id: string, text: string, color: '#RRGGBB' }
```

### 4.2 Step
```js
{
  id: string,          // <=64 chars; generated if absent
  title: string,
  status: 'todo' | 'in_progress' | 'done' | 'blocked',        // default 'todo'
  notes: string,
  dueDate: string,     // 'YYYY-MM-DD' or ''
  duration: { value: string, unit: 'minute'|'hour'|'day'|'month' },
  labelIds: string[],
}
```

Caps: ≤10,000 tasks per import, ≤200 steps per task, string coercion via
`safeStr`. Unknown status/priority values fall back to defaults.

---

## 5. Domain / Utility Modules

### 5.1 `statuses.js`
- `STATUSES_TASKS` — `[active, on_hold, completed, cancelled]` with Tailwind color
  classes; `STEP_STATUSES`; `TASKS_TERMINAL_STATUSES = [completed, cancelled]`.
- `getCollectionName(mode)` — `tasks → 'tasks'` (also `candidates`/`companies`
  for legacy modes) → the collection key inside the Drive files.
- `getStorageKey(mode)` — `jobTrackerAppV2Data_${mode}` (heritage key name).
- `filterItemsForMode(items, mode)` — for `tasks`, keeps records that look like
  tasks (have a `steps` array or a task-only/blank status) and rejects records
  bearing job-tracker shapes (`interviews`, `linkedinCompany`, …). Guards against
  cross-mode data bleed in shared storage. Also contains jobseeker/recruiter
  heuristics used only by legacy data.
- Legacy exports (`STATUSES_JOBSEEKER/RECRUITER`, funnel/terminal helpers,
  `resolveInitialAppMode`) are retained for data compatibility but unused by the
  live tasks UI.

### 5.2 `sanitize.js`
- `generateId()` — 12 random bytes via `crypto.getRandomValues` → hex; falls back
  to `timestamp-random` when crypto is unavailable.
- `safeStr(val)` — null-safe string coercion (objects → JSON).
- `sanitizeTaskSteps(steps)` — whitelist step fields, validate status, cap 200.
- `sanitizeTaskLabels(rows)` / `parseTaskLabelsStoragePayload(raw)` — label library.
- `sanitizeTaskRecords(rows)` — whitelist task fields, validate status/priority/due date,
  skip rows that are not objects (one bad row must not cost the rest),
  cap 10,000; the single source of truth for a well-formed task.
- `parseTaskStoragePayload(raw)` — parse localStorage JSON → sanitized tasks (`[]`
  on any error).
- Covered by `src/__tests__/sanitize.test.js` (hostile/malformed import cases).
- (`sanitizeTrackerRecords` / `parseTrackerImportPayload` remain for legacy
  job/recruiter data.)

### 5.3 `storageKeys.js`
- `STORAGE_KEYS` — canonical keys (`appMode`, onboarding/welcome flags,
  `TASKS_LABELS_KEY` / `tasksLabelsV1`).
- `getEnabledModes()` / `APP_MODES` — legacy mode config helpers.
- `E2E_AI_STORAGE`, `E2E_MODE_INIT` — fixtures consumed by e2e/unit tests to
  seed a ready state.

### 5.4 `utils/promptSafety.js`
- `delimUserField(value, maxLen=500)` — slices, strips `\n\r\t` and `<>`, trims,
  wraps in `<<< >>>`. Wired into `ChatModal` task-coach prompts and
  `aiAssistant` goals/simulation system prompts for every user-controlled field.

### 5.5 `utils/taskHelpers.js`
Pure helpers extracted from `TasksApp` (unit-tested):
- `safeStr`, `cycleStepStatus`, `makeInitialTask`, `makeInitialDuration`
- `getProgress`, `getNextPendingStep`, `isTaskOverdue`
- `mergeTaskIntoList`, `formatDate` (calendar-date local parsing — avoids UTC
  off-by-one), `formatDuration`
- `buildCalendarEvents`, `buildTimelineEvents`

### 5.6 `utils/labelSync.js`
Merges local and cloud label and task libraries on sign-in / refocus / manual
sync so ids stay consistent across devices.

`resolveTasksOnSignIn(localTasks, cloudTasks, pending, cloudDeletedIds)` returns
`{ tasks, pushToCloud, pushIds, deleteFromCloud }`; callers write back only
`pushIds`. Cloud wins on a shared id *unless*
`pending` (from `pendingSync.js`) says the local copy is still waiting to reach
the cloud:

| Case | Winner |
| --- | --- |
| Id only in local state | Local, pushed to cloud |
| Shared id, pending local edit | Local, pushed to cloud |
| Shared id, no pending local change | Cloud |
| Id only in cloud, pending local delete | Dropped, listed in `deleteFromCloud` |

Omitting `pending` reproduces the old cloud-wins-on-every-shared-id rule, which
is the degraded behaviour when localStorage is unavailable.

### 5.6b `utils/cloudPull.js`
`pullTasks({ mode, load, getLocal, getPending, apply, save, remove })` and
`pullLabels({ load, getLocal, apply, save })` run the merge above against the
cloud. `getLocal` is called after `load()` resolves, so items added during the
read are kept and, being unknown to the cloud, uploaded. `pullTasks` uploads only
`pushIds` plus records whose board order changed, replays `deleteFromCloud`, and
returns the number of cloud items; a failed `load` rejects before anything is
applied.

### 5.6c `utils/syncStatus.js`
`deriveSyncStatus({ configured, authResolved, user, sessionRestorable, syncing,
syncError, offline })` returns `unconfigured`, `checking`, `signed-out`,
`offline`, `reconnecting`, `syncing`, `error` or `connected`. `offline` wins over every
other state once cloud sync is configured and the session check has finished.

### 5.6a `utils/pendingSync.js`
Which record ids changed locally without a confirmed cloud write, keyed per
collection in localStorage (`kandone_pending_sync_v1:{mode}`).

KanDOne's instance of the kit's `createPendingTracker`; the storage keys are
where existing users' unsynced edits are recorded.

- `fingerprintItems(items)` / `diffFingerprints(before, after)` — content diff
  between two saves, so one effect on `tasks` catches every mutation.
- `recordLocalChanges`, `clearPendingIds`, `readPending`, `countPending` — the
  set itself; `clearPendingIds` runs when `driveSync.js` reports an upload landed,
  and the header shows `countPending` on a connected device that is not syncing.
- `readDataOwner` / `writeDataOwner` — the uid the local data belongs to
  (`kandone_data_owner_v1`).
- `clearLocalSyncState(modes)` — removes owner and pending state; used by
  sign-out and by "Delete synced data".

### 5.7 `utils/templateQuestions.js`
- `getLocalizedQuestions(t, isTasks, categoryKey, fallback)` — reads a translated
  array from i18next or falls back to the raw template list.
- `getLocalizedCategoryLabel(...)` and `formatQuestionList(questions)` — build a
  numbered prompt list for coaching sessions.

### 5.8 `data/taskTemplates.js`
`TASK_TEMPLATES` — six coaching categories (planning, breakdown, execution,
review, collaboration, retrospective), each with `label`, `icon`, `color`, and a
set of reflective `questions` used to seed a guided AI session.

### 5.9 `utils/recurrence.js`
- `sanitizeRoutine(routine)` — defaults and caps for routine config.
- `computeNextDueDate(routine, currentDueDate)` — next `YYYY-MM-DD`.
- `advanceRoutineTask(task, now)` — reset steps, clear `lastReminderKey`, set the next due
  date that is not already past. Monthly routines clamp to the last day of short months;
  weekly ones honour `interval`.
- `applyTaskStatusChange(task, newStatus, now)` — applies routine advance when completing.

### 5.9a `utils/quickAdd.js`
- `parseQuickAdd(text, { now, labels, ignore })` — words for days, weekdays, dates, times
  and high priority in all three languages at once, plus the user's own label names. What
  is recognised leaves the name; a field in `ignore` stays as text.

### 5.9b `utils/viewPrefs.js` and theming
- Preferences: `theme`, `viewOrder`, `hiddenViews`, `startView`, `hiddenColumns`,
  `compactCards`, `assistantSeesTasks`, `speakReplies`, stored under `kandoneViewPrefsV1`, never synced.
  `sanitizeViewPrefs` fills gaps, so a stored value from an older version still loads;
  the list screen cannot be hidden because the task form lives there.
- The dark theme swaps colour values, not classes: `tailwind.config.js` resolves neutrals
  and pale tints to CSS variables that `.dark` redefines. `.theme-light` restores the light
  values inside surfaces that keep their own colour (header, coloured cards, calendar).

### 5.9c `utils/taskLink.js`
- `parseTaskLink(hash)` — reads `#tasks=1&items=[{"name","due"?,"time"?,"notes"?}]`, the link
  other apps open KanDOne with. It is untrusted text: length and count are capped, only the
  four fields survive, and anything but a valid version-1 link is null.
- `useTaskLink` clears the fragment once read; `LinkedTasksDialog` adds only what the user
  leaves ticked, with Undo.

### 5.9c `utils/assistantActions.js`
- `ASSISTANT_ACTION_PROTOCOL` — the instruction added to the coach's system prompt.
- `parseAssistantReply(reply, tasks)` — splits a reply into text and valid proposals.
- `applyAssistantActions(tasks, actions)` — pure; returns the next task list.

### 5.10 `utils/reminders.js`
- `sanitizeDueTime` / `sanitizeReminder` — validate time and reminder offsets.
- `getTaskDueDateTime(task)` — combine `dueDate` + `dueTime` (default 09:00).
- `getTaskDeadline(task)` — due time, or the end of the due day when there is none; what
  `isTaskOverdue` and the priority score compare against.
- `shouldNotifyTask(task, now)` — window check + dedupe via `lastReminderKey`.
- `requestReminderPermission()` — wraps `Notification.requestPermission()`.

### 5.11 UI components (Phase A/B + shared)
- `LabelPicker.jsx` — create/toggle/delete labels; `LabelChipsReadOnly` for cards.
- `CardColorPicker.jsx` — 18 swatch card background picker.
- `RoutineReminderFields.jsx` — due time, routine schedule, reminder form block.
- `AppErrorBoundary.jsx` — root error UI (see §2.1).
- `hooks/useModalA11y.js` — `role="dialog"`, `aria-modal`, focus trap, Escape,
  restore focus on close (used by settings/templates/onboarding).
- `hooks/useBackClose.js` — `useBackClose(isOpen, close, id)`: opening pushes a history entry, Back
  pops it and calls `close`, closing by other means removes the entry. `TasksApp` uses it for the
  task form, templates, AI settings, chat, goals finder, display settings and mobile menu; tab and task selection
  use `navigateTo`, and the first history entry is given a state so Back reaches it.
- `hooks/useOnlineStatus.js` — `useOnlineStatus()`: `navigator.onLine`, following the
  `online` / `offline` window events.
- `hooks/useStorageSync.js` — `useStorageSync(key, parse, onChange, onRemoved)`:
  listens for the `storage` event on `key` (other tabs only), hands the parsed
  value to `onChange`, or calls `onRemoved` when the key was deleted. Callbacks
  live in a ref, so a new callback never re-subscribes. `TasksApp` uses it for
  the task list and the label library.
---

## 6. Services

### 6.1 `driveSync.js`

Optional sync to the signed-in user's own Google Drive `appDataFolder`. The
browser calls Google directly; no KanDOne server sits in the path. The engine is
[`@joka-07/drive-sync`](https://github.com/joka-7/local-first-kit); this file
gives it KanDOne's names and maps its generic collections to tasks and labels.

| Setting | Value |
| --- | --- |
| Device files | `kandone-<deviceId>.json`, one per device; reads merge every `kandone-*.json` |
| Web Locks name | `kandone-drive-write` (tabs of one browser share a file) |
| `localStorage` keys | `kandone_drive_session_v1`, `kandone_drive_device_v1` |

These are where existing users' data and sessions already live, so they must not
be renamed. `createDriveSync(deps)` adds them to the kit's client; the module
exports one instance built from `VITE_GOOGLE_CLIENT_ID` and the global `fetch`.
The `uid` argument is accepted and ignored (the token already identifies the Drive).

| Function | Responsibility |
| --- | --- |
| `isCloudConfigured`, `hasRestorableSession`, `onAuthChange`, `signInWithGoogle`, `signOut`, `deleteAllSyncedData`, `formatSignInError` | The kit's, unchanged. |
| `saveUserProfile(uid, data)` | Queue profile fields. |
| `loadTaskLabels()` / `saveTaskLabels(uid, labels)` | `profile.tasksLabels`, or `null` before any were saved. |
| `loadAllItems(uid, mode)` | `{ items, deletedIds }` for `getCollectionName(mode)`, or `null` when Drive has never held one. |
| `updateItem` / `deleteItem` / `batchSaveItems` | Queue writes; resolve once they land in Drive. The kit then calls `clearPendingIds` for ids with no newer write still queued. |

What the kit guarantees and KanDOne relies on: newest entry per record wins and
deletes are kept as tombstones; bursts of edits are one upload; 429 and 5xx are
retried; an unreadable file is skipped, any other read failure rejects the whole
load; and a file idle for 90 days that holds no record's newest copy is deleted,
at most ten per hourly pass. Errors are `DriveSyncError { status, code }`
(`signed-out`, `offline`, `not-configured`, `gis-load-failed`, `corrupt-file`,
`unsupported-version`, or a Google code).

**Device file** `appDataFolder/kandone-<deviceId>.json`:

```json
{ "version": 1, "device": "<deviceId>",
  "profile": { "tasksLabels": { "value": [ { "id": "…", "text": "…", "color": "#…" } ], "at": 1700000000000 } },
  "collections": { "tasks": {
    "<taskId>": { "item": { "id": "<taskId>", "name": "…", "steps": [] }, "at": 1700000000000 },
    "<deletedId>": { "item": null, "at": 1700000000000 } } } }
```

### 6.1a Android app

When `Capacitor.isNativePlatform()`, the composition root passes
`nativeAuth = createNativeGoogleAuth(...)` from `@joka-07/capacitor-auth`, which
gets the Drive token from Android through `@capgo/capacitor-social-login`
(loaded on demand). A lapsed token is then renewed without UI, so the user stays
connected; in a browser it reports signed out and one click reconnects. Known
limit: if Google needs fresh consent (e.g. the user revoked access), a silent
renewal can show Google's consent screen.

**Android project** (`android/`, generated by `npx cap add android`; the copied
web build under `app/src/main/assets/public` is git-ignored):

- `MainActivity.java` implements the plugin's marker interface and forwards
  Google's authorization result (`REQUEST_AUTHORIZE_GOOGLE_MIN…MAX`) to
  `SocialLoginPlugin.handleGoogleLoginIntent`; without it the plugin refuses
  any scope beyond sign-in.
- `app/build.gradle` reads `-PversionCode` / `-PversionName` (CI passes the run
  number) so each APK installs over the previous one.
- Launcher icons and splash images are drawn from `public/pwa-512x512.png`.

**Signing & Google setup.** Google only issues tokens to an APK signed with the
key whose SHA-1 is registered on an **Android** OAuth client (package
`io.github.joka7.kandone`) in the same Cloud project as the Web client. The key
(alias `kandone`) lives outside the repo; CI reads it from the
`ANDROID_KEYSTORE_B64` + `ANDROID_KEYSTORE_B64_2` (base64, split for clipboards
that cut at 2000 characters) and `ANDROID_KEY_PASSWORD` secrets, and fails
rather than sign with any other key.

### 6.2 `services/aiAssistant.js`

Provider-agnostic AI client. Request translation, SSE parsing and Ollama URL
validation live in `modeldispatcher-browser-agent`; this file keeps app state.

- `PROVIDERS` — metadata for `gemini`, `groq`, `ollama`, `anthropic`, `openai`
  (default model, placeholder, info URL, `free`/`noKey` flags).
- **Config** — module-level `config`; `initAI(provider, key, model, ollamaUrl)`
  and `loadAIConfigFromStorage()` (also dispatches the `ai-config-updated`
  window event and returns readiness). `isAIReady()` — true for Ollama or when a
  key is present. `getCurrentProvider()`.
- **Saved settings** — `unlockAIConfig()` decrypts them once and moves the older separate
  fields (`aiApiKey`, `aiModel`, …) into them; `TasksApp`'s `lazyWithAIConfig` waits for it
  before showing the chat or the settings screen. `loadSavedAIConfig()` / `saveAIConfig(next)`
  read and write them.
- **Retired models** — `streamChat` passes `onModelReplaced` to the agent. When the agent
  reports that another model answered, `adoptModel` saves it over the retired one and the
  chat shows a one-line notice.
- **Rate limiting** — `checkRateLimit(key)` enforces a 3s throttle per action.
  On by default for real users; `shouldRateLimitByDefault` turns it off under
  unit tests and automated browsers (`navigator.webdriver`).
  `_setRateLimitingEnabled` / `_resetRateLimitForTests` exist for tests.
- **Message normalisation** — `buildApiMessages(uiMessages, {appendSimBegin})`
  delegates to the agent's `buildMessages` (role validation, user-first
  ordering, `__sim_start__` dropped).
- **Streaming** — `streamChat(messages, systemPrompt, onChunk, { signal })` rate-limits, then
  calls the agent's `streamComplete` with the configured provider list.
- **System prompt** — `getGoalsTasksSystemPrompt(tasks, lang)` is in
  `services/coachPrompts.js`; every user-controlled field goes through
  `delimUserField`.

### 6.2a `services/aiConfigStore.js`

`createAIConfigStore({ getStorage, loadKey })` gives the agent package a synchronous
`storage` over an in-memory copy, and keeps the stored copy encrypted.

| Where | What |
| --- | --- |
| `localStorage` `kandone_ai_config_sealed_v1` | `{ iv, data }`, base64, AES-GCM |
| IndexedDB `kandone-keys` / `keys` / `ai-config` | the non-extractable `CryptoKey` |
| `localStorage` `aiConfig` | readable settings: only from before encryption, or where the browser has no IndexedDB / Web Crypto |

`unlock()` fills the memory copy and encrypts a readable one it finds, removing it only after
the encrypted copy is stored. Writes run one at a time; `settled()` says whether the last one
was stored. If the browser lost the key, the user is asked for the API key again. A change in
another tab arrives through the `storage` event.

### 6.2b Voice in the chat

- **Dictation** — `hooks/useSpeechInput.js` wraps `SpeechRecognition` (or the `webkit`
  name). The words land in the message box after whatever was typed; the user reads them
  and sends. `stop` keeps the last words, `cancel` (on send, chat change, close) drops
  them. The button is hidden where the browser has no recognition and in the Android app,
  whose WebView exposes the class but never answers.
- **Reading aloud** — `hooks/useSpeechOutput.js` uses `speechSynthesis`. Off by default,
  kept as `speakReplies` in the display preferences. `utils/speech.js` drops the suggestion
  block and Markdown signs and splits the reply into short pieces, because Chrome cuts long
  ones. Sending a message primes speech, since iOS allows it only after a press.
- `vercel.json` allows the microphone for this site only (`microphone=(self)`).

### 6.3 `usePwaInstall.js`
Captures `beforeinstallprompt`, detects iOS/standalone, exposes
`{ canInstall, canOfferApk, runInstall, isIOS, isStandalone, installPrompt }`.
`canInstall` is false inside the Android app, which is already installed.
`canOfferApk` is `canInstall` on an Android browser (`isAndroidBrowser` in
`utils/androidApk.js`): `TasksApp` then shows a link to `ANDROID_APK_URL`, the
latest release's `KanDOne.apk`, beside Install App in the header and the menu.
`runInstall(t)` triggers the native prompt or shows an OS-specific hint.

---

## 7. Components

### 7.1 `ChatModal.jsx`
The AI chat surface and its streaming state machine.

- Wrapped by `ChatErrorBoundary` (class component) which shows a fallback on
  render errors and resets when `resetKey`/`sessionKey` changes.
- `ChatModalInner` state: `messages`, `input`, `loading`, `error`, plus refs
  `sendingRef` (re-entrancy), `mountedRef` (avoid setState after unmount),
  `autoStartGen` (guards duplicate auto-starts).
- **System prompt** — `systemPromptOverride` (simulation/goals) or
  `buildTaskCoachPrompt(task)` for tasks. User-controlled fields pass through
  `delimUserField` before interpolation.
- **`send(textOverride)`** — the core flow: guard empty/duplicate, ensure AI
  ready (else open settings), append user + placeholder assistant message, call
  `streamChat` with a `patchStreamingAssistant` chunk handler, finalise streaming
  flag, and on error drop the streaming message and surface a provider-aware
  message. `SIM_TRIGGER` (`__sim_start__`) drives auto-start without a visible
  user bubble.
- **Auto-start** — when `autoStart` and AI is ready, fires `SIM_TRIGGER` once
  (150ms debounce, generation-guarded) so template/goals sessions open talking.
- Replies are shown through `parseAssistantReply`; proposals render as
  `AssistantSuggestions`, and Apply calls `onApplyActions`. With task
  access off, `contextTasks` holds only the task that is open, if any.
- `conversations` (a `Map` held by `TasksApp`) keeps each chat until the page reloads, so
  closing the window does not lose it; New chat clears it and Stop aborts the stream.
- **`sessionKey` effect** resets all chat state so reused modal instances start
  clean per task/session.
- Presentational `Message` renders `**bold**` via `MarkdownText`, a streaming
  caret, and an optional "Save to notes" action (`onSaveToTask` → appends to task
  notes in `TasksApp`).

### 7.2 `CalendarView.jsx`
Self-contained month calendar. Buckets `events` by `date.slice(0,10)`
(`eventsByDay`), builds leading blanks + day cells, renders up to 3 chips per day
with "+N more", a day-detail side panel, and a legend filtered by `legendTypes`
(tasks pass `['task','step']`). RTL-aware navigation; forces light colors to
survive OS dark mode. `onEventClick(ev)` bubbles up to `navigateTo('list', parentId)`.

### 7.3 `APIKeySettings.jsx`
Provider/key settings modal (`useModalA11y`). Local state seeded from
`localStorage`; provider grid (`PROVIDER_ORDER`), key or Ollama-URL input (with
show/hide), optional model override, and a "get key" link. `handleSave` writes
`aiProvider/aiApiKey/aiModel/ollamaUrl` and calls `loadAIConfigFromStorage()`.
`handleClear` removes keys and reloads. Shows a persistent security notice that
keys are encrypted at rest (6.2a).

### 7.4 Other components
- `TemplateLibrary.jsx` / `Onboarding.jsx` — lazy modals with `useModalA11y`.
- `AppBrandMark.jsx` — inline SVG logo used in header/empty states.
- `AppErrorBoundary.jsx` — see §2.1.

---

## 8. Internationalization (`i18n.js`)
Initialises i18next with `initReactI18next`; merges base locale JSON (en/he/fr)
with per-language `templateQuestions`. Initial language from
`localStorage.appLanguage` (fallback `en`); `escapeValue:false` because React
escapes. On init and language change, syncs `document.documentElement.lang` and
`dir`. Components call `useTranslation()`; `TasksApp` derives `isRTL` and also
re-syncs `html` attributes. Locale key-set parity across en/he/fr is asserted by
`localeParity.test.js`.

---

## 9. Detailed Flow: add a step then complete it

```mermaid
sequenceDiagram
    participant U as User
    participant F as Edit Form (formData)
    participant T as TasksApp state (tasks)
    participant LS as localStorage
    participant FS as Google Drive (if signed in)

    U->>F: type step title, press Enter / +
    F->>F: handleAddStep() → append {id,title,status:'todo'}
    U->>F: Save Changes
    F->>T: handleSave() → saveTask(task) (insert/replace by id)
    T->>LS: [tasks] effect persists JSON
    T-->>FS: updateItem(uid,'tasks',task) (best-effort)
    U->>T: (read view) click step icon
    T->>T: handleStepStatusToggle → cycleStepStatus
    T->>LS: persist
    T-->>FS: updateItem (best-effort)
    T-->>U: progress bar + badge update
```

---

## 10. Cloud Storage & Security

Cloud data is the per-device Drive files described in §6.1, in each user's own
`appDataFolder`. Only this OAuth client, holding that user's token, can read it;
the app's operator has no store to read. `firestore.rules` denies every read and
write — Firestore is no longer used.

---

## 11. Build & PWA Config (`vite.config.js`)
- React plugin + `VitePWA({ registerType:'autoUpdate' })`.
- Manifest: name/short_name `KanDOne`, theme `#059669`, standalone display, icon
  set; precache globs cover `js,css,html,ico,png,svg`.
- The Android sign-in plugin (`@capgo/capacitor-social-login`) is reached only
  from `@joka-07/capacitor-auth`, which runs inside the Capacitor shell. Its chunks
  stay in `dist/` for the APK but are named `social-login-<hash>.js`
  (`chunkFileName` in `scripts/pwa-chunks.js`, set as `output.chunkFileNames`)
  and listed in Workbox `globIgnores` (`NATIVE_ONLY_PRECACHE_IGNORES`), so web
  visitors do not download them (about 56 KiB). A chunk gets the name only if
  every module in it is the plugin or `tslib`; one that also holds anything else
  keeps its normal name and stays precached, which is the safe side. `npm run check:precache`
  (`scripts/check-precache.js`, run by CI after the build) fails if the service
  worker precaches one, if no such chunk exists any more, or if a web chunk
  imports one statically — which would load it without it being precached.
- Vitest block: `jsdom` env, globals on, excludes `node_modules` and `e2e`.
- Optional: `npm run build:analyze` enables `rollup-plugin-visualizer`.

---

## 12. Test Strategy

Unit tests under `src/__tests__/` import real modules (not re-implemented copies):

| Suite | Covers |
| --- | --- |
| `taskHelpers.test.js` / `TasksApp.logic.test.js` | `cycleStepStatus`, progress, merge/save, calendar/timeline builders, `isTaskOverdue`, date formatting |
| `sanitize.test.js` | Hostile/malformed import & label payloads |
| `phaseB.test.js` | Routines + reminder timing |
| `quickAdd.test.js`, `dayPlan.test.js`, `viewPrefs.test.js`, `assistantActions.test.js`, `labelColors.test.js`, `taskLink.test.js` | One file per module of the same name |
| `labelSync.test.js` | Local/cloud label & task merge, including offline edits and deletes, and dropping local copies of records deleted on another device |
| `cloudPull.test.js` | Pulling the cloud keeps items added during the read and offline, uploads only what the cloud lacks, replays deletes, and leaves state untouched when the read fails |
| `syncStatus.test.js` / `useOnlineStatus.test.jsx` | The header state table; the online flag following the browser events |
| `pendingSync.test.js` | The localStorage format existing users' unsynced edits are in |
| `driveSync.test.js` | KanDOne's file names, tasks and labels on the kit's engine, releasing pending ids, deleting all synced data |
| `aiConfigStore.test.js` | Encrypting, reloading, upgrading readable settings, quick successive changes, browsers without a key |
| `speech.test.js` | Locales, voice choice, turning a reply into sentences to read |
| `useSpeechInput.test.jsx` / `useSpeechOutput.test.jsx` | Dictated text, stop and cancel, error kinds; reading, missing voices, stopping (fake browser speech) |
| `QuickAddBar` / `TodayView` / `CalendarView` / `DisplaySettings` / `AssistantSuggestions` / `LinkedTasksDialog` `.test.jsx`, `useViewPrefs.test.jsx` | What each screen shows and reports for each control; preferences kept between visits |
| `localeParity.test.js` | en/he/fr key-set parity |
| `AppErrorBoundary.test.jsx` | Crash UI / export path |
| `storageKeys.e2eParity.test.js` | E2E seed fixtures match production keys |

Run with `npm test` (Vitest). E2E under `e2e/` includes flows, dark-mode calendar
legibility, and `@axe-core/playwright` accessibility checks. CI (`.github/workflows/ci.yml`):
**lint → unit tests → build**, plus a separate Chromium Playwright job. Hardcoded
Playwright browser revision paths were removed so CI `npx playwright install` stays
stable across bumps.

Practical guidance: keep canonical logic (`sanitizeTaskRecords`, `taskHelpers`,
event builders) pure and tested; when changing the task/step schema, update
`sanitize.js`, this LLD’s data-structure section, and the tests together.

---

## 13. Cross-References
- Architecture, flows, requirements → [HLD](./HLD.md)
- Status/collection/key rules → `src/statuses.js`
- Data whitelisting → `src/sanitize.js`
- Pure task helpers → `src/utils/taskHelpers.js`
- AI providers & streaming → `src/services/aiAssistant.js`
- Cloud sync → `src/driveSync.js`
- Security headers / CSP → `vercel.json`, `index.html`