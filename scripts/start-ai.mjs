// Starts the Python AI service from its virtual environment on macOS, Linux and Windows.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const service = path.resolve(import.meta.dirname, '../backend/python-vlv-service');
const uvicorn = ['venv/bin/uvicorn', 'venv/Scripts/uvicorn.exe']
  .map((file) => path.join(service, file))
  .find(existsSync);

if (!uvicorn) {
  console.error('[AI] No Python environment found. Follow "Python AI Microservice Setup" in README.md, then run npm start again.');
  process.exit(1);
}

const child = spawn(uvicorn, ['main:app', '--port', '8000'], {
  cwd: service,
  stdio: 'inherit',
  env: {
    // The models are public. Without this, an expired Hugging Face login on this computer blocks the download.
    HF_HUB_DISABLE_IMPLICIT_TOKEN: '1',
    // Plain HTTP continues an interrupted download. The default (Xet) starts the 3.7 GB model again.
    HF_HUB_DISABLE_XET: '1',
    ...process.env,
  },
});
child.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
