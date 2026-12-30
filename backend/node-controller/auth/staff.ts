import { randomBytes, scrypt, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import mongoose, { Schema } from 'mongoose';
import { Session } from './session';

const derive = promisify(scrypt) as (pin: string, salt: string, length: number) => Promise<Buffer>;

export const MIN_PIN_LENGTH = 6;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

const StaffAccount = mongoose.model('StaffAccount', new Schema({
  staffId: { type: String, required: true, unique: true },
  salt: { type: String, required: true },
  pinHash: { type: String, required: true },
}));

const failures = new Map<string, { count: number; since: number }>();

/** Creates the account, or changes its PIN and signs it out everywhere. */
export async function saveStaffAccount(staffId: string, pin: string) {
  if (pin.length < MIN_PIN_LENGTH) throw new Error(`The PIN needs at least ${MIN_PIN_LENGTH} characters.`);
  const salt = randomBytes(16).toString('hex');
  const pinHash = (await derive(pin, salt, 32)).toString('hex');
  await StaffAccount.updateOne({ staffId }, { salt, pinHash }, { upsert: true });
  await Session.deleteMany({ role: 'SECURITY', subject: staffId });
}

export async function checkStaffPin(staffId: string, pin: string): Promise<'OK' | 'WRONG' | 'LOCKED'> {
  const now = Date.now();
  for (const [id, f] of failures) if (now - f.since > LOCK_MS) failures.delete(id);

  const failed = failures.get(staffId) || { count: 0, since: now };
  if (failed.count >= MAX_FAILURES) return 'LOCKED';
  // Count the attempt before the slow hash, so parallel guesses cannot slip past the limit.
  failures.set(staffId, { count: failed.count + 1, since: now });

  // Unknown IDs do the same work, so response time does not reveal which IDs exist.
  const account = await StaffAccount.findOne({ staffId });
  const actual = await derive(pin, account?.salt || 'no-such-account', 32);
  if (!account || !timingSafeEqual(actual, Buffer.from(account.pinHash, 'hex'))) return 'WRONG';

  failures.delete(staffId);
  return 'OK';
}
