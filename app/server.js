// Demo clinic appointment-booking app used as the system under test.
// Zero dependencies: plain Node http server with an in-memory store.
// Run: node app/server.js   (PORT env var, default 3000)
'use strict';

const http = require('node:http');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3000;
const appointments = new Map();
/** Index of booked slots: "date|time|type" -> appointment id. */
const bookedSlots = new Map();

const APPOINTMENT_TYPES = ['annual-physical', 'follow-up', 'telehealth'];
const MAX_DAYS_AHEAD = 90;
const MAX_REASON_LENGTH = 500;

/** Half-hour slots from 09:00 to 16:30. */
const TIME_SLOTS = [];
for (let h = 9; h < 17; h++) {
  for (const m of ['00', '30']) TIME_SLOTS.push(`${String(h).padStart(2, '0')}:${m}`);
}

/** Parse YYYY-MM-DD as a local calendar date; returns null if not a real date. */
function parseDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Rejects rollovers such as 2026-02-30 -> March 2.
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) {
    return null;
  }
  return d;
}

function startOfToday(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function daysBetween(a, b) {
  return Math.round((b - a) / 86_400_000);
}

/** Returns a list of {field, message}; empty list means valid. */
function validateBooking(body, now = new Date()) {
  if (!body || typeof body !== 'object') {
    return [{ field: 'body', message: 'Request body must be a JSON object' }];
  }
  const errors = [];
  const today = startOfToday(now);

  if (!body.patientName || String(body.patientName).trim().length < 2) {
    errors.push({ field: 'patientName', message: 'Patient name is required' });
  }

  const dob = parseDate(body.dateOfBirth);
  if (!dob) {
    errors.push({ field: 'dateOfBirth', message: 'Date of birth must be a valid date (YYYY-MM-DD)' });
  } else if (dob > today) {
    errors.push({ field: 'dateOfBirth', message: 'Date of birth cannot be in the future' });
  } else if (today.getFullYear() - dob.getFullYear() > 120) {
    errors.push({ field: 'dateOfBirth', message: 'Date of birth is too far in the past' });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email || ''))) {
    errors.push({ field: 'email', message: 'Enter a valid email address' });
  }

  if (!APPOINTMENT_TYPES.includes(body.appointmentType)) {
    errors.push({ field: 'appointmentType', message: 'Choose an appointment type' });
  }

  const date = parseDate(body.date);
  if (!date) {
    errors.push({ field: 'date', message: 'Appointment date must be a valid date (YYYY-MM-DD)' });
  } else {
    const ahead = daysBetween(today, date);
    if (ahead < 1) {
      errors.push({ field: 'date', message: 'Appointments must be booked at least one day ahead' });
    } else if (ahead > MAX_DAYS_AHEAD) {
      errors.push({ field: 'date', message: `Appointments can be booked up to ${MAX_DAYS_AHEAD} days ahead` });
    } else if (date.getDay() === 0 || date.getDay() === 6) {
      errors.push({ field: 'date', message: 'The clinic is closed on weekends' });
    }
  }

  if (!TIME_SLOTS.includes(body.time)) {
    errors.push({ field: 'time', message: 'Choose an available time' });
  }

  if (body.reason !== undefined && String(body.reason).length > MAX_REASON_LENGTH) {
    errors.push({ field: 'reason', message: `Reason must be ${MAX_REASON_LENGTH} characters or fewer` });
  }
  return errors;
}

const slotKey = (b) => `${b.date}|${b.time}|${b.appointmentType}`;

function createAppointment(body) {
  const appointment = {
    id: randomUUID(),
    status: 'booked',
    patientName: String(body.patientName).trim(),
    // Data minimization: date of birth is used for validation only, never returned.
    email: String(body.email),
    appointmentType: body.appointmentType,
    date: body.date,
    time: body.time,
    reason: body.reason ? String(body.reason) : '',
    createdAt: new Date().toISOString(),
  };
  appointments.set(appointment.id, appointment);
  bookedSlots.set(slotKey(appointment), appointment.id);
  return appointment;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(data === undefined ? '' : JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e5) reject(new Error('too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('invalid json'));
      }
    });
  });
}

const bookingHtml = fs.readFileSync(path.join(__dirname, 'public', 'book.html'));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/book')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(bookingHtml);
  }

  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/api/health') {
    return sendJson(res, 200, { status: 'ok' });
  }

  if (req.method === 'GET' && url.pathname === '/api/slots') {
    return sendJson(res, 200, { types: APPOINTMENT_TYPES, times: TIME_SLOTS, maxDaysAhead: MAX_DAYS_AHEAD });
  }

  if (req.method === 'POST' && url.pathname === '/api/appointments') {
    let body;
    try {
      body = await readJson(req);
    } catch {
      return sendJson(res, 400, { errors: [{ field: 'body', message: 'Request body must be valid JSON' }] });
    }
    const errors = validateBooking(body);
    if (errors.length) return sendJson(res, 422, { errors });
    if (bookedSlots.has(slotKey(body))) {
      return sendJson(res, 409, { error: 'slot_unavailable', message: 'That time is already booked. Please choose another.' });
    }
    return sendJson(res, 201, createAppointment(body));
  }

  const match = /^\/api\/appointments\/([\w-]+)$/.exec(url.pathname);
  if (match) {
    const appt = appointments.get(match[1]);
    if (!appt) return sendJson(res, 404, { error: 'Appointment not found' });
    if (req.method === 'GET') return sendJson(res, 200, appt);
    if (req.method === 'DELETE') {
      if (appt.status !== 'cancelled') {
        appt.status = 'cancelled';
        bookedSlots.delete(slotKey(appt)); // frees the slot for someone else
      }
      res.writeHead(204);
      return res.end();
    }
  }

  sendJson(res, 404, { error: 'Not found' });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Demo clinic booking app listening on http://localhost:${PORT}`));
}

module.exports = { server, validateBooking, parseDate, TIME_SLOTS, APPOINTMENT_TYPES };
