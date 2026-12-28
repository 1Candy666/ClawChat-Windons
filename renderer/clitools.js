/* ClawChat — command-line tools: install, sign in and add each vendor's CLI from the settings page.
   The commands themselves live in cli.js (main process); this page only names a tool. */
'use strict';

let CLI_TOOLS = {};
const cliState = {}; // kind -> { state: 'checking' | 'ok' | 'none' | 'installing', msg }
let cliChecked = false;

// what the sign-in window tells the person to do
const CLI_LOGIN_HINT = {
  codex: '浏览器会打开 ChatGPT 登录页，用你的 ChatGPT 账号登录即可。',
  claude: '按提示用 Claude 账号登录（需要付费会员或 Console 账号）。看到对话界面后输入 /exit 退出。',
  agy: '选择用 Google 账号登录，浏览器会打开登录页。看到对话界面就说明登录好了，按两次 Ctrl+C 退出。',
  qoder: '按提示用 Qoder 账号登录。',
  gemini: '选择「Use Gemini API key」并粘贴你的 API Key（个人 Google 账号已不能登录）。看到对话界面后输入 /quit 退出。',
};
const CLI_NOTE = {
  codex: '用 ChatGPT 会员额度', claude: '用 Claude 付费会员额度', agy: '用 Google 账号额度，AI Pro / Ultra 更多',
  qoder: '按 Qoder credits 计费', gemini: '只支持付费的 Gemini API Key；安装需要 Node.js',
};

async function loadCliTools() { try { CLI_TOOLS = await window.claw.cliTools(); } catch { CLI_TOOLS = {}; } }

function cliToolsRowsHTML() {
  return CLI_PRESETS.map((p) => {
    const t = CLI_TOOLS[p.kind]; if (!t) return '';
    const s = cliState[p.kind] || { state: 'checking' };
    const badge = s.state === 'ok' ? `<span class="badge tb-done">已安装${s.msg ? ' · ' + esc(s.msg.slice(0, 40)) : ''}</span>`
      : s.state === 'installing' ? '<span class="badge tb-waiting">安装中，进度看弹出的窗口</span>'
      : s.state === 'none' ? '<span class="badge">未安装</span>' : '<span class="badge">检测中…</span>';
    const added = S.providers.some((x) => x.kind === p.kind);
    const btns = s.state === 'ok'
      ? `<button class="btn" data-clact="login" data-kind="${p.kind}">登录</button>${added ? '<span class="desc">已在模型服务里</span>' : `<button class="btn primary" data-clact="add" data-kind="${p.kind}">添加到模型服务</button>`}`
      : s.state === 'none' ? `<button class="btn primary" data-clact="install" data-kind="${p.kind}">安装</button>`
      : s.state === 'installing' ? `<button class="btn" data-clact="recheck" data-kind="${p.kind}">重新检测</button>` : '';
    return `<div class="sk-row"><div><b>${esc(t.name)}</b> ${badge}<div class="desc">${esc(CLI_NOTE[p.kind])}</div>${s.err ? `<div class="desc" style="color:var(--danger)">${esc(s.err)}</div>` : ''}</div><div class="sk-meta">${btns}</div></div>`;
  }).join('');
}

function cliToolsCardHTML() {
  if (!cliChecked) { cliChecked = true; setTimeout(checkAllCli, 0); }
  return `<div class="card" id="cli-tools"><h3>命令行工具</h3>
    <div class="desc" style="margin:-4px 0 10px;font-size:12px">各家 AI 的命令行工具，装好并登录后，就能在 ClawChat 里用你的会员额度，不用 API Key。安装用的都是各家官方的命令。</div>
    <div id="cli-rows">${cliToolsRowsHTML()}</div>
    <div class="row-actions" style="margin-top:8px"><button class="btn" data-clact="recheckall">全部重新检测</button></div></div>`;
}
// only the rows, so half-typed text in the rest of the page is left alone
function drawCliRows() { const el = $('#cli-rows'); if (el) el.innerHTML = cliToolsRowsHTML(); }

async function checkCli(kind) {
  const command = S.providers.find((x) => x.kind === kind)?.command || '';
  let r = await window.claw.cliCheck({ kind, command });
  if (!r.ok && command) r = await window.claw.cliCheck({ kind });
  cliState[kind] = r.ok ? { state: 'ok', msg: r.msg } : { state: 'none' };
  return r.ok;
}
async function checkAllCli() {
  const kinds = Object.keys(CLI_TOOLS).filter((k) => cliState[k]?.state !== 'installing');
  kinds.forEach((k) => { cliState[k] = { state: 'checking' }; });
  drawCliRows();
  await window.claw.cliRefresh();
  await Promise.all(kinds.map(async (k) => { await checkCli(k); drawCliRows(); }));
}

function installCliModal(kind) {
  const t = CLI_TOOLS[kind]; if (!t) return;
  const ways = [t.script && ['script', '官方安装脚本（推荐，不需要别的软件）', t.script], t.npm && ['npm', t.script ? 'npm 安装（官方网站连不上时用，需要 Node.js）' : 'npm 安装（需要 Node.js）', t.npm]].filter(Boolean);
  modal(`<h3>安装 ${esc(t.name)}</h3>
    <div class="desc" style="font-size:12.5px;line-height:1.7">点「开始安装」会打开一个 PowerShell 窗口，运行下面这条官方命令。它会从网上下载程序并装到你的电脑上，不需要管理员权限。</div>
    ${ways.map(([m, label, cmd], i) => `<div class="field"><label><input type="radio" style="width:auto;margin:0 4px 0 0" name="cli-way" value="${m}" ${i ? '' : 'checked'}> ${label}</label><code style="display:block;user-select:text;word-break:break-all;margin-top:4px">${esc(cmd)}</code></div>`).join('')}
    <div class="desc" style="font-size:12px"><a href="${esc(t.docs)}" target="_blank" style="color:var(--accent)">查看官方安装说明</a></div>
    <div class="desc" id="cli-err" style="color:var(--danger);font-size:12.5px"></div>
    <div class="foot"><button class="btn" id="m-cancel">取消</button><button class="btn primary" id="m-ok">开始安装</button></div>`,
  (m, close) => {
    $('#m-cancel', m).onclick = close;
    $('#m-ok', m).onclick = async () => {
      const ok = $('#m-ok', m); ok.disabled = true;
      const r = await window.claw.cliInstall(kind, m.querySelector('input[name="cli-way"]:checked').value);
      if (!r.ok) {
        ok.disabled = false;
        $('#cli-err', m).innerHTML = esc(r.msg) + (r.needNode ? '。请先到 <a href="https://nodejs.org/zh-cn/download" target="_blank" style="color:var(--accent)">nodejs.org</a> 下载 LTS 版安装，装好后回来再点一次。' : '');
        return;
      }
      close(); cliState[kind] = { state: 'installing' }; drawCliRows(); watchInstall(kind);
    };
  });
}

async function watchInstall(kind) {
  const mine = cliState[kind];
  for (let i = 0; i < 600 && cliState[kind] === mine; i++) { // 30 minutes
    await new Promise((r) => setTimeout(r, 3000));
    const code = await window.claw.cliInstallResult(kind);
    if (code === null) continue;
    if (cliState[kind] !== mine) return;
    await window.claw.cliRefresh();
    const t = CLI_TOOLS[kind];
    if (await checkCli(kind)) toast(`${t.name} 装好了，接着点「登录」`, 6000);
    else cliState[kind].err = code === 0 ? '安装命令跑完了，但还是找不到这个程序。重启 ClawChat 再检测一次。' : `安装没有成功（代码 ${code}），原因见弹出的窗口。${t.script && t.npm ? '可以再点「安装」换另一种方式。' : ''}`;
    drawCliRows();
    return;
  }
}

async function cliToolAction(act, kind) {
  if (act === 'install') return installCliModal(kind);
  if (act === 'recheckall') return checkAllCli();
  if (act === 'recheck') { cliState[kind] = { state: 'checking' }; drawCliRows(); await window.claw.cliRefresh(); await checkCli(kind); return drawCliRows(); }
  if (act === 'add') return $(`[data-clipreset="${CLI_PRESETS.findIndex((p) => p.kind === kind)}"]`)?.click();
  if (act === 'login') {
    const r = await window.claw.cliLogin(kind, CLI_LOGIN_HINT[kind]);
    toast(r.ok ? '已打开登录窗口。登录好以后，在模型服务里点「测试对话」确认' : '打不开登录窗口：' + r.msg, 6000);
  }
}
