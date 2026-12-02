const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {randomBytes, timingSafeEqual} = require('node:crypto');

const HOST = '127.0.0.1';
const PORT = 17654;
const ROUTE = '/api/v1/snapshot';
const STALE_AFTER_MS = 25000;
const numeric = value => Number.isFinite(value) ? value : null;
const string = value => typeof value === 'string' ? value : null;
function integer(value) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function serverSnapshot(id, record, paused, now) {
  const status = paused ? 'paused' : record?.status === 'offline' ? 'failed'
    : record?.status === 'online' ? 'online' : 'pending';
  const ageMs = Number.isFinite(record?.updated) ? Math.max(0, now - record.updated) : null;
  const server = {
    id, status, ageMs,
    sampledAt: ageMs === null ? null : new Date(record.updated).toISOString(),
    freshness: ageMs === null ? 'unavailable' : status === 'online' && ageMs < STALE_AFTER_MS ? 'fresh' : 'stale',
    automaticRetryBlocked: record?.authenticationBlocked === true,
    hostname: null, cpu: null, memory: null, gpus: null, processes: null
  };
  if (ageMs === null) return server;
  server.hostname = string(record.hostname);
  server.cpu = {
    percent: numeric(record.cpu_percent),
    logicalCores: numeric(record.cpu_count),
    cores: Array.isArray(record.cpu_cores) ? record.cpu_cores.map(core => ({
      id: numeric(core?.id), percent: numeric(core?.percent)
    })) : null,
    loadAverage: Array.isArray(record.load) ? record.load.map(numeric) : null
  };
  server.memory = {
    totalBytes: numeric(record.memory_total),
    usedBytes: numeric(record.memory_used),
    percent: numeric(record.memory_percent)
  };
  if (!record.gpu_error && Array.isArray(record.gpus)) server.gpus = record.gpus.map(gpu => ({
    index: integer(gpu?.index), uuid: string(gpu?.uuid), name: string(gpu?.name),
    utilizationPercent: numeric(gpu?.util), memoryUsedMiB: numeric(gpu?.used),
    memoryTotalMiB: numeric(gpu?.total), temperatureC: numeric(gpu?.temp),
    powerWatts: numeric(gpu?.power), powerLimitWatts: numeric(gpu?.power_limit)
  }));
  if (Array.isArray(record.processes) && (record.processes_available === true || record.processes.length > 0)) {
    server.processes = record.processes.map(process => ({
      gpuUuid: string(process?.uuid), pid: integer(process?.pid), user: string(process?.user),
      name: string(process?.name)?.split(/[\\/]/).at(-1) ?? null, gpuMemoryMiB: numeric(process?.memory)
    }));
  }
  return server;
}

function resourceSnapshot({servers, records, paused, pausedServers}, now = Date.now()) {
  return {
    schemaVersion: 1, generatedAt: new Date(now).toISOString(), staleAfterMs: STALE_AFTER_MS, paused,
    servers: servers.map(id => serverSnapshot(id, records.get(id), paused || pausedServers.has(id), now))
  };
}

function localToken(dir) {
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  const filename = path.join(dir, 'api-token');
  try {
    fs.writeFileSync(filename, randomBytes(32).toString('hex') + '\n', {flag: 'wx', mode: 0o600});
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size !== 65 || (process.platform !== 'win32' && (stat.mode & 0o077))) {
      throw Error('Invalid or accessible API token file');
    }
    const token = fs.readFileSync(fd, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(token)) throw Error('Invalid API token');
    return token;
  } finally {
    fs.closeSync(fd);
  }
}

async function startResourceApi({dir, readState, port = PORT}) {
  const token = localToken(dir);
  const expected = Buffer.from('Bearer ' + token);
  let authority;
  const server = http.createServer({headersTimeout: 5000, requestTimeout: 5000}, (req, res) => {
    function send(status, value, headers = {}) {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers
      });
      res.end(JSON.stringify(value));
    }
    if (req.headers.host !== authority || req.headers.origin !== undefined) {
      return send(403, {error: 'local_access_only'});
    }
    if (req.url !== ROUTE) return send(404, {error: 'not_found'});
    if (req.method !== 'GET') return send(405, {error: 'method_not_allowed'}, {Allow: 'GET'});
    const auth = Buffer.from(req.headers.authorization || '');
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      return send(401, {error: 'unauthorized'}, {'WWW-Authenticate': 'Bearer'});
    }
    const state = readState();
    if (!state) return send(503, {error: 'configuration_unavailable'});
    send(200, resourceSnapshot(state));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({host: HOST, port, exclusive: true}, () => {
      authority = `${HOST}:${server.address().port}`;
      resolve();
    });
  });
  return {url: `http://${authority}${ROUTE}`, close: () => server.close()};
}

module.exports = {startResourceApi, resourceSnapshot};
