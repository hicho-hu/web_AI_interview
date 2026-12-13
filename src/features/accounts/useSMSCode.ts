import { useEffect, useRef, useState } from "react";
import { api } from "../../services/api";
import { ApiError } from "../../services/client";
import { useSession } from "../../stores/session";
import { randomUUID } from "../../utils/uuid";
import type { SMSPurpose } from "../../types/domain";

type Attempt = {
  key: string;
  phone: string;
  challenge_id?: string;
  expiresAt: number;
  resendAt: number;
  message?: string;
};
const normalize = (value: string) => value.trim().replace(/^\+86/, "");
function load(key: string): Attempt | null {
  try {
    const row = JSON.parse(sessionStorage.getItem(key) || "null");
    return row &&
      typeof row.key === "string" &&
      typeof row.phone === "string" &&
      row.expiresAt > Date.now()
      ? row
      : null;
  } catch {
    return null;
  }
}
function persist(key: string, value: Attempt | null) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    /* In-memory retry protection remains available. */
  }
}
export function useSMSCode(
  purpose: SMSPurpose,
  owner = false,
  role: "CURRENT" | "TARGET" = "TARGET",
) {
  const uid = useSession((s) => s.user?.id);
  const storageKey = `interview-sms:${owner ? uid || "owner" : "public"}:${purpose}:${role}`;
  const [attempt, setAttempt] = useState<Attempt | null>(() =>
    load(storageKey),
  );
  const [sending, setSending] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const current = useRef(attempt);
  const activeScope = useRef(storageKey);
  const busy = useRef(false);
  useEffect(() => {
    activeScope.current = storageKey;
    const row = load(storageKey);
    current.current = row;
    setAttempt(row);
    setClock(Date.now());
  }, [storageKey]);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  function save(value: Attempt | null) {
    current.current = value;
    setAttempt(value);
    persist(storageKey, value);
    setClock(Date.now());
  }
  async function send(phone: string) {
    if (busy.current) return;
    phone = normalize(phone);
    if (!/^1[3-9][0-9]{9}$/.test(phone))
      throw new Error("请输入有效的中国大陆手机号");
    const existing = current.current;
    if (existing?.phone === phone && existing.resendAt > Date.now())
      throw new Error("请稍后重新获取验证码");
    const saved =
      existing?.phone === phone &&
      !existing.challenge_id &&
      existing.expiresAt > Date.now()
        ? existing
        : {
            key: randomUUID(),
            phone,
            expiresAt: Date.now() + 300000,
            resendAt: 0,
          };
    save(saved);
    busy.current = true;
    setSending(true);
    const scope = storageKey;
    try {
      const result = await api.sendSMSCode(
        phone,
        purpose,
        saved.key,
        owner,
        role,
      );
      const next = {
        ...saved,
        challenge_id: result.challenge_id,
        expiresAt: Date.now() + result.expires_in * 1000,
        resendAt: Date.now() + result.resend_after * 1000,
        message: result.message,
      };
      persist(scope, next);
      if (activeScope.current === scope) save(next);
      return result;
    } catch (error) {
      // A lost network response must reuse the reserved send key, never create another billed send.
      if (
        error instanceof ApiError &&
        error.code !== "NETWORK_ERROR" &&
        error.status !== undefined
      ) {
        persist(scope, null);
        if (activeScope.current === scope) save(null);
      }
      throw error;
    } finally {
      busy.current = false;
      setSending(false);
    }
  }
  return {
    send,
    sending,
    destination: attempt?.phone || "",
    challengeId: attempt?.challenge_id || "",
    remaining: Math.max(
      0,
      Math.ceil(((attempt?.resendAt || 0) - clock) / 1000),
    ),
    validFor: (phone: string) =>
      !!attempt?.challenge_id &&
      attempt.phone === normalize(phone) &&
      attempt.expiresAt > clock,
    message: attempt?.message,
    clear: () => save(null),
  };
}
