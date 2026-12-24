import { AlertCircle, CalendarDays, Inbox, Sun, Sparkles, Repeat } from 'lucide-react';
import { buildDayPlan, DAY_SECTIONS } from '../utils/dayPlan';
import { formatDateOnly } from '../utils/recurrence';
import { formatDate, getProgress, safeStr } from '../utils/taskHelpers';
import { formatDueDateTime } from '../utils/reminders';
import { getBandStyle, scoreTask } from '../utils/taskPriority';
import CompleteButton from './CompleteButton';
import { LabelChipsReadOnly } from './LabelPicker';

const SECTION_META = {
  overdue: { icon: AlertCircle, accent: 'text-red-600', fallback: 'Overdue' },
  today: { icon: Sun, accent: 'text-amber-600', fallback: 'Today' },
  week: { icon: CalendarDays, accent: 'text-blue-600', fallback: 'Next 7 days' },
  undated: { icon: Inbox, accent: 'text-gray-500', fallback: 'No date' },
};

function DayRow({ task, section, labels, tiers, lang, tt, onOpen, onComplete, onPostpone }) {
  const progress = getProgress(task);
  const { band } = scoreTask(task, { tiers });
  const when = section === 'today' ? task.dueTime : formatDueDateTime(task.dueDate, task.dueTime, lang, formatDate);
  return (
    <li
      data-testid="day-row"
      style={task.cardColor ? { backgroundColor: task.cardColor } : undefined}
      className={`flex items-center gap-3 rounded-xl border border-gray-200 border-s-4 ${getBandStyle(band).stripe} ${task.cardColor ? 'theme-light' : 'bg-white'} px-3 py-2`}
    >
      <CompleteButton done={false} taskName={safeStr(task.name)} onToggle={() => onComplete(task.id)} tt={tt} />
      <button type="button" onClick={() => onOpen(task.id)} className="flex-1 min-w-0 text-start py-1">
        <span className="block text-sm font-semibold text-gray-800 break-words">{safeStr(task.name)}</span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          {when && <span className={section === 'overdue' ? 'text-red-700 font-semibold' : ''}>{when}</span>}
          {progress && <span>{progress.done}/{progress.total}</span>}
          {task.routine?.enabled && <Repeat size={11} aria-label={tt('routine.badge', 'Routine')} />}
          <LabelChipsReadOnly labels={labels} labelIds={task.labelIds} />
        </span>
      </button>
      {section !== 'week' && (
        <button
          type="button"
          onClick={() => onPostpone(task.id, section === 'undated' ? 0 : 1)}
          className="shrink-0 min-h-[36px] text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100"
        >
          {section === 'undated' ? tt('today.doToday', 'Do today') : tt('today.toTomorrow', 'Tomorrow')}
        </button>
      )}
    </li>
  );
}

/** "What is on my plate": late, today, the coming week, and undated tasks by score. */
export default function TodayView({ tasks, labels, tiers, lang, t, tt, onOpenTask, onComplete, onPostpone, onPlanWithAI }) {
  const now = new Date();
  const plan = buildDayPlan(tasks, { now, tiers });
  const total = DAY_SECTIONS.reduce((sum, id) => sum + plan[id].length, 0);
  const heading = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long' }).format(now);

  return (
    <div className="flex-1 overflow-y-auto min-h-0 bg-slate-50 p-3 sm:p-6 pb-20 custom-scrollbar">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-2xl font-bold text-gray-800">{heading}</h2>
            <p className="text-sm text-gray-500">
              {plan.overdue.length + plan.today.length === 0
                ? tt('today.clear', 'Nothing due today.')
                : t('tasks.today.count', { count: plan.overdue.length + plan.today.length, defaultValue: 'To do today: {{count}}' })}
            </p>
          </div>
          <button
            type="button"
            onClick={onPlanWithAI}
            className="shrink-0 min-h-[40px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
          >
            <Sparkles size={15} aria-hidden /> {tt('today.planWithAI', 'Plan my day')}
          </button>
        </div>

        {total === 0 && (
          <p className="text-center text-sm text-gray-500 py-10">{tt('today.empty', 'All clear. Add something above whenever you like.')}</p>
        )}

        {DAY_SECTIONS.filter((id) => plan[id].length > 0).map((id) => {
          const { icon: Icon, accent, fallback } = SECTION_META[id];
          return (
            <section key={id} aria-label={tt(`today.section.${id}`, fallback)}>
              <h3 className={`flex items-center gap-1.5 text-sm font-bold mb-2 ${accent}`}>
                <Icon size={15} aria-hidden /> {tt(`today.section.${id}`, fallback)} <span className="font-normal">({plan[id].length})</span>
              </h3>
              <ul className="space-y-2">
                {plan[id].map((task) => (
                  <DayRow
                    key={`${task.id}-${formatDateOnly(now)}`}
                    task={task}
                    section={id}
                    labels={labels}
                    tiers={tiers}
                    lang={lang}
                    tt={tt}
                    onOpen={onOpenTask}
                    onComplete={onComplete}
                    onPostpone={onPostpone}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
