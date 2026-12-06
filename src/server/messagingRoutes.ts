import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import type { Express } from 'express';
import fs from 'fs';
import path from 'path';
import {
  canUserAccessChat,
  hashPassword,
  requireAuth,
  requireRoles,
  sanitizeJobCardForUser,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import { db, generateId } from './db.ts';
import { broadcastChatEvent, broadcastToUsers } from './ws.ts';

const PUBLIC_MEDIA_DIR = path.resolve(process.cwd(), 'data', 'public-media');

const ALLOWED_AVATAR_MIMES: Record<string, { ext: string; mime: string }> = {
  'image/png': { ext: 'png', mime: 'image/png' },
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/jpg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/webp': { ext: 'webp', mime: 'image/webp' },
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function registerMessagingRoutes(app: Express): void {
  fs.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });

  // ==========================================================================
  // ACCOUNT PROFILE, PREFERENCES, THEME, AVATAR & PASSWORD
  // ==========================================================================

  app.get('/api/account/profile', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.patch('/api/account/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const {
      name,
      email,
      phone,
      preferredLanguage,
      themePreference,
      notifyEmail,
      notifySound,
      notifyJobUpdates,
    } = req.body || {};

    let cleanEmail: string | null | undefined = undefined;
    if (email !== undefined) {
      const trimmed = String(email || '').trim().toLowerCase();
      if (!trimmed) {
        res.status(400).json({ error: 'Email address cannot be empty.' });
        return;
      }
      const conflict = db
        .prepare('SELECT id FROM users WHERE company_id = ? AND lower(email) = ? AND id != ? AND deleted_at IS NULL')
        .get(user.company_id, trimmed, user.id);
      if (conflict) {
        res.status(409).json({ error: 'This email address is already in use by another account.' });
        return;
      }
      cleanEmail = trimmed;
    }

    const cleanName = name !== undefined ? String(name).trim() : undefined;
    if (cleanName !== undefined && cleanName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const cleanLang = preferredLanguage === 'rw' ? 'rw' : preferredLanguage === 'en' ? 'en' : null;
    const cleanTheme = themePreference === 'light' ? 'light' : themePreference === 'dark' ? 'dark' : null;

    db.prepare(`
      UPDATE users SET
        name = COALESCE(?, name),
        email = COALESCE(?, email),
        phone = CASE WHEN ? THEN ? ELSE phone END,
        preferred_language = COALESCE(?, preferred_language),
        theme_preference = COALESCE(?, theme_preference),
        notify_email = COALESCE(?, notify_email),
        notify_sound = COALESCE(?, notify_sound),
        notify_job_updates = COALESCE(?, notify_job_updates)
      WHERE id = ?
    `).run(
      cleanName ?? null,
      cleanEmail ?? null,
      phone !== undefined ? 1 : 0,
      phone !== undefined ? (String(phone).trim() || null) : null,
      cleanLang,
      cleanTheme,
      notifyEmail !== undefined ? (notifyEmail ? 1 : 0) : null,
      notifySound !== undefined ? (notifySound ? 1 : 0) : null,
      notifyJobUpdates !== undefined ? (notifyJobUpdates ? 1 : 0) : null,
      user.id
    );

    const updated = db
      .prepare(
        `SELECT u.id, u.company_id, u.name, u.email, u.phone, u.auth_provider, u.role,
                u.worker_category_id, wc.name AS worker_category_name, u.desk_focus,
                u.is_available, u.is_locked, u.avatar_url, u.preferred_language,
                u.theme_preference, u.notify_email, u.notify_sound, u.notify_job_updates
         FROM users u
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE u.id = ?`
      )
      .get(user.id);

    res.json({ user: updated });
  });

  app.post('/api/account/avatar', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { mimeType, dataBase64, dataUrl } = req.body || {};

    let resolvedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
    let rawPayload = typeof dataBase64 === 'string' ? dataBase64 : '';

    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
      const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl);
      if (match) {
        resolvedMime = resolvedMime || match[1].toLowerCase();
        rawPayload = rawPayload || match[2];
      }
    }

    if (!resolvedMime || !rawPayload) {
      res.status(400).json({ error: 'Profile photo mimeType and image data are required.' });
      return;
    }

    const spec = ALLOWED_AVATAR_MIMES[resolvedMime];
    if (!spec) {
      res.status(400).json({ error: 'Only PNG, JPG, and WebP profile photos are supported.' });
      return;
    }

    const rawBase64 = rawPayload.includes(',') ? rawPayload.split(',')[1] : rawPayload;
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Profile photo must be between 1 byte and 5 MB.' });
      return;
    }

    const fileName = `avatar_${crypto.randomUUID()}.${spec.ext}`;
    const dest = path.resolve(PUBLIC_MEDIA_DIR, fileName);
    if (!dest.startsWith(PUBLIC_MEDIA_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(dest, buffer);
    const avatarUrl = `/api/public/media/${fileName}`;
    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(avatarUrl, user.id);

    const updated = db
      .prepare(
        `SELECT u.id, u.company_id, u.name, u.email, u.phone, u.auth_provider, u.role,
                u.worker_category_id, wc.name AS worker_category_name, u.desk_focus,
                u.is_available, u.is_locked, u.avatar_url, u.preferred_language,
                u.theme_preference, u.notify_email, u.notify_sound, u.notify_job_updates
         FROM users u
         LEFT JOIN worker_categories wc ON wc.id = u.worker_category_id
         WHERE u.id = ?`
      )
      .get(user.id);

    res.json({ avatarUrl, user: updated });
  });

  app.post('/api/account/password', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const row = db
      .prepare('SELECT password_hash, auth_provider FROM users WHERE id = ?')
      .get(user.id) as { password_hash: string | null; auth_provider: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    // Require current password verification whenever the user already has a password hash
    if (row.password_hash) {
      if (!currentPassword || !verifyPassword(String(currentPassword), row.password_hash)) {
        res.status(403).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(String(newPassword)),
      user.id
    );
    res.json({ ok: true, message: 'Password updated successfully.' });
  });

  // ==========================================================================
  // CLIENT DIRECT MESSAGING (Contact Us / Chat with Our Team without an Order)
  // ==========================================================================

  app.post('/api/chats/direct', requireAuth, requireRoles('client'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { subject, initialMessage, lang } = req.body || {};
    const isRw = lang === 'rw' || user.preferred_language === 'rw';
    const now = Date.now();

    const priorChatsCount = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM chats WHERE company_id = ? AND client_id = ? AND chat_type = 'client_reception'`
      )
      .get(user.company_id, user.id) as { cnt: number };
    const isFirstTimeClient = priorChatsCount.cnt === 0;

    // Look for an existing open direct inquiry chat (without a catalog item) first
    let chat = db
      .prepare(
        `SELECT * FROM chats
         WHERE company_id = ? AND client_id = ? AND chat_type = 'client_reception' AND catalog_item_id IS NULL
         ORDER BY last_message_at DESC LIMIT 1`
      )
      .get(user.company_id, user.id) as Record<string, unknown> | undefined;

    let chatId: string;
    const cleanSubject = typeof subject === 'string' && subject.trim() ? subject.trim().slice(0, 90) : '';
    const cleanInitMsg = typeof initialMessage === 'string' ? initialMessage.trim() : '';

    const tx = db.transaction(() => {
      let createdNew = false;
      if (!chat) {
        createdNew = true;
        chatId = generateId('cht');
        const title = cleanSubject ? `${user.name} — ${cleanSubject}` : `${user.name} — Direct Inquiry`;
        db.prepare(`
          INSERT INTO chats (
            id, company_id, chat_type, title, client_id, catalog_item_id,
            first_client_message_at, last_message_at, created_at
          ) VALUES (?, ?, 'client_reception', ?, ?, NULL, ?, ?, ?)
        `).run(chatId, user.company_id, title, user.id, now, now, now);
      } else {
        chatId = String(chat.id);
        db.prepare('UPDATE chats SET last_message_at = ? WHERE id = ?').run(now, chatId);
      }

      if (cleanInitMsg) {
        db.prepare(`
          INSERT INTO messages (
            id, company_id, chat_id, sender_id, sender_name, sender_role,
            message_type, body, delivered_at, created_at
          ) VALUES (?, ?, ?, ?, ?, 'client', 'text', ?, ?, ?)
        `).run(generateId('msg'), user.company_id, chatId, user.id, user.name, cleanInitMsg, now, now);
      }

      if (isFirstTimeClient || createdNew) {
        db.prepare(`
          INSERT INTO messages (
            id, company_id, chat_id, sender_id, sender_name, sender_role,
            message_type, body, delivered_at, created_at
          ) VALUES (?, ?, ?, NULL, 'Reception Desk', 'receptionist', 'system_notice', ?, ?, ?)
        `).run(
          generateId('msg'),
          user.company_id,
          chatId,
          isRw
            ? 'Murakaza neza kuri ONE AND ONLY DESIGNERS GROUP LTD! Andika ikibazo cyawe cyangwa igitekerezo — reception yacu iragusubiza hano.'
            : 'Welcome to ONE AND ONLY DESIGNERS GROUP LTD! Send us a message, photo, or voice note and our reception team will assist you right here.',
          now + 1,
          now + 1
        );
      }

      const receptionists = db
        .prepare("SELECT id FROM users WHERE company_id = ? AND role IN ('receptionist', 'manager') AND deleted_at IS NULL")
        .all(user.company_id) as { id: string }[];

      const insertNotif = db.prepare(`
        INSERT INTO notifications (id, company_id, user_id, kind, title, body, link_chat_id, created_at)
        VALUES (?, ?, ?, 'direct_client_chat', ?, ?, ?, ?)
      `);
      for (const r of receptionists) {
        insertNotif.run(
          generateId('ntf'),
          user.company_id,
          r.id,
          `Direct Inquiry: ${user.name}`,
          cleanInitMsg || cleanSubject || 'Started a direct chat with reception.',
          chatId,
          now
        );
      }
    });

    tx();

    const updatedChat = db
      .prepare(
        `SELECT c.*, u.name AS client_name, u.phone AS client_phone, u.email AS client_email, u.avatar_url AS client_avatar_url
         FROM chats c
         LEFT JOIN users u ON u.id = c.client_id
         WHERE c.id = ?`
      )
      .get(chatId!);

    const receptionAndManagerIds = (
      db
        .prepare("SELECT id FROM users WHERE company_id = ? AND role IN ('receptionist', 'manager') AND deleted_at IS NULL")
        .all(user.company_id) as { id: string }[]
    ).map((r) => r.id);

    broadcastToUsers(user.company_id, [...receptionAndManagerIds, user.id], 'chat:created', {
      chat: updatedChat,
    });
    broadcastToUsers(user.company_id, receptionAndManagerIds, 'notification:new', {
      title: `Direct Inquiry: ${user.name}`,
    });

    const recentMessages = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 2')
      .all(chatId!);
    for (const m of recentMessages.reverse()) {
      broadcastChatEvent(user.company_id, chatId!, 'message:new', { message: m });
    }

    res.json({ chat: updatedChat, isFirstTimeClient });
  });

  // ==========================================================================
  // MESSAGE DELIVERY & READ RECEIPTS
  // ==========================================================================

  app.post('/api/chats/:chatId/read', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const chatId = req.params.chatId;

    if (!canUserAccessChat(user, chatId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const now = Date.now();
    const info = db
      .prepare(
        `UPDATE messages
         SET read_at = ?, delivered_at = COALESCE(delivered_at, created_at)
         WHERE chat_id = ? AND deleted_at IS NULL
           AND (sender_id IS NULL OR sender_id != ?)
           AND read_at IS NULL`
      )
      .run(now, chatId, user.id);

    if (info.changes > 0) {
      broadcastChatEvent(user.company_id, chatId, 'chat:read', {
        readerId: user.id,
        readAt: now,
      });
    }

    res.json({ ok: true, updated: info.changes, readAt: now });
  });

  // ==========================================================================
  // AI CHAT SUMMARIZATION — STRICTLY STAFF ONLY (Never accessible to clients)
  // ==========================================================================

  app.post(
    '/api/chats/:chatId/summarize',
    requireAuth,
    requireRoles('receptionist', 'manager', 'worker'),
    async (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const chatId = req.params.chatId;

      if (!canUserAccessChat(user, chatId)) {
        res.status(403).json({ error: 'You do not have permission to summarize this conversation.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini AI summarization requires GEMINI_API_KEY configured in server environment secrets.',
        });
        return;
      }

      const chat = db
        .prepare(
          `SELECT c.*, u.name AS client_name, ci.title_en AS item_title_en
           FROM chats c
           LEFT JOIN users u ON u.id = c.client_id
           LEFT JOIN catalog_items ci ON ci.id = c.catalog_item_id
           WHERE c.id = ?`
        )
        .get(chatId) as
        | {
            id: string;
            title: string;
            chat_type: string;
            client_name: string | null;
            item_title_en: string | null;
            job_card_id: string | null;
          }
        | undefined;

      if (!chat) {
        res.status(404).json({ error: 'Chat not found.' });
        return;
      }

      const rows = db
        .prepare(
          `SELECT sender_name, sender_role, message_type, body, audio_duration_sec, attachment_ids_json, job_card_id, created_at
           FROM messages
           WHERE chat_id = ? AND deleted_at IS NULL
           ORDER BY created_at DESC
           LIMIT 60`
        )
        .all(chatId) as Array<{
        sender_name: string;
        sender_role: string;
        message_type: string;
        body: string;
        audio_duration_sec: number | null;
        attachment_ids_json: string;
        job_card_id: string | null;
        created_at: number;
      }>;

      if (rows.length === 0) {
        res.json({
          summary: {
            shortSummary: 'This conversation has no messages yet.',
            mainRequirements: [],
            instructionsAndDeadlines: [],
            pendingQuestions: [],
            urgencyLevel: 'low',
            generatedAt: Date.now(),
          },
        });
        return;
      }

      const getAttNames = db.prepare('SELECT original_name, mime_type FROM attachments WHERE id = ?');
      const getJob = db.prepare(
        'SELECT job_number, job_title, status, job_date, due_time, size_spec, description, is_urgent, agreed_price_rwf, balance_rwf FROM job_cards WHERE id = ?'
      );

      const transcriptLines = rows.reverse().map((m) => {
        const ts = new Date(m.created_at).toISOString().slice(0, 16).replace('T', ' ');
        let line = `[${ts}] ${m.sender_name} (${m.sender_role}, ${m.message_type}): ${m.body || ''}`;
        if (m.message_type === 'voice_note') {
          line += ` [Voice note ${Math.round(m.audio_duration_sec || 0)}s]`;
        }
        const attIds: string[] = JSON.parse(m.attachment_ids_json || '[]');
        if (attIds.length > 0) {
          const attNames = attIds
            .map((id) => getAttNames.get(id) as { original_name: string; mime_type: string } | undefined)
            .filter(Boolean)
            .map((a) => `${a!.original_name} (${a!.mime_type})`);
          if (attNames.length > 0) {
            line += ` [Attachments: ${attNames.join(', ')}]`;
          }
        }
        if (m.job_card_id) {
          const rawJob = getJob.get(m.job_card_id) as Record<string, unknown> | undefined;
          if (rawJob) {
            const safeJob = sanitizeJobCardForUser(rawJob, user);
            line += ` [JobCard: ${JSON.stringify(safeJob)}]`;
          }
        }
        return line;
      });

      const prompt = `You are an internal operations assistant for ONE AND ONLY DESIGNERS GROUP LTD (a graphic design, large-format print, photography, and cinematography studio in Nyamasheke, Rwanda).
Analyze the conversation transcript below for staff member ${user.name} (${user.role}).
Note: Messages may be in English or Kinyarwanda. Return the structured summary in clear English (preserving specific Kinyarwanda terms, sizes, quantities, names, and deadlines accurately).
${user.role === 'worker' ? 'IMPORTANT: Never infer or include any financial/payment pricing details for creative staff.' : ''}

Conversation Title: ${chat.title}
${chat.client_name ? `Client: ${chat.client_name}` : ''}
${chat.item_title_en ? `Catalog Service: ${chat.item_title_en}` : ''}

Transcript:
${transcriptLines.join('\n')}`;

      try {
        const callGemini = () =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  shortSummary: {
                    type: Type.STRING,
                    description: 'A crisp 1-3 sentence executive summary of the conversation and current status.',
                  },
                  mainRequirements: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Key client deliverables, dimensions, quantities, formats, or shoot details requested.',
                  },
                  instructionsAndDeadlines: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Important production instructions, delivery preferences, dates, and deadlines.',
                  },
                  pendingQuestions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Open questions, missing files, unconfirmed approvals, or unresolved blockers.',
                  },
                  urgencyLevel: {
                    type: Type.STRING,
                    description: 'One of: low, normal, high',
                  },
                },
                required: [
                  'shortSummary',
                  'mainRequirements',
                  'instructionsAndDeadlines',
                  'pendingQuestions',
                  'urgencyLevel',
                ],
              },
            },
          });

        let response;
        try {
          response = await callGemini();
        } catch (firstErr) {
          const msg = firstErr instanceof Error ? firstErr.message : '';
          if (/503|UNAVAILABLE|429|high demand/i.test(msg)) {
            await new Promise((resolve) => setTimeout(resolve, 900));
            response = await callGemini();
          } else {
            throw firstErr;
          }
        }

        const parsed = JSON.parse(response.text || '{}') as {
          shortSummary?: string;
          mainRequirements?: string[];
          instructionsAndDeadlines?: string[];
          pendingQuestions?: string[];
          urgencyLevel?: string;
        };

        res.json({
          summary: {
            shortSummary: parsed.shortSummary || 'Conversation summarized.',
            mainRequirements: Array.isArray(parsed.mainRequirements) ? parsed.mainRequirements : [],
            instructionsAndDeadlines: Array.isArray(parsed.instructionsAndDeadlines)
              ? parsed.instructionsAndDeadlines
              : [],
            pendingQuestions: Array.isArray(parsed.pendingQuestions) ? parsed.pendingQuestions : [],
            urgencyLevel:
              parsed.urgencyLevel === 'high' || parsed.urgencyLevel === 'low' ? parsed.urgencyLevel : 'normal',
            generatedAt: Date.now(),
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI summarization failed.';
        const friendly = /503|UNAVAILABLE|high demand/i.test(msg)
          ? 'AI summarization service is temporarily busy. Please try again in a few seconds.'
          : `AI summarization error: ${msg}`;
        res.status(/503|UNAVAILABLE/i.test(msg) ? 503 : 502).json({ error: friendly });
      }
    }
  );
}
