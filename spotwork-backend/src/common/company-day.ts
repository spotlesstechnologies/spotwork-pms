import { ValidateBy, type ValidationOptions } from 'class-validator';

export const DAY = 86_400_000;
const ZONE = 'Africa/Lagos';
/** Nigeria has no daylight saving time, so the offset never changes. */
const ZONE_OFFSET = 3_600_000;

/** The company's calendar date, as the UTC midnight that date columns use. */
export const today = () => new Date(new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date()));
/** Minutes since midnight there. */
export const minuteOfDay = () => Math.floor(((Date.now() + ZONE_OFFSET) % DAY) / 60_000);
/** The company's date at an instant. */
export const dayOf = (at: Date) => new Date(Math.floor((at.getTime() + ZONE_OFFSET) / DAY) * DAY);
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);
/** The instants when a company date begins and ends. */
export const startOf = (date: Date) => new Date(date.getTime() - ZONE_OFFSET);
export const endOf = (date: Date) => startOf(addDays(date, 1));
/** Monday to Friday. Public holidays are in the database; see workforce/work-days.ts. */
export const isWorkingDay = (date: Date) => date.getUTCDay() >= 1 && date.getUTCDay() <= 5;

/** A real calendar date such as 2027-01-31, with no time. */
export const IsDay = (options?: ValidationOptions) =>
  ValidateBy({
    name: 'isDay',
    validator: {
      validate: (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v),
      defaultMessage: (args) => `${args?.property} must be a date such as 2027-01-31`,
    },
  }, options);
