// Works out whether you're doomscrolling right now: a feed site in the front
// browser tab. Nothing is recorded or sent anywhere; main.js only gets a
// yes/no every few seconds.
//
// macOS: `lsappinfo` says which app is in front (no permission needed). If
//   it's a browser, AppleScript asks it for the current tab's URL. macOS asks
//   you once per browser whether DeskPet may do that.
// Windows: a small PowerShell loop reports the front window's title, and the
//   site is guessed from that. (Untested.)
const { execFile, spawn } = require('child_process');

const EVERY = 5; // seconds between checks

const FEED_HOSTS = /(^|\.)(instagram\.com|tiktok\.com|x\.com|twitter\.com|reddit\.com|facebook\.com|threads\.net)$/;
function isDoomUrl(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (FEED_HOSTS.test(u.hostname)) return true;
  return /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname.startsWith('/shorts');
}

const FEED_TITLES = /\b(Instagram|TikTok|Reddit|Facebook|Threads)\b|YouTube Shorts|#shorts|\/ X\b| on X\b/i;
const isDoomTitle = (title) => FEED_TITLES.test(title || '');

// Chromium browsers all answer the same AppleScript; Safari words it differently.
const CHROMIUM = new Set([
  'com.google.Chrome', 'com.google.Chrome.beta', 'com.google.Chrome.canary', 'company.thebrowser.Browser',
  'com.brave.Browser', 'com.microsoft.edgemac', 'com.vivaldi.Vivaldi', 'com.operasoftware.Opera',
]);
const SAFARI = new Set(['com.apple.Safari', 'com.apple.SafariTechnologyPreview']);
// Apps that are a feed all by themselves.
const FEED_APPS = new Set(['com.zhiliaoapp.musically', 'com.burbn.instagram']);

const run = (cmd, args, timeout = 2500) =>
  new Promise((resolve) =>
    execFile(cmd, args, { timeout }, (err, out, errOut) => {
      if (err && process.env.DESKPET_DEBUG) console.log(`[doom] ${cmd} failed: ${(errOut || err.message).trim()}`);
      resolve(err ? null : out.trim());
    })
  );

async function macCheck() {
  const asn = await run('lsappinfo', ['front']);
  if (!asn) return false;
  const info = await run('lsappinfo', ['info', '-only', 'bundleid', asn]);
  const id = /bundleID="([^"]+)"/.exec(info || '')?.[1];
  if (process.env.DESKPET_DEBUG) console.log(`[doom] front app ${id || 'unknown'}`);
  if (!id) return false;
  if (FEED_APPS.has(id)) return true;
  if (!CHROMIUM.has(id) && !SAFARI.has(id)) return false;
  const tab = SAFARI.has(id) ? 'current tab' : 'active tab';
  // The first time, macOS shows "DeskPet wants to control <browser>" and this
  // waits for your answer, so the timeout is long. A short one used to time
  // out while the prompt was still up, count that as a "no" and stop asking.
  // If you do say no, later calls fail at once with error -1743, which is cheap.
  const url = await run('osascript', ['-e', `tell application id "${id}" to get URL of ${tab} of front window`], 120000);
  if (process.env.DESKPET_DEBUG) console.log(`[doom] ${id} -> ${url === null ? 'failed' : url}`);
  return url !== null && isDoomUrl(url);
}

// Close the front tab, but only if it's still a doomscroll tab right now.
// Checked again here because you might have switched tabs since the last look.
async function macClose() {
  const asn = await run('lsappinfo', ['front']);
  const info = asn && (await run('lsappinfo', ['info', '-only', 'bundleid', asn]));
  const id = /bundleID="([^"]+)"/.exec(info || '')?.[1];
  if (!id || (!CHROMIUM.has(id) && !SAFARI.has(id))) return false;
  const tab = SAFARI.has(id) ? 'current tab' : 'active tab';
  const url = await run('osascript', ['-e', `tell application id "${id}" to get URL of ${tab} of front window`], 5000);
  if (!url || !isDoomUrl(url)) return false;
  const done = await run('osascript', ['-e', `tell application id "${id}" to close ${tab} of front window`], 5000);
  if (process.env.DESKPET_DEBUG) console.log(`[doom] closed ${id} tab: ${done !== null}`);
  return done !== null;
}

// ---------- Windows ----------
let ps = null;
let lastTitle = '';
const PS_SCRIPT = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class W {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
while ($true) {
  $sb = New-Object System.Text.StringBuilder 512
  [void][W]::GetWindowText([W]::GetForegroundWindow(), $sb, 512)
  [Console]::Out.WriteLine($sb.ToString()); [Console]::Out.Flush()
  Start-Sleep -Seconds ${EVERY}
}`;

function startWindowsWatcher() {
  ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS_SCRIPT], { windowsHide: true });
  let buf = '';
  ps.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    if (lines.length) lastTitle = lines[lines.length - 1];
  });
  ps.on('error', () => { ps = null; });
}

// Windows has no way to ask a browser for its tab, so: if the front window's
// title is still a feed, press Ctrl+W in it. (Untested.)
async function winClose() {
  if (!isDoomTitle(lastTitle)) return false;
  const ok = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "(New-Object -ComObject WScript.Shell).SendKeys('^w')"], 5000);
  return ok !== null;
}

function closeTab() {
  if (process.env.DESKPET_FAKE_DOOM) return Promise.resolve(true);
  if (process.platform === 'darwin') return macClose();
  if (process.platform === 'win32') return winClose();
  return Promise.resolve(false);
}

// ---------- start / stop ----------
let timer = null;

function start(onTick) {
  if (timer) return;
  if (process.platform === 'win32') startWindowsWatcher();
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    let doom = false;
    if (process.env.DESKPET_FAKE_DOOM) doom = true; // for testing the health drain
    else if (process.platform === 'darwin') doom = await macCheck();
    else if (process.platform === 'win32') doom = isDoomTitle(lastTitle);
    busy = false;
    if (timer) onTick(doom, EVERY);
  }, EVERY * 1000);
}

function stop() {
  clearInterval(timer);
  timer = null;
  if (ps) { ps.kill(); ps = null; }
}

module.exports = { start, stop, closeTab, isDoomUrl, isDoomTitle };
