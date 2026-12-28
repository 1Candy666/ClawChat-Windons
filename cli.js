// Command-line AI tools: how to install and sign in to each one, and the environment they run in.
// No Electron in here, so test/cli-install.js can run it with plain Node.
const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const isWin = process.platform === 'win32';

// Install commands are copied from each vendor's own documentation (checked 2026-12-28).
// They run in Windows PowerShell; `npm` is the alternative when the vendor's download site is unreachable.
const TOOLS = {
  codex: {
    name: 'Codex', bin: 'codex', login: 'codex login', docs: 'https://github.com/openai/codex',
    script: 'irm https://chatgpt.com/codex/install.ps1 | iex', npm: 'npm install -g @openai/codex',
    env: { CODEX_NON_INTERACTIVE: '1' }, // otherwise the installer ends by offering to start Codex in this window
  },
  claude: {
    name: 'Claude Code', bin: 'claude', login: 'claude', docs: 'https://code.claude.com/docs/en/setup',
    script: 'irm https://claude.ai/install.ps1 | iex', npm: 'npm install -g @anthropic-ai/claude-code@latest',
  },
  agy: {
    name: 'Antigravity CLI', bin: 'agy', login: 'agy', docs: 'https://antigravity.google/docs/cli/install',
    script: 'irm https://antigravity.google/cli/install.ps1 | iex',
  },
  qoder: {
    name: 'Qoder CLI', bin: 'qodercli', login: 'qodercli login', docs: 'https://docs.qoder.com/cli/install',
    script: 'irm https://qoder.com/install.ps1 | iex', npm: 'npm install -g @qoder-ai/qodercli',
  },
  gemini: {
    name: 'Gemini CLI', bin: 'gemini', login: 'gemini', docs: 'https://geminicli.com/docs/get-started/installation/',
    npm: 'npm install -g @google/gemini-cli',
  },
};

// ---------- environment ----------
// An installer adds its folder to the user's PATH in the registry, which a running program does not see.
// refreshEnv() re-reads it, so a tool installed a minute ago works without restarting the app.
let regEnv = { path: '', gemini: '' };
const psExe = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function refreshEnv() {
  if (!isWin) return Promise.resolve();
  // base64 keeps non-ASCII user names intact whatever the console code page is
  const ps = "$p=@('User','Machine')|%{[Environment]::GetEnvironmentVariable('Path',$_)}; $g=[Environment]::GetEnvironmentVariable('GEMINI_API_KEY','User');"
    + "[Console]::Out.Write((@(($p -join ';'),[string]$g)|%{[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_))}) -join '|')";
  return new Promise((resolve) => {
    execFile(psExe(), ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, (err, out) => {
      if (!err) {
        const [p, g] = String(out).trim().split('|').map((x) => Buffer.from(x || '', 'base64').toString('utf8'));
        regEnv = { path: p || '', gemini: g || '' };
      }
      resolve();
    });
  });
}

function cliEnv() {
  const env = { ...process.env };
  const extra = [];
  if (isWin) {
    // set by PowerShell 7 when it started us; Windows PowerShell then loads the wrong modules and loses Get-FileHash
    for (const k of Object.keys(env)) if (k.toLowerCase() === 'psmodulepath') delete env[k];
    extra.push(regEnv.path);
    if (env.APPDATA) extra.push(path.join(env.APPDATA, 'npm'));
    if (env.LOCALAPPDATA) extra.push(path.join(env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin'), path.join(env.LOCALAPPDATA, 'Programs', 'codex'));
    extra.push(path.join(os.homedir(), '.local', 'bin'));
    if (!env.GEMINI_API_KEY && regEnv.gemini) env.GEMINI_API_KEY = regEnv.gemini;
  } else {
    extra.push('/usr/local/bin', path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.npm-global', 'bin'));
  }
  const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  env[key] = [env[key], ...extra].filter(Boolean).join(path.delimiter);
  return env;
}

// ---------- install / sign-in window ----------
const psq = (s) => "'" + String(s).replace(/'/g, "''") + "'";

// The script shown in the PowerShell window. The vendor's command runs in a child process, so an `exit`
// inside it cannot close the window before the person has read the result.
function installScript(tool, command, doneFile) {
  return `$Host.UI.RawUI.WindowTitle = ${psq('安装 ' + tool.name)}
Write-Host ${psq(`正在安装 ${tool.name}，下面是官方安装命令：`)} -ForegroundColor Cyan
Write-Host ${psq('  ' + command)}
Write-Host ${psq('下载可能要几分钟，期间没有进度显示是正常的，请不要关掉这个窗口。')}
Write-Host ''
& ${psq(psExe())} -NoProfile -ExecutionPolicy Bypass -Command ${psq(command)}
$code = $LASTEXITCODE
Set-Content -LiteralPath ${psq(doneFile)} -Value $code -Encoding ASCII
Write-Host ''
if ($code -eq 0) { Write-Host ${psq('安装命令执行完了。回到 ClawChat，那里会自动检测。')} -ForegroundColor Green }
else { Write-Host ${psq('安装没有成功，原因见上面的英文提示。可以截图发给别人看，或者回到 ClawChat 换一种安装方式。')} -ForegroundColor Red }
if (-not $env:CLAWCHAT_TEST) { Read-Host ${psq('按回车键关闭这个窗口')} | Out-Null }
`;
}

function loginScript(tool, hint) {
  return `$Host.UI.RawUI.WindowTitle = ${psq('登录 ' + tool.name)}
Write-Host ${psq(hint)} -ForegroundColor Cyan
Write-Host ''
${tool.login}
Write-Host ''
if (-not $env:CLAWCHAT_TEST) { Read-Host ${psq('登录完成后，按回车键关闭这个窗口')} | Out-Null }
`;
}

// opens a visible PowerShell window; `start` gives it its own console even though this program has none
function openWindow(file, script, env, cwd) {
  fs.writeFileSync(file, '\ufeff' + script, 'utf8'); // Windows PowerShell needs the BOM to read Chinese text
  return new Promise((resolve) => {
    const child = spawn('cmd.exe', ['/d', '/c', `start "ClawChat" "${psExe()}" -NoProfile -ExecutionPolicy Bypass -File "${file}"`],
      { cwd, env, windowsVerbatimArguments: true, stdio: 'ignore' });
    child.on('error', (e) => resolve({ ok: false, msg: String(e.message) }));
    child.on('close', (code) => resolve(code === 0 ? { ok: true } : { ok: false, msg: `打不开 PowerShell 窗口（代码 ${code}）` }));
  });
}

const doneFile = (dir, kind) => path.join(dir, `install-${kind}.done`);

async function install(dir, kind, method) {
  const tool = TOOLS[kind], command = tool && tool[method === 'npm' ? 'npm' : 'script'];
  if (!command) return { ok: false, msg: '没有这种安装方式' };
  if (!isWin) return { ok: false, msg: '快捷安装只支持 Windows' };
  await refreshEnv();
  if (method === 'npm' && !(await hasNpm())) return { ok: false, needNode: true, msg: '这台电脑还没有 Node.js（npm）' };
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(doneFile(dir, kind), { force: true });
  return openWindow(path.join(dir, `install-${kind}.ps1`), installScript(tool, command, doneFile(dir, kind)), { ...cliEnv(), ...tool.env }, os.homedir());
}

// null while the window is still working, otherwise the exit code
function installResult(dir, kind) {
  if (!TOOLS[kind]) return null;
  try { const t = fs.readFileSync(doneFile(dir, kind), 'utf8').trim(); return t === '' ? null : Number(t); } catch { return null; }
}

async function login(dir, kind, hint) {
  const tool = TOOLS[kind];
  if (!tool) return { ok: false, msg: '没有这个工具' };
  if (!isWin) return { ok: false, msg: '只支持 Windows' };
  await refreshEnv();
  fs.mkdirSync(dir, { recursive: true });
  return openWindow(path.join(dir, `login-${kind}.ps1`), loginScript(tool, hint || '按提示完成登录。'), cliEnv(), os.homedir());
}

function hasNpm() {
  return new Promise((resolve) => execFile(isWin ? 'where.exe' : 'which', ['npm'], { env: cliEnv(), windowsHide: true }, (err) => resolve(!err)));
}

module.exports = { TOOLS, cliEnv, refreshEnv, install, installResult, login, installScript, loginScript };
