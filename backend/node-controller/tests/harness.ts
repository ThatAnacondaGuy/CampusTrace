// Boots the real server in a throwaway folder and database, so tests exercise
// it over HTTP and never touch the developer's uploads, data or .env file.
import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const TSX = path.join(ROOT, 'node_modules/tsx/dist/cli.mjs');
export const DEVICE_KEY = 'test-device-key';

const freePort = () => new Promise<number>((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address() as net.AddressInfo;
    s.close(() => resolve(port));
  });
});

export class TestServer {
  url = '';
  output = '';
  readonly cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'campustrace-test-'));
  readonly uploads = path.join(this.cwd, 'backend', 'uploads');
  private readonly mongo = process.env.MONGODB_TEST_URI
    || `mongodb://127.0.0.1:27017/campustrace_test_${process.pid}`;
  private child!: ChildProcess;
  private env!: NodeJS.ProcessEnv;

  async start() {
    fs.symlinkSync(path.join(ROOT, 'eng.traineddata'), path.join(this.cwd, 'eng.traineddata'));
    const port = await freePort();
    this.url = `http://127.0.0.1:${port}`;
    this.env = {
      ...process.env, BACKEND_PORT: String(port), MONGODB_URI: this.mongo, IOT_DEVICE_KEY: DEVICE_KEY,
      ALLOWED_EMAIL_DOMAIN: 'dypvp.edu.in', VLV_SERVICE_URL: 'http://127.0.0.1:9',
      SMTP_USER: '', SMTP_PASS: '', NODE_ENV: 'test',
    };
    this.child = spawn(process.execPath, [TSX, path.join(ROOT, 'backend/node-controller/server.ts')],
      { cwd: this.cwd, env: this.env });
    this.child.stdout!.on('data', (d) => { this.output += d; });
    this.child.stderr!.on('data', (d) => { this.output += d; });
    for (let i = 0; i < 150; i++) {
      if (await this.healthy()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Server did not start:\n${this.output}`);
  }

  async stop() {
    this.child?.kill();
    const conn = await mongoose.createConnection(this.mongo).asPromise();
    await conn.dropDatabase();
    await conn.close();
    fs.rmSync(this.cwd, { recursive: true, force: true });
  }

  healthy = () => fetch(`${this.url}/health`).then((r) => r.ok, () => false);

  get = (p: string, cookie = '') => fetch(this.url + p, { headers: { cookie } });

  post = (p: string, body: unknown, headers: Record<string, string> = {}) => fetch(this.url + p, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });

  /** Without SMTP the server prints codes to its terminal, as a developer would see them. */
  lastCode(email: string) {
    const m = [...this.output.matchAll(/To: (\S+)\s+Code: >>> (\d+) <<</g)].filter((x) => x[1] === email).pop();
    if (!m) throw new Error(`No code printed for ${email}`);
    return m[2];
  }

  async requestCode(email: string) {
    const res = await this.post('/api/auth/send-otp', { email });
    if (!res.ok) throw new Error(`send-otp returned ${res.status}`);
    return this.lastCode(email);
  }

  async loginStudent(email: string) {
    const res = await this.post('/api/auth/verify-otp', { email, otp: await this.requestCode(email) });
    return cookieOf(res);
  }

  addStaff(staffId: string, pin: string) {
    return new Promise<number | null>((resolve) => {
      const p = spawn(process.execPath, [TSX, path.join(ROOT, 'scripts/add-staff.ts'), staffId],
        { cwd: this.cwd, env: this.env });
      p.on('close', resolve);
      p.stdin.on('error', () => {});
      p.stdin.end(`${pin}\n`);
    });
  }

  async loginStaff(staffId: string, pin: string) {
    await this.addStaff(staffId, pin);
    return cookieOf(await this.post('/api/auth/staff-login', { staffId, pin }));
  }

  upload(cookie: string, file: Buffer, name = 'photo.jpg', fields: Record<string, string> = {}) {
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(file)]), name);
    for (const [k, v] of Object.entries({ secretKey: 'torn corner', lat: '18.52', lng: '73.85', ...fields })) {
      if (v) form.append(k, v);
    }
    return fetch(`${this.url}/api/claims/found`, { method: 'POST', body: form, headers: { cookie } });
  }
}

export const cookieOf = (res: Response) => (res.headers.getSetCookie()[0] || '').split(';')[0];

/** A synthetic card. The numbers are made up. */
export const card = (number: string) => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="#fff"/>
   <g font-family="Arial" fill="#111"><text x="60" y="100" font-size="44">SPECIMEN TEST CARD</text>
   <text x="60" y="380" font-size="64">${number}</text></g></svg>`,
)).jpeg({ quality: 95 });
