import { clearPracticeDrafts } from '../features/questions/draft';
import type { FeedbackBody } from "../features/feedback/catalog";
import { z } from "zod";
import { useSession } from "../stores/session";
import type {
  SMSPurpose,
  SMSReceipt,
  AuthMethods,
  ConsentKind,
  Consents,
  Interview,
  InterviewInput,
  Job,
  JobInput,
  LoginResult,
  Page,
  ReportResult,
  Resume,
  MediaAsset,
  Task,
  Turn,
  UploadInput,
  UploadTicket,
  OSSCredentials,
  User,
  ProductCatalog,
  BillingOrder,
  Entitlements,
  UsageRecord,
} from "../types/domain";
import { request } from "./client";
import { mock } from "./mock";
import { userStorageKey } from "../utils/userStorageKey";
import { recordingStore } from "../features/media/recordingStore";
import { erasePurchaseAttempts } from "../features/billing/purchase";

const demo = () => useSession.getState().mode === "demo";
const userSchema = z.object({
  membership: z
    .object({
      level: z.enum(["FREE", "VIP"]),
      active: z.boolean(),
      expires_at: z.string().nullable(),
    })
    .optional(),
  id: z.string(),
  uid: z.string().regex(/^[1-9][0-9]{7,18}$/),
  storage_owner_key: z.string().optional(),
  nickname: z.string(),
  status: z.string(),
  remaining_interviews: z.number(),
  universal_interviews: z.number().optional(),
  interview_credits: z
    .object({ TEXT: z.number(), VOICE: z.number(), VIDEO: z.number() })
    .optional(),
  created_at: z.string(),
  avatar_url: z.string().nullable().optional(),
  system_avatar_key: z.string().nullable().optional(),
  contact_phone: z.string().nullable().optional(),
  phone_verified: z.boolean().optional(),
  login_phone: z.string().nullable().optional(),
  has_phone_password: z.boolean().optional(),
});
async function allPages<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const result = await request<Page<T>>(
      "GET",
      `${path}${separator}page=${page}&page_size=100`,
    );
    items.push(...result.items);
    if (items.length >= result.total || result.items.length === 0) return items;
  }
}
export const devLoginEnabled =
  import.meta.env.VITE_ENABLE_DEV_LOGIN !== "false";
export type SupportRecord = {
  id: string;
  category: string;
  category_label?: string;
  content: string;
  status: string;
  status_label?: string;
  reply: string | null;
  page_path?: string | null;
  created_at?: string;
  updated_at?: string;
};
import type { BoundaryRequest, BoundaryVerdict } from "../features/media/InterviewTurnManager";

export const api = {
  realtimeDetail: (id: string) =>
    request<Interview>('GET', `/interviews/${id}`, undefined, undefined, { timeout: 4500 }),
  answerBoundary: (id: string, turnId: string, body: BoundaryRequest) =>
    request<BoundaryVerdict>('POST', `/interviews/${id}/turns/${turnId}/answer-boundary`, body, undefined, {
      timeout: body.asset_id ? 20000 : 4500,
    }),
  realtimeMetrics: (id: string, samples: object[]) =>
    request('POST', `/interviews/${id}/realtime-metrics`, { samples }),

  supportRecords: (page = 1) =>
    request<Page<SupportRecord>>("GET", `/feedback?page=${page}&page_size=20`),
  submitSupport: (body: FeedbackBody, key?: string) =>
    request<{ id: string; status: string }>("POST", "/feedback", body, key, {
      anonymous: useSession.getState().mode === "demo",
    }),
  authMethods: () => request<AuthMethods>("GET", "/auth/methods"),
  sendSMSCode: (
    phone: string,
    purpose: SMSPurpose,
    key: string,
    owner = false,
    phone_role: "CURRENT" | "TARGET" = "TARGET",
  ) =>
    request<SMSReceipt>(
      "POST",
      owner ? "/users/me/sms-code" : "/auth/sms-code",
      { phone, purpose, ...(owner ? { phone_role } : { agreed: true }) },
      key,
    ),
  phoneAuth: (
    mode: "LOGIN" | "PASSWORD" | "REGISTER" | "RESET_PASSWORD",
    body: unknown,
    key: string,
  ) =>
    request<LoginResult>(
      "POST",
      {
        LOGIN: "/auth/phone-login",
        PASSWORD: "/auth/phone-password-login",
        REGISTER: "/auth/phone-register",
        RESET_PASSWORD: "/auth/phone-password-reset",
      }[mode],
      body,
      key,
    ),
  phoneSecurity: (
    action: "BIND_PHONE" | "CHANGE_PHONE" | "RESET_PASSWORD",
    body: unknown,
    key: string,
  ) =>
    request<LoginResult>(
      "POST",
      {
        BIND_PHONE: "/users/me/phone-binding",
        CHANGE_PHONE: "/users/me/phone-change",
        RESET_PASSWORD: "/auth/phone-password-reset",
      }[action],
      body,
      key,
    ),
  updateAvatar: (asset_id: string) =>
    request<User>("PATCH", "/users/me/avatar", { asset_id }),
  updateSystemAvatar: (system_avatar_key: string) =>
    request<User>("PATCH", "/users/me/avatar", { system_avatar_key }),
  updateContact: (phone: string) =>
    request<User>("PATCH", "/users/me/contact", { phone }),
  invitation: () =>
    request<{
      code: string;
      url: string;
      valid_invites: number;
      current_rule_invites: number;
      reward_count: number;
      next_reward_in: number;
      rules: {
        enabled: boolean;
        threshold: number;
        inviter_rewards: import("../types/domain").ModeCredits;
        invitee_rewards: import("../types/domain").ModeCredits;
      };
      reward_records?: UsageRecord[];
      recent: {
        id: string;
        registered_at: string;
        status: string;
        uid?: string | null;
        nickname?: string | null;
        avatar_asset_id?: string | null;
        system_avatar_key?: string | null;
        avatar_url?: string | null;
      }[];
    }>("GET", "/invitations/me"),
  async login(identity: string, nickname: string) {
    if (!devLoginEnabled) throw new Error("当前环境不提供开发登录");
    const result = await request<LoginResult>("POST", "/auth/dev-login", {
      identity,
      nickname,
    });
    return { ...result, user: userSchema.parse(result.user) };
  },
  demoLogin: () => ({
    access_token: "local-demo",
    user: mock.user(),
    expires_in: 3600,
  }),
  me: async () =>
    demo()
      ? mock.user()
      : userSchema.parse(await request<User>("GET", "/users/me")),
  products: async () =>
    demo()
      ? mock.products()
      : request<ProductCatalog>("GET", "/billing/products"),
  entitlements: async (): Promise<Entitlements> =>
    demo()
      ? mock.entitlements()
      : request<Entitlements>("GET", "/billing/entitlements"),
  rewardUsage: async () =>
    demo()
      ? ([] as UsageRecord[])
      : allPages<UsageRecord>(
          "/billing/usage?usage_type=INVITER_REWARD&usage_type=INVITEE_REWARD",
        ),
  orders: async (page = 1) =>
    demo()
      ? mock.orders()
      : request<Page<BillingOrder>>(
          "GET",
          `/billing/orders?page=${page}&page_size=10`,
        ),
  order: async (id: string) =>
    demo()
      ? mock.order(id)
      : request<BillingOrder>("GET", `/billing/orders/${id}`),
  createOrder: async (productCode: string, key: string) =>
    demo()
      ? mock.createOrder(productCode, key)
      : request<BillingOrder>(
          "POST",
          "/billing/orders",
          { product_code: productCode },
          key,
        ),
  wechatPay: (id: string) => request<{
    status: "PENDING" | "PAID"; method?: "NATIVE"; code_url?: string;
    expires_at?: string; order?: BillingOrder;
  }>("POST", `/billing/orders/${id}/wechat-pay`, { method: "NATIVE" }, `wechat-native:${id}`),
  wechatQuery: (id: string) => request<BillingOrder>("POST", `/billing/orders/${id}/wechat-pay/query`, {}),
  wechatClose: (id: string) => request<BillingOrder>("POST", `/billing/orders/${id}/wechat-pay/close`, {}, `wechat-close:${id}`),
  mockPay: async (id: string, key: string) =>
    demo()
      ? mock.mockPay(id)
      : request<BillingOrder>("POST", `/billing/orders/${id}/dev-pay`, {}, key),
  updateMe: async (nickname: string) =>
    demo()
      ? mock.updateUser(nickname)
      : request<User>("PATCH", "/users/me", { nickname }),
  logout: async () => {
    if (!demo()) await request("POST", "/auth/logout");
  },
  consents: async () =>
    demo() ? mock.consents() : request<Consents>("GET", "/users/me/consents"),
  consent: async (kind: ConsentKind, policy_version: string) =>
    demo()
      ? mock.consent(kind)
      : request("POST", "/users/me/consents", {
          consent_type: kind,
          policy_version,
        }),
  revoke: async (kind: ConsentKind) =>
    demo()
      ? mock.revoke(kind)
      : request("DELETE", `/users/me/consents/${kind}`),
  async ensureConsents(kinds: ConsentKind[]) {
    const current = await this.consents();
    const active = current.items
      .filter(
        (c) => !c.revoked_at && c.policy_version === current.policy_version,
      )
      .map((c) => c.consent_type);
    for (const kind of kinds)
      if (!active.includes(kind))
        await this.consent(kind, current.policy_version);
  },
  jobs: async () =>
    demo()
      ? mock.jobs()
      : request<Page<Job>>("GET", "/job-profiles?page_size=100"),
  createJob: async (input: JobInput) =>
    demo()
      ? mock.createJob(input)
      : request<Job>("POST", "/job-profiles", input),
  job: async (id: string, signal?: AbortSignal) =>
    demo()
      ? mock.job(id)
      : request<Job>("GET", `/job-profiles/${id}`, undefined, undefined, {
          signal,
        }),
  create: async (input: InterviewInput, key: string) =>
    demo()
      ? mock.create(input)
      : request<{
          interview_id: string;
          status: string;
          task_id: string | null;
        }>("POST", "/interviews", input, key),
  async history(
    page = 1,
    filters: {
      status?: string;
      job_profile_id?: string;
      from_time?: string;
      to_time?: string;
    } = {},
  ) {
    if (demo()) return mock.history();
    const params = new URLSearchParams({ page: String(page), page_size: "20" });
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    return request<Page<Interview>>("GET", `/interviews?${params}`);
  },
  async allHistory(): Promise<Interview[]> {
    if (demo()) return mock.history().items;
    return allPages<Interview>("/interviews");
  },
  detail: async (id: string) =>
    demo() ? mock.detail(id) : request<Interview>("GET", `/interviews/${id}`),
  turns: async (id: string) =>
    demo()
      ? mock.turns(id)
      : request<{ items: Turn[] }>("GET", `/interviews/${id}/turns`),
  action: async (
    id: string,
    action: string,
    key?: string,
    body: unknown = {},
  ) =>
    demo()
      ? mock.action(id, action)
      : request<unknown>("POST", `/interviews/${id}/${action}`, body, key),
  submit: async (
    id: string,
    turnId: string,
    body: { text?: string; asset_id?: string; client_duration_ms?: number; skip_question?: boolean; supplement_to_turn_id?: string },
    key: string,
  ) =>
    demo()
      ? mock.submit(id, turnId, body.text || "")
      : request<{ task_id: string; processing_status: string }>(
          "POST",
          `/interviews/${id}/turns/${turnId}/submit`,
          body,
          key,
        ),
  report: async (id: string) =>
    demo()
      ? mock.report(id)
      : request<ReportResult>("GET", `/interviews/${id}/report`),
  deleteInterview: async (id: string) => {
    const userId = userStorageKey(useSession.getState().user);
    const result = demo()
      ? mock.delete(id)
      : await request("DELETE", `/interviews/${id}`);
    if (userId) await recordingStore.erase(userId, id);
    return result;
  },
  task: async (id: string) =>
    demo()
      ? ({ id, status: "COMPLETED", error_code: null } as Task)
      : request<Task>("GET", `/tasks/${id}`),
  retryTask: async (id: string, signal?: AbortSignal) =>
    request("POST", `/tasks/${id}/retry`, undefined, undefined, { signal }),
  resumes: async () =>
    demo()
      ? ({ items: [], total: 0, page: 1, page_size: 20 } as Page<Resume>)
      : request<Page<Resume>>("GET", "/resumes?page_size=100"),
  allJobs: async () =>
    demo() ? mock.jobs().items : allPages<Job>("/job-profiles"),
  allResumes: async () =>
    demo() ? ([] as Resume[]) : allPages<Resume>("/resumes"),
  resume: async (id: string) => request<Resume>("GET", `/resumes/${id}`),
  deleteResume: async (id: string) => request("DELETE", `/resumes/${id}`),
  uploadTicket: async (input: UploadInput) =>
    request<UploadTicket>(
      "POST",
      input.media_type === "RESUME"
        ? "/resumes/upload-url"
        : "/media/upload-url",
      input,
    ),
  ossCredentials: (id: string) =>
    request<OSSCredentials>(
      "GET",
      `/storage/sts-token?asset_id=${encodeURIComponent(id)}`,
    ),
  completeUpload: async (id: string, etag?: string) =>
    request("POST", `/media/${id}/complete`, etag ? { etag } : {}),
  media: async (id: string) => request<MediaAsset>("GET", `/media/${id}`),
  sessionMedia: async (interviewId: string) => {
    if (demo()) return [] as MediaAsset[];
    const items: MediaAsset[] = [];
    for (let page = 1; ; page++) {
      const result = await request<Page<MediaAsset>>(
        "GET",
        `/media?interview_id=${encodeURIComponent(interviewId)}&page=${page}&page_size=100`,
      );
      items.push(...result.items);
      if (items.length >= result.total || result.items.length === 0) break;
    }
    return items.filter((item) =>
      ["SESSION_AUDIO", "SESSION_VIDEO", "SESSION_CAPTIONS"].includes(
        item.media_type,
      ),
    );
  },
  exportData: async () =>
    demo()
      ? {
          user: mock.user(),
          jobs: mock.jobs(),
          interviews: mock.history(),
          consents: mock.consents(),
        }
      : request<unknown>("GET", "/users/me/data"),
  eraseData: async () => {
    const userId = userStorageKey(useSession.getState().user);
    const result = demo()
      ? mock.erase()
      : await request("DELETE", "/users/me/data");
    if (userId) {
      erasePurchaseAttempts(userId);
      clearPracticeDrafts(userId);
      await recordingStore.erase(userId);
    }
    return result;
  },
};
