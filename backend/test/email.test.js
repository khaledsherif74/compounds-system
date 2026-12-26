const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const config = require('../src/config/env');
const { viewOf, renderEmail } = require('../src/utils/email');

const site = { name: 'Ethmar', subdomain: 'ethmar' };
const now = new Date('2026-12-26T08:40:00Z');
const make = mail => renderEmail(site, viewOf(mail, now));
config.frontendUrl = 'https://app.example.com';

test('car approved: compound name, plate in Arabic digits, button to the cars of this compound', () => {
  const { html, text, attachments } = make({
    kind: 'REQUEST_DECIDED',
    name: 'Mohamed',
    data: { what: 'NEW_CAR', approved: true, subject: 'د هـ و 5678' },
  });
  for (const part of ['Ethmar', 'Hello Mohamed,', 'Your car was approved', 'مرحبًا Mohamed،', 'تمت الموافقة على سيارتك', 'Open my cars · فتح سياراتي', '٥٦٧٨', 'د هـ و', 'href="https://app.example.com/ethmar/vehicles"', '26/12/2026, 10:40'])
    assert.ok(html.includes(part), part);
  assert.ok(text.includes('https://app.example.com/ethmar/vehicles'));
  assert.ok(attachments.every(a => fs.existsSync(a.path)), 'the logo file exists');
});

test('manager alert: "Label: value" lines become rows, the plate is drawn once, the button opens the event', () => {
  const { html } = make({
    title: 'Blocked plate at Main',
    lines: ['Plate: أ ب ج 123', 'Gate: Main', 'Time: 2026-12-26T08:40:00.000Z'],
    data: { type: 'BLOCKED_PLATE', plate: 'أ ب ج 123', logId: 'l1' },
  });
  assert.ok(html.includes('/access-logs/l1'));
  assert.ok(html.includes('26/12/2026, 10:40'));
  assert.ok(!html.includes('>Plate<') && !html.includes('>Date<'));
});

test('text typed by people cannot add HTML, and an unknown kind still gives a full email', () => {
  const { html } = make({ title: 'Help from <b>x</b>', lines: ['<script>alert(1)</script>\nline 2'], data: undefined });
  assert.ok(!html.includes('<script>') && !html.includes('<b>x</b>'));
  assert.ok(html.includes('&lt;script&gt;') && html.includes('<br>line 2'));
  assert.ok(html.includes('Powered by'));
});

test('every email of the system has Arabic: title and button', () => {
  const d = { by: 'A', name: 'B', unit: 'U', gate: 'G', times: 3, added: 2, title: 'x', what: 'NEW_CAR', plate: 'أ 1' };
  const staff = ['NEW_CAR', 'CAR_EDIT', 'CAR_REMOVE', 'MORE_CARS', 'PHONE_CHANGE', 'MORE_PEOPLE', 'SIGNUP', 'NEW_PERSON', 'BLOCKED_PLATE', 'UNKNOWN_CAR', 'EMPLOYEE_HOURS', 'MACHINE_OFFLINE', 'MACHINE_HOT', 'CAMERA_STOPPED', 'EMERGENCY_OPEN', 'EMERGENCY_CLOSED', 'IMPORT_DONE'];
  const { KINDS } = require('../src/services/notification.service');
  const mails = [
    ...staff.map(type => ({ title: 'T', lines: [], data: { ...d, type } })),
    // car in / out has no email; a news title stays as written
    ...KINDS.filter(k => !['CAR_MOVED', 'NEWS'].includes(k)).map(kind => ({ kind, data: d })),
  ];
  for (const mail of mails) {
    const view = viewOf(mail, now);
    const which = mail.kind ?? mail.data.type;
    assert.match(view.title[1] ?? '', /[\u0621-\u064A]/, which);
    assert.match(view.button[1] ?? '', /[\u0621-\u064A]/, which);
    assert.ok(!/undefined/.test(make(mail).html), which);
  }
});
