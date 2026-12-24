import { useState } from 'react';
import { Check, ListPlus, Pencil, Plus } from 'lucide-react';
import { formatDate } from '../utils/taskHelpers';
import { toggleId } from '../utils/viewPrefs';

const ICONS = { add_task: Plus, update_task: Pencil, add_steps: ListPlus };

/** Everything the suggestion would write, in words, so approving is an informed choice. */
function describeDetails({ fields = {}, steps = [] }, { lang, t, tt }) {
  return [
    fields.dueDate && formatDate(fields.dueDate, lang),
    fields.dueTime,
    fields.priority && `${tt('form.priority', 'Priority')}: ${t(`priority.${fields.priority}`, fields.priority)}`,
    fields.status && `${tt('form.status', 'Status')}: ${tt(`status.${fields.status}`, fields.status)}`,
    ...steps.map((step) => `• ${step}`),
  ].filter(Boolean);
}

/** Changes the assistant suggests. Nothing happens to the tasks until the button is pressed. */
export default function AssistantSuggestions({ actions, applied, onApply, lang, t }) {
  const tt = (key, fallback) => t(`tasks.${key}`, fallback);
  const [skipped, setSkipped] = useState([]);
  const chosen = actions.filter((_, index) => !skipped.includes(index));

  return (
    <div className="mt-2 min-w-[13rem] border border-emerald-200 rounded-xl bg-white p-2.5" data-testid="assistant-suggestions">
      <p className="text-xs font-bold text-emerald-800 mb-1.5">{tt('suggestions.title', 'Suggested changes')}</p>
      <ul className="space-y-1.5">
        {actions.map((action, index) => {
          const Icon = ICONS[action.action];
          return (
            <li key={`${action.action}-${index}`}>
              <label className="flex items-start gap-2 text-sm text-gray-800">
                <input
                  type="checkbox"
                  checked={!skipped.includes(index)}
                  disabled={applied}
                  onChange={() => setSkipped((current) => toggleId(current, index))}
                  className="mt-1 accent-emerald-600"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 font-semibold">
                    <Icon size={13} className="shrink-0" aria-label={tt(`suggestions.${action.action}`, action.action)} /> {action.name}
                  </span>
                  {describeDetails(action, { lang, t, tt }).map((detail) => (
                    <span key={detail} className="block text-xs text-gray-600">{detail}</span>
                  ))}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={applied || chosen.length === 0}
        onClick={() => onApply(chosen)}
        className="mt-2.5 w-full min-h-[40px] px-3 py-1.5 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 disabled:opacity-60"
      >
        <Check size={14} aria-hidden />
        {applied ? tt('suggestions.applied', 'Added to your tasks') : tt('suggestions.apply', 'Apply to my tasks')}
      </button>
    </div>
  );
}
