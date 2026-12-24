import { useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { App } from "antd";
import { ArrowRight, ChevronDown } from "lucide-react";
import { api } from "../../services/api";
import { randomUUID } from "../../utils/uuid";
import { ErrorState } from "../../components/common/ui";
import type { LoginResult, SMSPurpose } from "../../types/domain";
import { useSMSCode } from "./useSMSCode";

export type PhoneAuthMode =
  "LOGIN" | "PASSWORD" | "REGISTER" | "RESET_PASSWORD";
type Mode = PhoneAuthMode;
export default function PhoneAuth({
  agreed,
  agreement,
  onComplete,
  onBusy,
  onModeChange,
  allowRegistration = true,
}: {
  agreed: boolean;
  allowRegistration?: boolean;
  agreement: ReactNode;
  onComplete: (value: LoginResult) => Promise<void>;
  onBusy: (value: boolean) => void;
  onModeChange: (value: Mode) => void;
}) {
  const [mode, setMode] = useState<Mode>("LOGIN");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [nickname, setNickname] = useState("");
  const [params] = useSearchParams();
  const [invite, setInvite] = useState(params.get("invite") || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { message } = App.useApp();
  const methods = useQuery({
    queryKey: ["auth-methods"],
    queryFn: api.authMethods,
    retry: false,
  });
  const purpose: SMSPurpose =
    mode === "REGISTER"
      ? "REGISTER"
      : mode === "RESET_PASSWORD"
        ? "RESET_PASSWORD"
        : "LOGIN";
  const verification = useSMSCode(purpose);
  const operation = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );
  const available = mode === "PASSWORD" || !!methods.data?.purposes[purpose];
  function choose(value: Mode) {
    setMode(value);
    onModeChange(value);
    setError(null);
    setCode("");
    setPassword("");
    setConfirmation("");
  }
  async function send() {
    if (!agreed) {
      message.warning("请先阅读并同意用户协议与隐私政策");
      return;
    }
    setError(null);
    try {
      await verification.send(phone);
    } catch (value) {
      setError(value);
    }
  }
  async function submit() {
    if (busy) return;
    setError(null);
    if (!agreed) {
      message.warning("请先阅读并同意用户协议与隐私政策");
      return;
    }
    if (mode !== "PASSWORD" && !verification.validFor(phone)) {
      setError(new Error("请先为当前手机号获取有效验证码"));
      return;
    }
    if (
      (mode === "REGISTER" || mode === "RESET_PASSWORD") &&
      password !== confirmation
    ) {
      setError(new Error("两次输入的密码不一致"));
      return;
    }
    const proof = {
      phone: phone.trim().replace(/^\+86/, ""),
      challenge_id: verification.challengeId,
      code,
    };
    const payload =
      mode === "REGISTER"
        ? {
            ...proof,
            password,
            nickname: nickname.trim() || "面试练习者",
            agreed: true,
            invite_code: invite.trim() || undefined,
            promotion_code: params.get("promotion") || undefined,
          }
        : mode === "RESET_PASSWORD"
          ? { ...proof, new_password: password }
          : mode === "PASSWORD"
            ? { phone: proof.phone, password, agreed: true }
            : { ...proof, agreed: true };
    const fingerprint = JSON.stringify([mode, payload]);
    if (operation.current?.fingerprint !== fingerprint)
      operation.current = { fingerprint, key: randomUUID() };
    setBusy(true);
    onBusy(true);
    try {
      const result = await api.phoneAuth(mode, payload, operation.current!.key);
      await onComplete(result);
      verification.clear();
      operation.current = undefined;
    } catch (value) {
      setError(value);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <form
      className={`phone-auth-form ${mode === "REGISTER" ? "phone-auth-form--register" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {methods.isError && (
        <ErrorState
          error={methods.error}
          retry={() => void methods.refetch()}
        />
      )}
      {!methods.isPending && !methods.isError && !available && (
        <p className="info-banner">当前短信业务暂未开放，请稍后重试。</p>
      )}
      <label className="field">
        手机号
        <input
          type="tel"
          required
          autoComplete="tel-national"
          maxLength={14}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="请输入中国大陆手机号"
        />
      </label>
      {mode !== "PASSWORD" && (
        <>
          <label className="field">
            短信验证码
            <div className="sms-code-row">
              <input
                aria-label="短信验证码"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button
                type="button"
                className="btn secondary small"
                disabled={
                  busy ||
                  verification.sending ||
                  verification.remaining > 0 ||
                  !available
                }
                onClick={() => void send()}
              >
                {verification.sending
                  ? "正在发送…"
                  : verification.remaining
                    ? `${verification.remaining} 秒后重发`
                    : "获取验证码"}
              </button>
            </div>
          </label>
          {verification.message && (
            <p className="muted" role="status">
              {verification.message}
            </p>
          )}
        </>
      )}
      {mode !== "LOGIN" && (
        <div
          className={
            mode === "REGISTER" || mode === "RESET_PASSWORD"
              ? "phone-auth-password-grid"
              : "phone-auth-password-stack"
          }
        >
          <label className="field">
            {mode === "PASSWORD" ? "登录密码" : "设置新密码"}
            <input
              type="password"
              required
              minLength={mode === "PASSWORD" ? 1 : 10}
              maxLength={128}
              autoComplete={
                mode === "PASSWORD" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "PASSWORD" ? "请输入登录密码" : "至少10位"}
            />
          </label>
          {(mode === "REGISTER" || mode === "RESET_PASSWORD") && (
            <label className="field">
              确认新密码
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
          )}
        </div>
      )}
      {mode === "REGISTER" && (
        <details className="phone-auth-optional">
          <summary>
            <span>
              昵称与邀请码 <span className="optional">选填</span>
            </span>
            {invite.trim() && (
              <span className="phone-auth-invite-note">已填邀请码</span>
            )}
            <ChevronDown size={15} />
          </summary>
          <div className="phone-auth-optional-fields">
            <label className="field">
              昵称
              <input
                autoComplete="nickname"
                maxLength={80}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="希望如何称呼你"
              />
            </label>
            <label className="field">
              邀请码
              <input
                maxLength={24}
                value={invite}
                onChange={(e) => setInvite(e.target.value)}
                placeholder="输入好友邀请码"
              />
            </label>
          </div>
        </details>
      )}
      {agreement}
      <button
        className="btn primary full"
        disabled={busy || !agreed || !available || verification.sending}
      >
        {busy
          ? "正在处理…"
          : mode === "REGISTER"
            ? "验证并注册"
            : mode === "RESET_PASSWORD"
              ? "重置密码并登录"
              : "登录"}
        <ArrowRight size={18} />
      </button>
      <div className="phone-auth-links">
        {mode !== "LOGIN" && (
          <button
            className="text-link"
            type="button"
            disabled={busy || verification.sending}
            onClick={() => choose("LOGIN")}
          >
            {mode === "REGISTER" ? "已有账号？去登录" : "验证码登录"}
          </button>
        )}
        {mode === "LOGIN" && (
          <button
            className="text-link"
            type="button"
            disabled={busy || verification.sending}
            onClick={() => choose("PASSWORD")}
          >
            密码登录
          </button>
        )}
        {allowRegistration && mode !== "REGISTER" && (
          <button
            className="text-link"
            type="button"
            disabled={busy || verification.sending}
            onClick={() => choose("REGISTER")}
          >
            注册账号
          </button>
        )}
        {mode !== "RESET_PASSWORD" && mode !== "REGISTER" && (
          <button
            className="text-link"
            type="button"
            disabled={busy || verification.sending}
            onClick={() => choose("RESET_PASSWORD")}
          >
            忘记密码
          </button>
        )}
      </div>
      {error !== null && <ErrorState error={error} />}
    </form>
  );
}
