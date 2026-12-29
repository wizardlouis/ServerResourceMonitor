const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {installUpdate} = require('../desktop/install-update.cjs');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'install-update-test-'));
const fakeFile = dir => { const file = path.join(dir, 'update.exe'); fs.writeFileSync(file, 'signed by caller'); return file; };

test('rejects a relative or wrong-platform update before touching the app', async () => {
  await assert.rejects(() => installUpdate({file: 'update.exe', version: '2', app: {platform: 'win32'}}), {code: 'UPDATE_INVALID_FILE'});
  const dir = tempDir();
  try {
    const file = path.join(dir, 'update.zip'); fs.writeFileSync(file, 'checked');
    await assert.rejects(() => installUpdate({file, version: '2', app: {platform: 'win32'}}), {code: 'UPDATE_INVALID_FILE'});
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('opens a Windows installer and does not relaunch or replace the app', async () => {
  const dir = tempDir(); const file = fakeFile(dir); const calls = [];
  const app = {platform: 'win32', relaunch: () => calls.push('relaunch'), quit: () => calls.push('quit')};
  const shell = {openPath: async value => { calls.push(['openPath', value]); return ''; }};
  try {
    const result = await installUpdate({file, version: '2.0.0', app, shell});
    assert.equal(result.launchedInstaller, true);
    assert.deepEqual(calls, [['openPath', file], 'quit']);
    assert.equal(fs.readFileSync(file, 'utf8'), 'signed by caller');
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('replaces the original APPIMAGE path, sets 755 and relaunches with execPath', async () => {
  const dir = tempDir(); const target = path.join(dir, 'installed.AppImage'); const file = path.join(dir, 'download.AppImage');
  fs.writeFileSync(target, 'old'); fs.chmodSync(target, 0o700); fs.writeFileSync(file, 'new');
  const previous = process.env.APPIMAGE; process.env.APPIMAGE = target;
  const calls = []; const app = {platform: 'linux', getPath: () => path.join(dir, 'mounted', 'app.asar'), relaunch: opts => calls.push(['relaunch', opts]), quit: () => calls.push('quit')};
  try {
    await installUpdate({file, version: '2.0.0', app});
    assert.equal(fs.readFileSync(target, 'utf8'), 'new');
    if(process.platform!=='win32') assert.equal(fs.statSync(target).mode & 0o777, 0o755);
    assert.deepEqual(calls, [['relaunch', {execPath: target}], 'quit']);
  } finally {
    if (previous === undefined) delete process.env.APPIMAGE; else process.env.APPIMAGE = previous;
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('does not block relaunch when post-replacement cleanup fails', async () => {
  const dir = tempDir(); const target = path.join(dir, 'installed.AppImage'); const file = path.join(dir, 'download.AppImage');
  fs.writeFileSync(target, 'old'); fs.writeFileSync(file, 'new');
  const previous = process.env.APPIMAGE; process.env.APPIMAGE = target;
  const calls = []; const app = {platform: 'linux', relaunch: opts => calls.push(['relaunch', opts]), quit: () => calls.push('quit')};
  const originalRm = fsp.rm;
  fsp.rm = async () => { throw new Error('mock cleanup failure'); };
  try {
    const result = await installUpdate({file, version: '2.0.0', app});
    assert.match(result.cleanupWarning, /清理失败/);
    assert.deepEqual(calls, [['relaunch', {execPath: target}], 'quit']);
    assert.equal(fs.readFileSync(target, 'utf8'), 'new');
  } finally {
    fsp.rm = originalRm;
    if (previous === undefined) delete process.env.APPIMAGE; else process.env.APPIMAGE = previous;
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('opens a Linux deb with the system installer', async () => {
  const dir = tempDir(); const file = path.join(dir, 'update.deb'); fs.writeFileSync(file, 'checked'); const calls = [];
  const shell = {openPath: async value => { calls.push(value); return ''; }};
  const result = await installUpdate({file, version: '2.0.0', app: {platform: 'linux'}, shell});
  assert.equal(result.launchedInstaller, true);
  assert.deepEqual(calls, [file]);
  fs.rmSync(dir, {recursive: true, force: true});
});

test('macOS validates the package and rolls back if replacement fails', async () => {
  const dir = tempDir(); const appPath = path.join(dir, 'Server Resource Monitor.app');
  const info = path.join(appPath, 'Contents'); fs.mkdirSync(info, {recursive: true});
  fs.writeFileSync(path.join(info, 'Info.plist'), 'current');
  const zip = path.join(dir, 'update.zip'); fs.writeFileSync(zip, 'checked');
  const calls = []; let extracted;
  const shell = {execFile: async (command, args) => {
    calls.push([command, args]);
    if (command.endsWith('ditto')) { extracted = path.join(args[3], 'Server Resource Monitor.app'); fs.mkdirSync(path.join(extracted, 'Contents'), {recursive: true}); fs.writeFileSync(path.join(extracted, 'Contents', 'Info.plist'), 'new'); return {}; }
    if (command.endsWith('plutil')) return {stdout: args.at(-1) === path.join(appPath, 'Contents', 'Info.plist') ? 'local.shen.ServerResourceMonitor.CrossPlatform\n' : '2.0.0\n'};
    return {};
  }};
  const app = {platform: 'darwin', appPath, relaunch: () => calls.push('relaunch'), quit: () => calls.push('quit')};
  try {
    await assert.rejects(() => installUpdate({file: zip, version: '2.0.0', app, shell}), /标识不一致/);
    assert.ok(fs.existsSync(appPath), 'old app remains after validation failure');
    assert.equal(calls.some(call => call === 'relaunch'), false);
  } finally { await fsp.rm(dir, {recursive: true, force: true}); }
});

test('retain previous executable until the installed version confirms its first render', async t=>{
  const {confirmUpdate}=require('../desktop/install-update.cjs');
  const dir=tempDir(), target=path.join(dir,'monitor.AppImage'), file=path.join(dir,'new.AppImage');
  const old=process.env.APPIMAGE;
  t.after(()=>{if(old===undefined)delete process.env.APPIMAGE;else process.env.APPIMAGE=old;fs.rmSync(dir,{recursive:true,force:true});});
  process.env.APPIMAGE=target;
  fs.writeFileSync(target,'old');fs.writeFileSync(file,'new');
  const app={platform:'linux',getVersion:()=>'1',relaunch(){},quit(){}};
  await installUpdate({file,version:'2',app,dir});
  const marker=path.join(dir,'pending-update.json');
  const backup=path.join(dir,JSON.parse(fs.readFileSync(marker)).folder,path.basename(target));
  await confirmUpdate(app,dir);
  assert.equal(fs.readFileSync(backup,'utf8'),'old');
  await confirmUpdate({...app,getVersion:()=>'2'},dir);
  assert.ok(!fs.existsSync(marker)&&!fs.existsSync(backup));
  assert.equal(fs.readFileSync(target,'utf8'),'new');
});
