import { describe, expect, it } from 'vitest';
import { bulkBody } from './task-tools';

describe('what a change to many tasks sends', () => {
  const untouched = { priority: '', dueDate: '', statusId: '', assigneeId: '', sprintId: '', milestoneId: '', addLabelId: '' };
  it('leaves out everything that was not chosen', () => {
    expect(bulkBody(untouched)).toEqual({});
    expect(bulkBody({ ...untouched, priority: 'HIGH' })).toEqual({ priority: 'HIGH' });
  });
  it('can clear people, dates, sprints and milestones', () => {
    expect(bulkBody({ ...untouched, assigneeId: 'none', sprintId: 'none', milestoneId: 'none', noDueDate: 'on', dueDate: '2027-01-01' })).toEqual({ assigneeIds: [], sprintId: null, milestoneId: null, dueDate: null });
  });
});
