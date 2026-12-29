'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createUsage({dir, version, powerMonitor, onChange} = {}) {
  if (!dir) throw new TypeError('usage dir is required');
  const filename = path.join(dir, 'usage.json');
  const currentVersion = String(version || 'unknown');
  const clock = () => {
    if (powerMonitor && typeof powerMonitor.monotonicNow === 'function') return Number(powerMonitor.monotonicNow());
    if (powerMonitor && typeof powerMonitor.now === 'function') return Number(powerMonitor.now());
    return Number(process.hrtime.bigint()) / 1e6;
  };
  let totals = {}, warning = '';
  let running = false, suspended = false, lastAt = null, remainderMs = 0;
  let tickTimer = null, persistTimer = null;
  const listeners = powerMonitor && typeof powerMonitor.on === 'function' ? powerMonitor : null;
  // Keep the same per-user file across upgrades. Never replace unreadable history
  // with an empty session when the file is corrupt or access is temporarily lost.
  let blocked = false;
  let pendingSeconds = 0;
  function validTotals(value) {
    return value && typeof value === 'object' && !Array.isArray(value)
      && Object.values(value).every(v => Number.isSafeInteger(v) && v >= 0);
  }
  function readTotals() {
    try {
      const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
      if (validTotals(saved?.totals)) return saved.totals;
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      if (!(error instanceof SyntaxError)) {
        warning = '读取历史时长暂时失败，将自动重试；原文件已保留。';
        return null;
      }
    }
    blocked = true;
    warning = '读取历史时长失败，已保留损坏原文件。本次计时不会覆盖历史。';
    return null;
  }
  totals = readTotals() ?? {};
  function state() { return {totals: {...totals}, message: warning}; }
  function changed() { try { onChange?.(state()); } catch {} }
  function save() {
    if (blocked) return;
    const merged = readTotals();
    if (!merged) { changed(); return; }
    try {
      if (pendingSeconds) merged[currentVersion] = (merged[currentVersion] || 0) + pendingSeconds;
      if (!validTotals(merged)) throw Error('计时超出范围');
      fs.mkdirSync(dir, {recursive: true});
      const tmp = `${filename}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({totals: merged}), {mode: 0o600}); fs.renameSync(tmp, filename);
      const recovered = !!warning;
      totals = merged; pendingSeconds = 0; warning = '';
      if (recovered) changed();
    } catch { warning = '保存失败，请检查本机存储空间和权限。'; }
  }
  function accrue() {
    if (!running || suspended) return;
    const now = clock(); if (!Number.isFinite(now)) return;
    if (lastAt === null) { lastAt = now; return; }
    remainderMs += Math.max(0, now - lastAt); lastAt = now;
    const seconds = Math.floor(remainderMs / 1000); remainderMs -= seconds * 1000;
    if (seconds) {
      totals[currentVersion] = (totals[currentVersion] || 0) + seconds;
      pendingSeconds += seconds;
      changed();
    }
  }
  function onSuspend() { accrue(); suspended = true; lastAt = null; save(); }
  function onResume() { if (running) { suspended = false; lastAt = clock(); } }
  return {
    start() { if (running) return; running = true; suspended = false; lastAt = clock(); listeners?.on('suspend', onSuspend); listeners?.on('resume', onResume); tickTimer = setInterval(accrue, 1000); tickTimer.unref?.(); persistTimer = setInterval(() => { accrue(); save(); }, 60000); persistTimer.unref?.(); changed(); },
    stop() { accrue(); running = false; suspended = false; lastAt = null; if (tickTimer) clearInterval(tickTimer); if (persistTimer) clearInterval(persistTimer); tickTimer = persistTimer = null; listeners?.off?.('suspend', onSuspend); listeners?.off?.('resume', onResume); save(); },
    state() { accrue(); return state(); },
  };
}

module.exports = {createUsage};
