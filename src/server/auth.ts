import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { db, generateId } from './db.ts';

export type UserRole = 'client' | 'worker' | 'receptionist' | 'manager';

export interface AuthUser {
  id: string;
  company_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  auth_provider: 'password' | 'google' | 'walkin';
  role: UserRole;
  worker_category_id: string | null;
  worker_category_name?: string | null;
  desk_focus: 'studio' | 'design' | 'both' | null;
  is_available: number;
  is_locked: number;
  avatar_url?: string | null;
  preferred_language?: 'en' | 'rw';
  theme_preference?: 'dark' | 'light';
  notify_email?: number;
  notify_sound?: number;
  notify_job_updates?: number;
}

export interface AuthedRequest extends Request {
  authUser?: AuthUser;
  sessionTokenHash?: string;
}

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

let firebaseAdminReady = false;
function ensureFirebaseAdmin(): boolean {
  if (firebaseAdminReady) return true;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return false;
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (!cfg.projectId || cfg.projectId === 'remixed-project-id') return false;
    if (!getApps().length) {
      initializeApp({ projectId: cfg.projectId });
    } else {
      getApp();
    }
    firebaseAdminReady = true;
    return true;
  } catch {
    return false;
  }
}

export async function verifyGoogleIdToken(idToken: string) {
  if (!ensureFirebaseAdmin()) {
    throw new Error('Google Sign-In verification is not configured on this server.');
  }
  return getFirebaseAdminAuth().verifyIdToken(idToken);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function createSessionForUser(userId: string, companyId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hmac = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  const token = `${rawToken}.${hmac}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const now = Date.now();

  db.prepare(`
    INSERT INTO sessions (id, user_id, company_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(generateId('sess'), userId, companyId, tokenHash, now + SESSION_DURATION_MS, now);

  return token;
}

export function revokeToken(token: string): void {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function resolveUserFromToken(token: string | undefined | null): AuthUser | null {
  if (!token || !token.includes('.')) return null;
  const [rawToken, hmac] = token.split('.');
  if (!rawToken || !hmac) return null;

  const expectedHmac = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  const a = Buffer.from(hmac, 'hex');
  const b = Buffer.from(expectedHmac, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare(`
    SELECT u.id, u.company_id, u.name, u.email, u.phone, u.auth_provider, u.role,
           u.worker_category_id, wc.name AS worker_category_name, u.desk_focus,
           u.is_available, u.is_locked, u.avatar_url, u.preferred_language,
           u.theme_preference, u.notify_email, u.notify_sound, u.notify_job_updates,
           u.deleted_at, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as (AuthUser & { deleted_at: number | null; expires_at: number }) | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now() || row.deleted_at !== null || row.is_locked === 1) {
    return null;
  }

  return {
    id: row.id,
    company_id: row.company_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    auth_provider: row.auth_provider,
    role: row.role,
    worker_category_id: row.worker_category_id,
    worker_category_name: row.worker_category_name,
    desk_focus: row.desk_focus,
    is_available: row.is_available,
    is_locked: row.is_locked,
    avatar_url: row.avatar_url || null,
    preferred_language: row.preferred_language === 'rw' ? 'rw' : 'en',
    theme_preference:
      row.theme_preference === 'light'
        ? 'light'
        : row.theme_preference === 'dark'
        ? 'dark'
        : row.role === 'client'
        ? 'light'
        : 'dark',
    notify_email: row.notify_email ?? 1,
    notify_sound: row.notify_sound ?? 1,
    notify_job_updates: row.notify_job_updates ?? 1,
  };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = resolveUserFromToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required or account locked.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    next();
  };
}

/**
 * Strictly strips all financial fields from job cards when viewed by
 * graphic designers, photographers, or custom creative workers.
 */
export function sanitizeJobCardForUser<T extends Record<string, unknown>>(
  job: T,
  user: AuthUser
): Record<string, unknown> {
  if (user.role !== 'worker') {
    return job;
  }
  const {
    agreed_price_rwf: _p,
    amount_paid_rwf: _a,
    balance_rwf: _b,
    payment_code: _c,
    ...workerSafe
  } = job;
  return workerSafe;
}

/**
 * Strict role-based chat access guard used consistently across REST APIs,
 * file downloads, AI summarization, and WebSocket broadcasts.
 */
export function canUserAccessChat(
  user: Pick<AuthUser, 'id' | 'role' | 'company_id'>,
  chatId: string
): boolean {
  const chat = db
    .prepare(
      `SELECT id, company_id, chat_type, client_id, job_card_id, is_private_job
       FROM chats WHERE id = ?`
    )
    .get(chatId) as
    | {
        id: string;
        company_id: string;
        chat_type: string;
        client_id: string | null;
        job_card_id: string | null;
        is_private_job: number | null;
      }
    | undefined;

  if (!chat || chat.company_id !== user.company_id) return false;

  if (user.role === 'manager' || user.role === 'receptionist') {
    return true;
  }

  if (user.role === 'client') {
    return chat.chat_type === 'client_reception' && chat.client_id === user.id;
  }

  if (user.role === 'worker') {
    if (chat.chat_type !== 'workmate') return false;

    // General studio/design announcement channel does not carry private job cards
    if (chat.id === 'chat_workmate_general') {
      return true;
    }

    // Must be an explicit participant in this workmate/private job thread
    const isParticipant = db
      .prepare('SELECT 1 FROM chat_participants WHERE chat_id = ? AND user_id = ? LIMIT 1')
      .get(chat.id, user.id);
    if (!isParticipant) return false;

    // Extra isolation guard if tied to a job card: only assigned employee may access
    if (chat.job_card_id) {
      const job = db
        .prepare('SELECT assigned_worker_id FROM job_cards WHERE id = ?')
        .get(chat.job_card_id) as { assigned_worker_id: string | null } | undefined;
      if (job && job.assigned_worker_id && job.assigned_worker_id !== user.id) {
        return false;
      }
    }

    return true;
  }

  return false;
}

export function canUserAccessJob(
  user: Pick<AuthUser, 'id' | 'role' | 'company_id'>,
  job: { company_id: string; client_id?: string | null; assigned_worker_id?: string | null }
): boolean {
  if (job.company_id !== user.company_id) return false;
  if (user.role === 'manager' || user.role === 'receptionist') return true;
  if (user.role === 'client') return job.client_id === user.id;
  if (user.role === 'worker') return job.assigned_worker_id === user.id;
  return false;
}
