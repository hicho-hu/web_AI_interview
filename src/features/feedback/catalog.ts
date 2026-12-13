export const feedbackCategories = [
  { value: "FUNCTION", label: "功能异常" },
  { value: "ACCOUNT", label: "账号与登录" },
  { value: "CONTENT", label: "面试与题目" },
  { value: "REPORT", label: "复盘报告" },
  { value: "BILLING", label: "权益与支付" },
  { value: "PRIVACY", label: "隐私问题" },
  { value: "SUGGESTION", label: "体验建议" },
  { value: "OTHER", label: "其他" },
] as const;
export type FeedbackCategory = (typeof feedbackCategories)[number]["value"];
export type FeedbackBody = {
  category: FeedbackCategory;
  content: string;
  page_path?: string;
};
export const feedbackStatus: Record<string, string> = {
  OPEN: "待处理",
  IN_REVIEW: "待处理",
  RESOLVED: "处理完成",
  REJECTED: "无需处理",
};
export function categoryLabel(value: string) {
  return feedbackCategories.find((row) => row.value === value)?.label || value;
}
