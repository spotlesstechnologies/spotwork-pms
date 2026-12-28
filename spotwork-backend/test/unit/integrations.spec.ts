import { createHmac } from 'node:crypto';
import { expect, it } from 'vitest';
import { toIcs } from '../../src/integrations/ics.js';
import { isPublicAddress, refuseUrl, safePost } from '../../src/integrations/safe-post.js';
import { fromGitHub, fromGitLab, signOutgoing } from '../../src/integrations/signing.js';
import { taskRefs } from '../../src/integrations/task-refs.js';

it('knows a genuine delivery from a forged one', () => {
  const body = Buffer.from('{"a": 1}');
  const good = `sha256=${createHmac('sha256', 's').update(body).digest('hex')}`;
  expect(fromGitHub('s', body, good)).toBe(true);
  expect(fromGitHub('s', Buffer.from('{"a":1}'), good)).toBe(false);
  for (const bad of [undefined, '', 'sha256=', ['x'], good.slice(0, -1)]) expect(fromGitHub('s', body, bad)).toBe(false);
  expect([fromGitLab('s', 's'), fromGitLab('s', 'S'), fromGitLab('s', undefined)]).toEqual([true, false, false]);
  expect(signOutgoing('s', 5, 'x')).toBe(`t=5,v1=${createHmac('sha256', 's').update('5.x').digest('hex')}`);
});

it('never sends into its own network', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.100.0.1', '0.0.0.0', '::1', '::ffff:10.0.0.1', 'fd00::1', 'fe80::1', '2002:7f00:1::', '64:ff9b::a00:1', 'x']) expect(isPublicAddress(ip), ip).toBe(false);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isPublicAddress(ip), ip).toBe(true);
  for (const url of ['http://example.com', 'https://localhost/x', 'https://127.1/x', 'https://2130706433/', 'https://[::1]/', 'https://db.internal/', 'https://a:b@example.com', 'https://example.com:22/', 'ftp://example.com', 'nonsense']) expect(refuseUrl(url), url).not.toBeNull();
  expect(refuseUrl('https://hooks.example.com/a?b=c')).toBeNull();
  expect((await safePost('https://[::ffff:127.0.0.1]/', {}, '{}')).status).toBeNull();
});

it('finds tasks by their reference', () => {
  expect(taskRefs('EAT-4: fix, see ride-12', 'feature/EAT-4-login', null)).toEqual([{ key: 'EAT', number: 4 }, { key: 'RIDE', number: 12 }]);
  expect(taskRefs('EAT-0 EAT-04 XEAT4 A-1 UTF-8x')).toEqual([]);
});

it('writes a calendar that others can read', () => {
  const at = new Date('2027-01-04T09:00:00Z');
  const ics = toIcs([{ id: '1', title: 'Àṣà; plans, "Q1"\nEND:VEVENT', start: at, end: at, allDay: false, place: '', link: 'https://x.y/events/1' }, { id: '2', title: 'ọ'.repeat(80), start: at, end: at, allDay: false, place: 'Lagos', link: 'https://x.y' }, { id: '3', title: 'Holiday', start: new Date('2027-01-03T23:00:00Z'), end: new Date('2027-01-04T23:00:00Z'), allDay: true, place: '', link: 'https://x.y' }], at);
  expect(ics).toContain('DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270105\r\n');
  expect(ics).toContain('DTSTART:20270104T090000Z\r\n');
  expect(ics).toContain('SUMMARY:Àṣà\\; plans\\, "Q1"\\nEND:VEVENT\r\n');
  for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(ics.replaceAll('\r\n ', '')).toContain('ọ'.repeat(80));
});
