// #146 slice 1, after: what a page still on the old bundle does once the backend runs this branch (the Pi's
// kiosks and parents' phones between the deploy and their reload). The old bundle is the branch's base
// (1c59993, = origin/master), served by its own Vite on :5174 against this branch's dev backend:
//   git worktree add --detach <scratch>/master-wt 1c59993
//   docker run -d --name master-frontend-146 --network girls_gamiefied_routine_routine-net -u $(id -u):$(id -g) \
//     -e CHOKIDAR_USEPOLLING=true -v <scratch>/master-wt/frontend:/app -v <scratch>/master-wt/shared:/shared \
//     -v $PWD/frontend/node_modules:/app/node_modules:ro --tmpfs /app/node_modules/.vite:mode=1777 \
//     --tmpfs /app/node_modules/.vite-temp:mode=1777 -e API_URL=http://backend:3000 -e WS_URL=ws://backend:3000 \
//     -p 5174:5173 -w /app node:24-alpine npx vite --host
//   tools/evidence/record.sh .evidence/146-achievement/after-old-pages.mjs
// For each page: what it shows before and after the first STATE, the page errors, and what #root holds.
process.env.APP = 'http://localhost:5174';
const { start, pause } = await import('../../tools/evidence/kit.mjs');
import fs from 'fs';

const OLD = 'http://localhost:5174';
const results = {};
for (const [name, path, size] of [
  ['kiosk', '/', { width: 1280, height: 800 }],
  ['parent-390x844', '/parent', { width: 390, height: 844 }],
  ['parent-kiosk', '/parent', { width: 1280, height: 800 }],
]) {
  const { page, caption, shot, finish } = await start(`after-old-${name}`, { size });
  const r = results[name] = { errors: [], states: 0 };
  page.on('pageerror', e => r.errors.push(e.message));
  page.on('websocket', ws => ws.on('framereceived', f => {
    if (typeof f.payload === 'string' && f.payload.startsWith('{"type":"STATE"')) r.states++;
  }));
  // The old page as it renders before any STATE (EMPTY_STATE): the WebSocket is held back until the shot
  let release;
  const held = new Promise(res => { release = res; });
  await page.routeWebSocket(/\/ws/, async ws => { await held; ws.connectToServer(); });
  await page.goto(OLD + path);
  await pause(2500);
  await caption(`Old bundle (${OLD}${path}), before the first STATE from the new backend`);
  r.before = { rootChars: (await page.locator('#root').innerHTML()).length, text: (await page.locator('#root').innerText()).replace(/\s+/g, ' ').trim().slice(0, 200) };
  await shot(`after-old-${name}-before-state`);
  release();
  await pause(4000);
  await caption(`Old bundle (${OLD}${path}), after the first STATE: #root is ${(await page.locator('#root').innerHTML()).length} characters`);
  await pause(1500);
  r.after = { rootChars: (await page.locator('#root').innerHTML()).length, text: (await page.locator('#root').innerText()).replace(/\s+/g, ' ').trim().slice(0, 200) };
  await shot(`after-old-${name}-after-state`);
  await finish();
}
fs.writeFileSync('after-old-pages.json', JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
