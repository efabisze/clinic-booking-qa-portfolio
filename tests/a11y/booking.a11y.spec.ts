import { test, expect } from '../../src/fixtures';
import { aBooking } from '../../src/data/bookings';
import type { Result } from 'axe-core';

/** Compact, readable summary of axe violations for failure messages. */
function summarize(violations: Result[]) {
  return violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test.describe('Booking accessibility (WCAG 2.1 AA)', () => {
  test.beforeEach(async ({ bookingPage }) => {
    await bookingPage.goto();
  });

  test('initial page has no automatically detectable violations', async ({ makeAxeBuilder }) => {
    const { violations } = await makeAxeBuilder().analyze();
    expect(summarize(violations)).toEqual([]);
  });

  test('page stays accessible while showing validation errors', async ({ bookingPage, makeAxeBuilder }) => {
    await bookingPage.bookButton.click();
    await bookingPage.expectFieldInvalid('email', 'Enter a valid email address');
    const { violations } = await makeAxeBuilder().analyze();
    expect(summarize(violations)).toEqual([]);
  });

  test('page stays accessible after a confirmed booking', async ({ bookingPage, makeAxeBuilder }) => {
    await bookingPage.book(aBooking());
    await expect(bookingPage.result).toHaveText(/Appointment booked/);
    const { violations } = await makeAxeBuilder().analyze();
    expect(summarize(violations)).toEqual([]);
  });

  // Checks axe can't do: things a screen-reader or keyboard user relies on.
  test('errors are announced: each invalid field points to its message', async ({ page, bookingPage }) => {
    await bookingPage.book(aBooking({ email: 'nope' }));
    const email = page.getByRole('textbox', { name: 'Email' });
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription('Enter a valid email address');
  });

  test('booking result is in a live region so screen readers announce it', async ({ bookingPage }) => {
    await expect(bookingPage.result).toHaveAttribute('aria-live', 'polite');
  });

  test('form can be completed with the keyboard only', async ({ page, bookingPage }) => {
    const b = aBooking();
    await bookingPage.patientName.focus();
    await page.keyboard.type(b.patientName);
    await page.keyboard.press('Tab');
    await page.keyboard.type(b.dateOfBirth);
    await page.keyboard.press('Tab');
    await page.keyboard.type(b.email);
    await page.keyboard.press('Tab');
    await expect(bookingPage.appointmentType).toBeFocused();
    await bookingPage.appointmentType.selectOption(b.appointmentType); // keyboard-selectable native <select>
    await page.keyboard.press('Tab');
    await page.keyboard.type(b.date);
    await page.keyboard.press('Tab');
    await expect(bookingPage.time).toBeFocused();
    await bookingPage.time.selectOption(b.time);
    await page.keyboard.press('Tab');
    await expect(bookingPage.reason).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(bookingPage.bookButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(bookingPage.result).toHaveText(/Appointment booked/);
  });
});
