import type { APIRequestContext, APIResponse } from '@playwright/test';
import type { BookingRequest } from '../data/bookings';

export interface Appointment {
  id: string;
  status: 'booked' | 'cancelled';
  patientName: string;
  email: string;
  appointmentType: string;
  date: string;
  time: string;
  reason: string;
  createdAt: string;
}

export interface ValidationError {
  field: string;
  message: string;
}

/** Thin typed client over the appointments API, so tests read like business steps. */
export class AppointmentsClient {
  constructor(private readonly request: APIRequestContext) {}

  create(body: Partial<BookingRequest> | Record<string, unknown>): Promise<APIResponse> {
    return this.request.post('/api/appointments', { data: body });
  }

  /** Book and return the appointment, failing loudly if the setup booking didn't work. */
  async book(body: BookingRequest): Promise<Appointment> {
    const res = await this.create(body);
    if (res.status() !== 201) throw new Error(`Setup booking failed: ${res.status()} ${await res.text()}`);
    return res.json();
  }

  createRaw(raw: string): Promise<APIResponse> {
    return this.request.post('/api/appointments', {
      // Buffer, so Playwright sends the bytes as-is instead of JSON-encoding the string.
      data: Buffer.from(raw),
      headers: { 'Content-Type': 'application/json' },
    });
  }

  get(id: string): Promise<APIResponse> {
    return this.request.get(`/api/appointments/${id}`);
  }

  cancel(id: string): Promise<APIResponse> {
    return this.request.delete(`/api/appointments/${id}`);
  }

  slots(): Promise<APIResponse> {
    return this.request.get('/api/slots');
  }

  health(): Promise<APIResponse> {
    return this.request.get('/api/health');
  }
}
