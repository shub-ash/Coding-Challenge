// Installs Piston language packages at image build time.
// Usage: node install-packages.js node=20.11.1 python=3.12.0 ...
// (The Piston base image ships Node 15 and no curl, so this uses the core http module.)
'use strict';
const http = require('http');
const { spawn } = require('child_process');

const PORT = 2999;

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      { host: '127.0.0.1', port: PORT, method, path, headers: { 'content-type': 'application/json' } },
      res => {
        let out = '';
        res.on('data', c => (out += c));
        res.on('end', () => resolve({ status: res.statusCode, body: out }));
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const specs = process.argv.slice(2);
  // Start the API directly (skipping docker-entrypoint.sh's cgroup setup, which needs
  // --privileged and isn't required just to download + unpack packages).
  const api = spawn('node', ['/piston_api/src'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'inherit' });

  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    try {
      ready = (await request('GET', '/api/v2/runtimes')).status === 200;
    } catch (_) {
      await sleep(1000);
    }
  }
  if (!ready) throw new Error('Piston API did not start');

  for (const spec of specs) {
    const [language, version] = spec.split('=');
    console.log(`Installing ${language} ${version}...`);
    const res = await request('POST', '/api/v2/packages', { language, version });
    console.log(`  -> ${res.status} ${res.body}`);
    if (res.status !== 200) throw new Error(`Failed to install ${spec}`);
  }

  console.log('Installed runtimes:', (await request('GET', '/api/v2/runtimes')).body);
  api.kill('SIGTERM');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
