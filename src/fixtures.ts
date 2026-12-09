import { test as base } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { BookingPage } from './pages/BookingPage';
import { AppointmentsClient } from './api/AppointmentsClient';

interface Fixtures {
  bookingPage: BookingPage;
  appointments: AppointmentsClient;
  /** Axe scanner preconfigured for WCAG 2.1 A/AA rules. */
  makeAxeBuilder: () => AxeBuilder;
}

/** Custom fixtures: tests ask for what they need instead of building it themselves. */
export const test = base.extend<Fixtures>({
  bookingPage: async ({ page }, use) => {
    await use(new BookingPage(page));
  },
  appointments: async ({ request }, use) => {
    await use(new AppointmentsClient(request));
  },
  makeAxeBuilder: async ({ page }, use) => {
    await use(() => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']));
  },
});

export { expect } from '@playwright/test';
