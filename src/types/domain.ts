export type Mode = 'TEXT' | 'VOICE' | 'VIDEO';
export type ModeCredits = Record<Mode, number>;
export interface Membership {
  level: 'FREE' | 'VIP';
  active: boolean;
  expires_at: string | null;
}
export type InterviewStatus =
  | 'DRAFT'
  | 'PREPARING'
  | 'READY'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'FAILED'
  | 'FINISHING'
  | 'REPORT_FAILED'
  | 'COMPLETED'
  | 'CANCELLED';
export interface User {
  membership?: Membership;
  id: string;
  uid: string;
  storage_owner_key?: string;
  nickname: string;
  status: string;
  remaining_interviews: number;
  universal_interviews?: number;
  interview_credits?: ModeCredits;
  created_at: string;
  avatar_url?: string | null;
  system_avatar_key?: string | null;
  contact_phone?: string | null;
  phone_verified?: boolean;
  login_phone?: string | null;
  has_phone_password?: boolean;
  wechat_binding?: { bound: boolean; display_name: string };
}
export interface Product {
  new_user_only?: boolean;
  new_user_window_days?: number;
  can_purchase?: boolean;
  purchase_restriction?: string | null;
  vip_days?: number;
  code: string;
  kind?: 'SINGLE' | 'MONTH' | 'QUARTER' | 'YEAR' | 'PACK';
  name: string;
  amount_minor: number;
  credits: number;
  interview_credits?: ModeCredits | null;
  currency: string;
  version?: number;
  original_minor?: number;
  validity_days?: number;
  description?: string;
}
export interface ProductCatalog {
  items: Product[];
  payment_enabled: boolean;
  wechat_payment_methods?: ('NATIVE' | 'JSAPI')[];
  wechat_test_payment?: boolean;
  development_mock_payment: boolean;
  mock_payment_enabled?: boolean;
}
export interface Entitlements {
  membership?: Membership;
  unlimited?: boolean;
  remaining_unlocks?: number;
  unlocked_count?: number;
  reward_unlocks?: number;
  remaining_interviews: number;
  reserved_interviews: number;
  universal_interviews?: number;
  interview_credits?: ModeCredits;
  reserved_by_mode?: ModeCredits;
}
export interface UsageRecord {
  id: string;
  interview_id?: string | null;
  usage_type: string;
  quantity: number;
  credit_allocations: Partial<ModeCredits> & { UNIVERSAL?: number };
  status: string;
  amount_minor?: number;
  created_at: string;
}
export interface BillingOrder {
  wechat_test_payment?: boolean;
  new_user_only?: boolean;
  new_user_window_days?: number;
  vip_days?: number;
  id: string;
  product_code: string;
  amount_minor: number;
  credits: number;
  interview_credits?: ModeCredits | null;
  currency: string;
  status: 'PENDING' | 'PAID' | 'REFUNDED' | 'CANCELLED';
  paid_at: string | null;
  refunded_at: string | null;
}
export interface LoginResult {
  access_token: string;
  user: User;
  expires_in: number;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
export interface Config {
  mode: Mode;
  duration_minutes: 15 | 30 | 45;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  question_count: number;
  language: 'zh-CN' | 'en-US';
  allow_follow_up: boolean;
  max_follow_ups: number;
  max_clarifications: number;
  interview_type: 'COMPREHENSIVE' | 'TECHNICAL' | 'BEHAVIORAL';
}
export interface JobInput {
  job_title: string;
  jd_text: string;
  seniority: 'JUNIOR' | 'MIDDLE' | 'SENIOR' | 'EXPERT';
}
export interface Job extends JobInput {
  id: string;
  status: string;
  task_id: string | null;
  created_at: string;
  structure?: { required_skills: string[]; competencies: string[] };
}
export interface MediaAsset {
  id: string;
  recording_id?: string;
  created_at?: string;
  media_type: string;
  status: string;
  download_url: string | null;
  content_type: string;
  duration_ms: number | null;
}
export interface Turn {
  id: string;
  turn_no: number;
  main_index: number;
  parent_turn_id: string | null;
  turn_type: string;
  competency: string;
  question: string;
  transcript: string | null;
  status: string;
  task_id: string | null;
  question_audio: MediaAsset | null;
  answer_media: MediaAsset | null;
  decision?: { decision?: string; reason?: string } | null;
}
export interface Interview {
  lifecycle_expires_at?: string | null;
  lifecycle_expired?: boolean;
  lifecycle_remaining_seconds?: number | null;
  closing_message?: string | null;
  closing_audio?: MediaAsset | null;
  conversation_features?: {
    streaming_answers: boolean;
    live_transcription?: boolean;
    semantic_turn_completion?: boolean;
    realtime_protocol?: number;
    turn_policy?: {
      pause_check_ms: number;
      explicit_end_ms: number;
      complete_ms: number;
      thinking_hint_ms: number;
      idle_hint_ms: number;
      idle_actions_ms: number;
    };
  };
  id: string;
  job_profile_id: string;
  job_title: string;
  resume_asset_id: string | null;
  status: InterviewStatus;
  mode: Mode;
  config: Config;
  current_turn_no: number;
  elapsed_seconds: number;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  overall_score: number | null;
  current_question: Turn | null;
  prepare_task_id: string | null;
  report_task_id: string | null;
  failure_code: string | null;
  version: number;
  plan?: { questions?: { question: string; competency: string }[] } | null;
}
export interface Dimension {
  name: string;
  score: number | null;
  feedback: string;
  evidence: string[];
}
export interface Review {
  turn_id: string;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  reference_approach: string;
  evidence: string[];
}
export interface Report {
  id: string;
  version: number;
  overall_score: number | null;
  job_match_feedback: string;
  dimensions: Dimension[];
  reviews: Review[];
  strengths: string[];
  gaps: string[];
  recommendations: string[];
  practice_questions: string[];
  disclaimer: string;
  is_mock: boolean;
  model: string;
  original_turns: { turn_id: string; question: string; answer: string }[];
  created_at: string;
}
export interface ReportResult {
  status: InterviewStatus;
  task_id?: string;
  report: Report | null;
}
export interface Task {
  id: string;
  status: string;
  error_code: string | null;
  result?: unknown;
}
export interface Resume {
  id: string;
  asset_id: string;
  parse_status: string;
  filename?: string;
  size_bytes?: number;
  content_type?: string;
  available?: boolean;
  download_url?: string | null;
  expires_at?: string;
  error_code?: string | null;
  error_message?: string | null;
  task_id: string | null;
  summary?: { summary: string; work_experience?: string[] };
  created_at: string;
}
export type ConsentKind = 'PRIVACY' | 'TERMS' | 'AI_PROCESSING' | 'MICROPHONE' | 'CAMERA' | 'SCREEN_CAPTURE';
export interface Consent {
  id: string;
  consent_type: ConsentKind;
  policy_version: string;
  consented_at: string;
  revoked_at: string | null;
}
export interface Consents {
  policy_version: string;
  items: Consent[];
}
export interface UploadInput {
  practice_session_id?: string;
  filename: string;
  content_type: string;
  size: number;
  media_type:
    | 'AUDIO'
    | 'VIDEO'
    | 'RESUME'
    | 'AVATAR'
    | 'SESSION_AUDIO'
    | 'SESSION_VIDEO'
    | 'SESSION_CAPTIONS'
    | 'PRACTICE_AUDIO';
  interview_id?: string;
  turn_id?: string;
  duration_ms?: number;
}
export interface UploadTicket {
  reused?: boolean;
  asset_id: string;
  resume_id?: string;
  upload_url: string;
  method: string;
  headers: Record<string, string>;
  expires_in: number;
  storage_backend?: 'oss';
  object_key?: string;
}
export interface OSSCredentials {
  asset_id: string;
  access_key_id: string;
  access_key_secret: string;
  security_token: string;
  expiration: string;
  bucket: string;
  endpoint: string;
  region: string;
  object_key: string;
  prefix: string;
}
export interface InterviewInput {
  job_profile_id: string;
  resume_asset_id?: string;
  config: Config;
}

export type SMSPurpose = 'REGISTER' | 'LOGIN' | 'BIND_PHONE' | 'CHANGE_PHONE' | 'RESET_PASSWORD';
export interface SMSReceipt {
  challenge_id: string;
  expires_in: number;
  resend_after: number;
  delivery: string;
  delivery_status: string;
  message: string;
}
export interface AuthMethods {
  purposes: Record<SMSPurpose, boolean>;
  dev_login_enabled: boolean;
}
