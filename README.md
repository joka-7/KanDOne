# KanDOne

A standalone Kanban task-management app — ported from the **Tasks mode** of JobFlowTracker into its own repo.

Plan work as tasks with sub-steps, and see the same data eight ways: a Kanban
board, a My Day list, a filterable list/edit view, a priority ranking, a by-type breakdown, a
timeline, a calendar, and stats — with optional AI coaching and sync to
your own Google Drive. Offline-first (localStorage), installable as a PWA, and localized in
English, Hebrew (RTL) and French.

## Screenshots

### Kanban board with labels, routines & reminders

![Kanban board showing a routine task with label, due time, and reminder badges](docs/images/board-with-routine-task.png)

### My Day — what is late, what is due today, what comes next

![My Day view with overdue, today and next 7 days sections](docs/images/my-day.png)

### Dark theme

![Kanban board in the dark theme](docs/images/board-dark.png)

### Task form — routines, due time & reminders (Phase B)

![Task edit form with routine schedule, weekday picker, and reminder settings](docs/images/phase-b-task-form.png)

### Task detail — metadata at a glance

![Task detail view showing due datetime, Routine and Reminder badges, and Work label](docs/images/task-detail-routine-reminder.png)

### List & Edit — search, filter, and sort every task

![List & Edit view with a filterable, sortable task list](docs/images/list-view.png)

### Priority — ranked by urgency, impact and effort

Buckets tasks into **Do Now**, **Quick Wins** (high impact, low effort — the
BISE badge), and **Later**, so the next thing to do is always at the top:

![Priority view grouping tasks into Do Now, Quick Wins, and Later](docs/images/priority-view.png)

### By Type — every task grouped by what kind of action it is

![By Type view grouping tasks by fix/buy/order/call/etc.](docs/images/type-view.png)

### Timeline — activity history in order

![Timeline view listing due-date events in chronological order](docs/images/timeline-view.png)

### Calendar — due dates and steps by day

![Calendar view with tasks placed on their due dates](docs/images/calendar-view.png)

### Statistics — breakdown by label

![Statistics view with By Status and By Label charts](docs/images/stats-by-label.png)

### AI Coaching — bring-your-own-key task planning help

The coach reads the task you're planning and helps break it down — here,
inside the Kanban board:

![AI Coaching chat modal open over the Kanban board](docs/images/ai-coach.png)

To regenerate these images locally:

```bash
npm run dev -- --host 127.0.0.1 --port 5199 --strictPort   # in another terminal
npx playwright test e2e/screenshots.spec.js
```

## Features

| Area | Capabilities |
| --- | --- |
| **Core** | Kanban board, My Day (overdue, today, next 7 days), list/edit, priority ranking, by-type grouping, timeline, calendar, statistics |
| **Steps** | Sub-tasks with status cycling (`todo → in_progress → done → blocked`) |
| **Phase A** | Custom labels & colors, per-task card color, estimated duration, label filter & stats |
| **Phase B** | Optional due time, recurring routine tasks (daily/weekly/monthly), browser reminders |
| **Quick add** | Type "Pay rent tomorrow 17:00" in English, Hebrew or French; date, time, priority and known labels are picked out as chips you can reject |
| **From another app** | A link like `#tasks=1&items=[{"name":"Pay rent","due":"2027-01-01"}]` offers its tasks; you tick what to add |
| **Make it yours** | Light, dark or automatic theme; choose, hide and order screens; start screen; hidden board columns; small cards. Saved per device |
| **UX** | One-tap complete and postpone; overdue highlighting; Undo toast for completing, postponing, deleting and import overwrite; bottom navigation on phones; shortcuts `Q` (quick add), `N` (new task), `/` (search) on any keyboard layout |
| **Data** | Auto-save to `localStorage`, JSON backup (tasks + labels), optional sync to your own Google Drive |
| **AI** | Task coach that knows your open tasks (can be turned off) and proposes changes you tick and apply; dictation and replies read aloud; template sessions; goals finder (bring-your-own API key) |
| **PWA** | Installable, works offline once loaded |
| **Android** | Native app (Capacitor) with Android's own Google sign-in — [download the latest APK](https://github.com/joka-7/KanDOne/releases/latest/download/KanDOne.apk) |
| **A11y / i18n** | `html` lang/dir sync, en/he/fr with locale parity tests, dialog focus trapping |

### Routine tasks

Mark a task as a **routine** and choose daily, weekly (with weekday picker), or monthly
recurrence. When the task is moved to **Completed** (board drag or save), KanDOne resets
its steps, keeps it **Active**, and advances the due date to the next occurrence that is
still ahead. A routine on the 31st lands on the last day of shorter months.

### Reminders

Enable a **reminder** with an offset (at due time, 15 min … 1 day before). KanDOne
requests browser notification permission and fires reminders while the app is open or
installed as a PWA.

## Stack

React 19 · Vite · Tailwind CSS · i18next · Google Drive API (appDataFolder) · Capacitor (Android) · Vitest · Playwright

## Getting started

```bash
npm install
npm run dev           # start dev server (http://localhost:5173)
npm run build         # production build
npm run build:analyze # production build + rollup visualizer report
npm test              # run unit tests
npm run test:e2e      # Playwright browser tests (port 5199)
npm run test:all      # unit + e2e
npm run lint          # eslint (also runs in CI)
```

### Android app

The same web build runs inside a Capacitor shell (`android/`). CI
(`.github/workflows/android.yml`) builds and signs the APK on every pull request
and publishes it as a release on every push to `main`. The website links to the
latest APK beside Install App, on Android browsers only. To build locally you need
JDK 21 and the Android SDK:

```bash
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug   # debug build; Google sign-in needs the release key (see LLD)
```

## Documentation

- [High Level Design (HLD)](docs/HLD.md) — architecture, flows, integrations
- [Low Level Design (LLD)](docs/LLD.md) — modules, data shapes, function map

## Project layout

<!-- BEGIN GENERATED TREE (depth=1 entries=all) -->
```text
KanDOne/
├── .github/
├── android/               # Capacitor Android project wrapping the web build (see LLD 6.1a)
├── docs/
├── e2e/                   # Playwright end-to-end tests
├── public/
├── scripts/
├── src/                   # App source — single entry point (TasksApp.jsx), no mode gate (unlike…
├── .ai                    # Ogen-ai submodule — the shared source of rules, skills and the ai-sync…
├── .ai-sync-state.json    # Which generated files ai-sync owns, so a re-run never overwrites a…
├── .env.example
├── .gitignore
├── .gitleaks.toml
├── .gitleaksignore
├── .gitmodules
├── .trivyignore
├── AGENTS.md              # The compiled coding rules every AI assistant reads — generated, do not…
├── CLAUDE.md              # Claude Code's copy of AGENTS.md (generated)
├── GEMINI.md              # Gemini CLI's copy of AGENTS.md (generated)
├── LICENSE
├── README.md              # KanDOne
├── SECURITY.md            # Security Policy
├── ai-config.toml         # Which rule fragments and target tools ai-sync compiles for this repo
├── capacitor.config.json  # Capacitor app id, name and web build directory
├── eslint.config.js
├── firestore.rules
├── index.html
├── package-lock.json
├── package.json
├── playwright.config.js
├── postcss.config.js
├── tailwind.config.js
├── vercel.json
└── vite.config.js
```
<!-- END GENERATED TREE -->

Full annotated tree, every file: [`docs/STRUCTURE.md`](docs/STRUCTURE.md). Generated —
regenerate after adding/renaming a file with:
```bash
python .ai/skills/repo-tree/gen_tree.py --project . --output docs/STRUCTURE.md
python .ai/skills/repo-tree/gen_tree.py --project . --output README.md --max-depth 1
```

## What was carried over

Everything the Tasks feature needs, standalone:

- `TasksApp.jsx` — the full tasks UI (board / list / timeline / calendar / stats)
- Task data model + persistence: `sanitize.js`, `storageKeys.js`, `statuses.js`, `driveSync.js`
- AI coaching: `services/aiAssistant.js`, `components/ChatModal.jsx`, template prompts
- Supporting UI: `CalendarView`, `TemplateLibrary`, `APIKeySettings`, `Onboarding`, `AppBrandMark`
- i18n: `en` / `he` / `fr` locales

The multi-mode architecture (jobseeker / recruiter modes, mode selection screen, mode
switcher/dropdown) was removed — `App.jsx` boots straight into the tasks view. Dead
interview-template assets were removed in a later cleanup.

## Notes

- Cloud sync goes to hidden files (one per device) in each user's **own** Google Drive
  (`appDataFolder`, scope `drive.appdata`) — straight from the browser, with no KanDOne
  server or database in between, so the app's operator never holds anyone's tasks.
  Enable it with `VITE_GOOGLE_CLIENT_ID` (a Web OAuth client ID — public, not a secret;
  see `.env.example`). Without it the build is local-only and shows no Connect Drive.
  Browser tokens last an hour; after that one click on Connect Drive reconnects, and
  edits made meanwhile are kept and pushed up.
- Local changes that have not reached Drive are tracked per record id in
  `src/utils/pendingSync.js`, and `resolveTasksOnSignIn` uses that set to decide a shared
  id: a pending local edit wins over the pulled copy and is pushed up, a pending local
  delete is not resurrected, and everything else takes cloud. Without it a pull overwrote
  every id it shared, discarding edits made before a returning session finished resolving.
- Labels are stored in `localStorage` (`tasksLabelsV1`) and synced to the
  `profile.tasksLabels` field of the Drive files when signed in; also included in JSON export v2.
- Reminders require the app to be open (or running as an installed PWA); background
  service-worker scheduling is not implemented in v1.
- AI API keys are encrypted in this browser, but with no backend proxy, code running in the
  page (such as a malicious extension) can still use them. The settings modal says so.
- Calendar UI is forced light for readability; under OS dark mode it stays a light panel
  (stray Tailwind `dark:` classes were removed to avoid white-on-white text).
- CSP uses `script-src 'self'` (plus Google origins) — no `'unsafe-inline'` for
  scripts. The same policy is set in `index.html` and as a Vercel response header.
- Board cards drag with dnd-kit: mouse by dragging, touch by a short press and then drag (the
  touch sensor only; a pointer sensor would be cancelled by the page scrolling), and they can be
  reordered within a column.
- A render crash shows a recovery screen that can still export your local backup JSON.
