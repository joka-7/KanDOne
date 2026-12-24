import { describe, it, expect } from 'vitest';
import { applyAssistantActions, parseAssistantReply } from '../utils/assistantActions';

const tasks = [{ id: 't1', name: 'Passport', status: 'active', steps: [{ id: 's1', title: 'Photo', status: 'done' }] }];
const reply = (rows, prose = 'Here you go.') => `${prose}\n\`\`\`kandone\n${JSON.stringify(rows)}\n\`\`\``;

describe('parseAssistantReply', () => {
  it('separates the prose from valid suggestions', () => {
    const { text, actions } = parseAssistantReply(reply([
      { action: 'add_task', name: ' Buy milk ', dueDate: '2026-12-25', priority: 'high', steps: ['List', ''] },
      { action: 'update_task', id: 't1', status: 'on_hold' },
      { action: 'add_steps', id: 't1', steps: ['Book a slot'] },
    ]), tasks);
    expect(text).toBe('Here you go.');
    expect(actions).toEqual([
      { action: 'add_task', name: 'Buy milk', fields: { dueDate: '2026-12-25', priority: 'high' }, steps: ['List'] },
      { action: 'update_task', id: 't1', name: 'Passport', fields: { status: 'on_hold' } },
      { action: 'add_steps', id: 't1', name: 'Passport', steps: ['Book a slot'] },
    ]);
  });

  it.each([
    ['an unknown action', { action: 'delete_task', id: 't1' }],
    ['an unknown task', { action: 'update_task', id: 'nope', status: 'completed' }],
    ['no usable field', { action: 'update_task', id: 't1', status: 'exploded', dueDate: 'soon' }],
    ['no name', { action: 'add_task' }],
    ['a non-object', 'add_task'],
  ])('drops a suggestion with %s', (_label, row) => {
    expect(parseAssistantReply(reply([row]), tasks).actions).toEqual([]);
  });

  it('hides a block that is still streaming, and ignores broken JSON', () => {
    expect(parseAssistantReply('Sure.\n```kandone\n[{"act', tasks)).toEqual({ text: 'Sure.', actions: [] });
    expect(parseAssistantReply('Sure.\n```kandone\n[{oops}]\n```', tasks)).toEqual({ text: 'Sure.', actions: [] });
  });
});

describe('applyAssistantActions', () => {
  it('creates a complete task record', () => {
    const [created] = applyAssistantActions(tasks, [
      { action: 'add_task', name: 'Buy milk', fields: { dueDate: '2026-12-25' }, steps: ['List'] },
    ]);
    expect(created).toMatchObject({ name: 'Buy milk', status: 'active', dueDate: '2026-12-25', priority: 'medium' });
    expect(created.steps).toMatchObject([{ title: 'List', status: 'todo' }]);
    expect(created.id).toBeTruthy();
  });

  it('combines several changes to one task and keeps its existing steps', () => {
    const changed = applyAssistantActions(tasks, [
      { action: 'add_steps', id: 't1', steps: ['Book a slot'] },
      { action: 'update_task', id: 't1', fields: { status: 'on_hold' } },
    ]);
    expect(changed).toHaveLength(1);
    expect(changed[0].status).toBe('on_hold');
    expect(changed[0].steps.map((step) => step.title)).toEqual(['Photo', 'Book a slot']);
  });

  it('skips a task that was deleted meanwhile', () => {
    expect(applyAssistantActions([], [{ action: 'add_steps', id: 't1', steps: ['x'] }])).toEqual([]);
  });
});
