import { useRef, useState } from "react";
import { App, Modal, Tabs } from "antd";
import { ArrowRight, Check, FlaskConical, Gift, Sparkles } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Brand } from "../components/layout/Shell";
import { api, devLoginEnabled } from "../services/api";
import { useSession } from "../stores/session";
import { ErrorState } from "../components/common/ui";
import { queryClient } from "../app/query";

import LegalDocument from "../features/legal/LegalDocument";
import LegalFooter from "../components/common/LegalFooter";
import IcpRecord from "../components/common/IcpRecord";
import { legalDocuments, type LegalKind } from "../features/legal/content";
import PhoneAuth, { type PhoneAuthMode } from "../features/accounts/PhoneAuth";
import type { LoginResult } from "../types/domain";

export default function Login() {
  const [entry, setEntry] = useState("phone");
  const [authMode, setAuthMode] = useState<PhoneAuthMode>("LOGIN");
  const registering = authMode === "REGISTER";
  const introVideo = useRef<HTMLVideoElement>(null);
  const [agreed, setAgreed] = useState(false);
  const [identity, setIdentity] = useState("");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [policy, setPolicy] = useState<LegalKind | null>(null);
  const { token, login, clear } = useSession();
  const navigate = useNavigate();
  const requestedReturn = new URLSearchParams(window.location.search).get("returnTo") || "";
  const returnPath = /^\/shared\/[A-Za-z0-9_-]{24}$/.test(requestedReturn) ? requestedReturn : "/dashboard";
  const { message } = App.useApp();
  if (token && !busy) return <Navigate to={returnPath} replace />;
  async function completePhoneLogin(result: LoginResult) {
    queryClient.clear();
    login(result.access_token, result.user, "live");
    try {
      await api.ensureConsents(["PRIVACY", "TERMS", "AI_PROCESSING"]);
      navigate(returnPath, { replace: true });
    } catch (error) {
      clear();
      throw error;
    }
  }
  async function enter(demo: boolean) {
    if (import.meta.env.PROD || busy) return;
    if (!agreed) {
      void message.warning("请先阅读并同意用户协议与隐私政策");
      return;
    }
    if (!demo && !identity.trim()) {
      void message.warning("请输入体验账号标识");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = demo
        ? api.demoLogin()
        : await api.login(identity.trim(), nickname.trim() || "面试练习者");
      queryClient.clear();
      login(result.access_token, result.user, demo ? "demo" : "live");
      await api.ensureConsents(["PRIVACY", "TERMS", "AI_PROCESSING"]);
      navigate(returnPath, { replace: true });
    } catch (e) {
      clear();
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  const agreement = (
    <label className="agreement auth-form-agreement">
      <input
        type="checkbox"
        checked={agreed}
        onChange={(e) => setAgreed(e.target.checked)}
      />
      <span>
        我已阅读并同意
        <button onClick={() => setPolicy("terms")} type="button">
          用户协议
        </button>
        和
        <button onClick={() => setPolicy("privacy")} type="button">
          隐私政策
        </button>
        ，同意必要的 AI 内容分析。
      </span>
    </label>
  );
  return (
    <div
      className={`login-page ${entry === "phone" && registering ? "login-page--register" : ""}`}
    >
      <section className="login-story">
        <Brand />
        <div className="login-story-content">
          <span className="pill">
            <Sparkles size={14} />
            你的专属 AI 面试陪练
          </span>
          <figure className="login-intro-video">
            <video
              ref={introVideo}
              controls
              playsInline
              preload="metadata"
              poster="/media/ai-interview-intro-v5-poster.jpg"
              aria-label="天天AI面试介绍视频"
            >
              <source src="/media/ai-interview-intro-v5.mp4" type="video/mp4" />
              你的浏览器暂不支持视频播放，可直接开始面试体验。
            </video>
            <figcaption>了解 天天AI面试</figcaption>
          </figure>
          <h1>
            下一次面试，
            <br />
            从容开场。
          </h1>
          <p>练习真实面试，获得针对性反馈。</p>
          <div className="login-features">
            {["岗位定制", "动态追问", "面试复盘"].map((t) => (
              <span key={t}>
                <Check size={16} />
                {t}
              </span>
            ))}
          </div>
        </div>
        <small className="login-copyright">
          天天AI面试 · PREPARE WITH CONFIDENCE
        </small>
      </section>
      <section id="main-content" className="login-form-side">
        <div className="login-form">
          <h2 id="auth-entry-heading">
            {entry === "experience"
              ? "体验账号"
              : {
                  LOGIN: "欢迎来到天天AI面试",
                  REGISTER: "创建你的账号",
                  PASSWORD: "密码登录",
                  RESET_PASSWORD: "找回登录密码",
                }[authMode]}
          </h2>
          {(entry === "experience" || authMode !== "RESET_PASSWORD") && (
            <div className="login-welcome-bonus">
              <span className="login-bonus-icon">
                <Gift size={21} />
              </span>
              <div>
                <strong>
                  注册即送 <b>3</b> 次通用面试权益
                </strong>
                <p>新用户专享，文字、语音、视频面试通用</p>
              </div>
            </div>
          )}
          <Tabs
            activeKey={entry}
            onChange={setEntry}
            items={[
              {
                key: "phone",
                label: "手机号登录",
                disabled: busy,
                children: (
                  <PhoneAuth
                    agreed={agreed}
                    agreement={agreement}
                    onComplete={completePhoneLogin}
                    onBusy={setBusy}
                    onModeChange={(value) => {
                      setAuthMode(value);
                      if (value === "REGISTER") introVideo.current?.pause();
                    }}
                  />
                ),
              },
              ...(import.meta.env.DEV ? [{
                key: "experience",
                label: "体验账号",
                disabled: busy,
                children: (
                  <>
                    <div aria-labelledby="auth-entry-heading">
                      {devLoginEnabled ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void enter(false);
                          }}
                        >
                          <div className="dev-notice">
                            <FlaskConical size={17} />
                            <span>体验账号 · 记录保存到服务器</span>
                          </div>
                          <div className="experience-fields">
                            <label className="field">
                              体验账号标识
                              <input
                                autoComplete="username"
                                required
                                maxLength={100}
                                value={identity}
                                onChange={(e) => setIdentity(e.target.value)}
                                placeholder="例如：my-interview-account"
                              />
                            </label>
                            <label className="field">
                              你的称呼<span className="optional">选填</span>
                              <input
                                autoComplete="nickname"
                                maxLength={80}
                                value={nickname}
                                onChange={(e) => setNickname(e.target.value)}
                                placeholder="希望面试官如何称呼你？"
                              />
                            </label>
                          </div>
                          {agreement}
                          <button
                            className="btn primary full"
                            disabled={busy || !agreed}
                          >
                            {busy ? "正在进入…" : "进入我的练习空间"}
                            <ArrowRight size={18} />
                          </button>
                        </form>
                      ) : (
                        <>
                          {agreement}
                          <p className="production-login-note">
                            可直接体验文字面试演示。
                          </p>
                        </>
                      )}
                      <div className="login-divider">
                        <span>先感受一下</span>
                      </div>
                      <button
                        className="btn secondary full"
                        disabled={busy || !agreed}
                        onClick={() => void enter(true)}
                      >
                        <Sparkles size={17} />
                        体验文字面试演示
                        <ArrowRight size={17} />
                      </button>
                      <p className="demo-login-note">
                        仅在当前浏览器保存演示记录。
                      </p>
                      {error !== null && <ErrorState error={error} />}
                    </div>
                  </>
                ),
              }] : []),
            ]}
          />
          <LegalFooter compact showRegistration={false} />
        </div>
      </section>
      <div className="login-site-registration"><IcpRecord /></div>
      <Modal
        title={policy ? legalDocuments[policy].title : ""}
        open={!!policy}
        width={760}
        onCancel={() => setPolicy(null)}
        footer={
          <div className="legal-modal-actions">
            {policy && (
              <Link
                className="text-link"
                to={`/${policy}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                在新窗口完整阅读
              </Link>
            )}
            <button
              type="button"
              className="btn primary"
              onClick={() => setPolicy(null)}
            >
              已阅读
            </button>
          </div>
        }
      >
        <div className="legal-modal-body">
          {policy && <LegalDocument kind={policy} />}
        </div>
      </Modal>
    </div>
  );
}
