import { Router, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { checkCode, issueCode } from '../auth/otp';
import { endSession, requireSession, startSession } from '../auth/session';
import { checkStaffPin } from '../auth/staff';

const router = Router();

const DOMAIN = (process.env.ALLOWED_EMAIL_DOMAIN || 'dypvp.edu.in').toLowerCase();

/** The address in lower case, or null if it is not a campus address. */
function campusEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  const [name, domain, ...rest] = email.split('@');
  return rest.length === 0 && domain === DOMAIN && /^[a-z0-9._%+-]{1,64}$/.test(name) ? email : null;
}

async function sendCode(email: string, code: string) {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '465'),
      secure: true,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
    await transporter.sendMail({
      from: `"CampusTrace Security" <${process.env.SMTP_USER}>`,
      to: email,
      subject: 'Your CampusTrace login code',
      text: `Your CampusTrace login code is ${code}. It expires in 10 minutes. Do not share it.`,
      html: `<h3>CampusTrace login</h3><p>Your code is <strong>${code}</strong></p><p>It expires in 10 minutes. Do not share it.</p>`
    });
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('SMTP_USER and SMTP_PASS are not set');
  } else {
    // Development only: no mail server, so show the code in the terminal.
    console.log(`\n=== LOGIN CODE (no SMTP configured) ===\nTo: ${email}\nCode: >>> ${code} <<<\n`);
  }
}

router.post('/send-otp', async (req: Request, res: Response) => {
  const email = campusEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: `Use your @${DOMAIN} email address.` });

  const code = issueCode(email);
  if (!code) return res.status(429).json({ error: 'Please wait before asking for another code.' });

  try {
    await sendCode(email, code);
    res.json({ status: 'SUCCESS' });
  } catch (err) {
    console.error('[Auth] Could not send the login code:', err);
    res.status(502).json({ error: 'The email could not be sent. Please try again later.' });
  }
});

router.post('/verify-otp', async (req: Request, res: Response, next) => {
  try {
    const email = campusEmail(req.body?.email);
    const otp = req.body?.otp;
    if (!email || typeof otp !== 'string') return res.status(400).json({ error: 'Email and code are required.' });
    if (!checkCode(email, otp.trim())) {
      return res.status(401).json({ error: 'That code is wrong or has expired. After 5 wrong tries you need a new one.' });
    }
    await startSession(res, 'STUDENT', email);
    res.json({ role: 'STUDENT', id: email });
  } catch (err) {
    next(err);
  }
});

router.post('/staff-login', async (req: Request, res: Response, next) => {
  try {
    const { staffId, pin } = req.body || {};
    if (typeof staffId !== 'string' || typeof pin !== 'string' || !staffId || staffId.length > 64 || pin.length > 128) {
      return res.status(400).json({ error: 'Staff ID and PIN are required.' });
    }
    const id = staffId.trim();
    const result = await checkStaffPin(id, pin);
    if (result === 'LOCKED') return res.status(429).json({ error: 'Too many wrong tries. Please wait 15 minutes.' });
    if (result === 'WRONG') return res.status(401).json({ error: 'Wrong staff ID or PIN.' });
    await startSession(res, 'SECURITY', id);
    res.json({ role: 'SECURITY', id });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireSession, (_req, res) => {
  const { role, subject } = res.locals.session;
  res.json({ role, id: subject });
});

router.post('/logout', async (req, res, next) => {
  try {
    await endSession(req, res);
    res.json({ status: 'SUCCESS' });
  } catch (err) {
    next(err);
  }
});

export default router;
