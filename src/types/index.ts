export type Language = 'en' | 'rw';

export type UserRole = 'client' | 'worker' | 'receptionist' | 'manager';

export type JobStatus =
  | 'Quoted'
  | 'Paid'
  | 'In progress'
  | 'Rejected'
  | 'Client review'
  | 'Finished'
  | 'Printed'
  | 'Delivered';

export interface CompanyInfo {
  id: string;
  name: string;
  slug: string;
  tagline_en: string;
  tagline_rw: string;
  location: string;
  momo_pay_code?: string;
  airtel_pay_code?: string;
  fallback_phone?: string;
  edit_window_minutes: number;
  ai_enabled: number;
  design_cover_url?: string | null;
  cinema_cover_url?: string | null;
  strict_login_only?: number;
}

export interface PromotionItem {
  id: string;
  eyebrow_en: string;
  eyebrow_rw: string;
  headline_en: string;
  headline_rw: string;
  highlight_text: string;
  announcement_en: string;
  announcement_rw: string;
  cta_label_en: string;
  cta_label_rw: string;
  target_department: 'design' | 'studio';
  banner_image_url: string;
  is_active: number;
  sort_order: number;
  created_at: number;
}

export interface UserProfile {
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
  preferred_language?: Language;
  theme_preference?: 'dark' | 'light';
  notify_email?: number;
  notify_sound?: number;
  notify_job_updates?: number;
}

export interface CatalogItem {
  id: string;
  slug: string;
  department: 'design' | 'studio';
  title_en: string;
  title_rw: string;
  category_en: string;
  category_rw: string;
  description_en: string;
  description_rw: string;
  specs_en: string;
  specs_rw: string;
  turnaround_en: string;
  turnaround_rw: string;
  image_url: string;
}

export interface ChatThread {
  id: string;
  company_id: string;
  chat_type: 'client_reception' | 'workmate';
  title: string;
  client_id: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  client_email?: string | null;
  client_avatar_url?: string | null;
  catalog_item_id: string | null;
  item_title_en?: string | null;
  item_title_rw?: string | null;
  item_image_url?: string | null;
  is_walkin: number;
  job_card_id?: string | null;
  is_private_job?: number;
  unread_count?: number;
  last_message_preview?: string | null;
  last_message_at: number;
}

export interface AttachmentItem {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  attachment_kind: 'general' | 'payment_proof' | 'design_proof' | 'final_delivery' | 'voice_note';
  download_token: string;
  expires_at: number;
}

export interface JobCard {
  id: string;
  job_number: string;
  card_type: 'design' | 'photography' | 'custom';
  chat_id: string | null;
  workmate_chat_id: string | null;
  client_id: string | null;
  client_name: string;
  receptionist_id: string;
  receptionist_name?: string | null;
  assigned_worker_id: string | null;
  assigned_worker_name?: string | null;
  assigned_worker_category?: string | null;
  status: JobStatus;
  rejection_reason: string | null;
  is_urgent: number;
  job_date: string;
  job_title: string;
  size_spec: string | null;
  offered_time: string | null;
  due_time: string | null;
  description: string | null;
  photo_count: number | null;
  // Omitted by server for worker role
  agreed_price_rwf?: number;
  amount_paid_rwf?: number;
  balance_rwf?: number;
  payment_code?: string;
  finished_at: number | null;
  created_at: number;
}

export interface ChatMessage {
  id: string;
  chat_id: string;
  sender_id: string | null;
  sender_name: string;
  sender_role: string;
  message_type:
    | 'text'
    | 'link'
    | 'attachment_batch'
    | 'voice_note'
    | 'job_card'
    | 'design_proof'
    | 'payment_proof'
    | 'final_delivery'
    | 'ai_reply'
    | 'system_notice';
  body: string;
  attachments?: AttachmentItem[];
  jobCard?: JobCard | null;
  audio_duration_sec?: number | null;
  delivered_at?: number | null;
  read_at?: number | null;
  is_ai: number;
  edited_at: number | null;
  created_at: number;
}

export interface AiChatSummary {
  shortSummary: string;
  mainRequirements: string[];
  instructionsAndDeadlines: string[];
  pendingQuestions: string[];
  urgencyLevel: 'low' | 'normal' | 'high';
  generatedAt: number;
}

export interface WorkerCategory {
  id: string;
  name: string;
  job_card_template: 'design' | 'photography' | 'custom';
}

export interface StaffMember {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  worker_category_id: string | null;
  worker_category_name: string | null;
  job_card_template: string | null;
  desk_focus: 'studio' | 'design' | 'both' | null;
  is_available: number;
  is_locked: number;
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  link_chat_id: string | null;
  link_job_id: string | null;
  is_read: number;
  created_at: number;
}

export interface PaymentRecord {
  id: string;
  job_card_id: string;
  provider: 'momo' | 'airtel' | 'bank' | 'cash';
  transaction_ref: string;
  amount_rwf: number;
  verification_source: 'webhook' | 'manual';
  status: 'pending' | 'verified' | 'failed';
  verified_at: number | null;
  created_at: number;
}

export interface FieldEntry {
  id: string;
  worker_id: string;
  worker_name: string;
  worker_category_name?: string | null;
  work_date: string;
  location: string;
  client_or_event: string;
  images_captured: number;
  videos_captured: number;
  notes: string | null;
  status: 'pending' | 'approved' | 'flagged';
  manager_note: string | null;
  created_at: number;
}

export interface SavedDailyReport {
  id: string;
  report_date: string;
  department: 'studio' | 'design';
  receptionist_id: string;
  receptionist_name?: string;
  cash_rwf: number;
  momo_rwf: number;
  airtel_rwf: number;
  bank_rwf: number;
  expenses_rwf: number;
  notes: string | null;
  exported_pdf_at: number | null;
  created_at: number;
}

export interface DailyReportPayload {
  date: string;
  department: 'studio' | 'design';
  jobs: JobCard[];
  fieldEntries: FieldEntry[];
  verifiedPayments: Array<{ provider: string; total: number }>;
  savedReport: SavedDailyReport | null;
}

export interface ManagerOverviewPayload {
  period: string;
  jobPerformance: {
    received: number;
    finished: number;
    inProgress: number;
    rejected: number;
    urgent: number;
    deadlinesMet: number;
    deadlinesMissed: number;
    totalAgreedRwf: number;
    totalPaidRwf: number;
    totalBalanceRwf: number;
  };
  series: Array<{
    date: string;
    label: string;
    received: number;
    finished: number;
    revenueRwf: number;
  }>;
  receptionPerformance: {
    totalClientThreads: number;
    avgWaitMinutes: number;
    awaitingReplyCount: number;
    receptionists: Array<{
      id: string;
      name: string;
      email: string;
      desk_focus: string | null;
      is_locked: number;
      jobs_created: number;
      messages_sent: number;
    }>;
    reviews: Array<{
      id: string;
      receptionist_id: string;
      receptionist_name: string;
      rating: number;
      note: string;
      created_at: number;
    }>;
  };
  traffic: {
    visitors: number;
    loginEvents: Array<{ auth_method: string; cnt: number }>;
    clientAccountsByMethod: Array<{ auth_provider: string; cnt: number }>;
  };
  fieldSummary: {
    total_entries: number;
    pending_entries: number;
    total_images: number;
    total_videos: number;
  };
  workerStats: Array<{
    id: string;
    name: string;
    category_name: string | null;
    is_available: number;
    is_locked: number;
    assigned_jobs: number;
    finished_jobs: number;
  }>;
}

