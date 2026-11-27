// Job queue with priorities, delayed jobs, retries with exponential backoff, a concurrency limit and a dead-letter list.
// The clock is injected, so the whole thing can be tested without waiting.
export class Queue {
  constructor({ concurrency = 2, now = () => Date.now(), backoff = (n) => 1000 * 2 ** (n - 1) } = {}) {
    this.concurrency = concurrency; this.now = now; this.backoff = backoff;
    this.handlers = new Map(); this.jobs = []; this.nextId = 1; this.running = 0; this.events = [];
  }
  handle(type, fn) { this.handlers.set(type, fn); }
  add(type, data = {}, { priority = 0, delay = 0, attempts = 3 } = {}) {
    if (!this.handlers.has(type)) throw new Error(`No handler for "${type}"`);
    const job = { id: this.nextId++, type, data, priority, attempts, tries: 0, state: 'waiting', runAt: this.now() + delay, error: null, result: null };
    this.jobs.push(job); this._log(job, delay ? 'delayed' : 'added'); return job;
  }
  _log(job, what) { this.events.push({ at: this.now(), id: job.id, type: job.type, what }); if (this.events.length > 200) this.events.shift(); }
  _ready() { const t = this.now(); return this.jobs.filter((j) => j.state === 'waiting' && j.runAt <= t).sort((a, b) => b.priority - a.priority || a.runAt - b.runAt || a.id - b.id); }
  // Start as many ready jobs as the limit allows, wait for them, return finished jobs.
  async tick() {
    const started = [];
    for (const job of this._ready()) {
      if (this.running >= this.concurrency) break;
      this.running++; job.state = 'active'; job.tries++; this._log(job, 'started');
      started.push(this._run(job));
    }
    await Promise.all(started);
    return started.length;
  }
  async _run(job) {
    try { job.result = await this.handlers.get(job.type)(job.data, job); job.state = 'done'; job.error = null; this._log(job, 'done'); }
    catch (e) {
      job.error = e.message;
      if (job.tries >= job.attempts) { job.state = 'dead'; this._log(job, 'dead'); }
      else { job.state = 'waiting'; job.runAt = this.now() + this.backoff(job.tries); this._log(job, 'retry'); }
    } finally { this.running--; }
  }
  retryDead(id) { const j = this.jobs.find((x) => x.id === id && x.state === 'dead'); if (!j) return false; j.state = 'waiting'; j.tries = 0; j.runAt = this.now(); this._log(j, 'requeued'); return true; }
  cancel(id) { const j = this.jobs.find((x) => x.id === id && x.state === 'waiting'); if (!j) return false; j.state = 'cancelled'; this._log(j, 'cancelled'); return true; }
  counts() { const c = { waiting: 0, active: 0, done: 0, dead: 0, cancelled: 0 }; for (const j of this.jobs) c[j.state]++; return c; }
  // Run until nothing is waiting, advancing a fake clock when jobs are delayed. For tests and scripts.
  async drain(advance) {
    for (let i = 0; i < 1000; i++) {
      const n = await this.tick(); if (n) continue;
      const wait = this.jobs.filter((j) => j.state === 'waiting');
      if (!wait.length) return; advance(Math.min(...wait.map((j) => j.runAt)) - this.now());
    }
    throw new Error('drain did not finish');
  }
}
