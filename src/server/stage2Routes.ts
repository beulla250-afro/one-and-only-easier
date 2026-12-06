import crypto from 'crypto';
import type { Express } from 'express';
import fs from 'fs';
import path from 'path';
import { hashPassword, requireAuth, requireRoles, type AuthedRequest } from './auth.ts';
import { db, generateId } from './db.ts';
import { broadcastToStaff } from './ws.ts';

const PUBLIC_MEDIA_DIR = path.resolve(process.cwd(), 'data', 'public-media');

const ALLOWED_MEDIA_MIMES: Record<string, { ext: string; mime: string }> = {
  'image/png': { ext: 'png', mime: 'image/png' },
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/jpg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/webp': { ext: 'webp', mime: 'image/webp' },
};

export function registerStage2Routes(app: Express): void {
  fs.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
  // Ensure reception_reviews table exists for manager qualitative reception QA notes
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
  // FIELD ENTRIES (Workers log outside shoots — zero money fields)
  // ============================================================================

  app.get('/api/field', requireAuth, requireRoles('worker', 'receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    let entries: unknown[];

    if (user.role === 'worker') {
      entries = db
        .prepare(
          `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
           FROM field_entries f
           JOIN users u ON u.id = f.worker_id
           LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
           WHERE f.company_id = ? AND f.worker_id = ?
           ORDER BY f.work_date DESC, f.created_at DESC`
        )
        .all(user.company_id, user.id);
    } else {
      entries = db
        .prepare(
          `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
           FROM field_entries f
           JOIN users u ON u.id = f.worker_id
           LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
           WHERE f.company_id = ?
           ORDER BY f.work_date DESC, f.created_at DESC`
        )
        .all(user.company_id);
    }

    res.json({ entries });
  });

  app.post('/api/field', requireAuth, requireRoles('worker', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { workDate, location, clientOrEvent, imagesCaptured, videosCaptured, notes } = req.body || {};

    if (!workDate || !location || !clientOrEvent) {
      res.status(400).json({ error: 'Work date, location, and client or event name are required.' });
      return;
    }

    const images = Math.max(0, Math.floor(Number(imagesCaptured || 0)));
    const videos = Math.max(0, Math.floor(Number(videosCaptured || 0)));
    const now = Date.now();
    const id = generateId('fld');

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO field_entries (
          id, company_id, worker_id, work_date, location, client_or_event,
          images_captured, videos_captured, notes, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(
        id,
        user.company_id,
        user.id,
        String(workDate).trim(),
        String(location).trim(),
        String(clientOrEvent).trim(),
        images,
        videos,
        notes ? String(notes).trim() : null,
        now
      );

      // Notify receptionists and manager so it enters the daily studio report
      const targets = db
        .prepare("SELECT id FROM users WHERE company_id = ? AND role IN ('receptionist', 'manager') AND deleted_at IS NULL")
        .all(user.company_id) as { id: string }[];
      const insertNotif = db.prepare(`
        INSERT INTO notifications (id, company_id, user_id, kind, title, body, created_at)
        VALUES (?, ?, ?, 'field_entry', ?, ?, ?)
      `);
      for (const t of targets) {
        insertNotif.run(
          generateId('ntf'),
          user.company_id,
          t.id,
          `Field Work Logged: ${user.name}`,
          `${String(clientOrEvent).trim()} (${String(location).trim()}) · ${images} photos, ${videos} videos`,
          now
        );
      }
    });

    tx();

    const entry = db
      .prepare(
        `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
         FROM field_entries f
         JOIN users u ON u.id = f.worker_id
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE f.id = ?`
      )
      .get(id);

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

    const updated = db
      .prepare(
        `SELECT f.*, u.name AS worker_name, wc.name AS worker_category_name
         FROM field_entries f
         JOIN users u ON u.id = f.worker_id
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE f.id = ?`
      )
      .get(existing.id);

    broadcastToStaff(user.company_id, 'field:updated', () => ({ entry: updated }));
    res.json({ entry: updated });
  });

  app.delete('/api/field/:entryId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    db.prepare('DELETE FROM field_entries WHERE id = ? AND company_id = ?').run(req.params.entryId, user.company_id);
    res.json({ ok: true });
  });

  // ============================================================================
  // DAILY REPORTS (Separate Studio & Design + Auto-Activities + Money Entry)
  // ============================================================================

  app.get('/api/reports', requireAuth, requireRoles('receptionist', 'manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);
    const department = req.query.department === 'studio' ? 'studio' : 'design';

    const jobs =
      department === 'design'
        ? db
            .prepare(
              `SELECT j.*, w.name AS assigned_worker_name
               FROM job_cards j
               LEFT JOIN users w ON w.id = j.assigned_worker_id
               WHERE j.company_id = ? AND j.card_type IN ('design', 'custom') AND j.job_date = ?
               ORDER BY j.created_at ASC`
            )
            .all(user.company_id, date)
        : db
            .prepare(
              `SELECT j.*, w.name AS assigned_worker_name
               FROM job_cards j
               LEFT JOIN users w ON w.id = j.assigned_worker_id
               WHERE j.company_id = ? AND j.card_type = 'photography' AND j.job_date = ?
               ORDER BY j.created_at ASC`
            )
            .all(user.company_id, date);

    const fieldEntries =
      department === 'studio'
        ? db
            .prepare(
              `SELECT f.*, u.name AS worker_name
               FROM field_entries f
               JOIN users u ON u.id = f.worker_id
               WHERE f.company_id = ? AND f.work_date = ?
               ORDER BY f.created_at ASC`
            )
            .all(user.company_id, date)
        : [];

    // Verified payments recorded on that date for this department
    const startOfDay = new Date(`${date}T00:00:00.000Z`).getTime();
    const endOfDay = startOfDay + 24 * 60 * 60 * 1000;
    const verifiedPayments = db
      .prepare(
        `SELECT p.provider, SUM(p.amount_rwf) AS total
         FROM payments p
         JOIN job_cards j ON j.id = p.job_card_id
         WHERE p.company_id = ? AND p.status = 'verified'
           AND p.created_at >= ? AND p.created_at < ?
           AND ((? = 'design' AND j.card_type IN ('design', 'custom')) OR (? = 'studio' AND j.card_type = 'photography'))
         GROUP BY p.provider`
      )
      .all(user.company_id, startOfDay, endOfDay, department, department) as Array<{ provider: string; total: number }>;

    const saved = db
      .prepare(
        `SELECT dr.*, u.name AS receptionist_name
         FROM daily_reports dr
         LEFT JOIN users u ON u.id = dr.receptionist_id
         WHERE dr.company_id = ? AND dr.report_date = ? AND dr.department = ?`
      )
      .get(user.company_id, date, department);

    res.json({
      date,
      department,
      jobs,
      fieldEntries,
      verifiedPayments,
      savedReport: saved || null,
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
    } = req.body || {};

    if (!reportDate || !['studio', 'design'].includes(department)) {
      res.status(400).json({ error: 'Valid reportDate and department (studio or design) are required.' });
      return;
    }

    const now = Date.now();
    const existing = db
      .prepare('SELECT id, exported_pdf_at FROM daily_reports WHERE company_id = ? AND report_date = ? AND department = ?')
      .get(user.company_id, reportDate, department) as { id: string; exported_pdf_at: number | null } | undefined;

    const exportedAt = markPdfExported ? now : existing?.exported_pdf_at || null;
    const summaryJson = JSON.stringify(activitiesSummary || []);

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
          Math.max(0, Math.round(Number(cashRwf || 0))),
          Math.max(0, Math.round(Number(momoRwf || 0))),
          Math.max(0, Math.round(Number(airtelRwf || 0))),
          Math.max(0, Math.round(Number(bankRwf || 0))),
          Math.max(0, Math.round(Number(expensesRwf || 0))),
          notes ? String(notes).trim() : null,
          exportedAt,
          existing.id
        );
      } else {
        db.prepare(`
          INSERT INTO daily_reports (
            id, company_id, report_date, department, receptionist_id, activities_summary_json,
            cash_rwf, momo_rwf, airtel_rwf, bank_rwf, expenses_rwf, notes, exported_pdf_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          generateId('rep'),
          user.company_id,
          reportDate,
          department,
          user.id,
          summaryJson,
          Math.max(0, Math.round(Number(cashRwf || 0))),
          Math.max(0, Math.round(Number(momoRwf || 0))),
          Math.max(0, Math.round(Number(airtelRwf || 0))),
          Math.max(0, Math.round(Number(bankRwf || 0))),
          Math.max(0, Math.round(Number(expensesRwf || 0))),
          notes ? String(notes).trim() : null,
          exportedAt,
          now
        );
      }

      // Notify manager when receptionist saves or exports a report
      if (user.role === 'receptionist') {
        const managers = db
          .prepare("SELECT id FROM users WHERE company_id = ? AND role = 'manager' AND deleted_at IS NULL")
          .all(user.company_id) as { id: string }[];
        const insertNotif = db.prepare(`
          INSERT INTO notifications (id, company_id, user_id, kind, title, body, created_at)
          VALUES (?, ?, ?, 'daily_report', ?, ?, ?)
        `);
        const netTotal =
          Math.round(Number(cashRwf || 0)) +
          Math.round(Number(momoRwf || 0)) +
          Math.round(Number(airtelRwf || 0)) +
          Math.round(Number(bankRwf || 0)) -
          Math.round(Number(expensesRwf || 0));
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
         LIMIT 60`
      )
      .all(user.company_id);
    res.json({ reports });
  });

  // ============================================================================
  // SYSTEM MANAGER CONSOLE (Analytics, Staff, Categories, Audit, Settings)
  // ============================================================================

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
      if (['In progress', 'Quoted', 'Paid', 'Client review'].includes(j.status)) inProgressCount++;
      if (['Finished', 'Printed', 'Delivered'].includes(j.status)) {
        finishedCount++;
        if (j.due_time && j.job_date && j.finished_at) {
          const dueTs = new Date(`${j.job_date}T${j.due_time}:00`).getTime();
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

    // Daily performance series (last 14 days)
    const seriesDays = period === '7d' ? 7 : period === '1d' ? 1 : 14;
    const series: Array<{ date: string; label: string; received: number; finished: number; revenueRwf: number }> = [];
    for (let i = seriesDays - 1; i >= 0; i--) {
      const d = new Date(now - i * 24 * 60 * 60 * 1000);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const dayJobs = jobs.filter((j) => new Date(j.created_at).toISOString().slice(0, 10) === iso);
      series.push({
        date: iso,
        label,
        received: dayJobs.length,
        finished: dayJobs.filter((j) => ['Finished', 'Printed', 'Delivered'].includes(j.status)).length,
        revenueRwf: dayJobs.reduce((acc, j) => acc + Number(j.amount_paid_rwf || 0), 0),
      });
    }

    // Reception performance & wait times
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

    const receptionists = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.desk_focus, u.is_locked,
                (SELECT COUNT(*) FROM job_cards j WHERE j.receptionist_id = u.id AND j.created_at >= ?) AS jobs_created,
                (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id AND m.created_at >= ?) AS messages_sent
         FROM users u
         WHERE u.company_id = ? AND u.role = 'receptionist' AND u.deleted_at IS NULL`
      )
      .all(since, since, user.company_id);

    const reviews = db
      .prepare(
        `SELECT rr.*, u.name AS receptionist_name
         FROM reception_reviews rr
         JOIN users u ON u.id = rr.receptionist_id
         WHERE rr.company_id = ?
         ORDER BY rr.created_at DESC LIMIT 20`
      )
      .all(user.company_id);

    // Visitors & client logins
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

    const workerStats = db
      .prepare(
        `SELECT u.id, u.name, wc.name AS category_name, u.is_available, u.is_locked,
                (SELECT COUNT(*) FROM job_cards j WHERE j.assigned_worker_id = u.id AND j.created_at >= ?) AS assigned_jobs,
                (SELECT COUNT(*) FROM job_cards j WHERE j.assigned_worker_id = u.id AND j.status IN ('Finished', 'Printed', 'Delivered') AND j.created_at >= ?) AS finished_jobs
         FROM users u
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE u.company_id = ? AND u.role = 'worker' AND u.deleted_at IS NULL
         ORDER BY finished_jobs DESC, u.name ASC`
      )
      .all(since, since, user.company_id);

    res.json({
      period,
      jobPerformance: {
        received: jobs.length,
        finished: finishedCount,
        inProgress: inProgressCount,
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
    res.json({ messageLogs, jobLogs });
  });

  // Dynamic worker category creation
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

  // Create staff account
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
        worker_category_id, desk_focus, is_available, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'password', ?, ?, ?, 1, ?)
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
      Date.now()
    );

    res.json({ ok: true, id });
  });

  // Lock/Unlock or update staff account
  app.patch('/api/manager/staff/:staffId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const targetId = req.params.staffId;
    if (targetId === user.id && req.body?.isLocked) {
      res.status(400).json({ error: 'You cannot lock your own active manager account.' });
      return;
    }

    const target = db
      .prepare('SELECT id, is_locked, worker_category_id, desk_focus FROM users WHERE id = ? AND company_id = ? AND deleted_at IS NULL')
      .get(targetId, user.company_id) as Record<string, unknown> | undefined;
    if (!target) {
      res.status(404).json({ error: 'Staff member not found.' });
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

    res.json({ ok: true, isLocked: nextLocked === 1 });
  });

  // Soft-delete staff account
  app.delete('/api/manager/staff/:staffId', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const targetId = req.params.staffId;
    if (targetId === user.id) {
      res.status(400).json({ error: 'You cannot delete your own active manager account.' });
      return;
    }

    db.prepare('UPDATE users SET deleted_at = ?, is_locked = 1 WHERE id = ? AND company_id = ?').run(
      Date.now(),
      targetId,
      user.company_id
    );
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    res.json({ ok: true });
  });

  // Company settings, edit window & AI catalog pricing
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
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(user.company_id);
    const updatedPrices = db
      .prepare('SELECT id, department, title_en, title_rw, ai_fixed_price_rwf, is_active FROM catalog_items WHERE company_id = ? ORDER BY sort_order ASC')
      .all(user.company_id);

    broadcastToStaff(user.company_id, 'company:updated', () => ({ company }));
    res.json({ company, catalogPrices: updatedPrices });
  });

  // ============================================================================
  // PUBLIC WEBSITE MANAGEMENT (Promotions, Category Covers, Media Uploads)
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
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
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
    const isSafeUrl = (val: unknown) =>
      typeof val === 'string' &&
      (val.startsWith('/') || val.startsWith('http://') || val.startsWith('https://'));

    const nextDesign = designCoverUrl !== undefined && isSafeUrl(designCoverUrl) ? designCoverUrl.trim() : null;
    const nextCinema = cinemaCoverUrl !== undefined && isSafeUrl(cinemaCoverUrl) ? cinemaCoverUrl.trim() : null;

    if (!nextDesign && !nextCinema) {
      res.status(400).json({ error: 'Provide a valid cover image URL or uploaded image path.' });
      return;
    }

    db.prepare(`
      UPDATE companies SET
        design_cover_url = COALESCE(?, design_cover_url),
        cinema_cover_url = COALESCE(?, cinema_cover_url)
      WHERE id = ?
    `).run(nextDesign, nextCinema, user.company_id);

    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(user.company_id);
    broadcastToStaff(user.company_id, 'company:updated', () => ({ company }));
    res.json({ company });
  });

  app.get('/api/manager/promotions', requireAuth, requireRoles('manager'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const promotions = db
      .prepare('SELECT * FROM promotions WHERE company_id = ? ORDER BY sort_order ASC, created_at DESC')
      .all(user.company_id);
    res.json({ promotions });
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
      ctaLabelEn,
      ctaLabelRw,
      bannerImageUrl,
      targetDepartment,
      isActive,
    } = req.body || {};

    if (!headlineEn || !announcementEn) {
      res.status(400).json({ error: 'Promotion headline and announcement text are required.' });
      return;
    }

    const dept = targetDepartment === 'design' ? 'design' : 'studio';
    const img =
      typeof bannerImageUrl === 'string' && (bannerImageUrl.startsWith('/') || bannerImageUrl.startsWith('http://') || bannerImageUrl.startsWith('https://'))
        ? bannerImageUrl.trim()
        : '/src/assets/images/service_portrait_studio_1796496174337.jpg';

    const id = generateId('prm');
    const now = Date.now();
    db.prepare(`
      INSERT INTO promotions (
        id, company_id, eyebrow_en, eyebrow_rw, headline_en, headline_rw,
        highlight_text, announcement_en, announcement_rw, cta_label_en, cta_label_rw,
        target_department, banner_image_url, is_active, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      String(ctaLabelEn || 'BOOK NOW').trim(),
      String(ctaLabelRw || ctaLabelEn || 'FATA GAHUNDA').trim(),
      dept,
      img,
      isActive === false ? 0 : 1,
      0,
      now
    );

    const promotion = db.prepare('SELECT * FROM promotions WHERE id = ?').get(id);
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
      ctaLabelEn,
      ctaLabelRw,
      bannerImageUrl,
      targetDepartment,
      isActive,
    } = req.body || {};

    const safeImg =
      typeof bannerImageUrl === 'string' && (bannerImageUrl.startsWith('/') || bannerImageUrl.startsWith('http://') || bannerImageUrl.startsWith('https://'))
        ? bannerImageUrl.trim()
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
        cta_label_en = COALESCE(?, cta_label_en),
        cta_label_rw = COALESCE(?, cta_label_rw),
        banner_image_url = COALESCE(?, banner_image_url),
        target_department = COALESCE(?, target_department),
        is_active = COALESCE(?, is_active)
      WHERE id = ?
    `).run(
      eyebrowEn !== undefined ? String(eyebrowEn).trim() : null,
      eyebrowRw !== undefined ? String(eyebrowRw).trim() : null,
      headlineEn !== undefined ? String(headlineEn).trim() : null,
      headlineRw !== undefined ? String(headlineRw).trim() : null,
      highlightText !== undefined ? String(highlightText).trim() : null,
      announcementEn !== undefined ? String(announcementEn).trim() : null,
      announcementRw !== undefined ? String(announcementRw).trim() : null,
      ctaLabelEn !== undefined ? String(ctaLabelEn).trim() : null,
      ctaLabelRw !== undefined ? String(ctaLabelRw).trim() : null,
      safeImg,
      targetDepartment === 'design' || targetDepartment === 'studio' ? targetDepartment : null,
      isActive !== undefined ? (isActive ? 1 : 0) : null,
      existing.id
    );

    const promotion = db.prepare('SELECT * FROM promotions WHERE id = ?').get(existing.id);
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
