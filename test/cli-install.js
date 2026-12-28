// Windows only: runs the real install window for each tool given (kind:method), then checks the tool starts.
// node test/cli-install.js codex:script gemini:npm
const os = require('os'), path = require('path'), fs = require('fs');
const { spawnSync } = require('child_process');
const cli = require('../cli');

process.env.CLAWCHAT_TEST = '1'; // the window closes by itself instead of waiting for Enter
(async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), '安装 测试-')), 'cli-setup'); // Chinese and a space in the path, as on real machines
  let bad = 0;
  for (const a of process.argv.slice(2)) {
    const [kind, method] = a.split(':');
    const r = await cli.install(dir, kind, method);
    let code = null;
    for (let i = 0; r.ok && code === null && i < 200; i++) { await new Promise((x) => setTimeout(x, 3000)); code = cli.installResult(dir, kind); }
    await cli.refreshEnv();
    const v = spawnSync(cli.TOOLS[kind].bin, ['--version'], { shell: true, env: cli.cliEnv(), encoding: 'utf8', timeout: 60000 });
    const ok = r.ok && code === 0 && v.status === 0;
    if (!ok) bad++;
    if (!ok) { const t = cli.TOOLS[kind]; const d = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', method === 'npm' ? t.npm : t.script], { env: { ...cli.cliEnv(), ...t.env }, encoding: 'utf8', timeout: 300000 }); console.log('--- same command again, with its output:\n' + d.stdout + d.stderr); }
    const env = cli.cliEnv(); const where = spawnSync('where.exe', [cli.TOOLS[kind].bin], { env, encoding: 'utf8' });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${a} opened=${JSON.stringify(r)} exit=${code} version=${(v.stdout + v.stderr).trim().split('\n')[0]} at=${where.stdout.trim().split(/\r?\n/)[0]}`);
  }
  process.exit(bad ? 1 : 0);
})();
