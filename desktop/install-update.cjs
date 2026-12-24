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

async function installMac({file, version, app, shell}) {
  const target = bundlePath(app);
  const parent = path.dirname(target);
  await fsp.access(parent, fs.constants.W_OK).catch(() => { throw updateError('应用安装目录不可写，请使用有权限的账户更新', 'UPDATE_NOT_WRITABLE'); });
  const currentID = await readPlist(shell, target, 'CFBundleIdentifier');
  // Keep extraction beside the installed bundle so the final rename stays on
  // one filesystem and never leaves an extra searchable .app in the install dir.
  const tempRoot = await fsp.mkdtemp(path.join(parent, '.server-resource-monitor-update-'));
  let backup;
  try {
    await run(shell, '/usr/bin/ditto', ['-x', '-k', file, tempRoot]);
    const entries = await fsp.readdir(tempRoot, {withFileTypes: true});
    const candidate = entries.find(entry => entry.isDirectory() && entry.name.endsWith('.app'));
    if (!candidate) throw updateError('更新包中没有 macOS 应用');
    const extracted = path.join(tempRoot, candidate.name);
    const candidateID = await readPlist(shell, extracted, 'CFBundleIdentifier');
    const candidateVersion = await readPlist(shell, extracted, 'CFBundleShortVersionString');
    if (candidateID !== currentID) throw updateError('更新包与当前应用标识不一致');
    if (version != null && candidateVersion !== String(version)) throw updateError('更新包版本与校验版本不一致');
    await run(shell, '/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', extracted]);
    backup = await fsp.mkdtemp(path.join(parent, '.server-resource-monitor-backup-'));
    const backupPath = path.join(backup, path.basename(target));
    await fsp.rename(target, backupPath);
    try {
      await fsp.rename(extracted, target);
    } catch (error) {
      try {
        await fsp.rename(backupPath, target);
      } catch (restoreError) {
        throw updateError(`${error.message}；旧版恢复失败，备份仍保留于 ${backupPath}`, 'UPDATE_ROLLBACK_FAILED');
      }
      throw error;
    }
    await fsp.rm(backup, {recursive: true, force: true});
    await fsp.rm(tempRoot, {recursive: true, force: true});
    relaunch(app);
    return {platform: 'darwin', version: candidateVersion};
  } catch (error) {
    await fsp.rm(tempRoot, {recursive: true, force: true}).catch(() => {});
    throw error;
  }
}

async function installAppImage({file, version, app}) {
  const target = process.env.APPIMAGE || executablePath(app);
  if (!path.isAbsolute(target)) throw updateError('无法确定 AppImage 原始安装路径', 'UPDATE_NOT_WRITABLE');
  await fsp.access(path.dirname(target), fs.constants.W_OK).catch(() => { throw updateError('应用安装目录不可写，请使用有权限的账户更新', 'UPDATE_NOT_WRITABLE'); });
  const staging = await fsp.mkdtemp(path.join(path.dirname(target), '.server-resource-monitor-update-'));
  const temp = path.join(staging, path.basename(target));
  let backupDir;
  let backup;
  try {
    await fsp.copyFile(file, temp);
    await fsp.chmod(temp, 0o755);
    backupDir = await fsp.mkdtemp(path.join(path.dirname(target), '.server-resource-monitor-backup-'));
    backup = path.join(backupDir, path.basename(target));
    await fsp.rename(target, backup);
    try {
      await fsp.rename(temp, target);
    } catch (error) {
      try {
        await fsp.rename(backup, target);
        await fsp.rm(backupDir, {recursive: true, force: true});
      }
      catch { throw updateError(`${error.message}；旧版恢复失败，备份仍保留于 ${backup}`, 'UPDATE_ROLLBACK_FAILED'); }
      throw error;
    }
    await fsp.rm(backupDir, {recursive: true, force: true});
  } finally {
    await fsp.rm(staging, {recursive: true, force: true}).catch(() => {});
  }
  relaunch(app, target);
  return {platform: 'linux', version};
}

async function installUpdate({file, version, app, shell = {}}) {
  if (!file || !path.isAbsolute(file)) throw updateError('更新文件必须是绝对路径', 'UPDATE_INVALID_FILE');
  const platform = platformOf(app);
  const extension = path.extname(file).toLowerCase();
  if ((platform === 'darwin' && extension !== '.zip') || (platform === 'win32' && extension !== '.exe') || (platform === 'linux' && !['.appimage', '.deb'].includes(extension))) {
    throw updateError('更新文件格式与当前系统不匹配', 'UPDATE_INVALID_FILE');
  }
  await fsp.stat(file).catch(() => { throw updateError('更新文件不存在', 'UPDATE_INVALID_FILE'); });
  if (platform === 'darwin') return installMac({file, version, app, shell});
  if (platform === 'win32' || extension === '.deb') {
    await openInstaller(shell, file, platform);
    app?.quit?.();
    return {platform, version, launchedInstaller: true};
  }
  return installAppImage({file, version, app});
}

module.exports = {installUpdate};
