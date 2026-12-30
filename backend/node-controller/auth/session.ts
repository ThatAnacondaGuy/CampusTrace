import { createHash, randomBytes } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import mongoose, { Schema } from 'mongoose';

export type Role = 'STUDENT' | 'SECURITY';

interface ISession {
  tokenHash: string;
  role: Role;
  subject: string; // Campus email for students, staff ID for security
  expiresAt: Date;
}

const COOKIE = 'ct_session';
const LIFETIME_MS = 12 * 60 * 60 * 1000;

const SessionSchema = new Schema<ISession>({
  tokenHash: { type: String, required: true, unique: true },
  role: { type: String, required: true, enum: ['STUDENT', 'SECURITY'] },
  subject: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model<ISession>('Session', SessionSchema);

// Only the hash is stored, so a leaked database does not hand out live sessions.
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
});

function tokenFrom(req: Request) {
  const pair = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  return pair?.slice(COOKIE.length + 1);
}

export async function startSession(res: Response, role: Role, subject: string) {
  const token = randomBytes(32).toString('base64url');
  await Session.create({ tokenHash: hash(token), role, subject, expiresAt: new Date(Date.now() + LIFETIME_MS) });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: LIFETIME_MS });
}

export async function endSession(req: Request, res: Response) {
  const token = tokenFrom(req);
  if (token) await Session.deleteOne({ tokenHash: hash(token) });
  res.clearCookie(COOKIE, cookieOptions());
}

/** Goes after requireSession. */
export const requireRole = (role: Role) => (_req: Request, res: Response, next: NextFunction) => {
  if (res.locals.session.role !== role) return res.status(403).json({ error: 'You do not have access to this.' });
  next();
};

export async function requireSession(req: Request, res: Response, next: NextFunction) {
  try {
    const token = tokenFrom(req);
    const session = token && await Session.findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } });
    if (!session) return res.status(401).json({ error: 'Please log in.' });
    res.locals.session = session;
    next();
  } catch (err) {
    next(err);
  }
}
