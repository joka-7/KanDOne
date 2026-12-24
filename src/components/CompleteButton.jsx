import { Check } from 'lucide-react';

const stop = (event) => event.stopPropagation();

/** Round tick that finishes (or reopens) a task without opening it. */
export default function CompleteButton({ done, taskName, onToggle, tt }) {
  const label = done ? tt('complete.reopen', 'Reopen') : tt('complete.markDone', 'Mark done');
  return (
    <button
      type="button"
      // Board cards start a drag from these events and open on click.
      onMouseDown={stop}
      onTouchStart={stop}
      onClick={(event) => { stop(event); onToggle(); }}
      aria-label={`${label}: ${taskName}`}
      title={label}
      className={`relative shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
        done
          ? 'bg-emerald-600 border-emerald-600 text-white'
          : 'border-gray-400 text-transparent hover:border-emerald-600 hover:text-emerald-600'
      }`}
    >
      <Check size={12} strokeWidth={3} aria-hidden />
    </button>
  );
}
