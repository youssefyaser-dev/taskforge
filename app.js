import { Queue } from './src/queue.js';

const $ = (id) => document.getElementById(id);
let t = 0;
const q = new Queue({ concurrency: 2, now: () => t });
const tries = new Map();
q.handle('send-email', async () => 'sent');
q.handle('resize-image', async (d) => { if (d.corrupt) throw new Error('Corrupt file header'); return 'resized'; });
q.handle('daily-report', async (d, job) => { if (job.tries < 3) throw new Error('Database timeout'); return 'built'; });
q.handle('sync-stock', async () => { throw new Error('Supplier API returned 503'); });

const batches = [
  () => { q.add('send-email', { to: 'nour@studio.test' }, { priority: 1 }); q.add('resize-image', { f: 'cover.jpg' }); q.add('daily-report', {}, { priority: 3, attempts: 4 }); q.add('resize-image', { f: 'scan.png', corrupt: true }, { attempts: 2 }); q.add('send-email', { to: 'omar@studio.test' }, { delay: 4000 }); },
  () => { q.add('sync-stock', {}, { priority: 2, attempts: 3 }); q.add('send-email', { to: 'salma@studio.test' }, { priority: 5 }); q.add('resize-image', { f: 'banner.jpg' }, { delay: 3000 }); }
];
let b = 0;
const COL = { waiting: 'var(--wait)', active: 'var(--act)', done: 'var(--ok)', dead: 'var(--dead)', cancelled: 'var(--mut)' };

function paint() {
  const c = q.counts();
  $('kp').innerHTML = Object.keys(COL).map((k) => `<div class="k" style="--c:${COL[k]}"><b>${c[k]}</b><span>${k}</span></div>`).join('');
  $('clock').textContent = `t = ${(t / 1000).toFixed(0)}s`;
  $('jt').querySelector('tbody').innerHTML = q.jobs.map((j) => `<tr><td>${j.id}</td><td>${j.type}</td><td>${j.priority}</td><td>${j.tries}/${j.attempts}</td><td><span class="s" style="--c:${COL[j.state]}">${j.state}</span></td><td>${j.error ? j.error : j.state === 'waiting' && j.runAt > t ? 'runs in ' + Math.ceil((j.runAt - t) / 1000) + 's' : j.result ?? ''}</td></tr>`).join('');
  $('ev').innerHTML = q.events.slice().reverse().slice(0, 40).map((e) => `<div><i>${(e.at / 1000).toFixed(0)}s</i> #${e.id} ${e.type} ${e.what}</div>`).join('');
}
async function step() { t += 1000; await q.tick(); paint(); }
let timer = null;
$('step').onclick = step;
$('play').onclick = () => { if (timer) { clearInterval(timer); timer = null; $('play').textContent = 'Play'; } else { timer = setInterval(step, 700); $('play').textContent = 'Pause'; } };
$('add').onclick = () => { batches[b++ % batches.length](); paint(); };
$('theme').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? '' : 'dark'; };
(async () => { batches[0](); batches[1](); b = 2; for (let i = 0; i < 5; i++) { t += 1000; await q.tick(); } paint(); window.__ready = true; })();
