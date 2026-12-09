import { test, expect } from '../../src/fixtures';
import { aBooking, daysFromToday, freshDay, nextSaturday, TIME_SLOTS } from '../../src/data/bookings';
import type { Appointment, ValidationError } from '../../src/api/AppointmentsClient';

test.describe('Appointments API', () => {
  test('health check responds', async ({ appointments }) => {
    const res = await appointments.health();
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  test('publishes the bookable time slots the UI relies on', async ({ appointments }) => {
    const body = await (await appointments.slots()).json();
    expect(body.times).toEqual(TIME_SLOTS);
    expect(body.types).toEqual(['annual-physical', 'follow-up', 'telehealth']);
  });

  test('books an appointment and never returns the date of birth', async ({ appointments }) => {
    const booking = aBooking({ appointmentType: 'telehealth' });
    const res = await appointments.create(booking);
    expect(res.status()).toBe(201);

    const body: Appointment = await res.json();
    expect(body).toMatchObject({
      status: 'booked',
      patientName: booking.patientName,
      appointmentType: 'telehealth',
      date: booking.date,
      time: booking.time,
    });
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    // Data minimization: DOB is protected health information and must not leak back.
    expect(body).not.toHaveProperty('dateOfBirth');
    expect(JSON.stringify(body)).not.toContain(booking.dateOfBirth);
  });

  test('retrieves an appointment it booked', async ({ appointments }) => {
    const created = await appointments.book(aBooking());
    const res = await appointments.get(created.id);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual(created);
  });

  test('returns 404 for an unknown appointment', async ({ appointments }) => {
    const res = await appointments.get('00000000-0000-0000-0000-000000000000');
    expect(res.status()).toBe(404);
  });

  test('refuses a double booking of the same slot with 409', async ({ appointments }) => {
    const booking = aBooking();
    await appointments.book(booking);
    const res = await appointments.create({ ...booking, patientName: 'Someone Else' });
    expect(res.status()).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'slot_unavailable' });
  });

  test('allows the same time for a different appointment type', async ({ appointments }) => {
    const booking = aBooking({ appointmentType: 'annual-physical' });
    await appointments.book(booking);
    const res = await appointments.create({ ...booking, appointmentType: 'telehealth' });
    expect(res.status()).toBe(201);
  });

  test('cancelling frees the slot for someone else', async ({ appointments }) => {
    const booking = aBooking();
    const first = await appointments.book(booking);

    expect((await appointments.cancel(first.id)).status()).toBe(204);
    expect(await (await appointments.get(first.id)).json()).toMatchObject({ status: 'cancelled' });

    const rebook = await appointments.create({ ...booking, patientName: 'Next Patient' });
    expect(rebook.status()).toBe(201);
  });

  test('cancelling twice is safe (idempotent)', async ({ appointments }) => {
    const appt = await appointments.book(aBooking());
    expect((await appointments.cancel(appt.id)).status()).toBe(204);
    expect((await appointments.cancel(appt.id)).status()).toBe(204);
  });

  test('rejects malformed JSON with 400', async ({ appointments }) => {
    const res = await appointments.createRaw('{"patientName": ');
    expect(res.status()).toBe(400);
  });

  // Data-driven validation: one row per business rule, each expecting exactly one failing field.
  const invalidCases: Array<{ name: string; override: Record<string, unknown>; field: string }> = [
    { name: 'patient name is blank', override: { patientName: ' ' }, field: 'patientName' },
    { name: 'date of birth is not a real date', override: { dateOfBirth: '1990-02-30' }, field: 'dateOfBirth' },
    { name: 'date of birth is in the future', override: { dateOfBirth: daysFromToday(30) }, field: 'dateOfBirth' },
    { name: 'date of birth is over 120 years ago', override: { dateOfBirth: '1890-01-01' }, field: 'dateOfBirth' },
    { name: 'email has no domain', override: { email: 'patient@' }, field: 'email' },
    { name: 'appointment type is unknown', override: { appointmentType: 'surgery' }, field: 'appointmentType' },
    { name: 'date is today', override: { date: daysFromToday(0) }, field: 'date' },
    { name: 'date is in the past', override: { date: daysFromToday(-3) }, field: 'date' },
    { name: 'date is more than 90 days out', override: { date: daysFromToday(91) }, field: 'date' },
    { name: 'date falls on a weekend', override: { date: nextSaturday() }, field: 'date' },
    { name: 'date is in the wrong format', override: { date: '12/15/2030' }, field: 'date' },
    { name: 'time is outside clinic hours', override: { time: '17:00' }, field: 'time' },
    { name: 'time is not on the half hour', override: { time: '09:15' }, field: 'time' },
    { name: 'reason is over 500 characters', override: { reason: 'x'.repeat(501) }, field: 'reason' },
  ];

  for (const { name, override, field } of invalidCases) {
    test(`rejects booking when ${name}`, async ({ appointments }) => {
      const res = await appointments.create({ ...aBooking(), ...override });
      expect(res.status()).toBe(422);
      const { errors }: { errors: ValidationError[] } = await res.json();
      expect(errors.map((e) => e.field)).toEqual([field]);
    });
  }

  test('accepts the boundaries: first and last slot, 500-character reason', async ({ appointments }) => {
    const day = freshDay(); // exact times need a day nobody else is booking
    const cases = [{ date: day, time: '09:00' }, { date: day, time: '16:30' }, { reason: 'x'.repeat(500) }, { reason: undefined }];
    for (const override of cases) {
      const res = await appointments.create(aBooking(override));
      expect(res.status(), JSON.stringify(override).slice(0, 40)).toBe(201);
    }
  });
});
