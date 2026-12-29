const {spawn} = require('node:child_process');
const path = require('node:path');
const {validAlias} = require('./model.cjs');
const {BoundedUtf8, parseMetrics} = require('./collector-utils.cjs');
const sshExecutable = () => process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe') : '/usr/bin/ssh';
function collect(alias, script, {spawnImpl = spawn, timeout = 18000} = {}) {
  if (!validAlias(alias)) throw Error('无效 SSH 别名');
  let child, cancel;
  const promise = new Promise((resolve, reject) => {
    child = spawnImpl(sshExecutable(), ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=1', alias, 'python3 -'], {windowsHide: true, shell: false});
    let output = new BoundedUtf8(), stderr = '', settled = false, timer;
    const stopChild = () => { try { child?.kill(); } catch {} };
    const finish = (error, value, terminate = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (terminate) stopChild();
      output = null;
      child = null;
      error ? reject(error) : resolve(value);
    };
    cancel = () => finish(Object.assign(Error('连接已取消'), {code: 'CANCELLED'}), null, true);
    timer = setTimeout(() => finish(Error('SSH 采集超时，请检查网络和 SSH 连接'), null, true), timeout);
    child.on('error', e => finish(Error(e.code === 'ENOENT' ? '找不到 OpenSSH 客户端，请安装系统 OpenSSH 客户端' : e.message)));
    child.stdin.on('error', () => {});
    child.stdout.on('data', chunk => {
      if (settled) return;
      try { output.push(chunk); } catch (error) { finish(error, null, true); }
    });
    child.stderr.on('data', chunk => { if (!settled) stderr = (stderr + chunk.toString()).slice(-2000); });
    child.on('close', code => {
      if (settled) return;
      if (code !== 0) return finish(Error(stderr.trim().slice(0, 600) || 'SSH 连接失败'));
      try { finish(null, parseMetrics(output.finish(), '服务器返回的数据格式无效；需要 Linux 和 Python 3')); }
      catch (error) { finish(error); }
    });
    child.stdin.end(script);
  });
  return {promise, cancel: () => cancel?.()};
}
module.exports = {collect, sshExecutable};
