import { z } from 'zod';

/** What a repository said, in the few words SpotWork keeps. */
export interface CodeEvent {
  repository: string;
  items: { kind: 'COMMIT' | 'CHANGE'; ref: string; title: string; url: string; author: string; state: string; at: Date; /** Where a task may be named. */ texts: string[] }[];
}

const MOST = 100;
// An address is shown as a link, so it must be one that is safe to open.
const link = z.url({ protocol: /^https?$/ }).max(1000);
const words = z.string().nullish().transform((s) => s ?? '');
const when = z.string().nullish().transform((s) => {
  // GitLab writes "2027-01-04 09:00:00 UTC".
  const at = new Date((s ?? '').replace(/^(\S+) (\S+) UTC$/, '$1T$2Z'));
  return Number.isNaN(at.getTime()) ? new Date() : at;
});
const commit = z.object({ id: z.string().regex(/^[0-9a-f]{7,64}$/i), message: words, url: link, timestamp: when, author: z.object({ name: words }).nullish() });
const github = z.object({ repository: z.object({ full_name: z.string().min(1) }) });
const gitlab = z.object({ project: z.object({ path_with_namespace: z.string().min(1) }) });

const fromCommits = (commits: z.infer<typeof commit>[], branch: string) =>
  commits.map((c) => ({ kind: 'COMMIT' as const, ref: c.id, title: firstLine(c.message), url: c.url, author: (c.author?.name ?? '').slice(0, 120), state: '', at: c.timestamp, texts: [c.message, branch] }));
const firstLine = (s: string) => (s.split('\n', 1)[0]!.trim() || 'No description').slice(0, 300);
const branchOf = (ref: string) => ref.replace(/^refs\/heads\//, '');

/** Null when it is not a message of that kind at all. An event that SpotWork has no use for gives no items. */
export function readGitHub(event: unknown, body: unknown): CodeEvent | null {
  const from = github.safeParse(body);
  if (!from.success) return null;
  const repository = from.data.repository.full_name.slice(0, 200);
  if (event === 'push') {
    const p = z.object({ ref: z.string(), commits: z.array(commit).nullish() }).safeParse(body);
    return p.success ? { repository, items: fromCommits((p.data.commits ?? []).slice(0, MOST), branchOf(p.data.ref)) } : null;
  }
  if (event === 'pull_request') {
    const p = z.object({ pull_request: z.object({ number: z.int().positive(), title: words, body: words, html_url: link, state: z.string(), merged: z.boolean().nullish(), updated_at: when, user: z.object({ login: words }).nullish(), head: z.object({ ref: words }) }) }).safeParse(body);
    if (!p.success) return null;
    const c = p.data.pull_request;
    return { repository, items: [{ kind: 'CHANGE', ref: String(c.number), title: firstLine(c.title), url: c.html_url, author: (c.user?.login ?? '').slice(0, 120), state: c.merged ? 'merged' : c.state === 'closed' ? 'closed' : 'open', at: c.updated_at, texts: [c.title, c.body, c.head.ref] }] };
  }
  return { repository, items: [] };
}

export function readGitLab(event: unknown, body: unknown): CodeEvent | null {
  const from = gitlab.safeParse(body);
  if (!from.success) return null;
  const repository = from.data.project.path_with_namespace.slice(0, 200);
  if (event === 'Push Hook') {
    const p = z.object({ ref: z.string(), commits: z.array(commit).nullish() }).safeParse(body);
    return p.success ? { repository, items: fromCommits((p.data.commits ?? []).slice(0, MOST), branchOf(p.data.ref)) } : null;
  }
  if (event === 'Merge Request Hook') {
    const p = z.object({ user: z.object({ name: words }).nullish(), object_attributes: z.object({ iid: z.int().positive(), title: words, description: words, url: link, state: z.string(), updated_at: when, source_branch: words }) }).safeParse(body);
    if (!p.success) return null;
    const c = p.data.object_attributes;
    // Whoever acted last is named, which need not be who opened it. So nobody is.
    return { repository, items: [{ kind: 'CHANGE', ref: String(c.iid), title: firstLine(c.title), url: c.url, author: '', state: c.state === 'merged' ? 'merged' : c.state === 'closed' ? 'closed' : 'open', at: c.updated_at, texts: [c.title, c.description, c.source_branch] }] };
  }
  return { repository, items: [] };
}
