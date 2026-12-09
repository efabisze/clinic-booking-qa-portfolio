import { test, expect } from '../../src/fixtures';
import { aBooking, nextSaturday } from '../../src/data/bookings';

test.describe('Appointment booking UI', () => {
  test.beforeEach(async ({ bookingPage }) => {
    await bookingPage.goto();
  });

  test('books an open slot and shows a confirmation', async ({ bookingPage }) => {
    const booking = aBooking();
    await bookingPage.book(booking);
    await expect(bookingPage.result).toHaveText(
      new RegExp(`Appointment booked for ${booking.date} at ${booking.time}\\. Confirmation [0-9a-f-]{36}`),
    );
  });

  test('tells the patient when the slot was just taken', async ({ bookingPage, appointments }) => {
    // Arrange through the API (fast), assert through the UI (what the user sees).
    const booking = aBooking();
    await appointments.book(booking);

    await bookingPage.book({ ...booking, patientName: 'Second Patient' });
    await expect(bookingPage.result).toHaveText('That time is already booked. Please choose another.');
  });

  test('flags a weekend date and moves focus to it', async ({ bookingPage }) => {
    await bookingPage.book(aBooking({ date: nextSaturday() }));
    await bookingPage.expectFieldInvalid('date', 'The clinic is closed on weekends');
    await expect(bookingPage.date).toBeFocused();
    await expect(bookingPage.result).toBeEmpty();
  });

  test('reports every required field when the form is submitted empty', async ({ bookingPage }) => {
    await bookingPage.bookButton.click();
    await bookingPage.expectFieldInvalid('patientName', 'Patient name is required');
    await bookingPage.expectFieldInvalid('dateOfBirth', /valid date/);
    await bookingPage.expectFieldInvalid('email', 'Enter a valid email address');
    await bookingPage.expectFieldInvalid('appointmentType', 'Choose an appointment type');
    await bookingPage.expectFieldInvalid('date', /valid date/);
    await bookingPage.expectFieldInvalid('time', 'Choose an available time');
    // Reason is optional, so it must not be flagged.
    await expect(bookingPage.errorFor('reason')).toBeEmpty();
  });

  test('clears old errors after the user fixes them', async ({ bookingPage }) => {
    const booking = aBooking({ email: 'not-an-email' });
    await bookingPage.book(booking);
    await bookingPage.expectFieldInvalid('email', 'Enter a valid email address');

    await bookingPage.book({ email: 'fixed@example.com' });
    await expect(bookingPage.errorFor('email')).toBeEmpty();
    await expect(bookingPage.result).toHaveText(/Appointment booked/);
  });

  test('disables the button while the booking is in flight', async ({ page, bookingPage }) => {
    // Hold the API response so the in-flight state can be observed.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route('**/api/appointments', async (route) => {
      await gate;
      await route.continue();
    });

    await bookingPage.fill(aBooking());
    await bookingPage.bookButton.click();
    await expect(page.getByRole('button', { name: 'Booking…' })).toBeDisabled();

    release();
    await expect(bookingPage.bookButton).toBeEnabled();
    await expect(bookingPage.result).toHaveText(/Appointment booked/);
  });

  test('shows a friendly error when the booking API is down', async ({ page, bookingPage }) => {
    await page.route('**/api/appointments', (route) => route.abort('failed'));
    await bookingPage.book(aBooking());
    await expect(bookingPage.result).toHaveText('Something went wrong. Please try again.');
  });
});
