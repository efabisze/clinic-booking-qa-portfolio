/**
 * Test data builders. All patient data is made up.
 */
export type AppointmentType = 'annual-physical' | 'follow-up' | 'telehealth';

export interface BookingRequest {
  patientName: string;
  dateOfBirth: string;
  email: string;
  appointmentType: AppointmentType | string;
  date: string;
  time: string;
  reason?: string;
}

export const TIME_SLOTS: readonly string[] = Array.from({ length: 16 }, (_, i) => {
  const h = 9 + Math.floor(i / 2);
  return `${String(h).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
});

/** Format a Date as YYYY-MM-DD in local time (the same way the app reads dates). */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The date `days` calendar days from today. */
export function daysFromToday(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/** The n-th weekday after today (n = 1 is the next weekday). */
export function nthWeekdayFromToday(n: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  let found = 0;
  while (found < n) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) found++;
  }
  return isoDate(d);
}

/** The next Saturday after today. */
export function nextSaturday(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  do d.setDate(d.getDate() + 1);
  while (d.getDay() !== 6);
  return isoDate(d);
}

// Tests run in parallel against one app, and a slot can only be booked once.
// Each worker owns its own block of days, so workers never compete for a slot.
// Within its block a worker hands out slots in order; a test that needs an exact
// time (e.g. the 09:00 boundary) takes a whole fresh day so that time is free.
const WEEKDAYS_AVAILABLE = 60; // weekdays inside the 90-day booking window
const DAYS_PER_WORKER = 6;
const SLOTS = TIME_SLOTS.length;
let counter = 0;

function dayFor(index: number): string {
  const worker = Number(process.env.TEST_WORKER_INDEX ?? 0);
  const day = (worker * DAYS_PER_WORKER + Math.floor(index / SLOTS)) % WEEKDAYS_AVAILABLE;
  return nthWeekdayFromToday(1 + day);
}

/** A slot no other test (in any worker) will use. */
export function uniqueSlot(): { date: string; time: string } {
  const index = counter++;
  return { date: dayFor(index), time: TIME_SLOTS[index % SLOTS] };
}

/** A whole day no other test will use: any time on it is free. */
export function freshDay(): string {
  counter = Math.ceil(counter / SLOTS) * SLOTS; // skip to the start of the next day
  const date = dayFor(counter);
  counter += SLOTS;
  return date;
}

/** Builder: a valid booking in a free slot by default; override only what a test cares about. */
export function aBooking(overrides: Partial<BookingRequest> = {}): BookingRequest {
  return {
    patientName: 'Test Patient',
    dateOfBirth: '1985-06-15',
    email: 'test.patient@example.com',
    appointmentType: 'follow-up',
    ...uniqueSlot(),
    reason: 'Routine check-in',
    ...overrides,
  };
}
