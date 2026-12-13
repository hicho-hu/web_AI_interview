import { useRef, useState } from "react";
import { App, Modal } from "antd";
import { Phone } from "lucide-react";
import { api } from "../../services/api";
import { useSession } from "../../stores/session";
import { queryClient } from "../../app/query";
import { randomUUID } from "../../utils/uuid";
import { ErrorState } from "../../components/common/ui";
import { useSMSCode } from "./useSMSCode";

type Action = "BIND_PHONE" | "CHANGE_PHONE" | "RESET_PASSWORD";
export default function PhoneSecurity() {
  const { user, login } = useSession();
  const [action, setAction] = useState<Action | null>(null);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [oldCode, setOldCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const target = useSMSCode(
    action || "BIND_PHONE",
    action !== "RESET_PASSWORD",
  );
  const current = useSMSCode("CHANGE_PHONE", true, "CURRENT");
  const operation = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );
  const { message } = App.useApp();
  function open(value: Action) {
    setAction(value);
    setPhone(value === "RESET_PASSWORD" ? user?.login_phone || "" : "");
    setCode("");
    setOldCode("");
    setPassword("");
    setConfirmation("");
    setError(null);
  }
  async function send(old = false) {
    setError(null);
    try {
      await (old ? current : target).send(
        old ? user?.login_phone || "" : phone,
      );
    } catch (value) {
      setError(value);
    }
  }
  async function submit() {
    if (busy || !action) return;
    setError(null);
    if (
      !target.validFor(phone) ||
      (action === "CHANGE_PHONE" && !current.validFor(user?.login_phone || ""))
    ) {
      setError(new Error("请获取当前操作需要的有效短信验证码"));
      return;
    }
    if (action === "RESET_PASSWORD" && password !== confirmation) {
      setError(new Error("两次输入的新密码不一致"));
      return;
    }
    const proof = {
      phone: phone.trim().replace(/^\+86/, ""),
      challenge_id: target.challengeId,
      code,
    };
    const payload =
      action === "CHANGE_PHONE"
        ? {
            ...proof,
            current_challenge_id: current.challengeId,
            current_code: oldCode,
          }
        : action === "RESET_PASSWORD"
          ? { ...proof, new_password: password }
          : proof;
    const fingerprint = JSON.stringify([action, payload]);
    if (operation.current?.fingerprint !== fingerprint)
      operation.current = { fingerprint, key: randomUUID() };
    setBusy(true);
    try {
      const result = await api.phoneSecurity(
        action,
        payload,
        operation.current!.key,
      );
      login(result.access_token, result.user, "live");
      queryClient.setQueryData(["me"], result.user);
      target.clear();
      current.clear();
      operation.current = undefined;
      setAction(null);
      message.success(
        action === "CHANGE_PHONE"
          ? "登录手机号已修改"
          : action === "RESET_PASSWORD"
            ? "登录密码已更新"
            : "登录手机号已验证并绑定",
      );
    } catch (value) {
      setError(value);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="account-setting-group phone-security">
      <h3>
        <Phone size={17} /> 登录手机号
      </h3>
      <p>
        {user?.phone_verified && user.login_phone ? (
          <>
            <strong>{user.login_phone}</strong>{" "}
            <span className="tag green">已验证</span>
          </>
        ) : (
          "尚未绑定登录手机号"
        )}
      </p>
      <div className="phone-auth-links">
        {user?.phone_verified ? (
          <>
            <button
              className="btn secondary small"
              onClick={() => open("CHANGE_PHONE")}
            >
              修改登录手机号
            </button>
            <button
              className="btn secondary small"
              onClick={() => open("RESET_PASSWORD")}
            >
              {user.has_phone_password ? "重置登录密码" : "设置登录密码"}
            </button>
          </>
        ) : (
          <button
            className="btn secondary small"
            onClick={() => open("BIND_PHONE")}
          >
            绑定登录手机号
          </button>
        )}
      </div>
      <Modal
        title={
          action === "CHANGE_PHONE"
            ? "修改登录手机号"
            : action === "RESET_PASSWORD"
              ? "设置或重置登录密码"
              : "绑定登录手机号"
        }
        open={!!action}
        onCancel={() => setAction(null)}
        closable={!busy}
        maskClosable={!busy}
        confirmLoading={busy}
        onOk={() => document.getElementById("phone-security-submit")?.click()}
        destroyOnHidden
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {action === "CHANGE_PHONE" && (
            <>
              <p>当前手机号：{user?.login_phone}</p>
              <label className="field">
                原手机号验证码
                <div className="sms-code-row">
                  <input
                    aria-label="原手机号验证码"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={oldCode}
                    onChange={(e) => setOldCode(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn secondary small"
                    disabled={busy || current.sending || current.remaining > 0}
                    onClick={() => void send(true)}
                  >
                    {current.sending
                      ? "正在发送…"
                      : current.remaining
                        ? `${current.remaining} 秒后重发`
                        : "验证原手机号"}
                  </button>
                </div>
              </label>
            </>
          )}
          <label className="field">
            {action === "CHANGE_PHONE" ? "新手机号" : "登录手机号"}
            <input
              type="tel"
              required
              maxLength={14}
              readOnly={action === "RESET_PASSWORD"}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="field">
            {action === "CHANGE_PHONE" ? "新手机号验证码" : "手机验证码"}
            <div className="sms-code-row">
              <input
                aria-label={
                  action === "CHANGE_PHONE" ? "新手机号验证码" : "手机验证码"
                }
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button
                type="button"
                className="btn secondary small"
                disabled={busy || target.sending || target.remaining > 0}
                onClick={() => void send()}
              >
                {target.sending
                  ? "正在发送…"
                  : target.remaining
                    ? `${target.remaining} 秒后重发`
                    : "获取手机验证码"}
              </button>
            </div>
          </label>
          {target.message && <p className="muted">{target.message}</p>}
          {action === "RESET_PASSWORD" && (
            <>
              <label className="field">
                新登录密码
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label className="field">
                再次确认密码
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                />
              </label>
            </>
          )}
          {error !== null && <ErrorState error={error} />}
          <button
            id="phone-security-submit"
            className="visually-hidden"
            type="submit"
            disabled={busy}
          >
            提交手机号验证
          </button>
        </form>
      </Modal>
    </div>
  );
}
