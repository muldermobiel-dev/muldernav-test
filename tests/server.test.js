const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Script } = require('node:vm');

const port = 26000 + Math.floor(Math.random() * 8000);
const base = `http://127.0.0.1:${port}`;
let child;
before(async () => {
  child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: join(__dirname, '..'), env: { ...process.env, PORT: '', DATABASE_URL: '' }, stdio: 'pipe'
  });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(ready, 'web server should start using the development port');
});
after(() => child?.kill());

test('the application entry point references assets that are actually served', async () => {
  const response = await fetch(base + '/');
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const html = await response.text();
  assert.match(html, /<html lang="nl">/);
  const urls = [...html.matchAll(/(?:src|href)="(\/assets\/[^"?]+)(?:\?[^" ]+)?"/g)].map(m => m[1]);
  assert.ok(urls.length >= 6);
  for (const url of urls) {
    const asset = await fetch(base + url);
    assert.equal(asset.status, 200, url);
    assert.match(asset.headers.get('content-type'), /text\/css|javascript|image\/svg/);
    assert.equal(asset.headers.get('x-content-type-options'), 'nosniff');
    assert.ok((await asset.text()).length > 20);
  }
});

test('static routing rejects absent assets and arbitrary filesystem paths', async () => {
  for (const path of ['/assets/not-present.js', '/assets/server.js', '/assets/%2e%2e%2fserver.js']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
  const head = await fetch(base + '/assets/brand.svg', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('API routes and authentication survive the UI extraction', async () => {
  const health = await (await fetch(base + '/api/health')).json();
  assert.equal(health.version, '0.80');
  assert.equal(await (await fetch(base + '/api/me')).json(), null);
  assert.equal((await fetch(base + '/api/jobs')).status, 401);
  const route = await fetch(base + '/api/basic-route', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ a: [181, 91], b: [5, 52], type: 'car' })
  });
  assert.equal(route.status, 400);
  const review = await fetch(base + '/api/route-review', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({geometry:{type:'Point',coordinates:[5,52]}})});
  assert.equal(review.status,400);
});

test('all browser scripts are valid standalone JavaScript', () => {
  for (const file of ['splash.js', 'routing-policy.js', 'routing-ui.js', 'navigation-motion.js', 'navigation.js', 'signature.js', 'mobility.js', 'mobility-personal.js', 'mobility-business.js', 'journey-core.js', 'journey-planner.js', 'expenses.js', 'workday.js', 'vehicles.js', 'map-panels.js', 'nearby.js', 'road-alerts.js', 'route-progress.js', 'live-routing.js', 'ui-polish.js', 'route-overview.js', 'route-choice.js', 'vision-tools.js', 'car-bridge.js', 'device-bridge.js', 'hosting-migration.js']) {
    assert.doesNotThrow(() => new Script(readFileSync(join(__dirname, '..', 'public', 'assets', file), 'utf8'), { filename: file }));
  }
});
