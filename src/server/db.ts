import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const dbPath = path.resolve(DATA_DIR, 'studio.db');
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      tagline_en TEXT NOT NULL,
      tagline_rw TEXT NOT NULL,
      location TEXT NOT NULL,
      momo_pay_code TEXT NOT NULL,
      airtel_pay_code TEXT NOT NULL,
      fallback_phone TEXT NOT NULL,
      edit_window_minutes INTEGER NOT NULL DEFAULT 60,
      ai_enabled INTEGER NOT NULL DEFAULT 0,
      ai_active_from TEXT,
      ai_active_until TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS worker_categories (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      job_card_template TEXT NOT NULL CHECK (job_card_template IN ('design', 'photography', 'custom')),
      created_at INTEGER NOT NULL,
      UNIQUE(company_id, name)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      password_hash TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'password' CHECK (auth_provider IN ('password', 'google', 'walkin')),
      firebase_uid TEXT,
      role TEXT NOT NULL CHECK (role IN ('client', 'worker', 'receptionist', 'manager')),
      worker_category_id TEXT REFERENCES worker_categories(id),
      desk_focus TEXT CHECK (desk_focus IN ('studio', 'design', 'both')),
      is_available INTEGER NOT NULL DEFAULT 1,
      is_locked INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_company_email
      ON users(company_id, lower(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS catalog_items (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      department TEXT NOT NULL CHECK (department IN ('design', 'studio')),
      title_en TEXT NOT NULL,
      title_rw TEXT NOT NULL,
      category_en TEXT NOT NULL,
      category_rw TEXT NOT NULL,
      description_en TEXT NOT NULL,
      description_rw TEXT NOT NULL,
      specs_en TEXT NOT NULL,
      specs_rw TEXT NOT NULL,
      turnaround_en TEXT NOT NULL,
      turnaround_rw TEXT NOT NULL,
      image_url TEXT NOT NULL,
      ai_fixed_price_rwf INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE(company_id, slug)
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      chat_type TEXT NOT NULL CHECK (chat_type IN ('client_reception', 'workmate')),
      title TEXT NOT NULL,
      client_id TEXT REFERENCES users(id),
      catalog_item_id TEXT REFERENCES catalog_items(id),
      is_walkin INTEGER NOT NULL DEFAULT 0,
      first_client_message_at INTEGER,
      first_reception_reply_at INTEGER,
      last_message_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_participants (
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (chat_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
      uploader_id TEXT NOT NULL REFERENCES users(id),
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      attachment_kind TEXT NOT NULL DEFAULT 'general' CHECK (attachment_kind IN ('general', 'payment_proof', 'design_proof', 'final_delivery', 'voice_note')),
      download_token TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      sender_id TEXT REFERENCES users(id),
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      message_type TEXT NOT NULL CHECK (message_type IN ('text', 'link', 'attachment_batch', 'voice_note', 'job_card', 'design_proof', 'payment_proof', 'final_delivery', 'ai_reply', 'system_notice')),
      body TEXT NOT NULL,
      attachment_ids_json TEXT NOT NULL DEFAULT '[]',
      job_card_id TEXT,
      audio_duration_sec REAL,
      delivered_at INTEGER,
      read_at INTEGER,
      is_ai INTEGER NOT NULL DEFAULT 0,
      edited_at INTEGER,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS message_audit_logs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('edit', 'delete')),
      actor_id TEXT NOT NULL REFERENCES users(id),
      actor_name TEXT NOT NULL,
      previous_body TEXT NOT NULL,
      new_body TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_cards (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      job_number TEXT NOT NULL,
      card_type TEXT NOT NULL CHECK (card_type IN ('design', 'photography', 'custom')),
      chat_id TEXT REFERENCES chats(id),
      workmate_chat_id TEXT REFERENCES chats(id),
      client_id TEXT REFERENCES users(id),
      client_name TEXT NOT NULL,
      receptionist_id TEXT NOT NULL REFERENCES users(id),
      assigned_worker_id TEXT REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'Quoted' CHECK (status IN ('Quoted', 'Paid', 'In progress', 'Rejected', 'Client review', 'Finished', 'Printed', 'Delivered')),
      rejection_reason TEXT,
      is_urgent INTEGER NOT NULL DEFAULT 0,
      job_date TEXT NOT NULL,
      job_title TEXT NOT NULL,
      size_spec TEXT,
      offered_time TEXT,
      due_time TEXT,
      description TEXT,
      photo_count INTEGER,
      agreed_price_rwf INTEGER NOT NULL DEFAULT 0,
      amount_paid_rwf INTEGER NOT NULL DEFAULT 0,
      balance_rwf INTEGER NOT NULL DEFAULT 0,
      payment_code TEXT,
      deadline_at INTEGER,
      finished_at INTEGER,
      edited_at INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE(company_id, job_number)
    );

    CREATE TABLE IF NOT EXISTS job_card_audit_logs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      job_card_id TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      changes_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      job_card_id TEXT NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK (provider IN ('momo', 'airtel', 'bank', 'cash')),
      transaction_ref TEXT NOT NULL,
      amount_rwf INTEGER NOT NULL,
      screenshot_attachment_id TEXT REFERENCES attachments(id),
      verification_source TEXT NOT NULL CHECK (verification_source IN ('webhook', 'manual')),
      status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'failed')),
      raw_webhook_payload TEXT,
      verified_by_id TEXT REFERENCES users(id),
      verified_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_chat_id TEXT,
      link_job_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK (event_type IN ('page_visit', 'client_login', 'client_signup')),
      auth_method TEXT,
      user_id TEXT,
      path TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS field_entries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      worker_id TEXT NOT NULL REFERENCES users(id),
      work_date TEXT NOT NULL,
      location TEXT NOT NULL,
      client_or_event TEXT NOT NULL,
      images_captured INTEGER NOT NULL DEFAULT 0,
      videos_captured INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'flagged')),
      manager_note TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_reports (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      report_date TEXT NOT NULL,
      department TEXT NOT NULL CHECK (department IN ('studio', 'design')),
      receptionist_id TEXT NOT NULL REFERENCES users(id),
      activities_summary_json TEXT NOT NULL DEFAULT '[]',
      cash_rwf INTEGER NOT NULL DEFAULT 0,
      momo_rwf INTEGER NOT NULL DEFAULT 0,
      airtel_rwf INTEGER NOT NULL DEFAULT 0,
      bank_rwf INTEGER NOT NULL DEFAULT 0,
      expenses_rwf INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      exported_pdf_at INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE(company_id, report_date, department)
    );

    CREATE TABLE IF NOT EXISTS ai_escalations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      reason TEXT NOT NULL CHECK (reason IN ('no_price', 'unclear_request')),
      summary TEXT NOT NULL,
      manager_replied_at INTEGER,
      fallback_sent_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS upload_sessions (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      uploader_id TEXT NOT NULL REFERENCES users(id),
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      total_size INTEGER NOT NULL,
      received_bytes INTEGER NOT NULL DEFAULT 0,
      temp_path TEXT NOT NULL,
      attachment_kind TEXT NOT NULL DEFAULT 'general',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      eyebrow_en TEXT NOT NULL DEFAULT 'PROMOTION',
      eyebrow_rw TEXT NOT NULL DEFAULT 'POROMOSIYO',
      headline_en TEXT NOT NULL,
      headline_rw TEXT NOT NULL,
      highlight_text TEXT NOT NULL,
      announcement_en TEXT NOT NULL,
      announcement_rw TEXT NOT NULL,
      cta_label_en TEXT NOT NULL DEFAULT 'BOOK NOW',
      cta_label_rw TEXT NOT NULL DEFAULT 'FATA GAHUNDA',
      target_department TEXT NOT NULL DEFAULT 'studio' CHECK (target_department IN ('design', 'studio')),
      banner_image_url TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `);

  // Safe schema upgrades for existing SQLite databases
  const addColumnSafe = (sql: string) => {
    try {
      db.exec(sql);
    } catch {
      // column already exists
    }
  };
  addColumnSafe("ALTER TABLE companies ADD COLUMN design_cover_url TEXT DEFAULT '/src/assets/images/service_graphic_branding_1796496175519.jpg'");
  addColumnSafe("ALTER TABLE companies ADD COLUMN cinema_cover_url TEXT DEFAULT '/src/assets/images/service_event_photography_1796496175557.jpg'");
  addColumnSafe('ALTER TABLE companies ADD COLUMN strict_login_only INTEGER NOT NULL DEFAULT 0');
  addColumnSafe('ALTER TABLE companies ADD COLUMN website_config_json TEXT');

  // Client & staff profile/preference + security tracking fields
  addColumnSafe('ALTER TABLE users ADD COLUMN avatar_url TEXT');
  addColumnSafe("ALTER TABLE users ADD COLUMN preferred_language TEXT DEFAULT 'en'");
  addColumnSafe("ALTER TABLE users ADD COLUMN theme_preference TEXT DEFAULT 'dark'");
  addColumnSafe('ALTER TABLE users ADD COLUMN notify_email INTEGER NOT NULL DEFAULT 1');
  addColumnSafe('ALTER TABLE users ADD COLUMN notify_sound INTEGER NOT NULL DEFAULT 1');
  addColumnSafe('ALTER TABLE users ADD COLUMN notify_job_updates INTEGER NOT NULL DEFAULT 1');
  addColumnSafe('ALTER TABLE users ADD COLUMN last_seen_at INTEGER');
  addColumnSafe('ALTER TABLE users ADD COLUMN last_login_at INTEGER');
  addColumnSafe('ALTER TABLE users ADD COLUMN last_failed_login_at INTEGER');
  addColumnSafe('ALTER TABLE users ADD COLUMN failed_login_count INTEGER NOT NULL DEFAULT 0');
  addColumnSafe('ALTER TABLE users ADD COLUMN created_by_id TEXT');
  addColumnSafe('ALTER TABLE users ADD COLUMN approved_by_id TEXT');

  // Session metadata
  addColumnSafe('ALTER TABLE sessions ADD COLUMN device_info TEXT');
  addColumnSafe('ALTER TABLE sessions ADD COLUMN ip_address TEXT');
  addColumnSafe('ALTER TABLE sessions ADD COLUMN user_agent TEXT');
  addColumnSafe('ALTER TABLE sessions ADD COLUMN last_active_at INTEGER');

  // Private job chat & team group scoping fields
  addColumnSafe('ALTER TABLE chats ADD COLUMN job_card_id TEXT');
  addColumnSafe('ALTER TABLE chats ADD COLUMN is_private_job INTEGER NOT NULL DEFAULT 0');
  addColumnSafe('ALTER TABLE chats ADD COLUMN is_default_group INTEGER NOT NULL DEFAULT 0');
  addColumnSafe('ALTER TABLE chats ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0');
  addColumnSafe('ALTER TABLE chats ADD COLUMN archived_at INTEGER');
  addColumnSafe('ALTER TABLE chats ADD COLUMN created_by_id TEXT');
  addColumnSafe('ALTER TABLE chats ADD COLUMN allow_worker_posts INTEGER NOT NULL DEFAULT 1');
  addColumnSafe("ALTER TABLE chat_participants ADD COLUMN participant_role TEXT NOT NULL DEFAULT 'member'");

  // Voice note duration & message delivery/read timestamps
  addColumnSafe('ALTER TABLE messages ADD COLUMN audio_duration_sec REAL');
  addColumnSafe('ALTER TABLE messages ADD COLUMN delivered_at INTEGER');
  addColumnSafe('ALTER TABLE messages ADD COLUMN read_at INTEGER');

  // Job card requirements, priority, deadline, completion & review fields
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN service_item_id TEXT');
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN requirements TEXT');
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN quantity_spec TEXT');
  addColumnSafe("ALTER TABLE job_cards ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'");
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN deadline_date TEXT');
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN completed_by_id TEXT');
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN completion_notes TEXT');
  addColumnSafe("ALTER TABLE job_cards ADD COLUMN completion_attachment_ids_json TEXT DEFAULT '[]'");
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN reviewed_by_id TEXT');
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN reviewed_at INTEGER');
  addColumnSafe("ALTER TABLE job_cards ADD COLUMN review_status TEXT DEFAULT 'none'");
  addColumnSafe('ALTER TABLE job_cards ADD COLUMN review_notes TEXT');

  // Expanded field work reporting fields (Photographers & Designers)
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN report_ref TEXT');
  addColumnSafe("ALTER TABLE field_entries ADD COLUMN department TEXT DEFAULT 'studio'");
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN work_type TEXT');
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN start_at TEXT');
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN end_at TEXT');
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN duration_minutes INTEGER');
  addColumnSafe("ALTER TABLE field_entries ADD COLUMN field_status TEXT DEFAULT 'Successfully Completed'");
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN tasks_performed TEXT');
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN quantity_spec TEXT');
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN production_details TEXT');
  addColumnSafe('ALTER TABLE field_entries ADD COLUMN comments_experience TEXT');
  addColumnSafe("ALTER TABLE field_entries ADD COLUMN attachment_ids_json TEXT DEFAULT '[]'");

  // Promotion Studio extended fields
  addColumnSafe('ALTER TABLE promotions ADD COLUMN full_description_en TEXT');
  addColumnSafe('ALTER TABLE promotions ADD COLUMN full_description_rw TEXT');
  addColumnSafe("ALTER TABLE promotions ADD COLUMN cta_destination TEXT DEFAULT 'department'");
  addColumnSafe('ALTER TABLE promotions ADD COLUMN cta_target_value TEXT');
  addColumnSafe('ALTER TABLE promotions ADD COLUMN starts_at INTEGER');
  addColumnSafe('ALTER TABLE promotions ADD COLUMN expires_at INTEGER');
  addColumnSafe('ALTER TABLE promotions ADD COLUMN style_config_json TEXT');
  addColumnSafe('ALTER TABLE promotions ADD COLUMN animation_config_json TEXT');

  db.exec(`
    CREATE TABLE IF NOT EXISTS message_read_receipts (
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delivered_at INTEGER,
      read_at INTEGER,
      PRIMARY KEY (message_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS studio_transactions (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      tx_ref TEXT NOT NULL,
      tx_date TEXT NOT NULL,
      tx_datetime TEXT NOT NULL,
      client_id TEXT REFERENCES users(id),
      client_name TEXT NOT NULL,
      photographer_id TEXT NOT NULL REFERENCES users(id),
      receptionist_id TEXT NOT NULL REFERENCES users(id),
      service_type TEXT NOT NULL,
      photos_captured INTEGER NOT NULL DEFAULT 0,
      photos_delivered INTEGER NOT NULL DEFAULT 0,
      agreed_price_rwf INTEGER NOT NULL DEFAULT 0,
      amount_paid_rwf INTEGER NOT NULL DEFAULT 0,
      balance_rwf INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'momo', 'airtel', 'bank')),
      payment_reference TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'recorded',
      is_reversed INTEGER NOT NULL DEFAULT 0,
      reversed_reason TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER,
      UNIQUE(company_id, tx_ref)
    );

    CREATE TABLE IF NOT EXISTS report_correction_logs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL CHECK (target_type IN ('studio_transaction', 'daily_report')),
      target_id TEXT NOT NULL,
      report_date TEXT NOT NULL,
      department TEXT NOT NULL,
      requested_by_id TEXT NOT NULL REFERENCES users(id),
      authorized_by_id TEXT NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      previous_json TEXT NOT NULL,
      corrected_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_activity_logs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      email TEXT,
      portal TEXT,
      auth_method TEXT NOT NULL,
      success INTEGER NOT NULL,
      failure_reason TEXT,
      device_info TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      details_json TEXT,
      ip_address TEXT,
      device_info TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webauthn_credentials (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      credential_id TEXT NOT NULL UNIQUE,
      public_key TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      transports_json TEXT NOT NULL DEFAULT '[]',
      device_label TEXT,
      last_used_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webauthn_challenges (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      challenge TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('register', 'login')),
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS manager_recovery_codes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emergency_recovery_tokens (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      reason TEXT,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chat_participants_user ON chat_participants(user_id);
    CREATE INDEX IF NOT EXISTS idx_chats_job_card ON chats(job_card_id);
    CREATE INDEX IF NOT EXISTS idx_messages_chat_created ON messages(chat_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_receipts_msg ON message_read_receipts(message_id);
    CREATE INDEX IF NOT EXISTS idx_studio_tx_date ON studio_transactions(company_id, tx_date);
    CREATE INDEX IF NOT EXISTS idx_login_activity_company ON login_activity_logs(company_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_security_audit_company ON security_audit_logs(company_id, created_at DESC);
  `);

  // One-time safe migration if existing attachments/messages CHECK constraints don't include 'voice_note' or 'field_work'
  const msgTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='messages'")
    .get() as { sql: string } | undefined;
  if (msgTableSql && !msgTableSql.sql.includes('voice_note')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE messages_v2 (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        sender_id TEXT REFERENCES users(id),
        sender_name TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        message_type TEXT NOT NULL CHECK (message_type IN ('text', 'link', 'attachment_batch', 'voice_note', 'job_card', 'design_proof', 'payment_proof', 'final_delivery', 'ai_reply', 'system_notice')),
        body TEXT NOT NULL,
        attachment_ids_json TEXT NOT NULL DEFAULT '[]',
        job_card_id TEXT,
        audio_duration_sec REAL,
        delivered_at INTEGER,
        read_at INTEGER,
        is_ai INTEGER NOT NULL DEFAULT 0,
        edited_at INTEGER,
        deleted_at INTEGER,
        created_at INTEGER NOT NULL
      );
      INSERT INTO messages_v2 (
        id, company_id, chat_id, sender_id, sender_name, sender_role,
        message_type, body, attachment_ids_json, job_card_id,
        audio_duration_sec, delivered_at, read_at, is_ai, edited_at, deleted_at, created_at
      )
      SELECT
        id, company_id, chat_id, sender_id, sender_name, sender_role,
        message_type, body, attachment_ids_json, job_card_id,
        audio_duration_sec, COALESCE(delivered_at, created_at), read_at, is_ai, edited_at, deleted_at, created_at
      FROM messages;
      DROP TABLE messages;
      ALTER TABLE messages_v2 RENAME TO messages;
      CREATE INDEX IF NOT EXISTS idx_messages_chat_created ON messages(chat_id, created_at);
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  const attTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='attachments'")
    .get() as { sql: string } | undefined;
  if (attTableSql && (!attTableSql.sql.includes('voice_note') || !attTableSql.sql.includes('field_work'))) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE attachments_v2 (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
        uploader_id TEXT NOT NULL REFERENCES users(id),
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_path TEXT NOT NULL,
        attachment_kind TEXT NOT NULL DEFAULT 'general' CHECK (attachment_kind IN ('general', 'payment_proof', 'design_proof', 'final_delivery', 'voice_note', 'field_work')),
        download_token TEXT NOT NULL UNIQUE,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      INSERT INTO attachments_v2 (
        id, company_id, chat_id, uploader_id, original_name, mime_type,
        size_bytes, storage_path, attachment_kind, download_token, expires_at, created_at
      )
      SELECT
        id, company_id, chat_id, uploader_id, original_name, mime_type,
        size_bytes, storage_path, attachment_kind, download_token, expires_at, created_at
      FROM attachments;
      DROP TABLE attachments;
      ALTER TABLE attachments_v2 RENAME TO attachments;
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  const uplTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='upload_sessions'")
    .get() as { sql: string } | undefined;
  if (uplTableSql && uplTableSql.sql.includes('chat_id TEXT NOT NULL')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE upload_sessions_v2 (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        uploader_id TEXT NOT NULL REFERENCES users(id),
        chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        total_size INTEGER NOT NULL,
        received_bytes INTEGER NOT NULL DEFAULT 0,
        temp_path TEXT NOT NULL,
        attachment_kind TEXT NOT NULL DEFAULT 'general',
        created_at INTEGER NOT NULL
      );
      INSERT INTO upload_sessions_v2 SELECT * FROM upload_sessions;
      DROP TABLE upload_sessions;
      ALTER TABLE upload_sessions_v2 RENAME TO upload_sessions;
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  const jobTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='job_cards'")
    .get() as { sql: string } | undefined;
  if (jobTableSql && !jobTableSql.sql.includes('Awaiting Approval')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE job_cards_v2 (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        job_number TEXT NOT NULL,
        card_type TEXT NOT NULL CHECK (card_type IN ('design', 'photography', 'custom')),
        chat_id TEXT REFERENCES chats(id),
        workmate_chat_id TEXT REFERENCES chats(id),
        client_id TEXT REFERENCES users(id),
        client_name TEXT NOT NULL,
        receptionist_id TEXT NOT NULL REFERENCES users(id),
        assigned_worker_id TEXT REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'Quoted' CHECK (status IN ('Assigned', 'Quoted', 'Paid', 'In progress', 'Rejected', 'Client review', 'Awaiting Approval', 'Needs Corrections', 'Approved', 'Finished', 'Printed', 'Delivered')),
        rejection_reason TEXT,
        is_urgent INTEGER NOT NULL DEFAULT 0,
        job_date TEXT NOT NULL,
        job_title TEXT NOT NULL,
        size_spec TEXT,
        offered_time TEXT,
        due_time TEXT,
        description TEXT,
        photo_count INTEGER,
        agreed_price_rwf INTEGER NOT NULL DEFAULT 0,
        amount_paid_rwf INTEGER NOT NULL DEFAULT 0,
        balance_rwf INTEGER NOT NULL DEFAULT 0,
        payment_code TEXT,
        deadline_at INTEGER,
        finished_at INTEGER,
        edited_at INTEGER,
        created_at INTEGER NOT NULL,
        service_item_id TEXT,
        requirements TEXT,
        quantity_spec TEXT,
        priority TEXT NOT NULL DEFAULT 'normal',
        deadline_date TEXT,
        completed_by_id TEXT,
        completion_notes TEXT,
        completion_attachment_ids_json TEXT DEFAULT '[]',
        reviewed_by_id TEXT,
        reviewed_at INTEGER,
        review_status TEXT DEFAULT 'none',
        review_notes TEXT,
        UNIQUE(company_id, job_number)
      );
      INSERT INTO job_cards_v2 (
        id, company_id, job_number, card_type, chat_id, workmate_chat_id, client_id, client_name,
        receptionist_id, assigned_worker_id, status, rejection_reason, is_urgent, job_date, job_title,
        size_spec, offered_time, due_time, description, photo_count, agreed_price_rwf, amount_paid_rwf,
        balance_rwf, payment_code, deadline_at, finished_at, edited_at, created_at,
        service_item_id, requirements, quantity_spec, priority, deadline_date, completed_by_id,
        completion_notes, completion_attachment_ids_json, reviewed_by_id, reviewed_at, review_status, review_notes
      )
      SELECT
        id, company_id, job_number, card_type, chat_id, workmate_chat_id, client_id, client_name,
        receptionist_id, assigned_worker_id, status, rejection_reason, is_urgent, job_date, job_title,
        size_spec, offered_time, due_time, description, photo_count, agreed_price_rwf, amount_paid_rwf,
        balance_rwf, payment_code, deadline_at, finished_at, edited_at, created_at,
        service_item_id, requirements, quantity_spec, COALESCE(priority, 'normal'), deadline_date, completed_by_id,
        completion_notes, COALESCE(completion_attachment_ids_json, '[]'), reviewed_by_id, reviewed_at, COALESCE(review_status, 'none'), review_notes
      FROM job_cards;
      DROP TABLE job_cards;
      ALTER TABLE job_cards_v2 RENAME TO job_cards;
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }

  seedCompanyDefaults();

  // Keep company brand name, Nyamasheke/Tyazo location, and default group flag synced
  db.prepare(`
    UPDATE companies
    SET name = CASE WHEN name = 'Imanzi Studio & Print' THEN 'ONE AND ONLY DESIGNERS GROUP LTD' ELSE name END,
        location = CASE WHEN location LIKE '%Nyarugenge%' OR location LIKE '%Kigali%' THEN 'RWANDA - WEST PROVINCE - NYAMASHEKE DISTRICT - TYAZO CITY' ELSE location END,
        design_cover_url = COALESCE(design_cover_url, '/src/assets/images/service_graphic_branding_1796496175519.jpg'),
        cinema_cover_url = COALESCE(cinema_cover_url, '/src/assets/images/service_event_photography_1796496175557.jpg')
  `).run();

  // Ensure default team hub flag & participants stay synced for all active staff
  const hasDefaultGroup = db
    .prepare("SELECT id FROM chats WHERE chat_type = 'workmate' AND is_default_group = 1 AND is_archived = 0 LIMIT 1")
    .get() as { id: string } | undefined;
  if (!hasDefaultGroup) {
    db.prepare("UPDATE chats SET is_default_group = 1 WHERE id = 'chat_workmate_general'").run();
  }
  const defaultChats = db
    .prepare("SELECT id, company_id FROM chats WHERE chat_type = 'workmate' AND is_default_group = 1 AND is_archived = 0")
    .all() as Array<{ id: string; company_id: string }>;
  for (const dc of defaultChats) {
    const staffRows = db
      .prepare("SELECT id, role FROM users WHERE company_id = ? AND role != 'client' AND deleted_at IS NULL")
      .all(dc.company_id) as Array<{ id: string; role: string }>;
    const insertPart = db.prepare(
      'INSERT OR IGNORE INTO chat_participants (chat_id, user_id, joined_at, participant_role) VALUES (?, ?, ?, ?)'
    );
    const now = Date.now();
    for (const st of staffRows) {
      insertPart.run(dc.id, st.id, now, st.role === 'manager' ? 'admin' : 'member');
    }
  }

  seedDefaultPromotions();
}

function seedCompanyDefaults(): void {
  const companyExists = db.prepare('SELECT id FROM companies LIMIT 1').get() as { id: string } | undefined;
  if (companyExists) return;

  const now = Date.now();
  const companyId = 'comp_imanzi_rw';

  db.prepare(`
    INSERT INTO companies (
      id, name, slug, tagline_en, tagline_rw, location,
      momo_pay_code, airtel_pay_code, fallback_phone,
      edit_window_minutes, ai_enabled,
      design_cover_url, cinema_cover_url, strict_login_only, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    companyId,
    'ONE AND ONLY DESIGNERS GROUP LTD',
    'imanzi-studio',
    'Design Product & Cinematography in Tyazo City, Nyamasheke',
    'Ibicuruzwa by’Igishushanyo na Sinema i Tyazo City, Nyamasheke',
    'RWANDA - WEST PROVINCE - NYAMASHEKE DISTRICT - TYAZO CITY',
    '*182*8*1*408219#',
    '*182*8*2*408219#',
    '+250 788 000 412',
    60,
    0,
    '/src/assets/images/service_graphic_branding_1796496175519.jpg',
    '/src/assets/images/service_event_photography_1796496175557.jpg',
    now
  );

  // Default worker categories (extensible by Manager in Stage 2)
  db.prepare(`
    INSERT INTO worker_categories (id, company_id, name, job_card_template, created_at)
    VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)
  `).run(
    'cat_designer', companyId, 'Graphic Designer', 'design', now,
    'cat_photographer', companyId, 'Photographer', 'photography', now
  );

  // Seed catalog items (no public prices — negotiable with reception)
  const items = [
    {
      id: 'item_large_banner',
      slug: 'large-format-printing',
      department: 'design',
      title_en: 'Large-Format Banners & Glossy Stickers',
      title_rw: 'Ibyapa Binini na Sticker Zirabagirana',
      category_en: 'Print & Signage',
      category_rw: 'Icapwa n’Ibyapa',
      description_en: 'Weather-resistant vinyl posters, shopfront decals, roll-up stands, and custom glossy stickers printed with crisp UV-stable inks.',
      description_rw: 'Ibyapa bya vinyl biramba, sticker zo ku maduka, roll-up stands, na sticker zirabagirana zicapwa mu bwiza buhebuje.',
      specs_en: 'Custom dimensions (e.g. 10m x 5m) · Glossy or matte vinyl · Same-day Kigali turnaround',
      specs_rw: 'Ingano wifuza (urugero 10m x 5m) · Vinyl irabagirana cyangwa isanzwe · Byihuta i Kigali',
      turnaround_en: '4–24 hours',
      turnaround_rw: 'Amasaha 4–24',
      image_url: '/src/assets/images/service_large_printing_1796496174605.jpg',
      sort_order: 1,
    },
    {
      id: 'item_brand_identity',
      slug: 'brand-identity-graphic-design',
      department: 'design',
      title_en: 'Brand Identity, Packaging & Print Design',
      title_rw: 'Ikirango cy’Ikigo, Ikarito n’Igishushanyo',
      category_en: 'Graphic Design',
      category_rw: 'Igishushanyo',
      description_en: 'Complete visual systems for Rwandan businesses: logos, product packaging, corporate stationery, flyers, and campaign posters.',
      description_rw: 'Ibikoresho byose by’ikirango ku bigo mu Rwanda: logo, amakarito y’ibicuruzwa, amakarita y’akazi, n’amatangazo.',
      specs_en: 'Print-ready CMYK & vector masters · Interactive design proofs in chat · Unlimited review rounds',
      specs_rw: 'Dosiye zicapwa za CMYK · Isuzuma mu kiganiro mbere yo gucapa · Ubugenzuzi kugeza unyuzwe',
      turnaround_en: '1–3 days',
      turnaround_rw: 'Iminsi 1–3',
      image_url: '/src/assets/images/service_graphic_branding_1796496175519.jpg',
      sort_order: 2,
    },
    {
      id: 'item_studio_portrait',
      slug: 'studio-portrait-photography',
      department: 'studio',
      title_en: 'Executive & Family Studio Portraits',
      title_rw: 'Amafoto yo muri Studio ku Bantu n’Imiryango',
      category_en: 'Studio Photography',
      category_rw: 'Amafoto ya Studio',
      description_en: 'Controlled strobe and natural-window portrait sessions in our Kigali studio for corporate profiles, passports, and family milestones.',
      description_rw: 'Ifoto za kinyamwuga zifatiwe muri studio yacu i Kigali ku bakozi, ibyangombwa, n’imiryango.',
      specs_en: 'Retouched high-resolution files · Express soft-copy delivery link (kept 3 months) · Optional framed prints',
      specs_rw: 'Amafoto atunganyijwe neza · Link yo gukuraho dosiye imara amezi 3 · Ushobora no gusaba kadiri',
      turnaround_en: 'Same day – 48h',
      turnaround_rw: 'Uwo munsi – amasaha 48',
      image_url: '/src/assets/images/service_portrait_studio_1796496174337.jpg',
      sort_order: 3,
    },
    {
      id: 'item_event_coverage',
      slug: 'event-wedding-field-coverage',
      department: 'studio',
      title_en: 'Events, Weddings & Field Coverage',
      title_rw: 'Gufata Amafoto na Video mu Birori',
      category_en: 'Field Photography & Video',
      category_rw: 'Amafoto yo Hanze',
      description_en: 'On-location photography and cinema video crews for conferences, traditional ceremonies, weddings, and corporate launches across Rwanda.',
      description_rw: 'Abafotora n’abafata amashusho b’abahanga mu nama, ubukwe, n’ibikorwa by’ibigo mu gihugu hose.',
      specs_en: 'Multi-camera photo + 4K video · Up to 2 GB video cloud download · Field shoot activity tracking',
      specs_rw: 'Amafoto menshi + Video ya 4K · Dosiye zikurwaho kugeza kuri 2 GB · Serivisi yihuse',
      turnaround_en: '2–5 days',
      turnaround_rw: 'Iminsi 2–5',
      image_url: '/src/assets/images/service_event_photography_1796496175557.jpg',
      sort_order: 4,
    },
    {
      id: 'item_product_commercial',
      slug: 'commercial-product-photography',
      department: 'studio',
      title_en: 'Commercial Product & Catalog Shoots',
      title_rw: 'Amafoto y’Ibicuruzwa n’Ubucuruzi',
      category_en: 'Commercial Studio',
      category_rw: 'Amafoto y’Ubucuruzi',
      description_en: 'Clean stone, lifestyle, and e-commerce product photography tailored for coffee exporters, fashion labels, and retail catalogs.',
      description_rw: 'Amafoto meza y’ibicuruzwa agenewe abohereza ikawa hanze, imyambaro, n’amaduka yo kuri murandasi.',
      specs_en: 'Color-calibrated studio lighting · Web & print crops · Direct designer handoff for catalog layout',
      specs_rw: 'Urumuri rwa studio rutunganye · Amafoto yo kuri murandasi no gucapa · Guhuza n’abahanga mu gishushanyo',
      turnaround_en: '24–72 hours',
      turnaround_rw: 'Amasaha 24–72',
      image_url: '/src/assets/images/service_product_shoot_1796496176447.jpg',
      sort_order: 5,
    },
    {
      id: 'item_print_finishing',
      slug: 'corporate-cards-catalogs',
      department: 'design',
      title_en: 'Business Cards, Brochures & Event Badges',
      title_rw: 'Amakarita y’Akazi, Ibitabo n’Ibimenyetso by’Inama',
      category_en: 'Commercial Print',
      category_rw: 'Icapwa ry’Ibigo',
      description_en: 'Laminated business cards, conference lanyards, menus, receipt books, and ceremonial invitations produced to exact measurements.',
      description_rw: 'Amakarita y’akazi akomeye, ibyangombwa by’inama, menu za resitora, n’ubutumire bukoranywe ubuhanga.',
      specs_en: 'Matte/Glossy lamination · Custom die-cut sizes · Coordinated delivery after accountant print release',
      specs_rw: 'Plasticage irabagirana cyangwa isanzwe · Ingano zose · Bishyikirizwa umukiriya byihuse',
      turnaround_en: '24 hours',
      turnaround_rw: 'Amasaha 24',
      image_url: '/src/assets/images/hero_studio_kigali_1796496173864.jpg',
      sort_order: 6,
    },
  ];

  const insertItem = db.prepare(`
    INSERT INTO catalog_items (
      id, company_id, slug, department, title_en, title_rw,
      category_en, category_rw, description_en, description_rw,
      specs_en, specs_rw, turnaround_en, turnaround_rw, image_url, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of items) {
    insertItem.run(
      item.id, companyId, item.slug, item.department, item.title_en, item.title_rw,
      item.category_en, item.category_rw, item.description_en, item.description_rw,
      item.specs_en, item.specs_rw, item.turnaround_en, item.turnaround_rw,
      item.image_url, item.sort_order, now
    );
  }

  // Create default internal General Workmates channel
  db.prepare(`
    INSERT INTO chats (id, company_id, chat_type, title, last_message_at, created_at)
    VALUES (?, ?, 'workmate', ?, ?, ?)
  `).run('chat_workmate_general', companyId, 'Studio & Design Team Hub', now, now);

  db.prepare(`
    INSERT INTO messages (
      id, company_id, chat_id, sender_id, sender_name, sender_role,
      message_type, body, created_at
    ) VALUES (?, ?, ?, NULL, 'Company Policy', 'system', 'system_notice', ?, ?)
  `).run(
    'msg_policy_init',
    companyId,
    'chat_workmate_general',
    'Notice: Internal workmate chats and job cards are visible to the System Manager. Message edits and deletions are logged in audit history.',
    now
  );
}

function seedDefaultPromotions(): void {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM promotions').get() as { cnt: number };
  if (existing.cnt > 0) return;

  const company = db.prepare('SELECT id FROM companies LIMIT 1').get() as { id: string } | undefined;
  if (!company) return;

  const now = Date.now();
  const insertPromo = db.prepare(`
    INSERT INTO promotions (
      id, company_id, eyebrow_en, eyebrow_rw, headline_en, headline_rw, highlight_text,
      announcement_en, announcement_rw, cta_label_en, cta_label_rw, target_department,
      banner_image_url, is_active, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  insertPromo.run(
    'promo_dec_10',
    company.id,
    'LIMITED SEASON OFFER',
    'IGABANYWA RY’UKUBOZA',
    'December Discount',
    'Igabanywa ry’Ukuboza',
    '10%',
    'Active Promo: 10% December Discount on Design Products & Cinematography in Tyazo City',
    'Poromosiyo Iriho: Igabanywa rya 10% ku Bishushanyo na Sinema i Tyazo City',
    'BOOK NOW',
    'FATA GAHUNDA',
    'studio',
    '/src/assets/images/service_portrait_studio_1796496174337.jpg',
    1,
    now
  );

  insertPromo.run(
    'promo_design_craft',
    company.id,
    'BESPOKE DESIGN & PRINT',
    'IGISHUSHANYO N’ICAPWA',
    'Design Product',
    'Ibicuruzwa by’Igishushanyo',
    '10% OFF',
    'Custom Wooden Engraving, Awards, Glossy Stickers & Vinyl Banners · Nyamasheke',
    'Ibihembo Bibajwe, Sticker n’Ibyapa Binini · Nyamasheke District',
    'BOOK NOW',
    'FATA GAHUNDA',
    'design',
    '/src/assets/images/service_large_printing_1796496174605.jpg',
    2,
    now
  );

  insertPromo.run(
    'promo_cinema_4k',
    company.id,
    '4K STUDIO & FIELD CREW',
    'AMASHUSHO YA 4K',
    'Cinematography',
    'Sinema n’Amafoto',
    'BOOK NOW',
    'Weddings, Studio Portraits & Commercial Cinematography · West Province',
    'Ubukwe, Amafoto ya Studio n’Ibikorwa by’Ibigo · Intara y’Uburengerazuba',
    'BOOK NOW',
    'FATA GAHUNDA',
    'studio',
    '/src/assets/images/service_event_photography_1796496175557.jpg',
    3,
    now
  );
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}
