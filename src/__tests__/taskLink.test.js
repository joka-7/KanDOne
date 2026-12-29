import { describe, it, expect } from 'vitest';
import { MAX_LINKED_TASKS, parseTaskLink } from '../utils/taskLink';

const link = (items, version = '1') => `#${new URLSearchParams({ tasks: version, items: JSON.stringify(items) })}`;

describe('parseTaskLink', () => {
  it('reads tasks with their date, time and notes', () => {
    expect(parseTaskLink(link([
      { name: ' לשלם 85 ₪ ', due: '2027-01-03', time: '10:00', notes: 'לטיול' },
      { name: 'מים' },
    ]))).toEqual([
      { name: 'לשלם 85 ₪', dueDate: '2027-01-03', dueTime: '10:00', notes: 'לטיול' },
      { name: 'מים', dueDate: '', dueTime: '', notes: '' },
    ]);
  });

  it('drops a date or time that is not one, and a time with no date', () => {
    expect(parseTaskLink(link([{ name: 'a', due: 'soon', time: '10:00' }, { name: 'b', due: '2027-01-03', time: '99:99' }, { name: 'c', time: '10:00' }]))
      .map(({ dueDate, dueTime }) => [dueDate, dueTime])).toEqual([['', ''], ['2027-01-03', ''], ['', '']]);
  });

  it('keeps only the known fields, on one line, without direction tricks', () => {
    expect(parseTaskLink(link([{ name: 'a\nb\u202Ec', status: 'completed', id: 'x', cardColor: '#ff0000' }])))
      .toEqual([{ name: 'a b c', dueDate: '', dueTime: '', notes: '' }]);
  });

  it.each([
    ['no hash', ''],
    ['another hash', '#other=1'],
    ['another version', link([{ name: 'a' }], '2')],
    ['broken JSON', '#tasks=1&items=[{'],
    ['no list', '#tasks=1&items={"name":"a"}'],
    ['no usable task', link([{ name: '  ' }, { name: 7 }, null, 'a'])],
    ['a link that is far too long', link([{ name: 'a', notes: 'x'.repeat(40_000) }])],
  ])('ignores %s', (_, hash) => {
    expect(parseTaskLink(hash)).toBeNull();
  });

  it('stops at a sensible number of tasks', () => {
    expect(parseTaskLink(link(Array.from({ length: MAX_LINKED_TASKS + 5 }, () => ({ name: 'a' }))))).toHaveLength(MAX_LINKED_TASKS);
  });
});
