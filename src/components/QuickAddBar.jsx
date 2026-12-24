import { useState } from 'react';
import { Plus, Calendar, Clock, Flag, Tag, X } from 'lucide-react';
import { parseQuickAdd } from '../utils/quickAdd';
import { formatDate } from '../utils/taskHelpers';
import { MAX_TITLE_LEN } from '../sanitize';

/** One understood detail; pressing it puts the words back into the task's name. */
function DetailChip({ icon: Icon, text, onReject, rejectLabel }) {
  return (
    <button
      type="button"
      onClick={onReject}
      title={rejectLabel}
      aria-label={`${text} — ${rejectLabel}`}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
    >
      <Icon size={12} aria-hidden /> {text} <X size={11} aria-hidden />
    </button>
  );
}

/** Add a task by typing one line; dates, times, "!" and #labels are picked out of it. */
export default function QuickAddBar({ labels, lang, tt, onAdd, inputRef }) {
  const [text, setText] = useState('');
  const [ignore, setIgnore] = useState([]);
  const parsed = parseQuickAdd(text, { labels, ignore });
  const labelNames = [
    ...parsed.labelIds.map((id) => labels.find((label) => label.id === id).text),
    ...parsed.newLabels,
  ];

  const reset = () => { setText(''); setIgnore([]); };

  const submit = (event) => {
    event.preventDefault();
    if (!parsed.name) return;
    onAdd(parsed);
    reset();
  };

  const chips = [
    { field: 'date', icon: Calendar, text: parsed.dueDate && formatDate(parsed.dueDate, lang) },
    { field: 'time', icon: Clock, text: parsed.dueTime },
    { field: 'priority', icon: Flag, text: parsed.priority && tt('quickAdd.highPriority', 'High priority') },
    { field: 'labels', icon: Tag, text: labelNames.join(', ') },
  ].filter((chip) => chip.text);

  return (
    <form onSubmit={submit} className="px-3 sm:px-6 py-2" data-testid="quick-add">
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') { reset(); event.currentTarget.blur(); } }}
          maxLength={MAX_TITLE_LEN}
          enterKeyHint="done"
          aria-label={tt('quickAdd.label', 'Quick add')}
          placeholder={tt('quickAdd.placeholder', 'e.g. Pay rent tomorrow 17:00')}
          className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3 py-2 text-base sm:text-sm bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        />
        <button
          type="submit"
          disabled={!parsed.name}
          aria-label={tt('quickAdd.submit', 'Save quick task')}
          className="shrink-0 w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center hover:bg-emerald-800 disabled:opacity-40 transition-colors"
        >
          <Plus size={18} aria-hidden />
        </button>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2" aria-live="polite">
          {chips.map(({ field, icon, text: label }) => (
            <DetailChip
              key={field}
              icon={icon}
              text={label}
              rejectLabel={tt('quickAdd.reject', 'Keep as text')}
              onReject={() => setIgnore((current) => [...current, field])}
            />
          ))}
        </div>
      )}
    </form>
  );
}
