import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { db, generateId } from './db.ts';
import { broadcastToUsers } from './ws.ts';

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
  last_seen_at?: number | null;
  last_login_at?: number | null;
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

export function getKigaliDateString(ts = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ts));
}

export function getKigaliDayBoundsMs(dateStr: string): { start: number; end: number } {
  const start = new Date(`${dateStr}T00:00:00.000+02:00`).getTime();
  const end = new Date(`${dateStr}T23:59:59.999+02:00`).getTime();
  return {
    start: isNaN(start) ? Date.now() - 86400000 : start,
    end: isNaN(end) ? Date.now() : end,
  };
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || req.ip || 'unknown').slice(0, 64);
}

export function parseDeviceLabel(ua: string | undefined): string {
  if (!ua) return 'Unknown Device';
  const s = ua;
  let browser = 'Browser';
  if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browser = 'Chrome';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browser = 'Safari';
  else if (/node|curl|undici/i.test(s)) browser = 'API Client';

  let os = 'Desktop';
  if (/iPhone|iPad/i.test(s)) os = 'iOS';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/Windows/i.test(s)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/Linux/i.test(s)) os = 'Linux';

  return `${browser} on ${os}`;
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

export function ensureUserInDefaultGroup(userId: string, companyId: string, role: string): void {
  if (role === 'client') return;
  const defaults = db
    .prepare("SELECT id FROM chats WHERE company_id = ? AND chat_type = 'workmate' AND is_default_group = 1 AND is_archived = 0")
    .all(companyId) as Array<{ id: string }>;
  const now = Date.now();
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO chat_participants (chat_id, user_id, joined_at, participant_role) VALUES (?, ?, ?, ?)'
  );
  for (const ch of defaults) {
    stmt.run(ch.id, userId, now, role === 'manager' ? 'admin' : 'member');
  }
}

export function logLoginActivity(params: {
  companyId: string;
  userId?: string | null;
  email?: string | null;
  portal?: string | null;
  authMethod: string;
  success: boolean;
  failureReason?: string | null;
  req?: Request;
}): void {
  const ua = params.req?.headers['user-agent'];
  const ip = params.req ? getClientIp(params.req) : 'system';
  const device = parseDeviceLabel(typeof ua === 'string' ? ua : undefined);
  const now = Date.now();
  db.prepare(`
    INSERT INTO login_activity_logs (
      id, company_id, user_id, email, portal, auth_method, success, failure_reason,
      device_info, ip_address, user_agent, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId('log'),
    params.companyId,
    params.userId || null,
    params.email || null,
    params.portal || null,
    params.authMethod,
    params.success ? 1 : 0,
    params.failureReason || null,
    device,
    ip,
    typeof ua === 'string' ? ua.slice(0, 240) : null,
    now
  );
}

export function recordSecurityEventAndNotifyAdmin(params: {
  companyId: string;
  actorId?: string | null;
  targetUserId?: string | null;
  eventType: string;
  title: string;
  summary: string;
  details?: Record<string, unknown>;
  req?: Request;
}): void {
  const now = Date.now();
  const ua = params.req?.headers['user-agent'];
  const ip = params.req ? getClientIp(params.req) : null;
  const device = parseDeviceLabel(typeof ua === 'string' ? ua : undefined);

  db.prepare(`
    INSERT INTO security_audit_logs (
      id, company_id, actor_id, target_user_id, event_type, summary, details_json, ip_address, device_info, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId('sec'),
    params.companyId,
    params.actorId || null,
    params.targetUserId || null,
    params.eventType,
    params.summary,
    params.details ? JSON.stringify(params.details) : null,
    ip,
    device,
    now
  );

  const managers = db
    .prepare("SELECT id FROM users WHERE company_id = ? AND role = 'manager' AND deleted_at IS NULL")
    .all(params.companyId) as Array<{ id: string }>;

  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, company_id, user_id, kind, title, body, link_chat_id, link_job_id, created_at)
    VALUES (?, ?, ?, 'security_alert', ?, ?, NULL, NULL, ?)
  `);
  const managerIds: string[] = [];
  for (const m of managers) {
    managerIds.push(m.id);
    insertNotif.run(generateId('ntf'), params.companyId, m.id, params.title, params.summary, now);
  }
  if (managerIds.length > 0) {
    broadcastToUsers(params.companyId, managerIds, 'notification:new', {
      kind: 'security_alert',
      title: params.title,
      body: params.summary,
    });
  }
}

export function createSessionForUser(userId: string, companyId: string, req?: Request): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hmac = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  const token = `${rawToken}.${hmac}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  const ua = typeof req?.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 240) : null;
  const ip = req ? getClientIp(req) : null;
  const deviceInfo = parseDeviceLabel(ua || undefined);

  db.prepare(`
    INSERT INTO sessions (id, user_id, company_id, token_hash, device_info, ip_address, user_agent, last_active_at, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(generateId('sess'), userId, companyId, tokenHash, deviceInfo, ip, ua, now, now + SESSION_DURATION_MS, now);

  db.prepare('UPDATE users SET last_login_at = ?, last_seen_at = ?, failed_login_count = 0 WHERE id = ?').run(
    now,
    now,
    userId
  );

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
           u.last_seen_at, u.last_login_at, u.deleted_at,
           s.id AS session_id, s.expires_at, s.last_active_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as
    | (AuthUser & { deleted_at: number | null; session_id: string; expires_at: number; last_active_at: number | null })
    | undefined;

  if (!row) return null;
  const now = Date.now();
  if (row.expires_at < now || row.deleted_at !== null || row.is_locked === 1) {
    return null;
  }

  // Throttled session & user last-active stamp (every 60s)
  if (!row.last_active_at || now - row.last_active_at > 60000) {
    db.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?').run(now, row.session_id);
    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, row.id);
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
    last_seen_at: now,
    last_login_at: row.last_login_at ?? null,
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
  if (token) {
    req.sessionTokenHash = crypto.createHash('sha256').update(token).digest('hex');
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

export function canUserAccessChat(
  user: Pick<AuthUser, 'id' | 'role' | 'company_id'>,
  chatId: string
): boolean {
  const chat = db
    .prepare(
      `SELECT id, company_id, chat_type, client_id, job_card_id, is_private_job, is_default_group, is_archived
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
        is_default_group: number | null;
        is_archived: number | null;
      }
    | undefined;

  if (!chat || chat.company_id !== user.company_id) return false;

  if (user.role === 'manager') {
    return true;
  }

  if (chat.is_archived === 1) {
    return false;
  }

  if (user.role === 'receptionist') {
    if (chat.chat_type === 'client_reception' || chat.is_private_job === 1 || chat.is_default_group === 1 || chat.id === 'chat_workmate_general') {
      return true;
    }
    const isParticipant = db
      .prepare('SELECT 1 FROM chat_participants WHERE chat_id = ? AND user_id = ? LIMIT 1')
      .get(chat.id, user.id);
    if (isParticipant) return true;
    // Allow access to direct workmate threads if no explicit restricted membership was configured
    const partCount = db.prepare('SELECT COUNT(*) AS cnt FROM chat_participants WHERE chat_id = ?').get(chat.id) as {
      cnt: number;
    };
    return partCount.cnt === 0;
  }

  if (user.role === 'client') {
    return chat.chat_type === 'client_reception' && chat.client_id === user.id;
  }

  if (user.role === 'worker') {
    if (chat.chat_type !== 'workmate') return false;

    if (chat.is_default_group === 1 || chat.id === 'chat_workmate_general') {
      return true;
    }

    const isParticipant = db
      .prepare('SELECT 1 FROM chat_participants WHERE chat_id = ? AND user_id = ? LIMIT 1')
      .get(chat.id, user.id);
    if (!isParticipant) return false;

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
