'use client';

import { BadgeCheck, CalendarClock, CircleHelp, CloudUpload, CodeXml, FileText, KeyRound, Landmark, type LucideIcon, Mail, PenTool, Sparkles, TriangleAlert, Video, Webhook } from 'lucide-react';
import Link from 'next/link';
import { useCan } from '@/shared/lib/session';
import { Badge, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { NoFinance } from './overview';

/** Pages for what the owner wants to have, with nothing behind it yet. They say so, and show no figures. */
export function Finance() {
  return (
    <>
      <PageHeader title="Finance & Revenue" description="Financial reporting needs authorised, verified accounting records." />
      <div className="grid grid-cols-1 gap-3.5">
        <ul aria-label="Figures" className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          {['Group revenue', 'Operating expenses', 'Net financial result'].map((name) => (
            <li key={name} className="rounded-lg border border-line bg-surface p-4 shadow-card">
              <p className="text-sm font-semibold text-muted">{name}</p>
              <p className="mt-1 text-lg font-bold">Not connected</p>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
          <Panel title="Revenue and expenses">
            <div className="p-4">
              <NoFinance />
            </div>
          </Panel>
          <Panel title="What works today">
            <div className="grid gap-3 p-4 text-sm">
              <p>Each project has its own budget and costs, typed in by its managers. They are in the workspace, on the page of the project.</p>
              <p className="text-muted">They are not added up here: they are not accounts, and they can be in different currencies.</p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

const SERVICES: [name: string, about: string, icon: LucideIcon][] = [
  ['Accounting', 'Verified financial records and reconciliation', Landmark],
  ['GitHub', 'Source control, engineering work and releases', CodeXml],
  ['Google Workspace', 'Company files and team calendars', FileText],
  ['Figma', 'Design review and handover', PenTool],
  ['Identity provider', 'Single sign-on for staff', KeyRound],
  ['Meeting service', 'Calls held inside SpotWork', Video],
  ['Webhooks', 'Telling other systems what happened here', Webhook],
];
export function Integrations() {
  const system = useCan()('system.read');
  return (
    <>
      <PageHeader title="Integrations" description="Other services SpotWork is meant to work with." />
      <div className="grid grid-cols-1 gap-3.5">
        <Notice>None of these can be connected yet. They are listed so that everyone knows what is planned.</Notice>
        <ul aria-label="Planned services" className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {SERVICES.map(([name, about, Icon]) => (
            <li key={name} className="flex gap-3 rounded-lg border border-line bg-surface p-4 shadow-card">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Icon aria-hidden className="size-5" />
              </span>
              <div>
                <h2 className="font-semibold">{name}</h2>
                <p className="mt-0.5 mb-2.5 text-sm text-muted">{about}</p>
                <Badge>Not connected</Badge>
              </div>
            </li>
          ))}
        </ul>
        {system ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Mail aria-hidden className="size-4" /> <CloudUpload aria-hidden className="size-4" /> Email and file storage are part of SpotWork and are set up on the server.
            <Link href="/system" className="font-medium text-primary underline">
              System health
            </Link>
          </p>
        ) : null}
      </div>
    </>
  );
}

export function Assistant() {
  const can = useCan();
  const questions: [may: boolean, text: string, href: string, icon: LucideIcon][] = [
    [can('project.read'), 'How are operations going?', '/operations', CircleHelp],
    [can('project.read'), 'Which tasks are overdue?', '/tasks?state=OVERDUE', CalendarClock],
    [can('project.read'), 'Which risks need review?', '/risks?level=HIGH', TriangleAlert],
    [can('report.review'), 'Who has not reported?', '/reports?state=MISSING', FileText],
    [true, 'What waits for my decision?', '/requests', BadgeCheck],
  ];
  return (
    <>
      <PageHeader title="SpotWork AI" description="An assistant that answers questions about work." />
      <div className="grid grid-cols-1 items-start gap-3.5 xl:grid-cols-2">
        <Panel title="Assistant" icon={Sparkles} actions={<Badge>Not connected</Badge>}>
          <div className="grid gap-3 p-4 text-sm">
            <p>No AI service is connected, so nothing here writes answers.</p>
            <p className="text-muted">The questions beside this open the page that holds the answer.</p>
          </div>
        </Panel>
        <Panel title="Common questions">
          <ul className="divide-y divide-line">
            {questions.filter(([may]) => may).map(([, text, href, Icon]) => (
              <li key={href}>
                <Link href={href} className="flex items-center gap-3 px-4 py-3 font-medium hover:bg-canvas hover:text-primary">
                  <Icon aria-hidden className="size-4.5 text-muted" /> {text}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
