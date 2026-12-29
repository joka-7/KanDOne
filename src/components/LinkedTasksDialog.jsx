import { useRef, useState } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { formatDate } from '../utils/taskHelpers';

/** Tasks that arrived in a link from another app: nothing is added until the user agrees. */
export default function LinkedTasksDialog({ tasks, lang, tt, onAdd, onClose }) {
  const [excluded, setExcluded] = useState(() => new Set());
  const dialogRef = useRef(null);
  useModalA11y(dialogRef, onClose);
  const chosen = tasks.filter((_, index) => !excluded.has(index));

  const toggle = (index) => setExcluded((current) => {
    const next = new Set(current);
    if (!next.delete(index)) next.add(index);
    return next;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="linked-tasks-title"
        tabIndex={-1}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden max-h-[90vh] outline-none"
      >
        <div className="px-5 pt-5 pb-3">
          <h2 id="linked-tasks-title" className="text-lg font-bold text-gray-800">
            {tt('link.title', 'Add these tasks?')}
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            {tt('link.explain', 'They came in a link from another app. Nothing is added until you agree.')}
          </p>
        </div>
        <ul className="px-5 overflow-y-auto divide-y divide-gray-100">
          {tasks.map(({ name, dueDate, dueTime, notes }, index) => (
            <li key={index}>
              <label className="flex items-start gap-3 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!excluded.has(index)}
                  onChange={() => toggle(index)}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-emerald-700"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-gray-800 break-words">{name}</span>
                  {dueDate && (
                    <span className="block text-sm text-gray-600">
                      {formatDate(dueDate, lang)}{dueTime && ` ${dueTime}`}
                    </span>
                  )}
                  {notes && <span className="block text-sm text-gray-600 break-words whitespace-pre-line line-clamp-3">{notes}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 p-5 border-t border-gray-100">
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => onAdd(chosen)}
            className="flex-1 min-h-11 rounded-xl bg-emerald-700 text-white font-bold hover:bg-emerald-800 disabled:opacity-40 transition-colors"
          >
            {tt('link.add', 'Add')} ({chosen.length})
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-11 rounded-xl border border-gray-300 text-gray-700 font-bold hover:bg-gray-50 transition-colors"
          >
            {tt('link.cancel', 'Not now')}
          </button>
        </div>
      </div>
    </div>
  );
}
