import { randomInt } from 'crypto';

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_WAIT_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_CODES_PER_HOUR = 5;
const MAX_GUESSES = 5;

interface Entry {
  code: string | null; // null once used up
  expires: number;
  guesses: number;
  sent: number[];
}

// In memory, so a restart clears it. Use a shared store before running more than one server.
const entries = new Map<string, Entry>();

/** Returns a new code, or null if this address has to wait before asking again. */
export function issueCode(email: string): string | null {
  const now = Date.now();
  for (const [key, entry] of entries) {
    entry.sent = entry.sent.filter((t) => now - t < HOUR_MS);
    if (entry.sent.length === 0) entries.delete(key);
  }

  const sent = entries.get(email)?.sent || [];
  if (sent.length >= MAX_CODES_PER_HOUR || now - (sent[sent.length - 1] ?? 0) < RESEND_WAIT_MS) return null;

  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  entries.set(email, { code, expires: now + CODE_LIFETIME_MS, guesses: 0, sent: [...sent, now] });
  return code;
}

/** Codes work once. After too many wrong guesses the code is thrown away. */
export function checkCode(email: string, guess: string): boolean {
  const entry = entries.get(email);
  if (!entry?.code || Date.now() > entry.expires) return false;
  if (entry.code === guess) {
    entries.delete(email);
    return true;
  }
  entry.guesses += 1;
  if (entry.guesses >= MAX_GUESSES) entry.code = null;
  return false;
}
