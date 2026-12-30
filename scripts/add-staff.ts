// Creates a security staff login, or changes its PIN:  npm run staff:add -- SEC-001
import 'dotenv/config';
import { createInterface } from 'readline/promises';
import { Writable } from 'stream';
import mongoose from 'mongoose';
import { MIN_PIN_LENGTH, saveStaffAccount } from '../backend/node-controller/auth/staff';

const staffId = process.argv[2]?.trim();
if (!staffId) {
  console.error('Usage: npm run staff:add -- <staff ID>');
  process.exit(1);
}

// The PIN is read from the keyboard, not the command line, so it stays out of shell history.
process.stdout.write(`PIN for ${staffId} (at least ${MIN_PIN_LENGTH} characters, not shown): `);
const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
const prompt = createInterface({ input: process.stdin, output: hidden, terminal: process.stdin.isTTY });
const pin = (await prompt.question('')).trim();
prompt.close();
process.stdout.write('\n');

try {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campustrace');
  await saveStaffAccount(staffId, pin);
  console.log(`${staffId} can now log in.`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
