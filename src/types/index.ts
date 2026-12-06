export type Language = 'en' | 'rw';

export type UserRole = 'client' | 'worker' | 'receptionist' | 'manager';

export type JobStatus =
  | 'Assigned'
  | 'Quoted'
  | 'Paid'
  | 'In progress'
  | 'Rejected'
  | 'Client review'
  | 'Awaiting Approval'
  | 'Needs Corrections'
  | 'Approved'
  | 'Finished'
  | 'Printed'
  | 'Delivered';

export interface WebsiteFooterLink {
  id: string;
  label_en: string;
  label_rw: string;
  target: string; // section id like '#design' or '#cinema' or external URL
}

export interface WebsiteSocialLink {
  id: string;
  platform: 'instagram' | 'facebook' | 'youtube' | 'tiktok' | 'x' | 'linkedin' | 'website';
  label: string;
  url: string;
}

export interface WebsiteConfig {
  description_en: string;
  description_rw: string;
  about_en: string;
  about_rw: string;
  vision_en: string;
  vision_rw: string;
  mission_en: string;
  mission_rw: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  maps_url: string;
  opening_hours: string;
  working_days: string;
  show_catalog_services: boolean;
  show_quick_links: boolean;
  quick_links: WebsiteFooterLink[];
  social_links: WebsiteSocialLink[];
  legal_copyright: string;
  legal_privacy_en: string;
  legal_privacy_rw: string;
  legal_terms_en: string;
  legal_terms_rw: string;
}

export interface PromotionStyleConfig {
  layout: 'editorial' | 'minimal' | 'split' | 'spotlight';
  bgColor: string;
  textColor: string;
  accentColor: string;
  fontScale: 'compact' | 'normal' | 'large';
  imagePosition: 'right' | 'left' | 'background';
  textAlign: 'left' | 'center';
  cornerRadius: 'sharp' | 'rounded' | 'soft';
}

export interface PromotionAnimationConfig {
  preset: 'slide' | 'fade' | 'crossfade' | 'zoom';
  autoplay: boolean;
  durationMs: number;
  transitionMs: number;
  expandOnHover: boolean;
  expandOnClick: boolean;
  advanceOnHover: boolean;
  pauseWhileReading: boolean;
  showControls: boolean;
  showIndicators: boolean;
}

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
  website_config?: WebsiteConfig | null;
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
  full_description_en?: string | null;
  full_description_rw?: string | null;
  cta_label_en: string;
  cta_label_rw: string;
  cta_destination?: 'department' | 'catalog_item' | 'direct_chat' | 'url';
  cta_target_value?: string | null;
  target_department: 'design' | 'studio';
  banner_image_url: string;
  is_active: number;
  sort_order: number;
  starts_at?: number | null;
  expires_at?: number | null;
  style_config?: PromotionStyleConfig | null;
  animation_config?: PromotionAnimationConfig | null;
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
  last_seen_at?: number | null;
  last_login_at?: number | null;
  is_online?: boolean;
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
  is_default_group?: number;
  is_archived?: number;
  allow_worker_posts?: number;
  participant_count?: number;
  unread_count?: number;
  last_message_preview?: string | null;
  last_message_at: number;
}

export interface AttachmentItem {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  attachment_kind: 'general' | 'payment_proof' | 'design_proof' | 'final_delivery' | 'voice_note' | 'field_work';
  download_token: string;
  download_url?: string;
  expires_at: number;
}

export interface MessageReadReceiptItem {
  user_id: string;
  user_name: string;
  user_role: string;
  avatar_url?: string | null;
  delivered_at: number | null;
  read_at: number | null;
}

export interface JobCard {
  id: string;
  job_number: string;
  card_type: 'design' | 'photography' | 'custom';
  service_item_id?: string | null;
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
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  job_date: string;
  deadline_date?: string | null;
  job_title: string;
  size_spec: string | null;
  quantity_spec?: string | null;
  requirements?: string | null;
  offered_time: string | null;
  due_time: string | null;
  description: string | null;
  photo_count: number | null;
  // Completion & review metadata
  completed_by_id?: string | null;
  completion_notes?: string | null;
  completion_attachments?: AttachmentItem[];
  review_status?: 'none' | 'pending' | 'approved' | 'corrections_requested';
  reviewed_by_id?: string | null;
  reviewed_at?: number | null;
  review_notes?: string | null;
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
  receipt_summary?: {
    total_recipients: number;
    read_count: number;
    delivered_count: number;
  };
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
  avatar_url?: string | null;
  role: UserRole;
  worker_category_id: string | null;
  worker_category_name: string | null;
  job_card_template: string | null;
  desk_focus: 'studio' | 'design' | 'both' | null;
  is_available: number;
  is_locked: number;
  is_online?: boolean;
  last_seen_at?: number | null;
  active_jobs_count?: number;
}

export interface RecipientOption {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  worker_category_name: string | null;
  is_available: number;
  is_online: boolean;
  last_activity_at: number;
  existing_chat_id: string | null;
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
  report_ref?: string | null;
  worker_id: string;
  worker_name: string;
  worker_category_name?: string | null;
  department?: 'studio' | 'design';
  work_date: string;
  location: string;
  client_or_event: string;
  work_type?: string | null;
  start_at?: string | null;
  end_at?: string | null;
  duration_minutes?: number | null;
  field_status?: 'Successfully Completed' | 'Partially Completed' | 'Not Completed';
  images_captured: number;
  videos_captured: number;
  tasks_performed?: string | null;
  quantity_spec?: string | null;
  production_details?: string | null;
  notes: string | null;
  comments_experience?: string | null;
  attachments?: AttachmentItem[];
  status: 'pending' | 'approved' | 'flagged';
  manager_note: string | null;
  created_at: number;
}

export interface StudioTransaction {
  id: string;
  tx_ref: string;
  tx_date: string;
  tx_datetime: string;
  client_id: string | null;
  client_name: string;
  photographer_id: string;
  photographer_name?: string;
  receptionist_id: string;
  receptionist_name?: string;
  service_type: string;
  photos_captured: number;
  photos_delivered: number;
  agreed_price_rwf: number;
  amount_paid_rwf: number;
  balance_rwf: number;
  payment_method: 'cash' | 'momo' | 'airtel' | 'bank';
  payment_reference: string | null;
  notes: string | null;
  status: string;
  is_reversed: number;
  reversed_reason: string | null;
  created_at: number;
  updated_at?: number | null;
}

export interface ReportCorrectionLog {
  id: string;
  target_type: 'studio_transaction' | 'daily_report';
  target_id: string;
  report_date: string;
  department: string;
  requested_by_name?: string;
  authorized_by_name?: string;
  reason: string;
  previous_json: string;
  corrected_json: string;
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
  endDate?: string;
  kigaliToday: string;
  isLockedForReceptionist: boolean;
  department: 'studio' | 'design';
  jobs: JobCard[];
  fieldEntries: FieldEntry[];
  studioTransactions: StudioTransaction[];
  studioSummary: {
    customersServed: number;
    sessionsCount: number;
    photosCaptured: number;
    photosDelivered: number;
    agreedRevenueRwf: number;
    receivedRwf: number;
    balanceRwf: number;
    byMethod: {
      cash: number;
      momo: number;
      airtel: number;
      bank: number;
    };
  };
  verifiedPayments: Array<{ provider: string; total: number }>;
  savedReport: SavedDailyReport | null;
  correctionLogs?: ReportCorrectionLog[];
}

export interface DepartmentAnalyticsPayload {
  period: string;
  startDate: string;
  endDate: string;
  overview: {
    agreedRevenueRwf: number;
    receivedRevenueRwf: number;
    outstandingBalanceRwf: number;
    expensesRwf: number;
    netIncomeRwf: number;
    totalJobs: number;
    totalStudioTransactions: number;
    totalCustomersServed: number;
  };
  studio: {
    agreedRevenueRwf: number;
    receivedRevenueRwf: number;
    outstandingBalanceRwf: number;
    expensesRwf: number;
    transactionsCount: number;
    jobsCount: number;
    completedJobsCount: number;
    pendingJobsCount: number;
    photosCaptured: number;
    photosDelivered: number;
    fieldEntriesCount: number;
    paymentBreakdown: Record<'cash' | 'momo' | 'airtel' | 'bank', number>;
    staffBreakdown: Array<{
      id: string;
      name: string;
      is_online: boolean;
      transactions_count: number;
      photos_captured: number;
      photos_delivered: number;
      agreed_rwf: number;
      received_rwf: number;
      jobs_assigned: number;
      jobs_completed: number;
      field_entries: number;
    }>;
  };
  design: {
    agreedRevenueRwf: number;
    receivedRevenueRwf: number;
    outstandingBalanceRwf: number;
    expensesRwf: number;
    jobsCount: number;
    completedJobsCount: number;
    pendingJobsCount: number;
    awaitingApprovalCount: number;
    rejectedCount: number;
    paymentBreakdown: Record<'cash' | 'momo' | 'airtel' | 'bank', number>;
    staffBreakdown: Array<{
      id: string;
      name: string;
      is_online: boolean;
      jobs_assigned: number;
      jobs_completed: number;
      jobs_pending: number;
      awaiting_approval: number;
      field_entries: number;
    }>;
  };
  dailyTrend: Array<{
    date: string;
    label: string;
    studioReceivedRwf: number;
    designReceivedRwf: number;
    studioJobs: number;
    designJobs: number;
    customersCount: number;
  }>;
  jobStatusDistribution: Array<{ status: string; count: number }>;
  paymentMethodBreakdown: Array<{ method: string; amountRwf: number }>;
}

export interface ManagerOverviewPayload {
  period: string;
  jobPerformance: {
    received: number;
    finished: number;
    inProgress: number;
    awaitingApproval: number;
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
      is_online?: boolean;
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
    is_online?: boolean;
    assigned_jobs: number;
    finished_jobs: number;
    awaiting_approval_jobs?: number;
    overdue_jobs?: number;
  }>;
}

export interface AuthMethodsSummary {
  authProvider: string;
  hasPassword: boolean;
  googleLinked: boolean;
  email: string | null;
  passkeyCount: number;
  backupCodesRemaining: number;
}

export interface UserSessionItem {
  id: string;
  device_info: string;
  ip_address: string;
  last_active_at: number;
  created_at: number;
  expires_at: number;
  is_current: boolean;
}

export interface WebAuthnPasskeyItem {
  id: string;
  device_label: string;
  last_used_at: number | null;
  created_at: number;
}

