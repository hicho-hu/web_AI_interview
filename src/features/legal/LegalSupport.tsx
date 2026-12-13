import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "../../stores/session";
import { api } from "../../services/api";
import { ErrorState, Loading } from "../../components/common/ui";
import { feedbackStatus, categoryLabel } from "../feedback/catalog";
import { useFeedbackSubmission } from "../feedback/useFeedbackSubmission";
export default function LegalSupport() {
  const { token, mode, user } = useSession();
  const live = !!token && mode === "live";
  const [category, setCategory] = useState<"PRIVACY" | "CONTENT" | "OTHER">(
    "PRIVACY",
  );
  const [content, setContent] = useState("");
  const [receipt, setReceipt] = useState("");
  const submission = useFeedbackSubmission();
  const records = useQuery({
    queryKey: ["feedback-records", user?.id, 1],
    queryFn: () => api.supportRecords(),
    enabled: live,
    retry: false,
  });
  return (
    <div className="legal-support">
      <p>
        通过此渠道提交隐私与个人信息请求、内容纠错或侵权投诉。已登录提交的请求会关联账号，并在下方记录中展示处理回复。查询、更正、导出、授权撤回和删除也可在
        <Link to="/profile">个人中心</Link>自助办理。
      </p>
      <div className="legal-notice">
        请说明涉及的功能、记录位置与您的具体诉求。请勿提交密码、短信验证码或与请求无关的敏感资料；侵权投诉可提供权利说明及必要依据。
      </div>
      {!live && (
        <p className="legal-notice">
          无需登录也可提交，将以匿名方式记录。涉及账号资料的请求可能需要另行核验身份；若需关联账号并查看历史，可先
          <Link to="/login">登录</Link>。
        </p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (submission.isPending || !content.trim()) return;
          setReceipt("");
          try {
            const result = await submission.mutateAsync({
              category,
              content: content.trim(),
            });
            setReceipt(result.id);
            setContent("");
          } catch {
            /* Retry keeps the same submission key. */
          }
        }}
      >
        <fieldset disabled={submission.isPending}>
          <legend>提交请求</legend>
          <label className="field">
            请求类型
            <select
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as typeof category)
              }
            >
              <option value="PRIVACY">隐私与个人信息</option>
              <option value="CONTENT">内容纠错与侵权投诉</option>
              <option value="OTHER">其他服务问题</option>
            </select>
          </label>
          <label className="field">
            请求说明
            <textarea
              required
              maxLength={3000}
              rows={5}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="请描述问题及希望我们采取的处理措施"
            />
          </label>
          <button
            className="btn primary"
            disabled={submission.isPending || !content.trim()}
          >
            {submission.isPending ? "正在提交…" : "提交请求"}
          </button>
        </fieldset>
      </form>
      {submission.isError && <ErrorState error={submission.error} />}
      {receipt && (
        <p className="legal-notice" role="status">
          请求已提交，编号：{receipt}。
          {live ? "可在下方查看处理状态及回复。" : "请保存编号，以便后续沟通。"}
        </p>
      )}
      {live && (
        <section>
          <h2>我的请求</h2>
          {records.isPending ? (
            <Loading />
          ) : records.isError ? (
            <ErrorState
              error={records.error}
              retry={() => void records.refetch()}
            />
          ) : !records.data?.items.length ? (
            <p className="muted">暂无请求记录</p>
          ) : (
            records.data.items.map((row) => (
              <article className="legal-support-record" key={row.id}>
                <div>
                  <strong>{categoryLabel(row.category)}</strong>
                  <span>{feedbackStatus[row.status] || row.status}</span>
                </div>
                <p>{row.content}</p>
                {row.reply && (
                  <p className="legal-support-reply">运营方回复：{row.reply}</p>
                )}
              </article>
            ))
          )}
          {(records.data?.total || 0) > 20 && (
            <p className="muted">当前显示最近20条请求。</p>
          )}
        </section>
      )}
    </div>
  );
}
