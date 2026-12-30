// Who gets an item back is decided by security staff. The AI has no say in it.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { card, TestServer } from './harness';

const s = new TestServer();
const SECRET = 'tiny green frog drawn under the lid';
let photo: Buffer;
let staff = '';
let asha = '';
let ravi = '';

before(async () => {
  await s.start();
  photo = await card('PLAIN ITEM').toBuffer();
  staff = await s.loginStaff('SEC-REVIEW', '482913');
  asha = await s.loginStudent('asha@dypvp.edu.in');
  ravi = await s.loginStudent('ravi@dypvp.edu.in');
});
after(() => s.stop());

const newItem = async (fields: Record<string, string> = {}) => {
  const res = await s.upload(asha, photo, 'photo.jpg', { secretKey: SECRET, category: 'books', ...fields });
  assert.equal(res.status, 201);
  return (await res.json()).assetId as string;
};
const claim = (cookie: string, itemId: string, answer: unknown = 'a frog under the lid') =>
  s.post(`/api/claims/${itemId}/claim`, { answer }, { cookie });
const newClaim = async (cookie: string, itemId: string) => {
  const res = await claim(cookie, itemId);
  assert.equal(res.status, 201);
  return (await res.json()).claimId as string;
};
const decide = (claimId: string, decision: unknown, cookie = staff) =>
  s.post(`/api/review/${claimId}/decision`, { decision }, { cookie });
const handOver = (claimId: string, pickupCode: unknown, cookie = staff) =>
  s.post(`/api/review/${claimId}/handover`, { pickupCode }, { cookie });
const mine = async (cookie: string, claimId: string) =>
  (await (await s.get('/api/claims/mine', cookie)).json()).find((c: { id: string }) => c.id === claimId);
const inFeed = async (itemId: string) =>
  (await (await s.get('/api/claims/inventory', ravi)).text()).includes(itemId);

test('a claim waits for staff, even when the answer is exactly right', async () => {
  const res = await claim(ravi, await newItem(), SECRET);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.status, 'PENDING');
  assert.deepEqual(Object.keys(body).sort(), ['claimId', 'status']);
  assert.equal((await mine(ravi, body.claimId)).pickupCode, undefined);
});

test('the routes where the AI approved claims are gone', async () => {
  const id = await newItem();
  assert.equal((await s.post(`/api/claims/${id}/verify-direct`, { secretKey: 'x' }, { cookie: ravi })).status, 404);
  assert.equal((await s.post('/api/claims/claim', { mySecretKeyDescription: 'x' }, { cookie: ravi })).status, 404);
});

test('staff see the answer next to the finder\'s secret', async () => {
  const id = await newItem();
  const claimId = await newClaim(ravi, id);
  const listed = (await (await s.get('/api/review', staff)).json()).find((c: { id: string }) => c.id === claimId);
  assert.equal(listed.answer, 'a frog under the lid');
  assert.equal(listed.claimant, 'ravi@dypvp.edu.in');
  assert.equal(listed.status, 'PENDING');
  assert.equal(listed.item.id, id);
  assert.equal(listed.item.secretKey, SECRET);
});

test('only staff can see or decide claims', async () => {
  const claimId = await newClaim(ravi, await newItem());
  for (const [cookie, status] of [['', 401], [ravi, 403]] as const) {
    assert.equal((await s.get('/api/review', cookie)).status, status);
    assert.equal((await decide(claimId, 'APPROVE', cookie)).status, status);
    assert.equal((await handOver(claimId, 'ABC234', cookie)).status, status);
  }
  assert.equal((await mine(ravi, claimId)).status, 'PENDING');
});

test('approval gives a pickup code to the claimant only', async () => {
  const claimId = await newClaim(ravi, await newItem());
  const res = await decide(claimId, 'APPROVE');
  assert.equal(res.status, 200);
  const approved = await mine(ravi, claimId);
  assert.equal(approved.status, 'APPROVED');
  assert.match(approved.pickupCode, /^[A-Z2-9]{6}$/);
  assert.equal(await mine(asha, claimId), undefined);
  // Staff must ask the student for the code, so it is never sent to their screen.
  for (const text of [await res.text(), await (await s.get('/api/review', staff)).text()]) {
    assert.ok(!text.includes(approved.pickupCode));
  }
});

test('a rejected student gets no code and cannot keep guessing', async () => {
  const id = await newItem();
  const claimId = await newClaim(ravi, id);
  assert.equal((await decide(claimId, 'REJECT')).status, 200);
  const rejected = await mine(ravi, claimId);
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(rejected.pickupCode, undefined);
  assert.equal((await claim(ravi, id, 'another guess')).status, 409);
  assert.equal((await decide(claimId, 'APPROVE')).status, 409);
});

test('two staff approving two claims at once cannot give one item away twice', async () => {
  const id = await newItem();
  const claims = [await newClaim(asha, id), await newClaim(ravi, id)];
  const results = await Promise.all(claims.map((c) => decide(c, 'APPROVE')));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});

test('an approved item leaves the feed, and comes back if staff change their mind', async () => {
  const id = await newItem();
  const claimId = await newClaim(ravi, id);
  assert.ok(await inFeed(id));
  await decide(claimId, 'APPROVE');
  assert.ok(!(await inFeed(id)));
  assert.equal((await claim(asha, id)).status, 409);
  assert.equal((await decide(claimId, 'REJECT')).status, 200);
  assert.equal((await mine(ravi, claimId)).pickupCode, undefined);
  assert.ok(await inFeed(id));
  assert.equal((await claim(asha, id)).status, 201);
});

test('handover needs the right pickup code and happens once', async () => {
  const id = await newItem();
  const claimId = await newClaim(ravi, id);
  assert.equal((await handOver(claimId, 'ABC234')).status, 409, 'not approved yet');
  await decide(claimId, 'APPROVE');
  const { pickupCode } = await mine(ravi, claimId);
  for (const wrong of ['', 'ZZZZZZ', { $ne: null }]) assert.equal((await handOver(claimId, wrong)).status, 409);
  assert.equal((await handOver(claimId, ` ${pickupCode.toLowerCase()} `)).status, 200);
  assert.equal((await mine(ravi, claimId)).status, 'COLLECTED');
  assert.ok(!(await inFeed(id)));
  assert.equal((await handOver(claimId, pickupCode)).status, 409);
  assert.equal((await decide(claimId, 'REJECT')).status, 409);
});

test('the record shows which staff member decided and handed over', async () => {
  const claimId = await newClaim(ravi, await newItem());
  await decide(claimId, 'APPROVE');
  await handOver(claimId, (await mine(ravi, claimId)).pickupCode);
  const done = (await (await s.get('/api/review', staff)).json()).find((c: { id: string }) => c.id === claimId);
  assert.equal(done.status, 'COLLECTED');
  assert.equal(done.decidedBy, 'SEC-REVIEW');
  assert.equal(done.handedOverBy, 'SEC-REVIEW');
});

test('unusable claims and decisions are refused', async () => {
  const id = await newItem();
  for (const answer of ['', '   ', 'x'.repeat(1001), { $ne: null }, null]) {
    assert.equal((await claim(ravi, id, answer)).status, 400);
  }
  assert.equal((await claim(staff, id)).status, 403, 'staff cannot claim items');
  assert.equal((await claim(ravi, 'not-an-id')).status, 404);
  assert.equal((await claim(ravi, '0123456789abcdef01234567')).status, 404);
  const claimId = await newClaim(ravi, id);
  assert.equal((await decide(claimId, 'MAYBE')).status, 400);
  assert.equal((await decide('not-an-id', 'APPROVE')).status, 404);
  assert.equal((await decide('0123456789abcdef01234567', 'APPROVE')).status, 404);
});

test('the lost-item search suggests items, nearest first, and approves nothing', async () => {
  const far = await newItem({ category: 'clothing', lat: '18.60', lng: '73.95' });
  const near = await newItem({ category: 'clothing', lat: '18.5201', lng: '73.8501' });
  const otherKind = await newItem({ category: 'electronics' });
  const search = (body: object) => s.post('/api/claims/search', body, { cookie: ravi });
  const res = await search({ category: 'clothing', lat: 18.52, lng: 73.85, lostAt: new Date().toISOString() });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text).map((i: { id: string }) => i.id), [near, far]);
  assert.ok(!text.includes(otherKind));
  assert.doesNotMatch(text, /frog|secretKey|tags|APPROVED/);
  assert.equal((await search({ category: 'clothing' })).status, 400);
  assert.equal((await search({ category: 'nonsense', lat: 18.52, lng: 73.85 })).status, 400);
});

test('students never receive the finder\'s secret', async () => {
  const meera = await s.loginStudent('meera@dypvp.edu.in'); // Has never typed the secret herself
  const claimId = await newClaim(meera, await newItem());
  await decide(claimId, 'APPROVE');
  const text = await (await s.get('/api/claims/mine', meera)).text();
  assert.ok(text.includes(claimId));
  assert.ok(!text.includes(SECRET));
});
