import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Modal, Pagination, Tabs } from "antd";
import { CheckCircle2, MessageSquarePlus, Send } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/api";
import { useSession } from "../../stores/session";
import { ErrorState, Loading } from "../../components/common/ui";
import {
  categoryLabel,
  feedbackCategories,
  feedbackStatus,
  type FeedbackCategory,
} from "./catalog";
import { useFeedbackSubmission } from "./useFeedbackSubmission";
export default function FeedbackWidget() {
  const location = useLocation();
  const { user, token, mode } = useSession();
  const live = !!token && mode === "live";
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("submit");
  const [category, setCategory] = useState<FeedbackCategory>("FUNCTION");
  const [content, setContent] = useState("");
  const [pagePath, setPagePath] = useState("");
  const [page, setPage] = useState(1);
  const [receipt, setReceipt] = useState("");
  const mutation = useFeedbackSubmission();
  const records = useQuery({
    queryKey: ["feedback-records", live ? user?.id : "anonymous", page],
    queryFn: () => api.supportRecords(page),
    enabled: open && tab === "records" && live,
    retry: false,
  });
  return (
    <>
      <button
        type="button"
        className="feedback-float"
        aria-label="问题反馈"
        title="问题反馈与建议"
        onClick={() => {
          setPagePath(location.pathname);
          setOpen(true);
        }}
      >
        <MessageSquarePlus size={21} />
        <span>问题反馈</span>
      </button>
      <Modal
        title="问题反馈"
        open={open}
        width={560}
        footer={
          tab === "submit" && !receipt ? (
            <button
              type="submit"
              form="global-feedback-form"
              className="btn primary full"
              disabled={mutation.isPending || !content.trim()}
            >
              <Send size={16} />
              {mutation.isPending ? "正在提交…" : "提交反馈"}
            </button>
          ) : null
        }
        onCancel={() => setOpen(false)}
        maskClosable={!mutation.isPending}
        closable={!mutation.isPending}
        className="feedback-modal"
      >
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            {
              key: "submit",
              label: "提交反馈",
              children: receipt ? (
                <div className="feedback-success" role="status">
                  <CheckCircle2 size={42} />
                  <h3>感谢你的反馈</h3>
                  <p>反馈已收到，我们会尽快查看。</p>
                  <p className="feedback-receipt">反馈编号：{receipt}</p>
                  {!live && (
                    <p className="muted">
                      本次为匿名反馈，可保存编号以便后续沟通。
                    </p>
                  )}
                  <div className="feedback-success-actions">
                    {live && (
                      <button
                        className="btn secondary"
                        type="button"
                        onClick={() => {
                          setTab("records");
                          setPage(1);
                        }}
                      >
                        查看我的反馈
                      </button>
                    )}
                    <button
                      className="btn primary"
                      type="button"
                      onClick={() => {
                        setReceipt("");
                        mutation.reset();
                      }}
                    >
                      继续反馈
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  id="global-feedback-form"
                  className="feedback-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (mutation.isPending || !content.trim()) return;
                    try {
                      const result = await mutation.mutateAsync({
                        category,
                        content: content.trim(),
                        page_path: pagePath,
                      });
                      setReceipt(result.id);
                      setContent("");
                    } catch {
                      /* Error is shown below; retry keeps its submission key. */
                    }
                  }}
                >
                  <p className="feedback-intro">
                    遇到问题，或有更好的想法？告诉我们，一起让面试练习更顺畅。
                  </p>
                  <p className="feedback-identity">
                    {live
                      ? `以账号 ${user?.uid || user?.id} 提交`
                      : "当前未登录，将以匿名方式提交，无需注册。"}
                  </p>
                  <fieldset
                    disabled={mutation.isPending}
                    className="feedback-category-group"
                  >
                    <legend>问题类型</legend>
                    <div className="feedback-category-grid">
                      {feedbackCategories.map((item) => (
                        <label
                          key={item.value}
                          className={`feedback-category ${category === item.value ? "selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="feedback-category"
                            value={item.value}
                            checked={category === item.value}
                            onChange={() => setCategory(item.value)}
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="field feedback-description">
                    反馈内容
                    <textarea
                      required
                      rows={5}
                      maxLength={3000}
                      value={content}
                      disabled={mutation.isPending}
                      onChange={(event) => setContent(event.target.value)}
                      placeholder="请描述操作步骤、遇到的现象，或你的改进建议…"
                    />
                  </label>
                  <div className="feedback-text-meta">
                    <span>请勿填写密码、验证码等敏感信息</span>
                    <span>{content.length} / 3000</span>
                  </div>
                  {mutation.isError && <ErrorState error={mutation.error} />}
                </form>
              ),
            },
            ...(live
              ? [
                  {
                    key: "records",
                    label: "我的反馈",
                    children: (
                      <div className="feedback-records">
                        {records.isPending ? (
                          <Loading />
                        ) : records.isError ? (
                          <ErrorState
                            error={records.error}
                            retry={() => void records.refetch()}
                          />
                        ) : !records.data?.items.length ? (
                          <div className="feedback-empty">
                            <MessageSquarePlus size={30} />
                            <p>还没有反馈记录，欢迎提出你的想法。</p>
                          </div>
                        ) : (
                          <>
                            {records.data.items.map((row) => (
                              <article key={row.id} className="feedback-record">
                                <header>
                                  <strong>
                                    {row.category_label ||
                                      categoryLabel(row.category)}
                                  </strong>
                                  <span
                                    className={`feedback-state state-${row.status}`}
                                  >
                                    {row.status_label ||
                                      feedbackStatus[row.status] ||
                                      row.status}
                                  </span>
                                </header>
                                <p className="feedback-record-content">
                                  {row.content}
                                </p>
                                {row.reply && (
                                  <div className="feedback-record-reply">
                                    <strong>处理回复</strong>
                                    <p>{row.reply}</p>
                                  </div>
                                )}
                                <small>
                                  {row.created_at
                                    ? new Date(row.created_at).toLocaleString(
                                        "zh-CN",
                                      )
                                    : row.id}
                                </small>
                              </article>
                            ))}
                            <Pagination
                              size="small"
                              current={page}
                              pageSize={20}
                              total={records.data.total}
                              showSizeChanger={false}
                              onChange={setPage}
                            />
                          </>
                        )}
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Modal>
    </>
  );
}
