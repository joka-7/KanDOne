import { useRef } from 'react';
import { ArrowDown, ArrowUp, Cloud, LogOut, Moon, Sun, Monitor, Trash2, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { STATUSES_TASKS } from '../statuses';
import { getVisibleViews, moveView, REQUIRED_VIEWS, THEMES, toggleId } from '../utils/viewPrefs';

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon };

function Section({ title, hint, children }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold text-gray-800">{title}</h3>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
      {children}
    </section>
  );
}

function CheckRow({ checked, disabled, onChange, children }) {
  return (
    <label className={`flex items-center gap-2.5 min-h-[40px] text-sm text-gray-700 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} className="w-4 h-4 accent-emerald-600" />
      {children}
    </label>
  );
}

/** Let each person decide what KanDOne shows them. Changes apply and save at once. */
export default function DisplaySettings({ prefs, onChange, viewLabels, user, onSignOut, onDeleteSyncedData, onClose, t, tt }) {
  const dialogRef = useRef(null);
  useModalA11y(dialogRef, onClose);
  const visible = getVisibleViews(prefs);

  return (
    <div className="fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="display-settings-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl sm:max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden outline-none"
      >
        <div className="bg-emerald-700 text-white px-5 py-4 flex items-center justify-between">
          <h2 id="display-settings-title" className="font-bold text-lg">{tt('display.title', 'Make it yours')}</h2>
          <button type="button" onClick={onClose} aria-label={t('chat.close', 'Close')} className="p-1.5 rounded-lg hover:bg-emerald-800">
            <X size={20} aria-hidden />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          <Section title={tt('display.theme', 'Look')}>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label={tt('display.theme', 'Look')}>
              {THEMES.map((theme) => {
                const Icon = THEME_ICONS[theme];
                const selected = prefs.theme === theme;
                return (
                  <button
                    key={theme}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChange({ theme })}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold ${
                      selected ? 'bg-emerald-700 text-white border-emerald-700' : 'border-gray-200 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Icon size={15} aria-hidden /> {tt(`display.themes.${theme}`, theme)}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title={tt('display.views', 'Screens')} hint={tt('display.viewsHint', 'Tick what you use and put it in your order. On a phone, the first four sit in the bottom bar.')}>
            <ul className="divide-y divide-gray-100 border border-gray-200 rounded-xl">
              {prefs.viewOrder.map((id, index) => (
                <li key={id} className="flex items-center gap-1 px-3">
                  <div className="flex-1">
                    <CheckRow
                      checked={visible.includes(id)}
                      disabled={REQUIRED_VIEWS.includes(id)}
                      onChange={() => onChange({ hiddenViews: toggleId(prefs.hiddenViews, id) })}
                    >
                      {viewLabels[id]}
                    </CheckRow>
                  </div>
                  {[[-1, ArrowUp, tt('display.moveUp', 'Move up')], [1, ArrowDown, tt('display.moveDown', 'Move down')]].map(([step, Icon, label]) => (
                    <button
                      key={step}
                      type="button"
                      disabled={index + step < 0 || index + step >= prefs.viewOrder.length}
                      onClick={() => onChange({ viewOrder: moveView(prefs.viewOrder, id, step) })}
                      aria-label={`${label}: ${viewLabels[id]}`}
                      className="w-9 h-9 flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 disabled:opacity-25"
                    >
                      <Icon size={15} aria-hidden />
                    </button>
                  ))}
                </li>
              ))}
            </ul>
            <label className="flex items-center justify-between gap-3 text-sm text-gray-700">
              {tt('display.startView', 'Open the app on')}
              <select
                value={prefs.startView}
                onChange={(event) => onChange({ startView: event.target.value })}
                className="border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800"
              >
                {visible.map((id) => <option key={id} value={id}>{viewLabels[id]}</option>)}
              </select>
            </label>
          </Section>

          <Section title={tt('display.board', 'Board')}>
            {STATUSES_TASKS.map(({ id }) => (
              <CheckRow
                key={id}
                checked={!prefs.hiddenColumns.includes(id)}
                disabled={!prefs.hiddenColumns.includes(id) && prefs.hiddenColumns.length === STATUSES_TASKS.length - 1}
                onChange={() => onChange({ hiddenColumns: toggleId(prefs.hiddenColumns, id) })}
              >
                {tt('display.showColumn', 'Show column')}: {tt(`status.${id}`, id)}
              </CheckRow>
            ))}
            <CheckRow checked={prefs.compactCards} onChange={() => onChange({ compactCards: !prefs.compactCards })}>
              {tt('display.compactCards', 'Small cards: name and date only')}
            </CheckRow>
          </Section>

          <Section title={tt('display.assistant', 'AI assistant')} hint={tt('display.assistantHint', 'Your open task names, dates and priorities go to the AI provider you set up, so it can answer about them. Turn this off and it only knows what you type.')}>
            <CheckRow checked={prefs.assistantSeesTasks} onChange={() => onChange({ assistantSeesTasks: !prefs.assistantSeesTasks })}>
              {tt('display.assistantSeesTasks', 'Let the assistant see my open tasks')}
            </CheckRow>
          </Section>

          {user && (
            <Section title={tt('display.account', 'Google Drive')}>
              <p className="flex items-center gap-2 text-sm text-gray-600"><Cloud size={15} aria-hidden /> {user.email}</p>
              <button type="button" onClick={onSignOut} className="w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-100">
                <LogOut size={15} aria-hidden /> {tt('display.signOut', 'Disconnect this device')}
              </button>
              <button type="button" onClick={onDeleteSyncedData} className="w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl border border-red-200 text-sm text-red-700 hover:bg-red-50">
                <Trash2 size={15} aria-hidden /> {tt('header.deleteSyncedData', 'Delete synced data & disconnect')}
              </button>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
