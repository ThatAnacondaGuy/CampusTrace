import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { card, cookieOf, DEVICE_KEY, TestServer } from './harness';

const s = new TestServer();
let student = '';
let staff = '';

before(async () => {
  await s.start();
  student = await s.loginStudent('main@dypvp.edu.in');
  staff = await s.loginStaff('SEC-MAIN', '482913');
});
after(() => s.stop());

async function readText(image: Buffer) {
  const worker = await createWorker('eng', 1, { cachePath: s.cwd });
  const { data } = await worker.recognize(image);
  await worker.terminate();
  return data.text;
}

const uploadedId = async (file: Buffer, fields = {}) => {
  const res = await s.upload(student, file, 'photo.jpg', fields);
  assert.equal(res.status, 201);
  return (await res.json()).assetId as string;
};

// --- Login -----------------------------------------------------------------

for (const [method, url] of [
  ['GET', '/api/claims/inventory'], ['POST', '/api/claims/found'], ['POST', '/api/claims/search'],
  ['POST', '/api/claims/6b323969fd7cb3551ea5a322/claim'], ['GET', '/api/claims/mine'], ['GET', '/api/claims/6b323969fd7cb3551ea5a322/image'],
]) {
  test(`${method} ${url} needs a login`, async () => {
    assert.equal((await fetch(s.url + url, { method })).status, 401);
  });
}

test('a made-up session cookie is refused', async () => {
  assert.equal((await s.get('/api/claims/inventory', 'ct_session=made-up')).status, 401);
});

test('a correct code logs the student in with a cookie scripts cannot read', async () => {
  const email = 'login@dypvp.edu.in';
  const res = await s.post('/api/auth/verify-otp', { email, otp: await s.requestCode(email) });
  assert.match(res.headers.getSetCookie()[0] || '', /HttpOnly.*SameSite=Strict/i);
  const me = await (await s.get('/api/auth/me', cookieOf(res))).json();
  assert.deepEqual(me, { role: 'STUDENT', id: email });
});

test('logging out ends the session on the server', async () => {
  const cookie = await s.loginStudent('logout@dypvp.edu.in');
  await s.post('/api/auth/logout', {}, { cookie });
  assert.equal((await s.get('/api/auth/me', cookie)).status, 401);
});

test('codes are six digits', async () => {
  assert.match(await s.requestCode('digits@dypvp.edu.in'), /^\d{6}$/);
});

test('five wrong guesses burn the code', async () => {
  const email = 'guess@dypvp.edu.in';
  const otp = await s.requestCode(email);
  for (let i = 0; i < 5; i++) await s.post('/api/auth/verify-otp', { email, otp: 'wrong' });
  assert.notEqual((await s.post('/api/auth/verify-otp', { email, otp })).status, 200);
});

test('a new code cannot be requested straight away', async () => {
  const email = 'resend@dypvp.edu.in';
  await s.requestCode(email);
  assert.equal((await s.post('/api/auth/send-otp', { email })).status, 429);
});

test('only campus email addresses can log in', async () => {
  assert.equal((await s.post('/api/auth/send-otp', { email: 'someone@example.test' })).status, 400);
});

test('a code sent as a number is a bad request, not a crash', async () => {
  const email = 'number@dypvp.edu.in';
  await s.requestCode(email);
  assert.equal((await s.post('/api/auth/verify-otp', { email, otp: 1234 })).status, 400);
});

test('staff log in with their own PIN', async () => {
  const me = await (await s.get('/api/auth/me', staff)).json();
  assert.deepEqual(me, { role: 'SECURITY', id: 'SEC-MAIN' });
});

test('a wrong staff PIN is refused', async () => {
  await s.addStaff('SEC-WRONG', '482913');
  assert.equal((await s.post('/api/auth/staff-login', { staffId: 'SEC-WRONG', pin: 'x' })).status, 401);
});

test('repeated wrong PINs lock the staff account', async () => {
  await s.addStaff('SEC-LOCK', '482913');
  for (let i = 0; i < 5; i++) await s.post('/api/auth/staff-login', { staffId: 'SEC-LOCK', pin: 'x' });
  assert.equal((await s.post('/api/auth/staff-login', { staffId: 'SEC-LOCK', pin: '482913' })).status, 429);
});

test('staff PINs shorter than six characters are not accepted', async () => {
  assert.notEqual(await s.addStaff('SEC-SHORT', '0000'), 0);
  assert.equal((await s.post('/api/auth/staff-login', { staffId: 'SEC-SHORT', pin: '0000' })).status, 401);
});

// --- What the inventory and images reveal ------------------------------------

test('the inventory never contains secret keys or file paths', async () => {
  const id = await uploadedId(await card('PLAIN ITEM').toBuffer(), { secretKey: 'hidden-red-star' });
  for (const cookie of [student, staff]) {
    const body = await (await s.get('/api/claims/inventory', cookie)).text();
    assert.ok(body.includes(id), 'the new item is listed');
    assert.doesNotMatch(body, /hidden-red-star|secretKey|backend|uploads/);
  }
});

test('students see the finder\'s category, and only staff see the AI description', async () => {
  // The AI describes the photo ("blue bottle with a red star"), which can give away the secret detail.
  const id = await uploadedId(await card('PLAIN ITEM').toBuffer(), { category: 'books' });
  const listed = async (cookie: string) =>
    (await (await s.get('/api/claims/inventory', cookie)).json()).find((item: { id: string }) => item.id === id);
  const forStudent = await listed(student);
  assert.equal(forStudent.category, 'books');
  assert.ok(!('tags' in forStudent), 'students get no AI tags');
  assert.deepEqual((await listed(staff)).tags, ['MANUAL_ENTRY']);
});

test('a missing or made-up category is stored as other', async () => {
  for (const category of ['', '<b>red star</b>']) {
    const id = await uploadedId(await card('PLAIN ITEM').toBuffer(), { category });
    const items = await (await s.get('/api/claims/inventory', student)).json();
    assert.equal(items.find((item: { id: string }) => item.id === id).category, 'other');
  }
});

test('uploaded files cannot be fetched directly', async () => {
  await uploadedId(await card('PLAIN ITEM').toBuffer());
  const files = fs.readdirSync(s.uploads);
  assert.ok(files.length > 0);
  for (const f of files) assert.equal((await s.get(`/backend/uploads/${f}`, student)).status, 404);
});

test('students only receive a tiny preview, staff receive the full photo', async () => {
  const id = await uploadedId(await card('PLAIN ITEM').toBuffer());
  const width = async (cookie: string) => {
    const res = await s.get(`/api/claims/${id}/image`, cookie);
    assert.equal(res.status, 200);
    return (await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width!;
  };
  assert.ok(await width(student) <= 8, 'only rough colour is left, not stickers or marks');
  assert.equal(await width(staff), 1000);
});

for (const [name, number, pattern] of [
  ['Aadhaar', '1234 5678 9012', /1234|5678|9012/], ['PAN', 'ABCDE1234F', /ABCDE|1234/],
] as const) {
  test(`${name} numbers are covered in every stored copy`, async () => {
    const before = new Set(fs.existsSync(s.uploads) ? fs.readdirSync(s.uploads) : []);
    await uploadedId(await card(number).toBuffer());
    const added = fs.readdirSync(s.uploads).filter((f) => !before.has(f));
    assert.ok(added.length > 0);
    for (const f of added) {
      const text = await readText(fs.readFileSync(path.join(s.uploads, f)));
      assert.match(text, /SPECIMEN/, 'the rest of the card is still readable');
      assert.doesNotMatch(text, pattern);
    }
  });
}

for (const angle of [90, 180, 270, 10, -10]) {
  test(`an Aadhaar number turned ${angle} degrees is still covered`, async () => {
    const turned = await sharp(await card('1234 5678 9012').toBuffer()).rotate(angle, { background: '#6b4a2f' }).jpeg().toBuffer();
    const id = await uploadedId(turned);
    const stored = Buffer.from(await (await s.get(`/api/claims/${id}/image`, staff)).arrayBuffer());
    const text = await readText(await sharp(stored).rotate(-angle, { background: '#6b4a2f' }).toBuffer());
    assert.match(text, /SPECIMEN/, 'the rest of the card is still readable');
    assert.doesNotMatch(text, /1234|5678|9012/);
  });
}

test('photo metadata such as GPS position is removed', async () => {
  const id = await uploadedId(await card('PLAIN ITEM').withExif({ IFD0: { Copyright: 'x' }, IFD3: { GPSLatitudeRef: 'N' } }).toBuffer());
  const res = await s.get(`/api/claims/${id}/image`, staff);
  assert.equal(res.status, 200);
  assert.equal((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).exif, undefined);
});

// --- Bad input ---------------------------------------------------------------

test('a found item without a location is a bad request', async () => {
  const res = await s.upload(student, await card('PLAIN ITEM').toBuffer(), 'photo.jpg', { lat: '', lng: '' });
  assert.equal(res.status, 400);
});

test('drop-box events need the device key', async () => {
  const event = {
    deviceId: 'BOX_LIBRARY', timestamp: new Date().toISOString(),
    telemetry: { weight_grams: 500, rfid_epc_tags: [] }, hardware: { rssi_dbm: -40, door_locked: true },
  };
  assert.equal((await s.post('/api/iot/ingest', event)).status, 401);
  assert.equal((await s.post('/api/iot/ingest', event, { 'x-device-key': DEVICE_KEY })).status, 201);
  assert.equal((await s.post('/api/iot/ingest', { ...event, deviceId: 'FAKE' }, { 'x-device-key': DEVICE_KEY })).status, 400);
});

// Last: on the original code this one takes the server down.
test('a file that is not an image is refused and the server stays up', async () => {
  const res = await s.upload(student, Buffer.from('<script>alert(1)</script>'), 'x.html').catch(() => null);
  assert.equal(await s.healthy(), true);
  assert.equal(res?.status, 400);
});
