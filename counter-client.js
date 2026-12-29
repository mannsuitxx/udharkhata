'use strict';
const words = {
  en: [
    'Your name',
    '10-digit mobile',
    'Not you?',
    'Amount',
    'Item (optional)',
    'Send to shop',
    'No payment will be taken.',
    'Waiting for approval',
    'Approved',
    'Rejected',
    'Expired',
    'New request',
    'Offline. Request NOT sent.',
    'Retry',
    'Check your connection and retry with the same request.',
    'QR unavailable. Ask the shop.',
    'Please wait a minute.',
    'Check your details and amount.',
    'You requested',
    'Checking delivery. Do not send again.',
    'Reconnect to check status.',
    'Maximum',
  ],
  gu: [
    'તમારું નામ',
    '૧૦ અંકનો મોબાઇલ નંબર',
    'તમે નથી?',
    'રકમ',
    'વસ્તુ (વૈકલ્પિક)',
    'દુકાનને મોકલો',
    'કોઈ ચુકવણી થશે નહીં.',
    'મંજૂરીની રાહ જુઓ',
    'મંજૂર થયું',
    'નકાર્યું',
    'સમય પૂરો થયો',
    'નવી વિનંતી',
    'ઇન્ટરનેટ નથી. વિનંતી મોકલાઈ નથી.',
    'ફરી પ્રયાસ કરો',
    'ઇન્ટરનેટ તપાસો અને એ જ વિનંતી ફરી મોકલો.',
    'QR ઉપલબ્ધ નથી. દુકાનદારને પૂછો.',
    'એક મિનિટ રાહ જુઓ.',
    'વિગતો અને રકમ તપાસો.',
    'તમારી વિનંતી',
    'તપાસ થઈ રહી છે. ફરી મોકલશો નહીં.',
    'સ્થિતિ જોવા ફરી જોડાઓ.',
    'મહત્તમ',
  ],
  hi: [
    'आपका नाम',
    '10 अंकों का मोबाइल नंबर',
    'आप नहीं हैं?',
    'रकम',
    'सामान (वैकल्पिक)',
    'दुकान को भेजें',
    'कोई भुगतान नहीं होगा।',
    'मंज़ूरी का इंतज़ार है',
    'मंज़ूर हुआ',
    'अस्वीकार हुआ',
    'समय समाप्त',
    'नया अनुरोध',
    'इंटरनेट नहीं है। अनुरोध नहीं भेजा गया।',
    'फिर कोशिश करें',
    'इंटरनेट जाँचें और वही अनुरोध फिर भेजें।',
    'QR उपलब्ध नहीं है। दुकानदार से पूछें।',
    'एक मिनट रुकें।',
    'जानकारी और रकम जाँचें।',
    'आपका अनुरोध',
    'जाँच हो रही है। दोबारा न भेजें।',
    'स्थिति देखने के लिए फिर जुड़ें।',
    'अधिकतम',
  ],
};
const $ = (s) => document.querySelector(s),
  form = $('form'),
  lang = $('#lang'),
  amount = $('#amount'),
  token = location.hash.slice(1);
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
const cache = new Map();
function load(k) {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return cache.get(k);
  }
}
function save(k, v) {
  cache.set(k, v);
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* Session memory only */
  }
}
let scope,
  profile,
  pending,
  result,
  timer,
  warning,
  retry,
  busy = false;
lang.value =
  load('counter.lang') ||
  (['gu', 'hi'].includes(navigator.language.slice(0, 2)) ? navigator.language.slice(0, 2) : 'en');
function paint() {
  const t = words[lang.value];
  document.documentElement.lang = lang.value;
  $('#purpose').textContent = {
    en: 'Request udhaar',
    gu: 'ઉધાર માટે વિનંતી',
    hi: 'उधार का अनुरोध',
  }[lang.value];
  document.querySelectorAll('[data-i]').forEach((el) => (el.textContent = t[el.dataset.i]));
  $('#msg').textContent = t[warning] || '';
  $('#retry').hidden = !retry;
  showAmount();
  if (result) {
    $('#status').dataset.state = result.status;
    $('#symbol').textContent = { pending: '◷', approved: '✓', rejected: '×', expired: '–' }[
      result.status
    ];
    $('#value').textContent = '₹' + result.amount;
    $('h2').textContent = t[{ pending: 7, approved: 8, rejected: 9, expired: 10 }[result.status]];
    $('#status p').textContent =
      result.amount !== result.requested ? t[18] + ' ₹' + result.requested : '';
  }
  if (amount.max) $('[for=amount]').textContent = t[3] + ' · ' + t[21] + ' ₹' + amount.max;
}
lang.onchange = () => {
  save('counter.lang', lang.value);
  paint();
};
function message(i, fn) {
  warning = i;
  retry = fn;
  paint();
}
$('#retry').onclick = () => retry?.();
async function api(data) {
  const res = await fetch('/api/counter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(14000),
  });
  if (!res.ok) throw res.status;
  return res.json();
}
function identity() {
  $('#identity').hidden = !!profile;
  $('#who').hidden = !profile;
  $('#name').value = profile?.name || '';
  $('#phone').value = profile?.phone || '';
  $('#who b').textContent = profile ? profile.name + ' · ••••••' + profile.phone.slice(-4) : '';
}
$('#who button').onclick = () => {
  profile = null;
  save(scope, null);
  identity();
  $('#name').focus();
};
function showAmount() {
  const value = amount.value && amount.validity.valid ? ' · ₹' + amount.value : '';
  $('.primary').textContent = words[lang.value][5] + value;
}
$('#phone').oninput = (e) => {
  const field = e.target;
  const digits = field.value
    .normalize('NFKC')
    .replace(/[૦-૯०-९]/g, (d) => String((d.charCodeAt(0) % 16) - 6))
    .replace(/[^0-9]/g, '');
  field.value = digits.replace(/^(?:0091|91|0)(?=\d{10}$)/, '');
};
function mark() {
  showAmount();
  document
    .querySelectorAll('nav button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === '₹' + amount.value)));
}
amount.oninput = mark;
document.querySelectorAll('nav button').forEach(
  (b) =>
    (b.onclick = () => {
      amount.value = b.textContent.slice(1);
      mark();
    }),
);
function show(data) {
  if (!pending.sent) {
    profile = { name: pending.name, phone: pending.phone, device: pending.device };
    save(scope, profile);
  }
  result = data;
  form.hidden = true;
  $('#status').hidden = false;
  message();
  pending = { receipt: pending.receipt, sent: true };
  save(scope + '.receipt', pending);
  if (data.status === 'pending') timer = setTimeout(check, 4000);
}
async function check() {
  const current = pending;
  try {
    const data = await api({ op: 'status', receipt: current.receipt });
    if (current !== pending) return;
    if (data.status === 'missing') {
      message(14, current.sent ? check : send);
      return;
    }
    show(data);
  } catch {
    if (current === pending) {
      message(20);
      timer = setTimeout(check, 6000);
    }
  }
}
$('#another').onclick = () => {
  clearTimeout(timer);
  pending = result = null;
  save(scope + '.receipt', null);
  form.reset();
  identity();
  mark();
  form.hidden = false;
  $('fieldset').disabled = false;
  $('#status').hidden = true;
  message();
};
async function send() {
  if (busy) return;
  if (!navigator.onLine) {
    message(pending ? 19 : 12, pending ? check : () => form.requestSubmit());
    return;
  }
  busy = true;
  $('fieldset').disabled = true;
  message(19);
  try {
    const data = await api({ ...pending, token, op: 'send' });
    show(data);
  } catch (e) {
    if ([400, 410, 429].includes(e)) {
      pending = null;
      save(scope + '.receipt', null);
      $('fieldset').disabled = false;
      form.hidden = false;
      message({ 400: 17, 410: 15, 429: 16 }[e], () => form.requestSubmit());
    } else message(19, check);
  } finally {
    busy = false;
  }
}
form.onsubmit = (e) => {
  e.preventDefault();
  if (busy || pending) return;
  if (!navigator.onLine) {
    message(12, () => form.requestSubmit());
    return;
  }
  const name = $('#name').value.trim(),
    phone = $('#phone').value;
  if (!name) {
    message(17);
    return;
  }
  pending = {
    receipt: random(),
    device: profile?.device || random(),
    name,
    phone,
    amount: Number(amount.value),
    item: $('#item').value,
  };
  save(scope + '.receipt', pending);
  send();
};
async function start() {
  message();
  try {
    const info = await api({ op: 'info', token });
    scope = 'counter.' + info.scope;
    $('#shop').textContent = info.name;
    amount.max = info.maximum;
    document
      .querySelectorAll('nav button')
      .forEach((b) => (b.disabled = Number(b.textContent.slice(1)) > info.maximum));
    profile = load(scope);
    identity();
    pending = load(scope + '.receipt');
    if (pending) {
      message(19);
      await check();
    } else {
      form.hidden = false;
      paint();
    }
  } catch (e) {
    message(e === 410 ? 15 : !navigator.onLine ? 12 : 14, start);
  }
}
start();
