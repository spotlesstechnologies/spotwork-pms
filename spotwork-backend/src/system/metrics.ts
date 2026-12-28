import type { NextFunction, Request, Response } from 'express';
import { monitorEventLoopDelay } from 'node:perf_hooks';

const LIMITS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const requests = new Map<string, number>();
const buckets = LIMITS.map(() => 0);
let count = 0;
let seconds = 0;
const delay = monitorEventLoopDelay({ resolution: 20 });
delay.enable();

/** Counts answers by kind only: neither addresses nor people. */
export function countRequests(req: Request, res: Response, next: NextFunction) {
  const began = performance.now();
  res.on('finish', () => {
    if (req.originalUrl.startsWith('/api/v1/health')) return;
    const took = (performance.now() - began) / 1000;
    const kind = `${Math.floor(res.statusCode / 100)}xx`;
    requests.set(kind, (requests.get(kind) ?? 0) + 1);
    LIMITS.forEach((limit, i) => took <= limit && buckets[i]!++);
    count++;
    seconds += took;
  });
  next();
}

/** In the text form that Prometheus and Azure Monitor read. Each server speaks for itself. */
export function metricsText(checks: { name: string; state: string }[]): string {
  const out = [
    '# TYPE spotwork_http_requests_total counter',
    ...[...requests].map(([kind, n]) => `spotwork_http_requests_total{status="${kind}"} ${n}`),
    '# TYPE spotwork_http_request_seconds histogram',
    ...LIMITS.map((limit, i) => `spotwork_http_request_seconds_bucket{le="${limit}"} ${buckets[i]}`),
    `spotwork_http_request_seconds_bucket{le="+Inf"} ${count}`,
    `spotwork_http_request_seconds_sum ${seconds.toFixed(3)}`,
    `spotwork_http_request_seconds_count ${count}`,
    '# TYPE spotwork_memory_bytes gauge',
    `spotwork_memory_bytes ${process.memoryUsage().rss}`,
    '# TYPE spotwork_event_loop_delay_seconds gauge',
    `spotwork_event_loop_delay_seconds ${((delay.percentile(99) || 0) / 1e9).toFixed(4)}`,
    '# TYPE spotwork_uptime_seconds gauge',
    `spotwork_uptime_seconds ${Math.round(process.uptime())}`,
    '# TYPE spotwork_check_bad gauge',
    ...checks.map((c) => `spotwork_check_bad{check="${c.name}"} ${c.state === 'BAD' ? 1 : 0}`),
  ];
  return `${out.join('\n')}\n`;
}
