const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {resourceSnapshot, startResourceApi} = require('../desktop/resource-api.cjs');
const fixture = require('./fixture.cjs');

test('projects only configured servers and distinguishes sample state from data availability', () => {
  const now = Date.now();
  const good = {...fixture.servers[0], updated: now - 100, error: 'private SSH output',
    credentialID: 'private credential', power_limit: 1000};
  const state = {
    servers: ['online', 'empty', 'failed', 'paused', 'old', 'pending', 'failed-first'],
    records: new Map([
      ['online', good],
      ['empty', {...good, gpus: [], processes: [], processes_available: true}],
      ['failed', {...good, status: 'offline', authenticationBlocked: true, gpu_error: 'private error', processes: []}],
      ['paused', good],
      ['old', {...good, updated: now - 25000}],
      ['failed-first', {status: 'offline'}],
      ['removed', good]
    ]),
    paused: false, pausedServers: new Set(['paused'])
  };
  const snapshot = resourceSnapshot(state, now);
  assert.equal(snapshot.schemaVersion, 1);
  assert.deepEqual(snapshot.servers.map(server => [server.status, server.freshness]), [
    ['online', 'fresh'], ['online', 'fresh'], ['failed', 'stale'], ['paused', 'stale'],
    ['online', 'stale'], ['pending', 'unavailable'], ['failed', 'unavailable']
  ]);
  assert.deepEqual(snapshot.servers.map(server => server.id), state.servers);
  const [online, empty, failed, , , pending] = snapshot.servers;
  assert.equal(online.sampledAt, new Date(now - 100).toISOString());
  assert.equal(online.ageMs, 100);
  assert.deepEqual(online.cpu.cores[5], {id: 5, percent: null});
  assert.equal(online.memory.totalBytes, good.memory_total);
  assert.deepEqual(online.gpus[0], {
    index: 0, uuid: good.gpus[0].uuid, name: good.gpus[0].name,
    utilizationPercent: 50, memoryUsedMiB: 12000, memoryTotalMiB: 24576, temperatureC: 55,
    powerWatts: 200, powerLimitWatts: null
  });
  assert.deepEqual(online.processes[0], {
    gpuUuid: good.gpus[0].uuid, pid: 123, user: 'demo', name: 'python3', gpuMemoryMiB: 12000
  });
  assert.deepEqual(empty.gpus, []);
  assert.deepEqual(empty.processes, []);
  assert.equal(failed.automaticRetryBlocked, true);
  assert.equal(failed.gpus, null);
  assert.equal(failed.processes, null);
  assert.equal(pending.cpu, null);
  assert.equal(pending.sampledAt, null);
  assert.ok(!JSON.stringify(snapshot).includes('private'));
  assert.ok(resourceSnapshot({...state, paused: true}, now).servers.every(server => server.status === 'paused'));
});

test('loopback listener requires a private token and reads the cache only for the authorized GET', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-api-test-'));
  const state = {servers: [], records: new Map(), paused: false, pausedServers: new Set()};
  let reads = 0;
  let configurationUnavailable = false;
  const api = await startResourceApi({dir, port: 0, readState: () => {
    reads++;
    return configurationUnavailable ? null : state;
  }});
  t.after(() => {
    api.close();
    fs.rmSync(dir, {recursive: true, force: true});
  });
  const tokenFile = path.join(dir, 'api-token');
  const token = fs.readFileSync(tokenFile, 'utf8').trim();
  assert.match(token, /^[a-f0-9]{64}$/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(tokenFile).mode & 0o777, 0o600);
  assert.equal(new URL(api.url).hostname, '127.0.0.1');
  const authorization = 'Bearer ' + token;
  const request = (url = api.url, options = {}) => new Promise((resolve, reject) => {
    http.get(url, options, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({status: res.statusCode, headers: res.headers, body: JSON.parse(body)}));
    }).on('error', reject);
  });
  assert.equal((await request()).status, 401);
  assert.equal((await request(api.url, {headers: {authorization: 'Bearer ' + '0'.repeat(64)}})).status, 401);
  assert.equal((await request(api.url, {headers: {authorization, host: 'foreign.test'}})).status, 403);
  assert.equal((await request(api.url, {headers: {authorization, origin: 'https://foreign.test'}})).status, 403);
  assert.equal((await request(api.url + '/other', {headers: {authorization}})).status, 404);
  assert.equal((await request(api.url, {method: 'POST', headers: {authorization}})).status, 405);
  assert.equal(reads, 0);
  const result = await request(api.url, {headers: {authorization}});
  assert.equal(result.status, 200);
  assert.equal(result.headers['cache-control'], 'no-store');
  assert.equal(result.headers['access-control-allow-origin'], undefined);
  assert.deepEqual(result.body.servers, []);
  state.servers.push('new');
  assert.equal((await request(api.url, {headers: {authorization}})).body.servers[0].id, 'new');
  configurationUnavailable = true;
  assert.equal((await request(api.url, {headers: {authorization}})).status, 503);
  assert.equal(reads, 3);
  const secondListener = await startResourceApi({dir, port: 0, readState: () => state});
  try {
    assert.equal((await request(secondListener.url, {headers: {authorization}})).status, 200);
  } finally {
    secondListener.close();
  }
});
