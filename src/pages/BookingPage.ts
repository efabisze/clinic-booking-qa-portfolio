import { expect, type Locator, type Page } from '@playwright/test';
import type { BookingRequest } from '../data/bookings';

export type Field = 'patientName' | 'dateOfBirth' | 'email' | 'appointmentType' | 'date' | 'time' | 'reason';

/** Page Object for the booking form. Locators use accessible roles/labels, not CSS. */
export class BookingPage {
  readonly page: Page;
  readonly patientName: Locator;
  readonly dateOfBirth: Locator;
  readonly email: Locator;
  readonly appointmentType: Locator;
  readonly date: Locator;
  readonly time: Locator;
  readonly reason: Locator;
  readonly bookButton: Locator;
  readonly result: Locator;

  constructor(page: Page) {
    this.page = page;
    this.patientName = page.getByLabel('Patient name');
    this.dateOfBirth = page.getByLabel('Date of birth');
    this.email = page.getByLabel('Email');
    this.appointmentType = page.getByLabel('Appointment type');
    // exact: "Date of birth (YYYY-MM-DD)" also contains "Date".
    this.date = page.getByLabel('Date (YYYY-MM-DD)', { exact: true });
    this.time = page.getByLabel('Time');
    this.reason = page.getByLabel('Reason for visit');
    this.bookButton = page.getByRole('button', { name: 'Book appointment' });
    this.result = page.getByRole('status');
  }

  async goto() {
    await this.page.goto('/book');
    await expect(this.page.getByRole('heading', { name: 'Book an appointment' })).toBeVisible();
    // Time options load from the API; wait so selectOption never races them.
    await expect(this.time.locator('option')).toHaveCount(17);
  }

  async fill(booking: Partial<BookingRequest>) {
    if (booking.patientName !== undefined) await this.patientName.fill(booking.patientName);
    if (booking.dateOfBirth !== undefined) await this.dateOfBirth.fill(booking.dateOfBirth);
    if (booking.email !== undefined) await this.email.fill(booking.email);
    if (booking.appointmentType !== undefined) await this.appointmentType.selectOption(booking.appointmentType);
    if (booking.date !== undefined) await this.date.fill(booking.date);
    if (booking.time !== undefined) await this.time.selectOption(booking.time);
    if (booking.reason !== undefined) await this.reason.fill(booking.reason);
  }

  async book(booking: Partial<BookingRequest>) {
    await this.fill(booking);
    await this.bookButton.click();
  }

  /** The error message shown under a field (linked via aria-describedby). */
  errorFor(field: Field): Locator {
    return this.page.locator(`#${field}-error`);
  }

  async expectFieldInvalid(field: Field, message: string | RegExp) {
    await expect(this.page.locator(`#${field}`)).toHaveAttribute('aria-invalid', 'true');
    await expect(this.errorFor(field)).toHaveText(message);
  }
}
