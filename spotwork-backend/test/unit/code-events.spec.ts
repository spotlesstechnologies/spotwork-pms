import { expect, it } from 'vitest';
import { readGitHub, readGitLab } from '../../src/integrations/code-events.js';

const id = 'a'.repeat(40);
const repository = { full_name: 'spotless/ride' };
const project = { path_with_namespace: 'spotless/ride' };

it('reads what GitHub sends', () => {
  const push = readGitHub('push', { ref: 'refs/heads/EAT-4-login', repository, commits: [{ id, message: 'Fix it\n\nCloses EAT-5', url: 'https://github.com/x/y/commit/a', timestamp: '2027-01-04T10:00:00+01:00', author: { name: 'Seun' } }] });
  expect(push).toMatchObject({ repository: 'spotless/ride', items: [{ kind: 'COMMIT', ref: id, title: 'Fix it', author: 'Seun', at: new Date('2027-01-04T09:00:00Z'), texts: ['Fix it\n\nCloses EAT-5', 'EAT-4-login'] }] });
  const pr = { number: 7, title: 'EAT-4', body: null, html_url: 'https://github.com/x/y/pull/7', state: 'closed', merged: true, updated_at: '2027-01-04T09:00:00Z', user: { login: 'seun' }, head: { ref: 'fix' } };
  expect(readGitHub('pull_request', { repository, pull_request: pr })!.items[0]).toMatchObject({ kind: 'CHANGE', ref: '7', state: 'merged' });
  expect(readGitHub('pull_request', { repository, pull_request: { ...pr, merged: false } })!.items[0]!.state).toBe('closed');
  expect(readGitHub('ping', { repository })).toEqual({ repository: 'spotless/ride', items: [] });
  // A branch that was deleted has no commits.
  expect(readGitHub('push', { ref: 'refs/heads/x', repository, commits: null })!.items).toEqual([]);
});

it('reads what GitLab sends', () => {
  const attributes = { iid: 3, title: 'RIDE-9 maps', description: '', url: 'https://gitlab.com/x/-/merge_requests/3', state: 'opened', updated_at: '2027-01-04 09:00:00 UTC', source_branch: 'maps' };
  expect(readGitLab('Merge Request Hook', { project, object_attributes: attributes })!.items[0]).toMatchObject({ ref: '3', state: 'open', at: new Date('2027-01-04T09:00:00Z') });
});

it('refuses what makes no sense, and links that could run something', () => {
  for (const body of [null, 'x', {}, { repository: {} }]) expect(readGitHub('push', body)).toBeNull();
  const bad = { ref: 'refs/heads/x', repository, commits: [{ id, message: 'x', url: 'javascript:alert(1)', timestamp: '' }] };
  expect(readGitHub('push', bad)).toBeNull();
});
