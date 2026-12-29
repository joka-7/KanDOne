import { useCallback, useEffect, useState } from 'react';
import { parseTaskLink } from '../utils/taskLink';

/** Reads a link with tasks on arrival, and when one is opened while the app already runs. */
export function useTaskLink() {
  const [linkedTasks, setLinkedTasks] = useState(() => parseTaskLink(window.location.hash));

  useEffect(() => {
    const readLink = () => {
      const tasks = parseTaskLink(window.location.hash);
      if (!tasks) return;
      setLinkedTasks(tasks);
      // Cleared at once, so a reload does not offer the same tasks again.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    };
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);

  const clearLinkedTasks = useCallback(() => setLinkedTasks(null), []);
  return { linkedTasks, clearLinkedTasks };
}
