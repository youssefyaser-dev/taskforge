import test from 'node:test';
import assert from 'node:assert/strict';
import { Queue } from '../src/queue.js';

const clock = () => { let t = 0; const f = () => t; f.adv = (ms) => { t += ms; }; return f; };

test('higher priority runs first, then first in first out', async () => {
  const q = new Queue({ concurrency: 1 }), order = [];
  q.handle('t', (d) => { order.push(d.n); });
  q.add('t', { n: 'low' }, { priority: 0 }); q.add('t', { n: 'high' }, { priority: 5 }); q.add('t', { n: 'low2' }, { priority: 0 });
  await q.drain(() => {});
  assert.deepEqual(order, ['high', 'low', 'low2']);
});

test('concurrency limit is respected', async () => {
  const q = new Queue({ concurrency: 2 }); let live = 0, peak = 0;
  q.handle('t', async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--; });
  for (let i = 0; i < 6; i++) q.add('t');
  await q.drain(() => {});
  assert.equal(peak, 2); assert.equal(q.counts().done, 6);
});

test('delayed jobs wait for their time', async () => {
  const c = clock(), q = new Queue({ now: c }); let ran = 0; q.handle('t', () => { ran++; });
  q.add('t', {}, { delay: 5000 });
  assert.equal(await q.tick(), 0); c.adv(4999); assert.equal(await q.tick(), 0); c.adv(1); assert.equal(await q.tick(), 1); assert.equal(ran, 1);
});

test('failures retry with exponential backoff, then succeed', async () => {
  const c = clock(), q = new Queue({ now: c }); let n = 0;
  q.handle('t', () => { if (++n < 3) throw new Error('flaky'); return 'ok'; });
  const j = q.add('t', {}, { attempts: 3 });
  await q.tick(); assert.equal(j.state, 'waiting'); assert.equal(j.runAt, 1000);
  c.adv(1000); await q.tick(); assert.equal(j.runAt, 1000 + 2000);
  c.adv(2000); await q.tick(); assert.equal(j.state, 'done'); assert.equal(j.result, 'ok'); assert.equal(j.tries, 3);
});

test('jobs that keep failing land in the dead list and can be requeued', async () => {
  const c = clock(), q = new Queue({ now: c }); let fail = true;
  q.handle('t', () => { if (fail) throw new Error('bad input'); });
  const j = q.add('t', {}, { attempts: 2 });
  await q.drain(c.adv);
  assert.equal(j.state, 'dead'); assert.equal(j.error, 'bad input'); assert.equal(q.counts().dead, 1);
  fail = false; assert.equal(q.retryDead(j.id), true); await q.drain(c.adv); assert.equal(j.state, 'done'); assert.equal(q.retryDead(j.id), false);
});

test('cancel only affects waiting jobs; unknown type is refused', async () => {
  const q = new Queue(); q.handle('t', () => {});
  const a = q.add('t', {}, { delay: 10000 }); assert.equal(q.cancel(a.id), true); assert.equal(q.cancel(a.id), false);
  assert.throws(() => q.add('missing'), /No handler/);
  await q.tick(); assert.equal(q.counts().cancelled, 1);
});

test('events keep a recent history', async () => {
  const q = new Queue(); q.handle('t', () => {}); q.add('t'); await q.tick();
  assert.deepEqual(q.events.map((e) => e.what), ['added', 'started', 'done']);
});
