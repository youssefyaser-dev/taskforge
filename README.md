# TaskForge

A job queue in one small file. Jobs have a priority, can be delayed, retry with exponential backoff, run under a concurrency limit and end in a dead-letter list you can requeue from. A dashboard page runs it on a virtual clock so you can step through retries one second at a time.

![Dashboard](docs/screenshots/dashboard.png)

## How a job moves
`waiting` to `active` to `done`. A failing handler sends the job back to `waiting` with a later `runAt` (1s, 2s, 4s by default) until it runs out of attempts, then it becomes `dead`. `retryDead(id)` resets it. `cancel(id)` stops a waiting job.

```js
import { Queue } from './src/queue.js';
const q = new Queue({ concurrency: 2 });
q.handle('send-email', async ({ to }) => deliver(to));
q.add('send-email', { to: 'nour@studio.test' }, { priority: 5, delay: 3000, attempts: 4 });
await q.tick();            // run whatever is ready
q.counts();                // { waiting, active, done, dead, cancelled }
```

Higher priority goes first; equal priority runs in the order added. The clock is injected (`new Queue({ now })`) and `drain()` advances it, so retry behaviour is tested without sleeping.

![Dark](docs/screenshots/dashboard-dark.png)

## Run and test
```
npm start      # http://localhost:8760
npm test
```
MIT licensed.
