'use client';

import { Analytics as Shared } from '@/shared/work/analytics';
import type { AnalyticsView } from '@/shared/work/analytics-views';

export const Analytics = ({ view }: { view: AnalyticsView }) => <Shared view={view} projectHref={(p) => `/tasks?projectId=${p.id}`} />;
