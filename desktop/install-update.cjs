'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {execFile: childExecFile} = require('node:child_process');

function updateError(message, code = 'UPDATE_FAILED') {
  const error = new Error(message);
  error.code = code;
  return error;
}

function platformOf(app) { return app?.platform || app?.getPlatform?.() || process.platform; }

function executablePath(app) {
  const value = app?.getPath?.('exe') || app?.executablePath || app?.appPath || process.env.APPIMAGE;
  if (!value || !path.isAbsolute(value)) throw updateError('无法确定当前应用安装位置');
  return value;
}

function bundlePath(app) {
  const value = app?.appPath;
  if (value && value.endsWith('.app')) return value;
  const exe = executablePath(app);
  const marker = `.app${path.sep}`;
  const index = exe.indexOf(marker);
  if (index >= 0) return exe.slice(0, index + marker.length - 1);
  if (exe.endsWith('.app')) return exe;
  throw updateError('无法确定当前 macOS 应用包位置');
}

function run(shell, command, args) {
  const fn = shell?.execFile || shell?.run;
  if (fn) return Promise.resolve(fn.call(shell, command, args, {windowsHide: true})).then(result => {
    if (typeof result === 'string') return {stdout: result, stderr: ''};
    return result || {stdout: '', stderr: ''};
  });
  return new Promise((resolve, reject) => childExecFile(command, args, {windowsHide: true}, (error, stdout, stderr) => {
    if (error) { error.stdout = stdout; error.stderr = stderr; reject(error); }
    else resolve({stdout, stderr});
  }));
}

async function openInstaller(shell, file, platform = process.platform) {
  if (typeof shell?.openPath === 'function') {
    const result = await shell.openPath(file);
    if (result) throw updateError(`无法打开安装程序：${result}`);
    return;
  }
  await run(shell, platform === 'win32' ? 'explorer.exe' : 'xdg-open', [file]);
}

function relaunch(app, execPath) {
  if (typeof app?.relaunch !== 'function' || typeof app?.quit !== 'function') {
    throw updateError('应用不支持重启更新');
  }
  if (execPath) app.relaunch({execPath}); else app.relaunch();
  app.quit();
}

async function readPlist(shell, bundle, key) {
  const result = await run(shell, '/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', path.join(bundle, 'Contents', 'Info.plist')]);
  return String(result.stdout || '').trim();
}

async function prepareMac(file, version, app, shell, target, staging) {
    const currentID = await readPlist(shell, target, 'CFBundleIdentifier');
    await run(shell, '/usr/bin/ditto', ['-x', '-k', file, staging]);
    const entries = await fsp.readdir(staging, {withFileTypes: true});
    const candidate = entries.find(entry => entry.isDirectory() && entry.name.endsWith('.app'));
    if (!candidate) throw updateError('更新包中没有 macOS 应用');
    const extracted = path.join(staging, candidate.name);
    const candidateID = await readPlist(shell, extracted, 'CFBundleIdentifier');
    const candidateVersion = await readPlist(shell, extracted, 'CFBundleShortVersionString');
    if (candidateID !== currentID) throw updateError('更新包与当前应用标识不一致');
    if (version != null && candidateVersion !== String(version)) throw updateError('更新包版本与校验版本不一致');
    await run(shell, '/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', extracted]);
    return extracted;
}

// Keep the previous executable until the replacement reports a successful first render.
async function confirmUpdate(app, dir) {
  const marker = path.join(dir,'pending-update.json');
  let record;
  try { record = JSON.parse(await fsp.readFile(marker,'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return; throw e; }
  const target = platformOf(app)==='darwin' ? bundlePath(app) : process.env.APPIMAGE;
  if (!target || record.target !== target || record.version !== app.getVersion()
      || !/^\.server-resource-monitor-backup-[a-zA-Z0-9]{6}$/.test(record.folder)) return;
  const backup = path.join(path.dirname(target),record.folder);
  if (!(await fsp.lstat(backup)).isDirectory()) return;
  await fsp.rm(path.join(backup,path.basename(target)),{recursive:true,force:true});
  await fsp.rmdir(backup);
  await fsp.unlink(marker);
}

async function replaceApp({file, version, app, shell, dir}, platform) {
  const mac = platform==='darwin';
  const target = mac ? bundlePath(app) : process.env.APPIMAGE || executablePath(app);
  if (!path.isAbsolute(target)) throw updateError('无法确定原始安装路径','UPDATE_NOT_WRITABLE');
  const parent = path.dirname(target);
  await fsp.access(parent,fs.constants.W_OK).catch(()=>{throw updateError('应用安装目录不可写','UPDATE_NOT_WRITABLE');});
  const staging = await fsp.mkdtemp(path.join(parent,'.server-resource-monitor-update-'));
  let cleanupWarning;
  try {
    const candidate = mac ? await prepareMac(file,version,app,shell,target,staging)
                          : path.join(staging,path.basename(target));
    if (!mac) {
      await fsp.copyFile(file,candidate);
      await fsp.chmod(candidate,0o755);
    }
    const backup = await fsp.mkdtemp(path.join(parent,'.server-resource-monitor-backup-'));
    const old = path.join(backup,path.basename(target));
    await fsp.rename(target,old);
    try {
      await fsp.rename(candidate,target);
    } catch (error) {
      try { await fsp.rename(old,target); }
      catch { throw updateError(`${error.message}；旧版恢复失败，备份仍保留于 ${old}`,'UPDATE_ROLLBACK_FAILED'); }
      await fsp.rmdir(backup).catch(()=>{});
      throw error;
    }
    if (dir) {
      const record = {target,version,folder:path.basename(backup)};
      await fsp.writeFile(path.join(dir,'pending-update.json'),JSON.stringify(record),{mode:0o600})
        .catch(()=>{cleanupWarning='旧版备份保留于 '+backup;});
    }
  } finally {
    await fsp.rm(staging,{recursive:true,force:true}).catch(()=>{cleanupWarning='临时文件清理失败';});
  }
  relaunch(app,mac ? undefined : target);
  return {platform,version,cleanupWarning};
}

async function installUpdate({file, version, app, shell = {}, dir}) {
  if (!file || !path.isAbsolute(file)) throw updateError('更新文件必须是绝对路径', 'UPDATE_INVALID_FILE');
  const platform = platformOf(app);
  const extension = path.extname(file).toLowerCase();
  if ((platform === 'darwin' && extension !== '.zip') || (platform === 'win32' && extension !== '.exe') || (platform === 'linux' && !['.appimage', '.deb'].includes(extension))) {
    throw updateError('更新文件格式与当前系统不匹配', 'UPDATE_INVALID_FILE');
  }
  await fsp.stat(file).catch(() => { throw updateError('更新文件不存在', 'UPDATE_INVALID_FILE'); });
  if (platform === 'win32' || extension === '.deb') {
    await openInstaller(shell, file, platform);
    app?.quit?.();
    return {platform, version, launchedInstaller: true};
  }
  return replaceApp({file, version, app, shell, dir}, platform);
}

module.exports = {installUpdate,confirmUpdate};
