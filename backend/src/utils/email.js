const config = require('../config/env');

const escapeHtml = value =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

// Compounds with their own logo, by subdomain (small copies of the logos in the frontend).
const LOGOS = new Map([['ethmar', 'ethmar.png']]);
const logoOf = site =>
  require.resolve(`../assets/email/${LOGOS.get(site?.subdomain) ?? 'elhelb.png'}`);

const TONES = {
  good: ['#E4F4EB', '#165A3E'],
  bad: ['#FCEBEB', '#8F2323'],
  wait: ['#FAEEDA', '#6B430A'],
  info: ['#EAF0F8', '#1E4470'],
};

const FOOT_RESIDENT = {
  en: 'You can change which emails you get on the Notifications page.',
  ar: 'يمكنك اختيار الرسائل التي تصلك من صفحة الإشعارات.',
};
const FOOT_STAFF = {
  en: 'You get this because of the Notification settings of your compound.',
  ar: 'تصلك هذه الرسالة حسب إعدادات الإشعارات في الكمبوند.',
};

// Every text is [English, Arabic].
const LABELS = {
  Guest: 'الضيف',
  Unit: 'الوحدة',
  Gate: 'البوابة',
  Name: 'الاسم',
  Car: 'السيارة',
  Month: 'الشهر',
  Date: 'التاريخ',
  Time: 'الوقت',
  Request: 'الطلب',
  Reason: 'السبب',
  Why: 'السبب',
  Plate: 'اللوحة',
  Phone: 'الهاتف',
  Note: 'ملاحظة',
  From: 'من',
  By: 'بواسطة',
  'Added by': 'أضافه',
  Added: 'تمت الإضافة',
  File: 'الملف',
  'Work hours': 'ساعات العمل',
};

const WAITING = ['Waiting for you', 'بانتظارك'];
const GATE_ALERT = ['Gate alert', 'تنبيه بوابة'];
const PROBLEM = ['Problem', 'مشكلة'];
const OPEN_EVENT = ['Open the gate event', 'فتح حدث البوابة'];
const OPEN_GATES = ['Open gates', 'فتح البوابات'];
const cars = title => ['wait', WAITING, '/vehicles', ['Open cars', 'فتح السيارات'], title];
const owners = title => ['wait', WAITING, '/owners', ['Open owners', 'فتح الملاك'], title];
// Alerts for managers, by data.type: tone, label, page, button, Arabic title.
const STAFF = {
  NEW_CAR: cars(() => 'سيارة جديدة بانتظار الموافقة'),
  CAR_EDIT: cars(d => `طلب ${d.by} تعديل سيارة`),
  CAR_REMOVE: cars(d => `طلب ${d.by} حذف سيارة`),
  MORE_CARS: cars(d => `طلب ${d.by} زيادة عدد السيارات`),
  PHONE_CHANGE: owners(d => `طلب ${d.by} تغيير رقم الهاتف`),
  MORE_PEOPLE: owners(d => `طلب ${d.by} أماكن إضافية للأسرة`),
  SIGNUP: owners(d => `مالك جديد بانتظار الموافقة: ${d.name}`),
  NEW_PERSON: [
    'wait',
    WAITING,
    '/units',
    ['Check the ID', 'فحص الهوية'],
    d => `شخص جديد بانتظار فحص الهوية: ${d.name} (${d.unit})`,
  ],
  BLOCKED_PLATE: ['bad', GATE_ALERT, '/access-logs', OPEN_EVENT, d => `لوحة محظورة عند ${d.gate}`],
  UNKNOWN_CAR: [
    'bad',
    GATE_ALERT,
    '/access-logs',
    OPEN_EVENT,
    d => `رُفضت سيارة غير معروفة ${d.times} مرات عند ${d.gate}`,
  ],
  EMPLOYEE_HOURS: [
    'wait',
    GATE_ALERT,
    '/access-logs',
    OPEN_EVENT,
    d => `دخل موظف خارج ساعات العمل عند ${d.gate}`,
  ],
  MACHINE_OFFLINE: ['bad', PROBLEM, '/gates', OPEN_GATES, () => 'جهاز البوابة غير متصل'],
  MACHINE_HOT: ['bad', PROBLEM, '/gates', OPEN_GATES, () => 'حرارة جهاز البوابة مرتفعة'],
  CAMERA_STOPPED: ['bad', PROBLEM, '/gates', OPEN_GATES, () => 'توقفت الكاميرا عن قراءة اللوحات'],
  EMERGENCY_OPEN: ['bad', ['Emergency', 'طوارئ'], '/gates', OPEN_GATES, () => 'طوارئ: تم فتح كل البوابات'],
  EMERGENCY_CLOSED: [
    'good',
    ['Emergency over', 'انتهت الطوارئ'],
    '/gates',
    OPEN_GATES,
    () => 'انتهت الطوارئ: تم إغلاق كل البوابات',
  ],
  IMPORT_DONE: [
    'good',
    ['Finished', 'انتهى'],
    '/units',
    ['Open units', 'فتح الوحدات'],
    d => `انتهى الاستيراد: تمت إضافة ${d.added} وحدة`,
  ],
};

const DECIDED = {
  NEW_CAR: ['New car · سيارة جديدة', '/vehicles'],
  CAR_EDIT: ['Car edit · تعديل سيارة', '/vehicles'],
  CAR_REMOVE: ['Car removal · حذف سيارة', '/vehicles'],
  MORE_CARS: ['More cars · زيادة عدد السيارات', '/vehicles'],
  NEW_PERSON: ['New person · شخص جديد', '/household'],
  MORE_PEOPLE: ['More household places · أماكن إضافية للأسرة', '/household'],
  PHONE_CHANGE: ['Phone change · تغيير الهاتف', '/profile'],
};
const BUTTONS = {
  '/activity': ['Open notifications', 'فتح الإشعارات'],
  '/vehicles': ['Open my cars', 'فتح سياراتي'],
  '/household': ['Open family & staff', 'فتح الأسرة والعاملين'],
  '/profile': ['Open my profile', 'فتح ملفي'],
  '/community-news': ['Read the news', 'قراءة الخبر'],
};

// Emails for residents, by notification kind.
const RESIDENT = {
  GUEST_ARRIVED: d => ({
    tone: 'good',
    label: ['Arrived', 'وصل'],
    title: ['Your guest arrived', 'وصل ضيفك'],
    rows: [['Guest', d.name], ['Unit', d.unit], ['Gate', d.gate]],
  }),
  HOUSEHOLD_MOVED: d => {
    const maid = d.who === 'MAID';
    return {
      tone: 'info',
      label: d.out ? ['Left', 'خروج'] : ['Entered', 'دخول'],
      title: [
        `Your ${maid ? 'maid' : 'driver'} ${d.out ? 'left' : 'entered'}`,
        `${d.out ? 'خروج' : 'دخول'} ${maid ? 'العاملة' : 'السائق'}`,
      ],
      rows: [['Name', d.name], ['Unit', d.unit], ['Gate', d.gate]],
    };
  },
  CAR_BLOCKED: d => ({
    tone: d.blocked ? 'bad' : 'good',
    label: d.blocked ? ['Blocked', 'محظورة'] : ['Unblocked', 'أُلغي الحظر'],
    title: d.blocked
      ? ['Your car was blocked', 'تم حظر سيارتك']
      : ['Your car was unblocked', 'تم إلغاء حظر سيارتك'],
    intro: d.blocked
      ? ['Management blocked this car. The gates will refuse it.', 'حظرت الإدارة هذه السيارة. سترفضها البوابات.']
      : ['This car can use the gates again.', 'يمكن لهذه السيارة استخدام البوابات مرة أخرى.'],
    plate: d.plate,
    rows: [['Car', [d.brand, d.color].filter(Boolean).join(', ')]],
    page: '/vehicles',
  }),
  GUESTS_PAUSED: d => ({
    tone: d.paused ? 'bad' : 'good',
    label: d.paused ? ['Stopped', 'موقوفة'] : ['Allowed', 'مسموح'],
    title: d.paused
      ? ['Guest passes were stopped', 'تم إيقاف تصاريح الضيوف']
      : ['Guest passes are allowed again', 'تم السماح بتصاريح الضيوف مرة أخرى'],
    intro: d.paused
      ? ['Please contact management for more details.', 'يرجى التواصل مع الإدارة لمزيد من التفاصيل.']
      : null,
    rows: [['Unit', d.unit]],
  }),
  PAYMENT_RECORDED: d => ({
    tone: 'good',
    label: ['Recorded', 'تم التسجيل'],
    title: ['Your maintenance payment was recorded', 'تم تسجيل دفع الصيانة'],
    rows: [['Month', d.month]],
  }),
  // the news itself is shown as management wrote it
  NEWS: d => ({
    tone: 'info',
    label: ['News', 'أخبار'],
    title: [d.title],
    page: '/community-news',
  }),
  REQUEST_DECIDED: d => {
    const [what, page] = DECIDED[d.what] ?? ['Request · طلب', '/activity'];
    const isCar = page === '/vehicles' && d.subject;
    const newCar = d.what === 'NEW_CAR';
    return {
      tone: d.approved ? 'good' : 'bad',
      label: d.approved ? ['Approved', 'تمت الموافقة'] : ['Rejected', 'مرفوض'],
      title: [
        `Your ${newCar ? 'car' : 'request'} was ${d.approved ? 'approved' : 'rejected'}`,
        `${d.approved ? 'تمت الموافقة على' : 'تم رفض'} ${newCar ? 'سيارتك' : 'طلبك'}`,
      ],
      intro:
        newCar && d.approved
          ? ['It can now enter through the compound gates.', 'يمكنها الآن الدخول من بوابات الكمبوند.']
          : null,
      plate: isCar ? d.subject : null,
      rows: [
        ['Request', what],
        ['Name', isCar ? null : d.subject],
        ['Reason', d.reason],
      ],
      page,
    };
  },
};
RESIDENT.MAID_MOVED = RESIDENT.HOUSEHOLD_MOVED;
RESIDENT.DRIVER_MOVED = RESIDENT.HOUSEHOLD_MOVED;

const when = date =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: config.compoundTimeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
const niceTimes = text =>
  String(text).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, iso => when(iso));

// "Plate: x" lines become table rows; other lines stay as text.
const splitLines = lines => {
  const rows = [];
  const text = [];
  for (const line of lines) {
    const m = /^([A-Z][A-Za-z ]{1,24}): (.+)$/s.exec(line);
    if (m) rows.push([m[1], m[2]]);
    // the button replaces "Open Cars in the panel ..."
    else if (!/^Open .+ in the panel/.test(line)) text.push(line);
  }
  return { rows, intro: text.join('\n') };
};

// titleAr / introAr: the Arabic of an email that has no kind of its own.
const viewOf = ({ kind, data = {}, title, titleAr, lines = [], introAr, name }, now) => {
  const hello = view => {
    const [en, ar] = view.intro ?? [];
    return {
      ...view,
      intro: [
        [name && `Hello ${name},`, en].filter(Boolean).join('\n'),
        [name && `مرحبًا ${name}،`, ar].filter(Boolean).join('\n'),
      ],
    };
  };
  if (RESIDENT[kind]) {
    const view = RESIDENT[kind](data);
    const page = view.page ?? '/activity';
    return hello({
      page,
      button: BUTTONS[page],
      ...view,
      rows: [...(view.rows ?? []), ['Date', when(now)]],
      foot: FOOT_RESIDENT,
    });
  }
  const { rows, intro } = splitLines(lines);
  if (!STAFF[data.type]) return hello({ title: [title, titleAr], intro: [intro, introAr], rows });
  const [tone, label, page, button, arabicTitle] = STAFF[data.type];
  const plate = /[0-9٠-٩]/.test(data.plate ?? '') ? data.plate : null;
  return {
    tone,
    label,
    title: [plate ? title.replace(`: ${plate}`, '') : title, arabicTitle(data)],
    intro: [intro],
    plate,
    rows: [
      ...rows.filter(([key]) => !(plate && key === 'Plate')),
      ...(rows.some(([key]) => key === 'Time') ? [] : [['Date', when(now)]]),
    ],
    page: data.logId
      ? `/access-logs/${data.logId}`
      : data.unitId
        ? `/units/${data.unitId}`
        : page,
    button,
    foot: FOOT_STAFF,
  };
};

// Every compound opens at its own path: https://app.example.com/ethmar/vehicles
const pageUrl = (site, page) =>
  new URL(`/${site?.subdomain ?? config.adminSubdomain}${page}`, config.frontendUrl).toString();

const plateHtml = plate => {
  const digits = (plate.match(/[0-9٠-٩]/g) ?? [])
    .map(d => (d < '٠' ? '٠١٢٣٤٥٦٧٨٩'[d] : d))
    .join('');
  const letters = plate.replace(/[0-9٠-٩]/g, '').trim().replace(/\s+/g, ' ');
  return `
  <table role="presentation" dir="ltr" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:2px solid #141C18;border-radius:8px;border-collapse:separate;overflow:hidden">
    <tr>
      <td bgcolor="#1D4ED8" align="left" style="background:#1D4ED8;color:#ffffff;font-size:11px;font-weight:bold;letter-spacing:1px;padding:2px 10px">EGYPT</td>
      <td bgcolor="#1D4ED8" align="right" style="background:#1D4ED8;color:#ffffff;font-size:12px;font-weight:bold;padding:2px 10px">مصر</td>
    </tr>
    <tr>
      <td align="center" style="font-size:26px;font-weight:bold;letter-spacing:4px;color:#141C18;padding:4px 8px 6px 18px">${escapeHtml(digits)}</td>
      <td align="center" dir="rtl" style="font-size:26px;font-weight:bold;color:#141C18;padding:4px 18px 6px 8px">${escapeHtml(letters)}</td>
    </tr>
  </table>`;
};

const FONT = "font-family:'Segoe UI',Tahoma,Arial,sans-serif";
const paragraphs = text =>
  escapeHtml(niceTimes(text)).replace(/\r?\n/g, '<br>');

const renderEmail = (site, view) => {
  const name = escapeHtml(site?.name ?? 'Compound Management');
  const both = pair => (pair ?? []).filter(Boolean).map(escapeHtml).join(' · ');
  const [title, titleAr] = view.title;
  const [intro, introAr] = view.intro ?? [];
  const [after, afterAr] = view.after ?? [];
  const [bg, ink] = TONES[view.tone] ?? TONES.info;
  const rows = (view.rows ?? []).filter(([, value]) => value);
  const url = view.url ?? (view.page ? pageUrl(site, view.page) : null);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#EDF0EC">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#EDF0EC" style="background:#EDF0EC;${FONT}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:520px;background:#ffffff;border:1px solid #DDE3DC;border-radius:12px;border-collapse:separate;overflow:hidden">
<tr><td bgcolor="#0F3D2C" style="background:#0F3D2C;padding:16px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td><img src="cid:logo" width="44" height="44" alt="" style="display:block;border:0;border-radius:22px"></td>
    <td dir="auto" style="padding:0 12px;color:#ffffff;font-size:18px;font-weight:bold">${name}</td>
  </tr></table>
</td></tr>
<tr><td style="padding:26px 28px 28px;color:#141C18;font-size:15px;line-height:1.6">
  ${view.label ? `<span style="display:inline-block;background:${bg};color:${ink};border-radius:6px;padding:3px 10px;font-size:13px;font-weight:bold">${both(view.label)}</span>` : ''}
  <h1 dir="auto" style="margin:10px 0 6px;font-size:21px;line-height:1.35;color:#141C18">${escapeHtml(title)}</h1>
  ${intro ? `<p dir="auto" style="margin:0 0 16px">${paragraphs(intro)}</p>` : ''}
  ${titleAr ? `<h2 dir="rtl" lang="ar" align="right" style="margin:0 0 6px;padding-top:14px;border-top:1px solid #E7EBE6;font-size:21px;line-height:1.5;color:#141C18;text-align:right">${escapeHtml(titleAr)}</h2>` : ''}
  ${introAr ? `<p dir="rtl" lang="ar" align="right" style="margin:0 0 18px;text-align:right">${paragraphs(introAr)}</p>` : ''}
  ${view.plate ? plateHtml(view.plate) : ''}
  ${
    rows.length
      ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border-top:1px solid #E7EBE6;font-size:14px">${rows
          .map(
            ([key, value]) =>
              `<tr><td valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid #E7EBE6;color:#5C6962;white-space:nowrap">${escapeHtml(key)}</td><td dir="auto" align="center" style="padding:9px 0;border-bottom:1px solid #E7EBE6;color:#141C18;text-align:center">${paragraphs(value)}</td><td dir="rtl" lang="ar" valign="top" align="right" style="padding:9px 0 9px 12px;border-bottom:1px solid #E7EBE6;color:#5C6962;text-align:right;white-space:nowrap">${LABELS[key] ?? ''}</td></tr>`,
          )
          .join('')}</table>`
      : ''
  }
  ${url ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#1F7E57" style="background:#1F7E57;border-radius:8px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 24px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none">${both(view.button)}</a></td></tr></table>` : ''}
  ${after ? `<p style="margin:18px 0 0;font-size:13px;color:#5C6962">${paragraphs(after)}</p><p dir="rtl" lang="ar" align="right" style="margin:8px 0 0;font-size:13px;color:#5C6962;text-align:right">${paragraphs(afterAr)}</p>` : ''}
</td></tr>
<tr><td bgcolor="#F5F7F4" style="background:#F5F7F4;padding:14px 28px;color:#5C6962;font-size:12px;line-height:1.6">${view.foot ? `${view.foot.en}<br><span dir="rtl" lang="ar">${view.foot.ar}</span><br>` : ''}Powered by <b>Elhelb Smart Solutions</b></td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    title,
    intro ? niceTimes(intro) : null,
    titleAr ? `\n${titleAr}` : null,
    introAr || null,
    '',
    view.plate ? `Plate: ${view.plate}` : null,
    ...rows.map(([key, value]) => `${key}: ${niceTimes(value)}`),
    url ? `\n${view.button.join(' · ')}: ${url}` : null,
    after ? `\n${after}\n${afterAr}` : null,
    view.foot ? `\n${view.foot.en}\n${view.foot.ar}` : null,
    'Powered by Elhelb Smart Solutions',
  ]
    .filter(line => line !== null)
    .join('\n');
  return {
    html,
    text,
    attachments: [
      { filename: 'logo.png', path: logoOf(site), cid: 'logo', contentDisposition: 'inline' },
    ],
  };
};

module.exports = { viewOf, renderEmail, pageUrl };
