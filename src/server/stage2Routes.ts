import crypto from 'crypto';
import type { Express } from 'express';
import fs from 'fs';
import path from 'path';
import {
  getKigaliDateString,
  getKigaliDayBoundsMs,
  hashPassword,
  ensureUserInDefaultGroup,
  recordSecurityEventAndNotifyAdmin,
  requireAuth,
  requireRoles,
  type AuthedRequest,
} from './auth.ts';
import { db, generateId } from './db.ts';
import { broadcastToStaff, isUserOnline } from './ws.ts';

const PUBLIC_MEDIA_DIR = path.resolve(process.cwd(), 'data', 'public-media');

const ALLOWED_MEDIA_MIMES: Record<string, { ext: string; mime: string }> = {
  'image/png': { ext: 'png', mime: 'image/png' },
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/jpg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/webp': { ext: 'webp', mime: 'image/webp' },
};

function sanitizeSafeUrl(val: unknown, allowEmpty = true): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return allowEmpty ? '' : '';
  if (/^(https?:\/\/|\/|tel:|mailto:)/i.test(trimmed) && !/[<>]/.test(trimmed)) {
    return trimmed.slice(0, 500);
  }
  return '';
}

function sanitizeSafeColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const t = val.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(t)) return t;
  return fallback;
}

function parseFieldDurationMinutes(startAt?: string | null, endAt?: string | null): number | null {
  if (!startAt || !endAt) return null;
  const s = startAt.trim();
  const e = endAt.trim();
  if (!s || !e) return null;

  // HH:MM format
  if (/^\d{2}:\d{2}$/.test(s) && /^\d{2}:\d{2}$/.test(e)) {
    const [sh, sm] = s.split(':').map(Number);
    const [eh, em] = e.split(':').map(Number);
    if (sh > 23 || sm > 59 || eh > 23 || em > 59) return null;
    const startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) {
      // Support overnight shoots / night work crossing midnight
      endMins += 24 * 60;
    }
    const diff = endMins - startMins;
    return diff > 0 && diff <= 24 * 60 ? diff : null;
  }

  // ISO datetime format
  const sMs = new Date(s).getTime();
  const eMs = new Date(e).getTime();
  if (isNaN(sMs) || isNaN(eMs) || eMs <= sMs) return null;
  const diff = Math.round((eMs - sMs) / 60000);
  return diff > 0 && diff <= 48 * 60 ? diff : null;
}

function hydrateFieldAttachments(row: Record<string, unknown>): Record<string, unknown> {
  const attIds: string[] = (() => {
    try {
      return JSON.parse(String(row.attachment_ids_json || '[]'));
    } catch {
      return [];
    }
  })();
  const getAtt = db.prepare(
    'SELECT id, original_name, mime_type, size_bytes, attachment_kind, download_token, expires_at FROM attachments WHERE id = ?'
  );
  const attachments = attIds.map((id) => getAtt.get(id)).filter(Boolean);
  return { ...row, attachments };
}

function resolveDateRange(
  period: string,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string } {
  const today = getKigaliDateString();
  const todayDate = new Date(`${today}T12:00:00Z`);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  if (customStart && customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customStart) && /^\d{4}-\d{2}-\d{2}$/.test(customEnd)) {
    return customStart <= customEnd
      ? { startDate: customStart, endDate: customEnd }
      : { startDate: customEnd, endDate: customStart };
  }

  if (period === 'today' || period === '1d') {
    return { startDate: today, endDate: today };
  }
  if (period === 'yesterday') {
    const y = new Date(todayDate);
    y.setUTCDate(y.getUTCDate() - 1);
    const ys = fmt(y);
    return { startDate: ys, endDate: ys };
  }
  if (period === 'week' || period === '7d') {
    const w = new Date(todayDate);
    w.setUTCDate(w.getUTCDate() - 6);
    return { startDate: fmt(w), endDate: today };
  }
  if (period === 'last_week') {
    const end = new Date(todayDate);
    end.setUTCDate(end.getUTCDate() - 7);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 6);
    return { startDate: fmt(start), endDate: fmt(end) };
  }
  if (period === 'month' || period === '30d') {
    const m = new Date(todayDate);
    m.setUTCDate(1);
    return { startDate: period === '30d' ? fmt(new Date(todayDate.getTime() - 29 * 86400000)) : fmt(m), endDate: today };
  }
  if (period === 'last_month') {
    const firstThisMonth = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), 1));
    const lastPrev = new Date(firstThisMonth.getTime() - 86400000);
    const firstPrev = new Date(Date.UTC(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), 1));
    return { startDate: fmt(firstPrev), endDate: fmt(lastPrev) };
  }
  if (period === 'year') {
    return { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
  }
  if (period === 'all') {
    return { startDate: '2020-01-01', endDate: today };
  }

  const defStart = new Date(todayDate);
  defStart.setUTCDate(defStart.getUTCDate() - 29);
  return { startDate: fmt(defStart), endDate: today };
}

export function registerStage2Routes(app: Express): void {
  fs.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
  db.exec(`
    CREATE TABLE IF NOT EXISTS reception_reviews (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      receptionist_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      manager_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      note TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  // ============================================================================
  // FIELD WORK MANAGEMENT — Photographers & Graphic Designers (Change 02)
  // ============================================================================

  app.get('/api/field', requireAuth, requireRoles('worker', 'receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { workerId, department, date, startDate, endDate, status, fieldStatus, search } = req.query;

    const conditions: string[] = ['f.company_id = ?'];
    const params: unknown[] = [user.company_id];

    if (user.role === 'worker') {
      conditions.push('f.worker_id = ?');
      params.push(user.id);
    } else if (typeof workerId === 'string' && workerId.trim()) {
      conditions.push('f.worker_id = ?');
      params.push(workerId.trim());
    }

    if (department === 'studio' || department === 'design') {
      conditions.push("COALESCE(f.department, 'studio') = ?");
      params.push(department);
    }
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      conditions.push('f.work_date = ?');
      params.push(date);
    } else {
      if (typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        conditions.push('f.work_date >= ?');
        params.push(startDate);
      }
      if (typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        conditions.push('f.work_date <= ?');
        params.push(endDate);
      }
    }

    if (status === 'pending' || status === 'approved' || status === 'flagged') {
      conditions.push('f.status = ?');
      params.push(status);
    }
    if (typeof fieldStatus === 'string' && fieldStatus.trim()) {
      conditions.push('f.field_status = ?');
      params.push(fieldStatus.trim());
    }
    if (typeof search === 'string' && search.trim()) {
      const like = `%${search.trim().toLowerCase()}%`;
      conditions.push(
        "(lower(f.client_or_event) LIKE ? OR lower(f.location) LIKE ? OR lower(COALESCE(f.report_ref, '')) LIKE ? OR lower(u.name) LIKE ?)"
      );
      params.push(like, like, like, like);
    }

    const rows = db
      .prepare(
        `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
         FROM field_entries f
         JOIN users u ON u.id = f.worker_id
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY f.work_date DESC, f.created_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json({ entries: rows.map(hydrateFieldAttachments) });
  });

  app.post('/api/field', requireAuth, requireRoles('worker', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      workDate,
      location,
      clientOrEvent,
      workType,
      startAt,
      endAt,
      fieldStatus,
      imagesCaptured,
      videosCaptured,
      tasksPerformed,
      quantitySpec,
      productionDetails,
      notes,
      commentsExperience,
      attachmentIds,
    } = req.body || {};

    if (!workDate || !location || !clientOrEvent) {
      res.status(400).json({ error: 'Work date, location, and client or event name are required.' });
      return;
    }

    let durationMinutes: number | null = null;
    if (startAt || endAt) {
      if (!startAt || !endAt) {
        res.status(400).json({ error: 'Provide both Start Time and End Time to compute duration.' });
        return;
      }
      durationMinutes = parseFieldDurationMinutes(String(startAt), String(endAt));
      if (durationMinutes === null) {
        res.status(400).json({ error: 'Invalid Start / End time range.' });
        return;
      }
    }

    const workerCat = user.worker_category_id
      ? (db
          .prepare('SELECT job_card_template, name FROM worker_categories WHERE id = ?')
          .get(user.worker_category_id) as { job_card_template: string; name: string } | undefined)
      : undefined;
    const isPhotoCat =
      workerCat?.job_card_template === 'photography' ||
      (workerCat?.name || user.worker_category_name || '').toLowerCase().includes('photo');
    const resolvedDept: 'studio' | 'design' =
      user.role === 'manager' && (req.body?.department === 'design' || req.body?.department === 'studio')
        ? req.body.department
        : isPhotoCat
        ? 'studio'
        : 'design';

    const validFieldStatuses = ['Successfully Completed', 'Partially Completed', 'Not Completed'];
    const resolvedFieldStatus = validFieldStatuses.includes(fieldStatus)
      ? fieldStatus
      : 'Successfully Completed';

    const images = Math.max(0, Math.floor(Number(imagesCaptured || 0)));
    const videos = Math.max(0, Math.floor(Number(videosCaptured || 0)));
    const cleanComments =
      typeof commentsExperience === 'string' && commentsExperience.trim()
        ? commentsExperience.trim()
        : typeof notes === 'string' && notes.trim()
        ? notes.trim()
        : null;
    const attIds: string[] = Array.isArray(attachmentIds) ? attachmentIds.slice(0, 30).map(String) : [];

    const now = Date.now();
    const id = generateId('fld');
    const dayCnt = (
      db.prepare('SELECT COUNT(*) AS cnt FROM field_entries WHERE company_id = ?').get(user.company_id) as {
        cnt: number;
      }
    ).cnt;
    const reportRef = `FLD-${String(workDate).replace(/-/g, '')}-${String(dayCnt + 101).padStart(3, '0')}`;

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO field_entries (
          id, company_id, worker_id, report_ref, department, work_date, location, client_or_event,
          work_type, start_at, end_at, duration_minutes, field_status,
          images_captured, videos_captured, tasks_performed, quantity_spec, production_details,
          notes, comments_experience, attachment_ids_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(
        id,
        user.company_id,
        user.id,
        reportRef,
        resolvedDept,
        String(workDate).trim(),
        String(location).trim(),
        String(clientOrEvent).trim(),
        workType ? String(workType).trim() : null,
        startAt ? String(startAt).trim() : null,
        endAt ? String(endAt).trim() : null,
        durationMinutes,
        resolvedFieldStatus,
        images,
        videos,
        tasksPerformed ? String(tasksPerformed).trim() : null,
        quantitySpec ? String(quantitySpec).trim() : null,
        productionDetails ? String(productionDetails).trim() : null,
        cleanComments,
        cleanComments,
        JSON.stringify(attIds),
        now
      );

      const targets = db
        .prepare("SELECT id FROM users WHERE company_id = ? AND role IN ('receptionist', 'manager') AND deleted_at IS NULL")
        .all(user.company_id) as { id: string }[];
      const insertNotif = db.prepare(`
        INSERT INTO notifications (id, company_id, user_id, kind, title, body, link_chat_id, link_job_id, created_at)
        VALUES (?, ?, ?, 'field_entry', ?, ?, NULL, ?, ?)
      `);
      const metricSummary =
        resolvedDept === 'studio'
          ? `${images} photos, ${videos} videos`
          : quantitySpec
          ? `Qty: ${String(quantitySpec).trim()}`
          : workType || 'Design / Installation';
      for (const t of targets) {
        insertNotif.run(
          generateId('ntf'),
          user.company_id,
          t.id,
          `Field Report ${reportRef}: ${user.name}`,
          `${String(clientOrEvent).trim()} (${String(location).trim()}) · ${resolvedFieldStatus} · ${metricSummary}`,
          id,
          now
        );
      }
    });

    tx();

    const rawEntry = db
      .prepare(
        `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
         FROM field_entries f
         JOIN users u ON u.id = f.worker_id
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE f.id = ?`
      )
      .get(id) as Record<string, unknown>;
    const entry = hydrateFieldAttachments(rawEntry);

    broadcastToStaff(user.company_id, 'field:created', () => ({ entry }));
    res.json({ entry });
  });

  app.patch('/api/field/:entryId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare('SELECT * FROM field_entries WHERE id = ? AND company_id = ?')
      .get(req.params.entryId, user.company_id) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Field entry not found.' });
      return;
    }

    const { status, imagesCaptured, videosCaptured, location, clientOrEvent, notes, managerNote } = req.body || {};
    const nextStatus = ['pending', 'approved', 'flagged'].includes(status) ? status : String(existing.status);

    db.prepare(`
      UPDATE field_entries SET
        status = ?,
        images_captured = COALESCE(?, images_captured),
        videos_captured = COALESCE(?, videos_captured),
        location = COALESCE(?, location),
        client_or_event = COALESCE(?, client_or_event),
        notes = COALESCE(?, notes),
        manager_note = COALESCE(?, manager_note)
      WHERE id = ?
    `).run(
      nextStatus,
      imagesCaptured !== undefined ? Math.max(0, Math.floor(Number(imagesCaptured))) : null,
      videosCaptured !== undefined ? Math.max(0, Math.floor(Number(videosCaptured))) : null,
      location !== undefined ? String(location).trim() : null,
      clientOrEvent !== undefined ? String(clientOrEvent).trim() : null,
      notes !== undefined ? String(notes).trim() : null,
      managerNote !== undefined ? String(managerNote).trim() : null,
      existing.id
    );

    const updatedRaw = db
      .prepare(
        `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
         FROM field_entries f
         JOIN users u ON u.id = f.worker_id
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE f.id = ?`
      )
      .get(existing.id) as Record<string, unknown>;

    const updated = hydrateFieldAttachments(updatedRaw);
    broadcastToStaff(user.company_id, 'field:updated', () => ({ entry: updated }));
    res.json({ entry: updated });
  });

  app.delete('/api/field/:entryId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    db.prepare('DELETE FROM field_entries WHERE id = ? AND company_id = ?').run(req.params.entryId, user.company_id);
    res.json({ ok: true });
  });

  // ============================================================================
  // STUDIO TRANSACTIONS, SAME-DAY KIGALI LOCK & DAILY REPORTS (Change 04.1-04.4)
  // ============================================================================

  app.get('/api/studio-transactions', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { date, startDate, endDate, photographerId, paymentMethod, search } = req.query;
    const conditions: string[] = ['st.company_id = ?'];
    const params: unknown[] = [user.company_id];

    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      conditions.push('st.tx_date = ?');
      params.push(date);
    } else {
      if (typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        conditions.push('st.tx_date >= ?');
        params.push(startDate);
      }
      if (typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        conditions.push('st.tx_date <= ?');
        params.push(endDate);
      }
    }

    if (typeof photographerId === 'string' && photographerId.trim()) {
      conditions.push('st.photographer_id = ?');
      params.push(photographerId.trim());
    }
    if (paymentMethod === 'cash' || paymentMethod === 'momo' || paymentMethod === 'airtel' || paymentMethod === 'bank') {
      conditions.push('st.payment_method = ?');
      params.push(paymentMethod);
    }
    if (typeof search === 'string' && search.trim()) {
      const like = `%${search.trim().toLowerCase()}%`;
      conditions.push(
        "(lower(st.client_name) LIKE ? OR lower(st.tx_ref) LIKE ? OR lower(st.service_type) LIKE ? OR lower(COALESCE(st.payment_reference,'')) LIKE ? OR lower(p.name) LIKE ?)"
      );
      params.push(like, like, like, like, like);
    }

    const transactions = db
      .prepare(
        `SELECT st.*, p.name AS photographer_name, r.name AS receptionist_name
         FROM studio_transactions st
         JOIN users p ON p.id = st.photographer_id
         LEFT JOIN users r ON r.id = st.receptionist_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY st.tx_date DESC, st.created_at DESC`
      )
      .all(...params);

    res.json({ transactions, kigaliToday: getKigaliDateString() });
  });

  app.post('/api/studio-transactions', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      txDate,
      txDatetime,
      clientId,
      clientName,
      clientPhone,
      photographerId,
      serviceType,
      photosCaptured,
      photosDelivered,
      agreedPriceRwf,
      amountPaidRwf,
      paymentMethod,
      paymentReference,
      notes,
    } = req.body || {};

    const resolvedDate =
      typeof txDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(txDate) ? txDate : getKigaliDateString();
    const kigaliToday = getKigaliDateString();

    if (user.role === 'receptionist' && resolvedDate !== kigaliToday) {
      res.status(403).json({
        error: `Daily Studio records for ${resolvedDate} are locked after the Africa/Kigali business day ended. Request System Manager authorization for historical entries.`,
      });
      return;
    }

    if (!photographerId || !serviceType || (!clientId && (!clientName || String(clientName).trim().length < 2))) {
      res.status(400).json({ error: 'Customer name, Photographer, and Photography Service Type are required.' });
      return;
    }

    // Strict backend Photographer validation: never allow Graphic Designers in Studio Transaction photographer list
    const photographer = db
      .prepare(
        `SELECT u.id, u.name, u.role, wc.name AS category_name, wc.job_card_template
         FROM users u
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE u.id = ? AND u.company_id = ? AND u.deleted_at IS NULL`
      )
      .get(String(photographerId), user.company_id) as
      | { id: string; name: string; role: string; category_name: string | null; job_card_template: string | null }
      | undefined;

    const isPhotographer =
      photographer &&
      photographer.role === 'worker' &&
      (photographer.job_card_template === 'photography' ||
        (photographer.category_name || '').toLowerCase().includes('photo'));
    if (!isPhotographer) {
      res.status(400).json({ error: 'Selected employee must belong to the Photographer category.' });
      return;
    }

    const method = ['cash', 'momo', 'airtel', 'bank'].includes(paymentMethod) ? paymentMethod : 'cash';
    const agreed = Math.max(0, Math.round(Number(agreedPriceRwf || 0)));
    const paid = Math.max(0, Math.round(Number(amountPaidRwf || 0)));
    if (isNaN(agreed) || isNaN(paid) || agreed <= 0) {
      res.status(400).json({ error: 'Agreed price must be a positive RWF amount.' });
      return;
    }
    const balance = Math.max(0, agreed - paid);
    const cleanPayRef = typeof paymentReference === 'string' ? paymentReference.trim() : '';

    if (method !== 'cash' && cleanPayRef) {
      const dup = db
        .prepare(
          `SELECT id, tx_ref FROM studio_transactions
           WHERE company_id = ? AND payment_method = ? AND lower(payment_reference) = lower(?) AND is_reversed = 0 LIMIT 1`
        )
        .get(user.company_id, method, cleanPayRef) as { id: string; tx_ref: string } | undefined;
      if (dup) {
        res.status(409).json({ error: `Duplicate payment reference already recorded on ${dup.tx_ref}.` });
        return;
      }
    }

    const now = Date.now();
    let resolvedClientId: string | null = null;
    let resolvedClientName = typeof clientName === 'string' ? clientName.trim() : '';

    if (clientId) {
      const existingClient = db
        .prepare("SELECT id, name FROM users WHERE id = ? AND company_id = ? AND role = 'client' AND deleted_at IS NULL")
        .get(String(clientId), user.company_id) as { id: string; name: string } | undefined;
      if (!existingClient) {
        res.status(404).json({ error: 'Selected customer account was not found.' });
        return;
      }
      resolvedClientId = existingClient.id;
      resolvedClientName = existingClient.name;
    } else if (clientPhone && String(clientPhone).trim()) {
      const cleanPhone = String(clientPhone).trim();
      const matched = db
        .prepare("SELECT id, name FROM users WHERE company_id = ? AND role = 'client' AND phone = ? AND deleted_at IS NULL LIMIT 1")
        .get(user.company_id, cleanPhone) as { id: string; name: string } | undefined;
      if (matched) {
        resolvedClientId = matched.id;
        resolvedClientName = matched.name;
      } else {
        resolvedClientId = generateId('usr');
        db.prepare(`
          INSERT INTO users (id, company_id, name, phone, auth_provider, role, theme_preference, created_at)
          VALUES (?, ?, ?, ?, 'walkin', 'client', 'light', ?)
        `).run(resolvedClientId, user.company_id, resolvedClientName, cleanPhone, now);
      }
    }

    const cntRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM studio_transactions WHERE company_id = ?')
      .get(user.company_id) as { cnt: number };
    const txRef = `STX-${resolvedDate.replace(/-/g, '')}-${String(cntRow.cnt + 101).padStart(3, '0')}`;
    const id = generateId('stx');
    const resolvedDatetime =
      typeof txDatetime === 'string' && txDatetime.trim()
        ? txDatetime.trim()
        : new Date(now).toLocaleString('sv-SE', { timeZone: 'Africa/Kigali' }).replace(' ', 'T');

    db.prepare(`
      INSERT INTO studio_transactions (
        id, company_id, tx_ref, tx_date, tx_datetime, client_id, client_name,
        photographer_id, receptionist_id, service_type, photos_captured, photos_delivered,
        agreed_price_rwf, amount_paid_rwf, balance_rwf, payment_method, payment_reference,
        notes, status, is_reversed, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      user.company_id,
      txRef,
      resolvedDate,
      resolvedDatetime,
      resolvedClientId,
      resolvedClientName,
      photographer.id,
      user.id,
      String(serviceType).trim(),
      Math.max(0, Math.floor(Number(photosCaptured || 0))),
      Math.max(0, Math.floor(Number(photosDelivered || 0))),
      agreed,
      paid,
      balance,
      method,
      cleanPayRef || null,
      notes ? String(notes).trim() : null,
      balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
      now
    );

    const created = db
      .prepare(
        `SELECT st.*, p.name AS photographer_name, r.name AS receptionist_name
         FROM studio_transactions st
         JOIN users p ON p.id = st.photographer_id
         LEFT JOIN users r ON r.id = st.receptionist_id
         WHERE st.id = ?`
      )
      .get(id);

    broadcastToStaff(user.company_id, 'report:updated', () => ({ reportDate: resolvedDate, department: 'studio' }));
    res.json({ transaction: created });
  });

  app.patch('/api/studio-transactions/:txId', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare('SELECT * FROM studio_transactions WHERE id = ? AND company_id = ?')
      .get(req.params.txId, user.company_id) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Studio transaction not found.' });
      return;
    }

    const kigaliToday = getKigaliDateString();
    const isHistorical = String(existing.tx_date) !== kigaliToday;

    if (isHistorical && user.role !== 'manager') {
      res.status(403).json({
        error: `Transaction ${existing.tx_ref} (${existing.tx_date}) is locked after the Africa/Kigali business day ended. Only System Manager can authorize historical corrections.`,
      });
      return;
    }

    const {
      serviceType,
      photosCaptured,
      photosDelivered,
      agreedPriceRwf,
      amountPaidRwf,
      paymentMethod,
      paymentReference,
      notes,
      reverseTransaction,
      correctionReason,
    } = req.body || {};

    if (isHistorical) {
      const cleanReason = typeof correctionReason === 'string' ? correctionReason.trim() : '';
      if (cleanReason.length < 5) {
        res.status(400).json({ error: 'A clear correction reason (min 5 chars) is required for historical adjustments.' });
        return;
      }
    }

    const now = Date.now();
    const nextAgreed = agreedPriceRwf !== undefined ? Math.max(0, Math.round(Number(agreedPriceRwf))) : Number(existing.agreed_price_rwf);
    const nextPaid = amountPaidRwf !== undefined ? Math.max(0, Math.round(Number(amountPaidRwf))) : Number(existing.amount_paid_rwf);
    const nextBalance = Math.max(0, nextAgreed - nextPaid);
    const nextMethod = ['cash', 'momo', 'airtel', 'bank'].includes(paymentMethod)
      ? paymentMethod
      : String(existing.payment_method);

    // Auditable reversal / adjustment protection for historical electronic transactions
    const isElectronicHistoricalChange =
      isHistorical &&
      String(existing.payment_method) !== 'cash' &&
      (amountPaidRwf !== undefined || paymentMethod !== undefined || paymentReference !== undefined);

    const tx = db.transaction(() => {
      if (reverseTransaction || isElectronicHistoricalChange) {
        const revReason = typeof correctionReason === 'string' && correctionReason.trim()
          ? correctionReason.trim()
          : 'Manager authorized reversal/adjustment';

        db.prepare(`
          UPDATE studio_transactions SET is_reversed = 1, reversed_reason = ?, status = 'reversed', updated_at = ? WHERE id = ?
        `).run(revReason, now, existing.id);

        let replacementId: string | null = null;
        if (!reverseTransaction) {
          replacementId = generateId('stx');
          const adjRef = `${existing.tx_ref}-ADJ-${String(now).slice(-3)}`;
          db.prepare(`
            INSERT INTO studio_transactions (
              id, company_id, tx_ref, tx_date, tx_datetime, client_id, client_name,
              photographer_id, receptionist_id, service_type, photos_captured, photos_delivered,
              agreed_price_rwf, amount_paid_rwf, balance_rwf, payment_method, payment_reference,
              notes, status, is_reversed, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
          `).run(
            replacementId,
            user.company_id,
            adjRef,
            existing.tx_date,
            existing.tx_datetime,
            existing.client_id,
            existing.client_name,
            existing.photographer_id,
            user.id,
            serviceType ? String(serviceType).trim() : existing.service_type,
            photosCaptured !== undefined ? Math.max(0, Math.floor(Number(photosCaptured))) : existing.photos_captured,
            photosDelivered !== undefined ? Math.max(0, Math.floor(Number(photosDelivered))) : existing.photos_delivered,
            nextAgreed,
            nextPaid,
            nextBalance,
            nextMethod,
            paymentReference !== undefined ? String(paymentReference).trim() || null : existing.payment_reference,
            notes !== undefined ? String(notes).trim() || null : existing.notes,
            nextBalance === 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid',
            now
          );
        }

        db.prepare(`
          INSERT INTO report_correction_logs (
            id, company_id, target_type, target_id, report_date, department,
            requested_by_id, authorized_by_id, reason, previous_json, corrected_json, created_at
          ) VALUES (?, ?, 'studio_transaction', ?, ?, 'studio', ?, ?, ?, ?, ?, ?)
        `).run(
          generateId('cor'),
          user.company_id,
          String(existing.id),
          String(existing.tx_date),
          user.id,
          user.id,
          revReason,
          JSON.stringify(existing),
          JSON.stringify({ reversed: true, replacementId, nextAgreed, nextPaid, nextMethod }),
          now
        );
      } else {
        db.prepare(`
          UPDATE studio_transactions SET
            service_type = COALESCE(?, service_type),
            photos_captured = COALESCE(?, photos_captured),
            photos_delivered = COALESCE(?, photos_delivered),
            agreed_price_rwf = ?,
            amount_paid_rwf = ?,
            balance_rwf = ?,
            payment_method = ?,
            payment_reference = CASE WHEN ? THEN ? ELSE payment_reference END,
            notes = CASE WHEN ? THEN ? ELSE notes END,
            status = ?,
            updated_at = ?
          WHERE id = ?
        `).run(
          serviceType !== undefined ? String(serviceType).trim() : null,
          photosCaptured !== undefined ? Math.max(0, Math.floor(Number(photosCaptured))) : null,
          photosDelivered !== undefined ? Math.max(0, Math.floor(Number(photosDelivered))) : null,
          nextAgreed,
          nextPaid,
          nextBalance,
          nextMethod,
          paymentReference !== undefined ? 1 : 0,
          paymentReference !== undefined ? String(paymentReference).trim() || null : null,
          notes !== undefined ? 1 : 0,
          notes !== undefined ? String(notes).trim() || null : null,
          nextBalance === 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid',
          now,
          existing.id
        );

        if (isHistorical) {
          db.prepare(`
            INSERT INTO report_correction_logs (
              id, company_id, target_type, target_id, report_date, department,
              requested_by_id, authorized_by_id, reason, previous_json, corrected_json, created_at
            ) VALUES (?, ?, 'studio_transaction', ?, ?, 'studio', ?, ?, ?, ?, ?, ?)
          `).run(
            generateId('cor'),
            user.company_id,
            String(existing.id),
            String(existing.tx_date),
            user.id,
            user.id,
            String(correctionReason).trim(),
            JSON.stringify(existing),
            JSON.stringify({ serviceType, photosCaptured, photosDelivered, nextAgreed, nextPaid, nextMethod, notes }),
            now
          );
        }
      }
    });

    tx();
    broadcastToStaff(user.company_id, 'report:updated', () => ({ reportDate: existing.tx_date, department: 'studio' }));
    res.json({ ok: true });
  });

  app.get('/api/reports', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const kigaliToday = getKigaliDateString();
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : kigaliToday;
    const endDate =
      typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
        ? req.query.endDate
        : date;
    const startRange = date <= endDate ? date : endDate;
    const endRange = date <= endDate ? endDate : date;

    const department = req.query.department === 'studio' ? 'studio' : 'design';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const photographerId = typeof req.query.photographerId === 'string' ? req.query.photographerId.trim() : '';
    const paymentMethod = typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod.trim() : '';

    let jobs = (
      department === 'design'
        ? db
            .prepare(
              `SELECT j.*, w.name AS assigned_worker_name
               FROM job_cards j
               LEFT JOIN users w ON w.id = j.assigned_worker_id
               WHERE j.company_id = ? AND j.card_type IN ('design', 'custom') AND j.job_date >= ? AND j.job_date <= ?
               ORDER BY j.job_date DESC, j.created_at ASC`
            )
            .all(user.company_id, startRange, endRange)
        : db
            .prepare(
              `SELECT j.*, w.name AS assigned_worker_name
               FROM job_cards j
               LEFT JOIN users w ON w.id = j.assigned_worker_id
               WHERE j.company_id = ? AND j.card_type = 'photography' AND j.job_date >= ? AND j.job_date <= ?
               ORDER BY j.job_date DESC, j.created_at ASC`
            )
            .all(user.company_id, startRange, endRange)
    ) as Array<Record<string, unknown>>;

    if (search) {
      jobs = jobs.filter((j) =>
        `${j.job_number} ${j.client_name} ${j.job_title} ${j.assigned_worker_name || ''}`.toLowerCase().includes(search)
      );
    }

    let fieldEntries =
      department === 'studio'
        ? (db
            .prepare(
              `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
               FROM field_entries f
               JOIN users u ON u.id = f.worker_id
               LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
               WHERE f.company_id = ? AND f.work_date >= ? AND f.work_date <= ?
               ORDER BY f.work_date DESC, f.created_at ASC`
            )
            .all(user.company_id, startRange, endRange) as Array<Record<string, unknown>>).map(hydrateFieldAttachments)
        : [];

    if (search && fieldEntries.length > 0) {
      fieldEntries = fieldEntries.filter((f) =>
        `${f.worker_name} ${f.location} ${f.client_or_event} ${f.report_ref || ''}`.toLowerCase().includes(search)
      );
    }

    // Individual Studio Transactions
    const stConds: string[] = ['st.company_id = ?', 'st.tx_date >= ?', 'st.tx_date <= ?'];
    const stParams: unknown[] = [user.company_id, startRange, endRange];
    if (photographerId) {
      stConds.push('st.photographer_id = ?');
      stParams.push(photographerId);
    }
    if (['cash', 'momo', 'airtel', 'bank'].includes(paymentMethod)) {
      stConds.push('st.payment_method = ?');
      stParams.push(paymentMethod);
    }
    if (search) {
      const like = `%${search}%`;
      stConds.push(
        "(lower(st.client_name) LIKE ? OR lower(st.tx_ref) LIKE ? OR lower(st.service_type) LIKE ? OR lower(p.name) LIKE ?)"
      );
      stParams.push(like, like, like, like);
    }

    const studioTransactions =
      department === 'studio'
        ? (db
            .prepare(
              `SELECT st.*, p.name AS photographer_name, r.name AS receptionist_name
               FROM studio_transactions st
               JOIN users p ON p.id = st.photographer_id
               LEFT JOIN users r ON r.id = st.receptionist_id
               WHERE ${stConds.join(' AND ')}
               ORDER BY st.tx_date DESC, st.created_at DESC`
            )
            .all(...stParams) as Array<Record<string, unknown>>)
        : [];

    const activeTx = studioTransactions.filter((t) => Number(t.is_reversed) !== 1);
    const uniqueCustomers = new Set(
      activeTx.map((t) => (t.client_id ? String(t.client_id) : `walkin:${String(t.client_name).toLowerCase()}`))
    );
    const studioSummary = {
      customersServed: uniqueCustomers.size,
      sessionsCount: activeTx.length,
      photosCaptured: activeTx.reduce((s, t) => s + Number(t.photos_captured || 0), 0),
      photosDelivered: activeTx.reduce((s, t) => s + Number(t.photos_delivered || 0), 0),
      agreedRevenueRwf: activeTx.reduce((s, t) => s + Number(t.agreed_price_rwf || 0), 0),
      receivedRwf: activeTx.reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0),
      balanceRwf: activeTx.reduce((s, t) => s + Number(t.balance_rwf || 0), 0),
      byMethod: {
        cash: activeTx.filter((t) => t.payment_method === 'cash').reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0),
        momo: activeTx.filter((t) => t.payment_method === 'momo').reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0),
        airtel: activeTx.filter((t) => t.payment_method === 'airtel').reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0),
        bank: activeTx.filter((t) => t.payment_method === 'bank').reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0),
      },
    };

    const { start: startMs } = getKigaliDayBoundsMs(startRange);
    const { end: endMs } = getKigaliDayBoundsMs(endRange);
    const verifiedPayments = db
      .prepare(
        `SELECT p.provider, SUM(p.amount_rwf) AS total
         FROM payments p
         JOIN job_cards j ON j.id = p.job_card_id
         WHERE p.company_id = ? AND p.status = 'verified'
           AND p.created_at >= ? AND p.created_at <= ?
           AND ((? = 'design' AND j.card_type IN ('design', 'custom')) OR (? = 'studio' AND j.card_type = 'photography'))
         GROUP BY p.provider`
      )
      .all(user.company_id, startMs, endMs, department, department) as Array<{ provider: string; total: number }>;

    const saved =
      startRange === endRange
        ? db
            .prepare(
              `SELECT dr.*, u.name AS receptionist_name
               FROM daily_reports dr
               LEFT JOIN users u ON u.id = dr.receptionist_id
               WHERE dr.company_id = ? AND dr.report_date = ? AND dr.department = ?`
            )
            .get(user.company_id, startRange, department)
        : null;

    const correctionLogs = db
      .prepare(
        `SELECT rcl.*, reqU.name AS requested_by_name, authU.name AS authorized_by_name
         FROM report_correction_logs rcl
         LEFT JOIN users reqU ON reqU.id = rcl.requested_by_id
         LEFT JOIN users authU ON authU.id = rcl.authorized_by_id
         WHERE rcl.company_id = ? AND rcl.report_date >= ? AND rcl.report_date <= ? AND rcl.department = ?
         ORDER BY rcl.created_at DESC LIMIT 40`
      )
      .all(user.company_id, startRange, endRange, department);

    res.json({
      date: startRange,
      endDate: endRange,
      kigaliToday,
      isLockedForReceptionist: user.role === 'receptionist' && (startRange !== kigaliToday || endRange !== kigaliToday),
      department,
      jobs,
      fieldEntries,
      studioTransactions,
      studioSummary,
      verifiedPayments,
      savedReport: saved || null,
      correctionLogs,
    });
  });

  app.put('/api/reports', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      reportDate,
      department,
      cashRwf,
      momoRwf,
      airtelRwf,
      bankRwf,
      expensesRwf,
      notes,
      markPdfExported,
      activitiesSummary,
      correctionReason,
    } = req.body || {};

    if (!reportDate || !['studio', 'design'].includes(department)) {
      res.status(400).json({ error: 'Valid reportDate and department (studio or design) are required.' });
      return;
    }

    const kigaliToday = getKigaliDateString();
    const isHistorical = reportDate !== kigaliToday;

    const existing = db
      .prepare('SELECT * FROM daily_reports WHERE company_id = ? AND report_date = ? AND department = ?')
      .get(user.company_id, reportDate, department) as (Record<string, unknown> & { id: string; exported_pdf_at: number | null }) | undefined;

    if (isHistorical && user.role === 'receptionist') {
      // Allow only timestamping PDF export on locked historical days without altering financial numbers
      if (markPdfExported && existing) {
        db.prepare('UPDATE daily_reports SET exported_pdf_at = ? WHERE id = ?').run(Date.now(), existing.id);
        res.json({ savedReport: db.prepare('SELECT * FROM daily_reports WHERE id = ?').get(existing.id) });
        return;
      }
      res.status(403).json({
        error: `Daily report for ${reportDate} is locked after the Africa/Kigali business day ended. Only System Manager can authorize historical corrections.`,
      });
      return;
    }

    if (isHistorical && user.role === 'manager') {
      const cleanReason = typeof correctionReason === 'string' ? correctionReason.trim() : '';
      if (!markPdfExported && cleanReason.length < 5) {
        res.status(400).json({ error: 'Provide a clear Manager correction reason (min 5 chars) to modify a locked past report.' });
        return;
      }
    }

    const now = Date.now();
    const exportedAt = markPdfExported ? now : existing?.exported_pdf_at || null;
    const summaryJson = JSON.stringify(activitiesSummary || []);
    const cleanCash = Math.max(0, Math.round(Number(cashRwf || 0)));
    const cleanMomo = Math.max(0, Math.round(Number(momoRwf || 0)));
    const cleanAirtel = Math.max(0, Math.round(Number(airtelRwf || 0)));
    const cleanBank = Math.max(0, Math.round(Number(bankRwf || 0)));
    const cleanExpenses = Math.max(0, Math.round(Number(expensesRwf || 0)));
    const cleanNotes = notes ? String(notes).trim() : null;

    const tx = db.transaction(() => {
      if (existing) {
        db.prepare(`
          UPDATE daily_reports SET
            receptionist_id = ?,
            activities_summary_json = ?,
            cash_rwf = ?,
            momo_rwf = ?,
            airtel_rwf = ?,
            bank_rwf = ?,
            expenses_rwf = ?,
            notes = ?,
            exported_pdf_at = ?
          WHERE id = ?
        `).run(
          user.id,
          summaryJson,
          cleanCash,
          cleanMomo,
          cleanAirtel,
          cleanBank,
          cleanExpenses,
          cleanNotes,
          exportedAt,
          existing.id
        );

        if (isHistorical && user.role === 'manager' && correctionReason && String(correctionReason).trim()) {
          db.prepare(`
            INSERT INTO report_correction_logs (
              id, company_id, target_type, target_id, report_date, department,
              requested_by_id, authorized_by_id, reason, previous_json, corrected_json, created_at
            ) VALUES (?, ?, 'daily_report', ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            generateId('cor'),
            user.company_id,
            existing.id,
            reportDate,
            department,
            user.id,
            user.id,
            String(correctionReason).trim(),
            JSON.stringify(existing),
            JSON.stringify({ cash_rwf: cleanCash, momo_rwf: cleanMomo, airtel_rwf: cleanAirtel, bank_rwf: cleanBank, expenses_rwf: cleanExpenses, notes: cleanNotes }),
            now
          );
        }
      } else {
        const repId = generateId('rep');
        db.prepare(`
          INSERT INTO daily_reports (
            id, company_id, report_date, department, receptionist_id, activities_summary_json,
            cash_rwf, momo_rwf, airtel_rwf, bank_rwf, expenses_rwf, notes, exported_pdf_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          repId,
          user.company_id,
          reportDate,
          department,
          user.id,
          summaryJson,
          cleanCash,
          cleanMomo,
          cleanAirtel,
          cleanBank,
          cleanExpenses,
          cleanNotes,
          exportedAt,
          now
        );
      }

      if (user.role === 'receptionist') {
        const managers = db
          .prepare("SELECT id FROM users WHERE company_id = ? AND role = 'manager' AND deleted_at IS NULL")
          .all(user.company_id) as { id: string }[];
        const insertNotif = db.prepare(`
          INSERT INTO notifications (id, company_id, user_id, kind, title, body, created_at)
          VALUES (?, ?, ?, 'daily_report', ?, ?, ?)
        `);
        const netTotal = cleanCash + cleanMomo + cleanAirtel + cleanBank - cleanExpenses;
        for (const m of managers) {
          insertNotif.run(
            generateId('ntf'),
            user.company_id,
            m.id,
            `${department === 'studio' ? 'Studio' : 'Design'} Report ${markPdfExported ? 'Exported' : 'Submitted'} (${reportDate})`,
            `Prepared by ${user.name} · Net total: ${netTotal.toLocaleString()} RWF`,
            now
          );
        }
      }
    });

    tx();

    const savedReport = db
      .prepare(
        `SELECT dr.*, u.name AS receptionist_name
         FROM daily_reports dr LEFT JOIN users u ON u.id = dr.receptionist_id
         WHERE dr.company_id = ? AND dr.report_date = ? AND dr.department = ?`
      )
      .get(user.company_id, reportDate, department);

    broadcastToStaff(user.company_id, 'report:updated', () => ({ reportDate, department }));
    res.json({ savedReport });
  });

  app.get('/api/reports/history', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const reports = db
      .prepare(
        `SELECT dr.*, u.name AS receptionist_name
         FROM daily_reports dr
         LEFT JOIN users u ON u.id = dr.receptionist_id
         WHERE dr.company_id = ?
         ORDER BY dr.report_date DESC, dr.created_at DESC
         LIMIT 90`
      )
      .all(user.company_id);
    res.json({ reports, kigaliToday: getKigaliDateString() });
  });

  // ============================================================================
  // SYSTEM MANAGER CONSOLE, DEPARTMENT ANALYTICS & WORKER MONITORING (Change 01.4 & 04.6)
  // ============================================================================

  app.get('/api/manager/workers/:workerId/jobs', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { workerId } = req.params;
    const { status, startDate, endDate } = req.query;

    const worker = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.phone, u.avatar_url, u.is_available, u.is_locked, u.last_seen_at,
                wc.name AS category_name, wc.job_card_template
         FROM users u
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE u.id = ? AND u.company_id = ? AND u.deleted_at IS NULL`
      )
      .get(workerId, user.company_id) as (Record<string, unknown> & { id: string }) | undefined;

    if (!worker) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const conds: string[] = ['j.company_id = ?', 'j.assigned_worker_id = ?'];
    const params: unknown[] = [user.company_id, workerId];
    if (typeof status === 'string' && status.trim() && status !== 'all') {
      conds.push('j.status = ?');
      params.push(status.trim());
    }
    if (typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      conds.push('j.job_date >= ?');
      params.push(startDate);
    }
    if (typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      conds.push('j.job_date <= ?');
      params.push(endDate);
    }

    const jobs = db
      .prepare(
        `SELECT j.*, r.name AS receptionist_name
         FROM job_cards j
         LEFT JOIN users r ON r.id = j.receptionist_id
         WHERE ${conds.join(' AND ')}
         ORDER BY j.job_date DESC, j.created_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const today = getKigaliDateString();
    const summary = {
      total: jobs.length,
      active: jobs.filter((j) => ['Assigned', 'Quoted', 'Paid', 'In progress', 'Needs Corrections'].includes(String(j.status))).length,
      awaitingApproval: jobs.filter((j) => ['Awaiting Approval', 'Client review'].includes(String(j.status))).length,
      completed: jobs.filter((j) => ['Approved', 'Finished', 'Printed', 'Delivered'].includes(String(j.status))).length,
      rejected: jobs.filter((j) => j.status === 'Rejected').length,
      overdue: jobs.filter((j) => {
        const deadline = String(j.deadline_date || j.job_date || '');
        const done = ['Approved', 'Finished', 'Printed', 'Delivered', 'Rejected'].includes(String(j.status));
        return !done && deadline && deadline < today;
      }).length,
    };

    res.json({
      worker: { ...worker, is_online: isUserOnline(user.company_id, worker.id) },
      summary,
      jobs,
    });
  });

  app.get('/api/manager/analytics', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const period = typeof req.query.period === 'string' ? req.query.period : 'month';
    const { startDate, endDate } = resolveDateRange(
      period,
      typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      typeof req.query.endDate === 'string' ? req.query.endDate : undefined
    );
    const workerFilter = typeof req.query.workerId === 'string' && req.query.workerId.trim() ? req.query.workerId.trim() : null;

    const jobConds = ['company_id = ?', 'job_date >= ?', 'job_date <= ?'];
    const jobParams: unknown[] = [user.company_id, startDate, endDate];
    if (workerFilter) {
      jobConds.push('assigned_worker_id = ?');
      jobParams.push(workerFilter);
    }

    const jobs = db
      .prepare(`SELECT * FROM job_cards WHERE ${jobConds.join(' AND ')}`)
      .all(...jobParams) as Array<{
        id: string;
        card_type: string;
        status: string;
        job_date: string;
        client_id: string | null;
        client_name: string;
        assigned_worker_id: string | null;
        agreed_price_rwf: number;
        amount_paid_rwf: number;
        balance_rwf: number;
      }>;

    const stConds = ['company_id = ?', 'tx_date >= ?', 'tx_date <= ?', 'is_reversed = 0'];
    const stParams: unknown[] = [user.company_id, startDate, endDate];
    if (workerFilter) {
      stConds.push('photographer_id = ?');
      stParams.push(workerFilter);
    }
    const studioTx = db
      .prepare(`SELECT * FROM studio_transactions WHERE ${stConds.join(' AND ')}`)
      .all(...stParams) as Array<{
        id: string;
        tx_date: string;
        client_id: string | null;
        client_name: string;
        photographer_id: string;
        photos_captured: number;
        photos_delivered: number;
        agreed_price_rwf: number;
        amount_paid_rwf: number;
        balance_rwf: number;
        payment_method: 'cash' | 'momo' | 'airtel' | 'bank';
      }>;

    const dailyReports = db
      .prepare('SELECT department, expenses_rwf FROM daily_reports WHERE company_id = ? AND report_date >= ? AND report_date <= ?')
      .all(user.company_id, startDate, endDate) as Array<{ department: 'studio' | 'design'; expenses_rwf: number }>;

    const fieldRows = db
      .prepare('SELECT worker_id, department, images_captured, videos_captured FROM field_entries WHERE company_id = ? AND work_date >= ? AND work_date <= ?')
      .all(user.company_id, startDate, endDate) as Array<{
        worker_id: string;
        department: string | null;
        images_captured: number;
        videos_captured: number;
      }>;

    const { start: startMs } = getKigaliDayBoundsMs(startDate);
    const { end: endMs } = getKigaliDayBoundsMs(endDate);
    const paymentRows = db
      .prepare(
        `SELECT p.provider, p.amount_rwf, j.card_type
         FROM payments p JOIN job_cards j ON j.id = p.job_card_id
         WHERE p.company_id = ? AND p.status = 'verified' AND p.created_at >= ? AND p.created_at <= ?`
      )
      .all(user.company_id, startMs, endMs) as Array<{
        provider: 'cash' | 'momo' | 'airtel' | 'bank';
        amount_rwf: number;
        card_type: string;
      }>;

    const studioJobs = jobs.filter((j) => j.card_type === 'photography');
    const designJobs = jobs.filter((j) => j.card_type !== 'photography');

    const studioPaymentBreakdown: Record<'cash' | 'momo' | 'airtel' | 'bank', number> = {
      cash: 0,
      momo: 0,
      airtel: 0,
      bank: 0,
    };
    for (const t of studioTx) {
      studioPaymentBreakdown[t.payment_method] += Number(t.amount_paid_rwf || 0);
    }
    for (const p of paymentRows.filter((r) => r.card_type === 'photography')) {
      if (studioPaymentBreakdown[p.provider] !== undefined) {
        studioPaymentBreakdown[p.provider] += Number(p.amount_rwf || 0);
      }
    }

    const designPaymentBreakdown: Record<'cash' | 'momo' | 'airtel' | 'bank', number> = {
      cash: 0,
      momo: 0,
      airtel: 0,
      bank: 0,
    };
    for (const p of paymentRows.filter((r) => r.card_type !== 'photography')) {
      if (designPaymentBreakdown[p.provider] !== undefined) {
        designPaymentBreakdown[p.provider] += Number(p.amount_rwf || 0);
      }
    }

    const studioAgreed =
      studioJobs.reduce((s, j) => s + Number(j.agreed_price_rwf || 0), 0) +
      studioTx.reduce((s, t) => s + Number(t.agreed_price_rwf || 0), 0);
    const studioReceived =
      studioJobs.reduce((s, j) => s + Number(j.amount_paid_rwf || 0), 0) +
      studioTx.reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0);
    const studioBalance =
      studioJobs.reduce((s, j) => s + Number(j.balance_rwf || 0), 0) +
      studioTx.reduce((s, t) => s + Number(t.balance_rwf || 0), 0);
    const studioExpenses = dailyReports
      .filter((r) => r.department === 'studio')
      .reduce((s, r) => s + Number(r.expenses_rwf || 0), 0);

    const designAgreed = designJobs.reduce((s, j) => s + Number(j.agreed_price_rwf || 0), 0);
    const designReceived = designJobs.reduce((s, j) => s + Number(j.amount_paid_rwf || 0), 0);
    const designBalance = designJobs.reduce((s, j) => s + Number(j.balance_rwf || 0), 0);
    const designExpenses = dailyReports
      .filter((r) => r.department === 'design')
      .reduce((s, r) => s + Number(r.expenses_rwf || 0), 0);

    const completedSet = new Set(['Approved', 'Finished', 'Printed', 'Delivered']);
    const awaitingSet = new Set(['Awaiting Approval', 'Client review']);

    const staffList = db
      .prepare(
        `SELECT u.id, u.name, wc.name AS cat_name, wc.job_card_template
         FROM users u
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE u.company_id = ? AND u.role = 'worker' AND u.deleted_at IS NULL
         ORDER BY u.name ASC`
      )
      .all(user.company_id) as Array<{ id: string; name: string; cat_name: string | null; job_card_template: string | null }>;

    const photographers = staffList.filter(
      (s) => s.job_card_template === 'photography' || (s.cat_name || '').toLowerCase().includes('photo')
    );
    const designers = staffList.filter(
      (s) => !photographers.some((p) => p.id === s.id)
    );

    const studioStaffBreakdown = photographers.map((p) => {
      const pTx = studioTx.filter((t) => t.photographer_id === p.id);
      const pJobs = studioJobs.filter((j) => j.assigned_worker_id === p.id);
      const pField = fieldRows.filter((f) => f.worker_id === p.id);
      return {
        id: p.id,
        name: p.name,
        is_online: isUserOnline(user.company_id, p.id),
        transactions_count: pTx.length,
        photos_captured: pTx.reduce((s, t) => s + Number(t.photos_captured || 0), 0) + pField.reduce((s, f) => s + Number(f.images_captured || 0), 0),
        photos_delivered: pTx.reduce((s, t) => s + Number(t.photos_delivered || 0), 0),
        agreed_rwf: pTx.reduce((s, t) => s + Number(t.agreed_price_rwf || 0), 0) + pJobs.reduce((s, j) => s + Number(j.agreed_price_rwf || 0), 0),
        received_rwf: pTx.reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0) + pJobs.reduce((s, j) => s + Number(j.amount_paid_rwf || 0), 0),
        jobs_assigned: pJobs.length,
        jobs_completed: pJobs.filter((j) => completedSet.has(j.status)).length,
        field_entries: pField.length,
      };
    });

    const designStaffBreakdown = designers.map((d) => {
      const dJobs = designJobs.filter((j) => j.assigned_worker_id === d.id);
      const dField = fieldRows.filter((f) => f.worker_id === d.id);
      return {
        id: d.id,
        name: d.name,
        is_online: isUserOnline(user.company_id, d.id),
        jobs_assigned: dJobs.length,
        jobs_completed: dJobs.filter((j) => completedSet.has(j.status)).length,
        jobs_pending: dJobs.filter((j) => ['Assigned', 'Quoted', 'Paid', 'In progress', 'Needs Corrections'].includes(j.status)).length,
        awaiting_approval: dJobs.filter((j) => awaitingSet.has(j.status)).length,
        field_entries: dField.length,
      };
    });

    // Build daily trend up to 14 points (or exact days in range if <= 31)
    const startDt = new Date(`${startDate}T12:00:00Z`);
    const endDt = new Date(`${endDate}T12:00:00Z`);
    const totalDays = Math.max(1, Math.min(31, Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1));
    const trendStartDt = new Date(endDt.getTime() - (totalDays - 1) * 86400000);
    const dailyTrend = [];
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(trendStartDt.getTime() + i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const dayStudioJobs = studioJobs.filter((j) => j.job_date === iso);
      const dayDesignJobs = designJobs.filter((j) => j.job_date === iso);
      const dayTx = studioTx.filter((t) => t.tx_date === iso);
      const dayCust = new Set([
        ...dayTx.map((t) => t.client_id || t.client_name),
        ...dayStudioJobs.map((j) => j.client_id || j.client_name),
        ...dayDesignJobs.map((j) => j.client_id || j.client_name),
      ]);
      dailyTrend.push({
        date: iso,
        label,
        studioReceivedRwf:
          dayTx.reduce((s, t) => s + Number(t.amount_paid_rwf || 0), 0) +
          dayStudioJobs.reduce((s, j) => s + Number(j.amount_paid_rwf || 0), 0),
        designReceivedRwf: dayDesignJobs.reduce((s, j) => s + Number(j.amount_paid_rwf || 0), 0),
        studioJobs: dayStudioJobs.length + dayTx.length,
        designJobs: dayDesignJobs.length,
        customersCount: dayCust.size,
      });
    }

    const statusCounts = new Map<string, number>();
    for (const j of jobs) {
      statusCounts.set(j.status, (statusCounts.get(j.status) || 0) + 1);
    }
    const jobStatusDistribution = Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count }));

    const paymentMethodBreakdown = (['cash', 'momo', 'airtel', 'bank'] as const).map((method) => ({
      method,
      amountRwf: studioPaymentBreakdown[method] + designPaymentBreakdown[method],
    }));

    const allCustomers = new Set([
      ...studioTx.map((t) => t.client_id || `w:${t.client_name.toLowerCase()}`),
      ...jobs.map((j) => j.client_id || `w:${j.client_name.toLowerCase()}`),
    ]);

    res.json({
      period,
      startDate,
      endDate,
      overview: {
        agreedRevenueRwf: studioAgreed + designAgreed,
        receivedRevenueRwf: studioReceived + designReceived,
        outstandingBalanceRwf: studioBalance + designBalance,
        expensesRwf: studioExpenses + designExpenses,
        netIncomeRwf: studioReceived + designReceived - (studioExpenses + designExpenses),
        totalJobs: jobs.length,
        totalStudioTransactions: studioTx.length,
        totalCustomersServed: allCustomers.size,
      },
      studio: {
        agreedRevenueRwf: studioAgreed,
        receivedRevenueRwf: studioReceived,
        outstandingBalanceRwf: studioBalance,
        expensesRwf: studioExpenses,
        transactionsCount: studioTx.length,
        jobsCount: studioJobs.length,
        completedJobsCount: studioJobs.filter((j) => completedSet.has(j.status)).length,
        pendingJobsCount: studioJobs.filter((j) => !completedSet.has(j.status) && j.status !== 'Rejected').length,
        photosCaptured:
          studioTx.reduce((s, t) => s + Number(t.photos_captured || 0), 0) +
          fieldRows.filter((f) => f.department !== 'design').reduce((s, f) => s + Number(f.images_captured || 0), 0),
        photosDelivered: studioTx.reduce((s, t) => s + Number(t.photos_delivered || 0), 0),
        fieldEntriesCount: fieldRows.filter((f) => f.department !== 'design').length,
        paymentBreakdown: studioPaymentBreakdown,
        staffBreakdown: studioStaffBreakdown,
      },
      design: {
        agreedRevenueRwf: designAgreed,
        receivedRevenueRwf: designReceived,
        outstandingBalanceRwf: designBalance,
        expensesRwf: designExpenses,
        jobsCount: designJobs.length,
        completedJobsCount: designJobs.filter((j) => completedSet.has(j.status)).length,
        pendingJobsCount: designJobs.filter((j) => ['Assigned', 'Quoted', 'Paid', 'In progress', 'Needs Corrections'].includes(j.status)).length,
        awaitingApprovalCount: designJobs.filter((j) => awaitingSet.has(j.status)).length,
        rejectedCount: designJobs.filter((j) => j.status === 'Rejected').length,
        paymentBreakdown: designPaymentBreakdown,
        staffBreakdown: designStaffBreakdown,
      },
      dailyTrend,
      jobStatusDistribution,
      paymentMethodBreakdown,
    });
  });

  app.get('/api/manager/overview', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const period = typeof req.query.period === 'string' ? req.query.period : '30d';
    const now = Date.now();
    const msMap: Record<string, number> = {
      '1d': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      all: now,
    };
    const since = period === 'all' ? 0 : now - (msMap[period] || msMap['30d']);

    const jobs = db
      .prepare('SELECT * FROM job_cards WHERE company_id = ? AND created_at >= ?')
      .all(user.company_id, since) as Array<{
        id: string;
        job_date: string;
        deadline_date?: string | null;
        due_time: string | null;
        status: string;
        is_urgent: number;
        agreed_price_rwf: number;
        amount_paid_rwf: number;
        balance_rwf: number;
        finished_at: number | null;
        created_at: number;
        receptionist_id: string;
        assigned_worker_id: string | null;
      }>;

    let finishedCount = 0;
    let inProgressCount = 0;
    let awaitingApprovalCount = 0;
    let rejectedCount = 0;
    let urgentCount = 0;
    let deadlinesMet = 0;
    let deadlinesMissed = 0;
    let totalAgreedRwf = 0;
    let totalPaidRwf = 0;
    let totalBalanceRwf = 0;

    for (const j of jobs) {
      totalAgreedRwf += Number(j.agreed_price_rwf || 0);
      totalPaidRwf += Number(j.amount_paid_rwf || 0);
      totalBalanceRwf += Number(j.balance_rwf || 0);
      if (j.is_urgent === 1) urgentCount++;
      if (j.status === 'Rejected') rejectedCount++;
      if (['Awaiting Approval', 'Client review'].includes(j.status)) awaitingApprovalCount++;
      if (['Assigned', 'In progress', 'Quoted', 'Paid', 'Needs Corrections'].includes(j.status)) inProgressCount++;
      if (['Approved', 'Finished', 'Printed', 'Delivered'].includes(j.status)) {
        finishedCount++;
        if (j.due_time && (j.deadline_date || j.job_date) && j.finished_at) {
          const dueTs = new Date(`${j.deadline_date || j.job_date}T${j.due_time}:00+02:00`).getTime();
          if (!isNaN(dueTs) && j.finished_at <= dueTs) {
            deadlinesMet++;
          } else if (!isNaN(dueTs)) {
            deadlinesMissed++;
          } else {
            deadlinesMet++;
          }
        } else {
          deadlinesMet++;
        }
      }
    }

    const seriesDays = period === '7d' ? 7 : period === '1d' ? 1 : 14;
    const series: Array<{ date: string; label: string; received: number; finished: number; revenueRwf: number }> = [];
    for (let i = seriesDays - 1; i >= 0; i--) {
      const d = new Date(now - i * 24 * 60 * 60 * 1000);
      const iso = getKigaliDateString(d.getTime());
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const dayJobs = jobs.filter((j) => getKigaliDateString(j.created_at) === iso);
      series.push({
        date: iso,
        label,
        received: dayJobs.length,
        finished: dayJobs.filter((j) => ['Approved', 'Finished', 'Printed', 'Delivered'].includes(j.status)).length,
        revenueRwf: dayJobs.reduce((acc, j) => acc + Number(j.amount_paid_rwf || 0), 0),
      });
    }

    const clientChats = db
      .prepare(
        `SELECT first_client_message_at, first_reception_reply_at
         FROM chats
         WHERE company_id = ? AND chat_type = 'client_reception' AND created_at >= ?`
      )
      .all(user.company_id, since) as Array<{
        first_client_message_at: number | null;
        first_reception_reply_at: number | null;
      }>;

    const waitMinutes: number[] = [];
    let awaitingReplyCount = 0;
    for (const c of clientChats) {
      if (c.first_client_message_at && c.first_reception_reply_at) {
        waitMinutes.push(Math.max(0, (c.first_reception_reply_at - c.first_client_message_at) / 60000));
      } else if (c.first_client_message_at && !c.first_reception_reply_at) {
        awaitingReplyCount++;
      }
    }
    const avgWaitMinutes = waitMinutes.length
      ? Number((waitMinutes.reduce((a, b) => a + b, 0) / waitMinutes.length).toFixed(1))
      : 0;

    const receptionists = (
      db
        .prepare(
          `SELECT u.id, u.name, u.email, u.desk_focus, u.is_locked,
                  (SELECT COUNT(*) FROM job_cards j WHERE j.receptionist_id = u.id AND j.created_at >= ?) AS jobs_created,
                  (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id AND m.created_at >= ?) AS messages_sent
           FROM users u
           WHERE u.company_id = ? AND u.role = 'receptionist' AND u.deleted_at IS NULL`
        )
        .all(since, since, user.company_id) as Array<Record<string, unknown> & { id: string }>
    ).map((r) => ({ ...r, is_online: isUserOnline(user.company_id, r.id) }));

    const reviews = db
      .prepare(
        `SELECT rr.*, u.name AS receptionist_name
         FROM reception_reviews rr
         JOIN users u ON u.id = rr.receptionist_id
         WHERE rr.company_id = ?
         ORDER BY rr.created_at DESC LIMIT 20`
      )
      .all(user.company_id);

    const visitRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM analytics_events WHERE company_id = ? AND event_type = 'page_visit' AND created_at >= ?")
      .get(user.company_id, since) as { cnt: number };

    const loginBreakdown = db
      .prepare(
        `SELECT auth_method, COUNT(*) AS cnt
         FROM analytics_events
         WHERE company_id = ? AND event_type IN ('client_login', 'client_signup') AND created_at >= ?
         GROUP BY auth_method`
      )
      .all(user.company_id, since) as Array<{ auth_method: string; cnt: number }>;

    const clientTotals = db
      .prepare(
        `SELECT auth_provider, COUNT(*) AS cnt
         FROM users
         WHERE company_id = ? AND role = 'client' AND deleted_at IS NULL
         GROUP BY auth_provider`
      )
      .all(user.company_id) as Array<{ auth_provider: string; cnt: number }>;

    const fieldSummary = db
      .prepare(
        `SELECT COUNT(*) AS total_entries,
                SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_entries,
                COALESCE(SUM(images_captured), 0) AS total_images,
                COALESCE(SUM(videos_captured), 0) AS total_videos
         FROM field_entries
         WHERE company_id = ? AND created_at >= ?`
      )
      .get(user.company_id, since);

    const todayKigali = getKigaliDateString();
    const workerStats = (
      db
        .prepare(
          `SELECT u.id, u.name, wc.name AS category_name, u.is_available, u.is_locked,
                  (SELECT COUNT(*) FROM job_cards j WHERE j.assigned_worker_id = u.id AND j.created_at >= ?) AS assigned_jobs,
                  (SELECT COUNT(*) FROM job_cards j WHERE j.assigned_worker_id = u.id AND j.status IN ('Approved', 'Finished', 'Printed', 'Delivered') AND j.created_at >= ?) AS finished_jobs,
                  (SELECT COUNT(*) FROM job_cards j WHERE j.assigned_worker_id = u.id AND j.status IN ('Awaiting Approval', 'Client review') AND j.created_at >= ?) AS awaiting_approval_jobs,
                  (SELECT COUNT(*) FROM job_cards j WHERE j.assigned_worker_id = u.id AND j.status NOT IN ('Approved', 'Finished', 'Printed', 'Delivered', 'Rejected') AND COALESCE(j.deadline_date, j.job_date) < ?) AS overdue_jobs
           FROM users u
           LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
           WHERE u.company_id = ? AND u.role = 'worker' AND u.deleted_at IS NULL
           ORDER BY finished_jobs DESC, u.name ASC`
        )
        .all(since, since, since, todayKigali, user.company_id) as Array<Record<string, unknown> & { id: string }>
    ).map((w) => ({ ...w, is_online: isUserOnline(user.company_id, w.id) }));

    res.json({
      period,
      jobPerformance: {
        received: jobs.length,
        finished: finishedCount,
        inProgress: inProgressCount,
        awaitingApproval: awaitingApprovalCount,
        rejected: rejectedCount,
        urgent: urgentCount,
        deadlinesMet,
        deadlinesMissed,
        totalAgreedRwf,
        totalPaidRwf,
        totalBalanceRwf,
      },
      series,
      receptionPerformance: {
        totalClientThreads: clientChats.length,
        avgWaitMinutes,
        awaitingReplyCount,
        receptionists,
        reviews,
      },
      traffic: {
        visitors: visitRow.cnt,
        loginEvents: loginBreakdown,
        clientAccountsByMethod: clientTotals,
      },
      fieldSummary,
      workerStats,
    });
  });

  app.post('/api/manager/reception-reviews', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { receptionistId, rating, note } = req.body || {};
    if (!receptionistId || !note || Number(rating) < 1 || Number(rating) > 5) {
      res.status(400).json({ error: 'Receptionist, rating (1-5), and note are required.' });
      return;
    }
    const id = generateId('rev');
    db.prepare(`
      INSERT INTO reception_reviews (id, company_id, receptionist_id, manager_id, rating, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, user.company_id, receptionistId, user.id, Math.round(Number(rating)), String(note).trim(), Date.now());
    res.json({ ok: true, id });
  });

  app.get('/api/manager/audit-logs', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const messageLogs = db
      .prepare('SELECT * FROM message_audit_logs WHERE company_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(user.company_id);
    const jobLogs = db
      .prepare(
        `SELECT jal.*, j.job_number
         FROM job_card_audit_logs jal
         LEFT JOIN job_cards j ON j.id = jal.job_card_id
         WHERE jal.company_id = ?
         ORDER BY jal.created_at DESC LIMIT 100`
      )
      .all(user.company_id);
    const correctionLogs = db
      .prepare(
        `SELECT rcl.*, reqU.name AS requested_by_name, authU.name AS authorized_by_name
         FROM report_correction_logs rcl
         LEFT JOIN users reqU ON reqU.id = rcl.requested_by_id
         LEFT JOIN users authU ON authU.id = rcl.authorized_by_id
         WHERE rcl.company_id = ?
         ORDER BY rcl.created_at DESC LIMIT 100`
      )
      .all(user.company_id);
    res.json({ messageLogs, jobLogs, correctionLogs });
  });

  app.post('/api/manager/worker-categories', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name, jobCardTemplate } = req.body || {};
    if (!name || String(name).trim().length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const template = ['design', 'photography', 'custom'].includes(jobCardTemplate) ? jobCardTemplate : 'custom';
    const id = generateId('cat');
    try {
      db.prepare(`
        INSERT INTO worker_categories (id, company_id, name, job_card_template, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, user.company_id, String(name).trim(), template, Date.now());
      res.json({ category: { id, name: String(name).trim(), job_card_template: template } });
    } catch {
      res.status(409).json({ error: 'This worker category already exists.' });
    }
  });

  app.post('/api/manager/staff', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name, email, phone, password, role, workerCategoryId, deskFocus } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
      res.status(400).json({ error: 'Name, email, and password (min 6 chars) are required.' });
      return;
    }
    const resolvedRole = ['receptionist', 'worker', 'manager'].includes(role) ? role : 'worker';
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE company_id = ? AND lower(email) = ? AND deleted_at IS NULL')
      .get(user.company_id, cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'A staff account with this email already exists.' });
      return;
    }

    const id = generateId('usr');
    db.prepare(`
      INSERT INTO users (
        id, company_id, name, email, phone, password_hash, auth_provider, role,
        worker_category_id, desk_focus, is_available, theme_preference, created_by_id, approved_by_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'password', ?, ?, ?, 1, 'dark', ?, ?, ?)
    `).run(
      id,
      user.company_id,
      String(name).trim(),
      cleanEmail,
      phone ? String(phone).trim() : null,
      hashPassword(String(password)),
      resolvedRole,
      resolvedRole === 'worker' ? workerCategoryId || null : null,
      resolvedRole === 'receptionist' ? deskFocus || 'both' : null,
      user.id,
      user.id,
      Date.now()
    );

    ensureUserInDefaultGroup(id, user.company_id, resolvedRole);

    recordSecurityEventAndNotifyAdmin({
      companyId: user.company_id,
      actorId: user.id,
      targetUserId: id,
      eventType: 'staff_created',
      title: `Staff Account Created: ${String(name).trim()}`,
      summary: `${user.name} created ${resolvedRole} account (${cleanEmail}).`,
      req,
    });

    res.json({ ok: true, id });
  });

  app.patch('/api/manager/staff/:staffId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const targetId = req.params.staffId;
    if (targetId === user.id && req.body?.isLocked) {
      res.status(400).json({ error: 'You cannot lock your own active manager account.' });
      return;
    }

    const target = db
      .prepare('SELECT id, name, role, is_locked, worker_category_id, desk_focus FROM users WHERE id = ? AND company_id = ? AND deleted_at IS NULL')
      .get(targetId, user.company_id) as Record<string, unknown> | undefined;
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const nextLocked = req.body?.isLocked !== undefined ? (req.body.isLocked ? 1 : 0) : Number(target.is_locked);
    db.prepare(`
      UPDATE users SET
        is_locked = ?,
        worker_category_id = COALESCE(?, worker_category_id),
        desk_focus = COALESCE(?, desk_focus)
      WHERE id = ?
    `).run(nextLocked, req.body?.workerCategoryId ?? null, req.body?.deskFocus ?? null, targetId);

    if (nextLocked === 1) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }

    if (req.body?.isLocked !== undefined && nextLocked !== Number(target.is_locked)) {
      recordSecurityEventAndNotifyAdmin({
        companyId: user.company_id,
        actorId: user.id,
        targetUserId: targetId,
        eventType: nextLocked === 1 ? 'account_locked' : 'account_unlocked',
        title: `Account ${nextLocked === 1 ? 'Locked' : 'Unlocked'}: ${target.name}`,
        summary: `${user.name} ${nextLocked === 1 ? 'locked' : 'unlocked'} ${target.name} (${target.role}).`,
        req,
      });
    }

    res.json({ ok: true, isLocked: nextLocked === 1 });
  });

  app.delete('/api/manager/staff/:staffId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const targetId = req.params.staffId;
    if (targetId === user.id) {
      res.status(400).json({ error: 'You cannot delete your own active manager account.' });
      return;
    }

    const target = db.prepare('SELECT name, role FROM users WHERE id = ?').get(targetId) as { name: string; role: string } | undefined;
    db.prepare('UPDATE users SET deleted_at = ?, is_locked = 1 WHERE id = ? AND company_id = ?').run(
      Date.now(),
      targetId,
      user.company_id
    );
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);

    if (target) {
      recordSecurityEventAndNotifyAdmin({
        companyId: user.company_id,
        actorId: user.id,
        targetUserId: targetId,
        eventType: 'account_deleted',
        title: `Account Deactivated: ${target.name}`,
        summary: `${user.name} deactivated ${target.name} (${target.role}).`,
        req,
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/manager/settings', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(user.company_id);
    const catalogPrices = db
      .prepare(
        `SELECT id, department, title_en, title_rw, ai_fixed_price_rwf, is_active
         FROM catalog_items WHERE company_id = ? ORDER BY sort_order ASC`
      )
      .all(user.company_id);
    res.json({ company, catalogPrices });
  });

  app.patch('/api/manager/settings', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      name,
      location,
      momoPayCode,
      airtelPayCode,
      fallbackPhone,
      editWindowMinutes,
      aiEnabled,
      aiActiveFrom,
      aiActiveUntil,
      strictLoginOnly,
      catalogPrices,
    } = req.body || {};

    const prev = db
      .prepare('SELECT strict_login_only, edit_window_minutes FROM companies WHERE id = ?')
      .get(user.company_id) as { strict_login_only: number; edit_window_minutes: number } | undefined;

    const tx = db.transaction(() => {
      db.prepare(`
        UPDATE companies SET
          name = COALESCE(?, name),
          location = COALESCE(?, location),
          momo_pay_code = COALESCE(?, momo_pay_code),
          airtel_pay_code = COALESCE(?, airtel_pay_code),
          fallback_phone = COALESCE(?, fallback_phone),
          edit_window_minutes = COALESCE(?, edit_window_minutes),
          ai_enabled = COALESCE(?, ai_enabled),
          ai_active_from = COALESCE(?, ai_active_from),
          ai_active_until = COALESCE(?, ai_active_until),
          strict_login_only = COALESCE(?, strict_login_only)
        WHERE id = ?
      `).run(
        name ? String(name).trim() : null,
        location ? String(location).trim() : null,
        momoPayCode ? String(momoPayCode).trim() : null,
        airtelPayCode ? String(airtelPayCode).trim() : null,
        fallbackPhone ? String(fallbackPhone).trim() : null,
        editWindowMinutes !== undefined ? Math.max(1, Math.min(10080, Number(editWindowMinutes))) : null,
        aiEnabled !== undefined ? (aiEnabled ? 1 : 0) : null,
        aiActiveFrom ?? null,
        aiActiveUntil ?? null,
        strictLoginOnly !== undefined ? (strictLoginOnly ? 1 : 0) : null,
        user.company_id
      );

      if (Array.isArray(catalogPrices)) {
        const updatePrice = db.prepare(
          'UPDATE catalog_items SET ai_fixed_price_rwf = ? WHERE id = ? AND company_id = ?'
        );
        for (const item of catalogPrices) {
          const val =
            item.aiFixedPriceRwf === null || item.aiFixedPriceRwf === '' || item.aiFixedPriceRwf === undefined
              ? null
              : Math.max(0, Math.round(Number(item.aiFixedPriceRwf)));
          updatePrice.run(val, String(item.id), user.company_id);
        }
      }
    });

    tx();
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(user.company_id) as Record<string, unknown>;
    const updatedPrices = db
      .prepare('SELECT id, department, title_en, title_rw, ai_fixed_price_rwf, is_active FROM catalog_items WHERE company_id = ? ORDER BY sort_order ASC')
      .all(user.company_id);

    if (
      prev &&
      ((strictLoginOnly !== undefined && (strictLoginOnly ? 1 : 0) !== prev.strict_login_only) ||
        (editWindowMinutes !== undefined && Number(editWindowMinutes) !== prev.edit_window_minutes))
    ) {
      recordSecurityEventAndNotifyAdmin({
        companyId: user.company_id,
        actorId: user.id,
        eventType: 'security_config_changed',
        title: `Security Settings Updated by ${user.name}`,
        summary: `Strict Sign-In: ${company.strict_login_only === 1 ? 'ON' : 'OFF'} · Edit window: ${company.edit_window_minutes}m.`,
        req,
      });
    }

    broadcastToStaff(user.company_id, 'company:updated', () => ({ company }));
    res.json({ company, catalogPrices: updatedPrices });
  });

  // ============================================================================
  // PUBLIC WEBSITE FOOTER & PROMOTION STUDIO (Change 05)
  // ============================================================================

  app.get('/api/public/media/:filename', (req, res) => {
    const base = path.basename(req.params.filename || '');
    if (!base || !/^[a-zA-Z0-9._-]+$/.test(base)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const targetPath = path.resolve(PUBLIC_MEDIA_DIR, base);
    if (!targetPath.startsWith(PUBLIC_MEDIA_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    const ext = path.extname(base).toLowerCase();
    const contentType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(targetPath);
  });

  app.post('/api/manager/website/upload-image', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const { mimeType, dataBase64 } = req.body || {};
    if (!mimeType || !dataBase64 || typeof dataBase64 !== 'string') {
      res.status(400).json({ error: 'Image mimeType and base64 payload are required.' });
      return;
    }
    const spec = ALLOWED_MEDIA_MIMES[String(mimeType).toLowerCase()];
    if (!spec) {
      res.status(400).json({ error: 'Only PNG, JPG, and WebP images are supported.' });
      return;
    }

    const rawBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be between 1 byte and 10 MB.' });
      return;
    }

    const fileName = `${crypto.randomUUID()}.${spec.ext}`;
    const dest = path.resolve(PUBLIC_MEDIA_DIR, fileName);
    if (!dest.startsWith(PUBLIC_MEDIA_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid path.' });
      return;
    }
    fs.writeFileSync(dest, buffer);
    res.json({ url: `/api/public/media/${fileName}` });
  });

  app.patch('/api/manager/website/covers', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { designCoverUrl, cinemaCoverUrl } = req.body || {};

    const nextDesign = designCoverUrl !== undefined ? sanitizeSafeUrl(designCoverUrl) : '';
    const nextCinema = cinemaCoverUrl !== undefined ? sanitizeSafeUrl(cinemaCoverUrl) : '';

    if (!nextDesign && !nextCinema) {
      res.status(400).json({ error: 'Provide a valid cover image URL or uploaded image path.' });
      return;
    }

    db.prepare(`
      UPDATE companies SET
        design_cover_url = COALESCE(NULLIF(?, ''), design_cover_url),
        cinema_cover_url = COALESCE(NULLIF(?, ''), cinema_cover_url)
      WHERE id = ?
    `).run(nextDesign, nextCinema, user.company_id);

    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(user.company_id);
    broadcastToStaff(user.company_id, 'company:updated', () => ({ company }));
    broadcastToStaff(user.company_id, 'website:updated', () => ({ company }));
    res.json({ company });
  });

  app.get('/api/manager/website', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const row = db
      .prepare('SELECT id, name, location, fallback_phone, design_cover_url, cinema_cover_url, website_config_json FROM companies WHERE id = ?')
      .get(user.company_id) as Record<string, unknown> | undefined;
    let websiteConfig = null;
    try {
      websiteConfig = row?.website_config_json ? JSON.parse(String(row.website_config_json)) : null;
    } catch {
      websiteConfig = null;
    }
    res.json({ company: row, websiteConfig });
  });

  app.patch('/api/manager/website', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body || {};
    const cfg = body.websiteConfig || {};

    const stripTags = (val: unknown, max = 1000) =>
      typeof val === 'string' ? val.replace(/[<>]/g, '').trim().slice(0, max) : '';

    const cleanQuickLinks = Array.isArray(cfg.quick_links)
      ? cfg.quick_links
          .slice(0, 12)
          .map((l: Record<string, unknown>) => ({
            id: stripTags(l.id, 40) || generateId('lnk'),
            label_en: stripTags(l.label_en, 60),
            label_rw: stripTags(l.label_rw || l.label_en, 60),
            target:
              typeof l.target === 'string' && (/^#[a-zA-Z0-9_-]+$/.test(l.target.trim()) || sanitizeSafeUrl(l.target))
                ? l.target.trim().slice(0, 300)
                : '#top',
          }))
          .filter((l: { label_en: string }) => l.label_en.length > 0)
      : [];

    const allowedPlatforms = ['instagram', 'facebook', 'youtube', 'tiktok', 'x', 'linkedin', 'website'];
    const cleanSocialLinks = Array.isArray(cfg.social_links)
      ? cfg.social_links
          .slice(0, 10)
          .map((s: Record<string, unknown>) => ({
            id: stripTags(s.id, 40) || generateId('soc'),
            platform: allowedPlatforms.includes(String(s.platform)) ? String(s.platform) : 'website',
            label: stripTags(s.label, 50) || String(s.platform || 'Website'),
            url: sanitizeSafeUrl(s.url),
          }))
          .filter((s: { url: string }) => s.url.length > 0)
      : [];

    const sanitizedConfig = {
      description_en: stripTags(cfg.description_en, 600),
      description_rw: stripTags(cfg.description_rw, 600),
      about_en: stripTags(cfg.about_en, 800),
      about_rw: stripTags(cfg.about_rw, 800),
      vision_en: stripTags(cfg.vision_en, 500),
      vision_rw: stripTags(cfg.vision_rw, 500),
      mission_en: stripTags(cfg.mission_en, 500),
      mission_rw: stripTags(cfg.mission_rw, 500),
      phone: stripTags(cfg.phone, 40),
      whatsapp: stripTags(cfg.whatsapp, 40),
      email: stripTags(cfg.email, 120),
      address: stripTags(cfg.address, 200),
      maps_url: sanitizeSafeUrl(cfg.maps_url),
      opening_hours: stripTags(cfg.opening_hours, 100),
      working_days: stripTags(cfg.working_days, 100),
      show_catalog_services: cfg.show_catalog_services !== false,
      show_quick_links: cfg.show_quick_links !== false,
      quick_links: cleanQuickLinks,
      social_links: cleanSocialLinks,
      legal_copyright: stripTags(cfg.legal_copyright, 200),
      legal_privacy_en: stripTags(cfg.legal_privacy_en, 2000),
      legal_privacy_rw: stripTags(cfg.legal_privacy_rw, 2000),
      legal_terms_en: stripTags(cfg.legal_terms_en, 2000),
      legal_terms_rw: stripTags(cfg.legal_terms_rw, 2000),
    };

    db.prepare(`
      UPDATE companies SET
        website_config_json = ?,
        fallback_phone = COALESCE(NULLIF(?, ''), fallback_phone),
        location = COALESCE(NULLIF(?, ''), location)
      WHERE id = ?
    `).run(JSON.stringify(sanitizedConfig), sanitizedConfig.phone, sanitizedConfig.address, user.company_id);

    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(user.company_id);
    broadcastToStaff(user.company_id, 'website:updated', () => ({ company, websiteConfig: sanitizedConfig }));
    res.json({ company, websiteConfig: sanitizedConfig });
  });

  app.get('/api/manager/promotions', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const rows = db
      .prepare('SELECT * FROM promotions WHERE company_id = ? ORDER BY sort_order ASC, created_at DESC')
      .all(user.company_id) as Array<Record<string, unknown>>;

    const promotions = rows.map((p) => ({
      ...p,
      style_config: p.style_config_json ? JSON.parse(String(p.style_config_json)) : null,
      animation_config: p.animation_config_json ? JSON.parse(String(p.animation_config_json)) : null,
    }));
    res.json({ promotions });
  });

  app.post('/api/manager/promotions/reorder', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { orderedIds } = req.body || {};
    if (!Array.isArray(orderedIds)) {
      res.status(400).json({ error: 'orderedIds array is required.' });
      return;
    }

    const tx = db.transaction(() => {
      const stmt = db.prepare('UPDATE promotions SET sort_order = ? WHERE id = ? AND company_id = ?');
      orderedIds.forEach((id, idx) => {
        stmt.run(idx + 1, String(id), user.company_id);
      });
    });
    tx();
    broadcastToStaff(user.company_id, 'website:updated', () => ({ reordered: true }));
    res.json({ ok: true });
  });

  app.post('/api/manager/promotions', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      eyebrowEn,
      eyebrowRw,
      headlineEn,
      headlineRw,
      highlightText,
      announcementEn,
      announcementRw,
      fullDescriptionEn,
      fullDescriptionRw,
      ctaLabelEn,
      ctaLabelRw,
      ctaDestination,
      ctaTargetValue,
      bannerImageUrl,
      targetDepartment,
      isActive,
      startsAt,
      expiresAt,
      sortOrder,
      styleConfig,
      animationConfig,
    } = req.body || {};

    if (!headlineEn || !announcementEn) {
      res.status(400).json({ error: 'Promotion headline and announcement text are required.' });
      return;
    }

    const dept = targetDepartment === 'design' ? 'design' : 'studio';
    const img =
      sanitizeSafeUrl(bannerImageUrl) || '/src/assets/images/service_portrait_studio_1796496174337.jpg';
    const cleanDest = ['department', 'catalog_item', 'direct_chat', 'url'].includes(ctaDestination)
      ? ctaDestination
      : 'department';
    const cleanTargetVal =
      cleanDest === 'url'
        ? sanitizeSafeUrl(ctaTargetValue)
        : typeof ctaTargetValue === 'string'
        ? ctaTargetValue.trim().slice(0, 120)
        : null;

    const cleanStyle = styleConfig
      ? JSON.stringify({
          layout: ['editorial', 'minimal', 'split', 'spotlight'].includes(styleConfig.layout) ? styleConfig.layout : 'editorial',
          bgColor: sanitizeSafeColor(styleConfig.bgColor, '#0A2E20'),
          textColor: sanitizeSafeColor(styleConfig.textColor, '#FFFFFF'),
          accentColor: sanitizeSafeColor(styleConfig.accentColor, '#34D399'),
          fontScale: ['compact', 'normal', 'large'].includes(styleConfig.fontScale) ? styleConfig.fontScale : 'normal',
          imagePosition: ['right', 'left', 'background'].includes(styleConfig.imagePosition) ? styleConfig.imagePosition : 'right',
          textAlign: styleConfig.textAlign === 'center' ? 'center' : 'left',
          cornerRadius: ['sharp', 'rounded', 'soft'].includes(styleConfig.cornerRadius) ? styleConfig.cornerRadius : 'rounded',
        })
      : null;

    const cleanAnim = animationConfig
      ? JSON.stringify({
          preset: ['slide', 'fade', 'crossfade', 'zoom'].includes(animationConfig.preset) ? animationConfig.preset : 'crossfade',
          autoplay: animationConfig.autoplay !== false,
          durationMs: Math.max(2000, Math.min(20000, Number(animationConfig.durationMs || 6500))),
          transitionMs: Math.max(150, Math.min(1500, Number(animationConfig.transitionMs || 450))),
          expandOnHover: animationConfig.expandOnHover !== false,
          expandOnClick: animationConfig.expandOnClick !== false,
          advanceOnHover: animationConfig.advanceOnHover === true,
          pauseWhileReading: animationConfig.pauseWhileReading !== false,
          showControls: animationConfig.showControls !== false,
          showIndicators: animationConfig.showIndicators !== false,
        })
      : null;

    const id = generateId('prm');
    const now = Date.now();
    db.prepare(`
      INSERT INTO promotions (
        id, company_id, eyebrow_en, eyebrow_rw, headline_en, headline_rw,
        highlight_text, announcement_en, announcement_rw, full_description_en, full_description_rw,
        cta_label_en, cta_label_rw, cta_destination, cta_target_value,
        target_department, banner_image_url, is_active, sort_order,
        starts_at, expires_at, style_config_json, animation_config_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      user.company_id,
      String(eyebrowEn || 'LIMITED OFFER').trim(),
      String(eyebrowRw || eyebrowEn || 'POROMOSIYO').trim(),
      String(headlineEn).trim(),
      String(headlineRw || headlineEn).trim(),
      String(highlightText || 'SPECIAL').trim(),
      String(announcementEn).trim(),
      String(announcementRw || announcementEn).trim(),
      fullDescriptionEn ? String(fullDescriptionEn).trim() : null,
      fullDescriptionRw ? String(fullDescriptionRw).trim() : null,
      String(ctaLabelEn || 'BOOK NOW').trim(),
      String(ctaLabelRw || ctaLabelEn || 'FATA GAHUNDA').trim(),
      cleanDest,
      cleanTargetVal,
      dept,
      img,
      isActive === false ? 0 : 1,
      Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0,
      startsAt ? Number(startsAt) : null,
      expiresAt ? Number(expiresAt) : null,
      cleanStyle,
      cleanAnim,
      now
    );

    const row = db.prepare('SELECT * FROM promotions WHERE id = ?').get(id) as Record<string, unknown>;
    const promotion = {
      ...row,
      style_config: row.style_config_json ? JSON.parse(String(row.style_config_json)) : null,
      animation_config: row.animation_config_json ? JSON.parse(String(row.animation_config_json)) : null,
    };
    broadcastToStaff(user.company_id, 'website:updated', () => ({ promotion }));
    res.json({ promotion });
  });

  app.patch('/api/manager/promotions/:promoId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare('SELECT * FROM promotions WHERE id = ? AND company_id = ?')
      .get(req.params.promoId, user.company_id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Promotion not found.' });
      return;
    }

    const {
      eyebrowEn,
      eyebrowRw,
      headlineEn,
      headlineRw,
      highlightText,
      announcementEn,
      announcementRw,
      fullDescriptionEn,
      fullDescriptionRw,
      ctaLabelEn,
      ctaLabelRw,
      ctaDestination,
      ctaTargetValue,
      bannerImageUrl,
      targetDepartment,
      isActive,
      startsAt,
      expiresAt,
      sortOrder,
      styleConfig,
      animationConfig,
    } = req.body || {};

    const safeImg = bannerImageUrl !== undefined ? sanitizeSafeUrl(bannerImageUrl) : '';
    const cleanDest = ['department', 'catalog_item', 'direct_chat', 'url'].includes(ctaDestination)
      ? ctaDestination
      : null;

    const cleanStyle =
      styleConfig !== undefined
        ? JSON.stringify({
            layout: ['editorial', 'minimal', 'split', 'spotlight'].includes(styleConfig?.layout) ? styleConfig.layout : 'editorial',
            bgColor: sanitizeSafeColor(styleConfig?.bgColor, '#0A2E20'),
            textColor: sanitizeSafeColor(styleConfig?.textColor, '#FFFFFF'),
            accentColor: sanitizeSafeColor(styleConfig?.accentColor, '#34D399'),
            fontScale: ['compact', 'normal', 'large'].includes(styleConfig?.fontScale) ? styleConfig.fontScale : 'normal',
            imagePosition: ['right', 'left', 'background'].includes(styleConfig?.imagePosition) ? styleConfig.imagePosition : 'right',
            textAlign: styleConfig?.textAlign === 'center' ? 'center' : 'left',
            cornerRadius: ['sharp', 'rounded', 'soft'].includes(styleConfig?.cornerRadius) ? styleConfig.cornerRadius : 'rounded',
          })
        : null;

    const cleanAnim =
      animationConfig !== undefined
        ? JSON.stringify({
            preset: ['slide', 'fade', 'crossfade', 'zoom'].includes(animationConfig?.preset) ? animationConfig.preset : 'crossfade',
            autoplay: animationConfig?.autoplay !== false,
            durationMs: Math.max(2000, Math.min(20000, Number(animationConfig?.durationMs || 6500))),
            transitionMs: Math.max(150, Math.min(1500, Number(animationConfig?.transitionMs || 450))),
            expandOnHover: animationConfig?.expandOnHover !== false,
            expandOnClick: animationConfig?.expandOnClick !== false,
            advanceOnHover: animationConfig?.advanceOnHover === true,
            pauseWhileReading: animationConfig?.pauseWhileReading !== false,
            showControls: animationConfig?.showControls !== false,
            showIndicators: animationConfig?.showIndicators !== false,
          })
        : null;

    db.prepare(`
      UPDATE promotions SET
        eyebrow_en = COALESCE(?, eyebrow_en),
        eyebrow_rw = COALESCE(?, eyebrow_rw),
        headline_en = COALESCE(?, headline_en),
        headline_rw = COALESCE(?, headline_rw),
        highlight_text = COALESCE(?, highlight_text),
        announcement_en = COALESCE(?, announcement_en),
        announcement_rw = COALESCE(?, announcement_rw),
        full_description_en = CASE WHEN ? THEN ? ELSE full_description_en END,
        full_description_rw = CASE WHEN ? THEN ? ELSE full_description_rw END,
        cta_label_en = COALESCE(?, cta_label_en),
        cta_label_rw = COALESCE(?, cta_label_rw),
        cta_destination = COALESCE(?, cta_destination),
        cta_target_value = CASE WHEN ? THEN ? ELSE cta_target_value END,
        banner_image_url = COALESCE(NULLIF(?, ''), banner_image_url),
        target_department = COALESCE(?, target_department),
        is_active = COALESCE(?, is_active),
        sort_order = COALESCE(?, sort_order),
        starts_at = CASE WHEN ? THEN ? ELSE starts_at END,
        expires_at = CASE WHEN ? THEN ? ELSE expires_at END,
        style_config_json = COALESCE(?, style_config_json),
        animation_config_json = COALESCE(?, animation_config_json)
      WHERE id = ?
    `).run(
      eyebrowEn !== undefined ? String(eyebrowEn).trim() : null,
      eyebrowRw !== undefined ? String(eyebrowRw).trim() : null,
      headlineEn !== undefined ? String(headlineEn).trim() : null,
      headlineRw !== undefined ? String(headlineRw).trim() : null,
      highlightText !== undefined ? String(highlightText).trim() : null,
      announcementEn !== undefined ? String(announcementEn).trim() : null,
      announcementRw !== undefined ? String(announcementRw).trim() : null,
      fullDescriptionEn !== undefined ? 1 : 0,
      fullDescriptionEn !== undefined ? (String(fullDescriptionEn).trim() || null) : null,
      fullDescriptionRw !== undefined ? 1 : 0,
      fullDescriptionRw !== undefined ? (String(fullDescriptionRw).trim() || null) : null,
      ctaLabelEn !== undefined ? String(ctaLabelEn).trim() : null,
      ctaLabelRw !== undefined ? String(ctaLabelRw).trim() : null,
      cleanDest,
      ctaTargetValue !== undefined ? 1 : 0,
      ctaTargetValue !== undefined ? (String(ctaTargetValue).trim() || null) : null,
      safeImg,
      targetDepartment === 'design' || targetDepartment === 'studio' ? targetDepartment : null,
      isActive !== undefined ? (isActive ? 1 : 0) : null,
      sortOrder !== undefined && Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : null,
      startsAt !== undefined ? 1 : 0,
      startsAt ? Number(startsAt) : null,
      expiresAt !== undefined ? 1 : 0,
      expiresAt ? Number(expiresAt) : null,
      cleanStyle,
      cleanAnim,
      existing.id
    );

    const row = db.prepare('SELECT * FROM promotions WHERE id = ?').get(existing.id) as Record<string, unknown>;
    const promotion = {
      ...row,
      style_config: row.style_config_json ? JSON.parse(String(row.style_config_json)) : null,
      animation_config: row.animation_config_json ? JSON.parse(String(row.animation_config_json)) : null,
    };
    broadcastToStaff(user.company_id, 'website:updated', () => ({ promotion }));
    res.json({ promotion });
  });

  app.delete('/api/manager/promotions/:promoId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    db.prepare('DELETE FROM promotions WHERE id = ? AND company_id = ?').run(req.params.promoId, user.company_id);
    broadcastToStaff(user.company_id, 'website:updated', () => ({ deletedId: req.params.promoId }));
    res.json({ ok: true });
  });
}
