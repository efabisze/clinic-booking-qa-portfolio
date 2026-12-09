// k6 load test for the appointments API.
// Run:  k6 run perf/booking-load.js
//       BASE_URL=http://demo-app:3000 k6 run perf/booking-load.js   (inside Docker Compose)
// Only ever point this at the local demo app, never at a site you don't own.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

const bookingDuration = new Trend('booking_create_duration', true);
const businessErrors = new Rate('business_errors');
const slotConflicts = new Counter('slot_conflicts');

// Under real load, patients race for the same slot. A 409 "slot taken" is a
// correct answer, not a failure, so tell k6 which statuses are expected.
http.setResponseCallback(http.expectedStatuses(200, 201, 204, 409));

export const options = {
  scenarios: {
    // Booking traffic that ramps up, holds, then ramps down.
    booking_traffic: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 10 },
        { duration: '30s', target: 25 },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  // The run fails (non-zero exit, red CI job) if any threshold is broken.
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300', 'p(99)<800'],
    booking_create_duration: ['p(95)<250'],
    business_errors: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

const TYPES = ['annual-physical', 'follow-up', 'telehealth'];
const TIMES = [];
for (let h = 9; h < 17; h++) for (const m of ['00', '30']) TIMES.push(`${String(h).padStart(2, '0')}:${m}`);

function randomWeekday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1 + Math.floor(Math.random() * 85));
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const headers = { 'Content-Type': 'application/json' };

export default function () {
  let id;

  group('book appointment', () => {
    const payload = JSON.stringify({
      patientName: `Load Patient ${__VU}-${__ITER}`,
      dateOfBirth: '1980-01-01',
      email: `load${__VU}@example.com`,
      appointmentType: pick(TYPES),
      date: randomWeekday(),
      time: pick(TIMES),
      reason: 'Load test',
    });
    const res = http.post(`${BASE_URL}/api/appointments`, payload, { headers, tags: { name: 'POST /api/appointments' } });
    bookingDuration.add(res.timings.duration);

    if (res.status === 409) {
      slotConflicts.add(1);
      const ok = check(res, { 'conflict explains itself': (r) => r.json('error') === 'slot_unavailable' });
      businessErrors.add(!ok);
      return;
    }
    const ok = check(res, {
      'status is 201': (r) => r.status === 201,
      'appointment booked': (r) => r.json('status') === 'booked',
      'date of birth not returned': (r) => !r.body.includes('1980-01-01'),
    });
    businessErrors.add(!ok);
    if (res.status === 201) id = res.json('id');
  });

  group('read and sometimes cancel', () => {
    if (!id) return;
    // Group the dynamic URL under one name so metrics don't explode per id.
    const res = http.get(`${BASE_URL}/api/appointments/${id}`, { tags: { name: 'GET /api/appointments/:id' } });
    check(res, { 'read back 200': (r) => r.status === 200 && r.json('id') === id });

    if (Math.random() < 0.2) {
      const del = http.del(`${BASE_URL}/api/appointments/${id}`, null, { tags: { name: 'DELETE /api/appointments/:id' } });
      check(del, { 'cancel 204': (r) => r.status === 204 });
    }
  });

  sleep(Math.random() * 0.5 + 0.5); // think time between bookings
}

export function handleSummary(data) {
  const p95 = data.metrics.http_req_duration.values['p(95)'];
  const reqs = data.metrics.http_reqs.values.count;
  const failed = data.metrics.http_req_failed.values.rate;
  const conflicts = data.metrics.slot_conflicts ? data.metrics.slot_conflicts.values.count : 0;
  const md =
    `## k6 load test summary\n\n` +
    `| Metric | Value |\n|---|---|\n` +
    `| Requests | ${reqs} |\n` +
    `| Failed requests | ${(failed * 100).toFixed(2)}% |\n` +
    `| Slot conflicts handled (409) | ${conflicts} |\n` +
    `| p95 response time | ${p95.toFixed(1)} ms |\n`;
  return {
    stdout: md,
    'perf/results/summary.json': JSON.stringify(data, null, 2),
    'perf/results/summary.md': md,
  };
}
