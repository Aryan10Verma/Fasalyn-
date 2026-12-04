// First-run setup: asks for your Gemini API key and saves it to .env next to server.js.
// The key stays on this computer. It is never sent to the browser or put in the zip.
const fs = require('fs'), path = require('path'), readline = require('readline');
const ENV = path.join(__dirname, '.env');
function save(key) {
  let txt = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
  txt = /^GEMINI_API_KEY=.*$/m.test(txt) ? txt.replace(/^GEMINI_API_KEY=.*$/m, 'GEMINI_API_KEY=' + key) : (txt && !txt.endsWith('\n') ? txt + '\n' : txt) + 'GEMINI_API_KEY=' + key + '\n';
  fs.writeFileSync(ENV, txt, { mode: 0o600 });
}
async function test(key) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } });
    return r.ok ? 'ok' : `Google answered ${r.status}`;
  } catch (e) { return 'could not reach Google: ' + e.message; }
}
function ask() {
  return new Promise(res => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Paste your Gemini API key for the Ask Fasalyn chat (or press Enter to skip): ', a => { rl.close(); res(a.trim()); });
  });
}
async function run() {
  const key = await ask();
  if (!key) { console.log('Skipped. The chat stays off until you run "npm run setup".'); return ''; }
  const t = await test(key);
  console.log(t === 'ok' ? 'Key works.' : `Saved, but the test failed (${t}).`);
  save(key); console.log('Saved to .env on this computer only.');
  return key;
}
module.exports = { run };
if (require.main === module) run();
