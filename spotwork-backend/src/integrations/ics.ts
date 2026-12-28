import { dayOf } from '../common/company-day.js';

export interface IcsEvent {
  id: string;
  title: string;
  start: Date;
  /** Not included. */
  end: Date;
  allDay: boolean;
  place: string;
  link: string;
}

const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
/** A whole day has a date and no time, or it would move for whoever is in another zone. */
const at = (name: string, d: Date, allDay: boolean) => (allDay ? `${name};VALUE=DATE:${dayOf(d).toISOString().slice(0, 10).replaceAll('-', '')}` : `${name}:${utc(d)}`);
const words = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, '\\$&').replace(/\p{Cc}/gu, ' ');

/** Lines hold at most 75 bytes, and no letter may be cut in two. */
function fold(line: string): string {
  const lines: string[] = [];
  let current = '';
  let size = 0;
  for (const letter of line) {
    const bytes = Buffer.byteLength(letter);
    if (size + bytes > 74) {
      lines.push(current);
      [current, size] = ['', 0];
    }
    current += letter;
    size += bytes;
  }
  return [...lines, current].join('\r\n ');
}

/** A calendar that Google Calendar, Outlook and Apple Calendar can follow. */
export const toIcs = (events: IcsEvent[], now = new Date()): string =>
  [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SpotWork//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:SpotWork', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    ...events.flatMap((e) => [
      'BEGIN:VEVENT', `UID:${e.id}@spotwork`, `DTSTAMP:${utc(now)}`, at('DTSTART', e.start, e.allDay), at('DTEND', e.end, e.allDay), `SUMMARY:${words(e.title)}`,
      ...(e.place ? [`LOCATION:${words(e.place)}`] : []), `URL:${e.link}`, 'END:VEVENT',
    ]),
    'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
