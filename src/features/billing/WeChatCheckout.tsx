import { useEffect, useRef, useState } from "react";
import { QRCode, Spin } from "antd";
import { api } from "../../services/api";
import type { BillingOrder } from "../../types/domain";
import { ErrorState } from "../../components/common/ui";

export default function WeChatCheckout({ orderId, onPaid, onClosed, onPrepared }: {
  onPrepared?: (order: BillingOrder) => void;
  orderId: string; onPaid: (order: BillingOrder) => void | Promise<void>;
  onClosed: (order: BillingOrder) => void | Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [expires, setExpires] = useState(0);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const callbacks = useRef({ onPaid, onClosed, onPrepared });
  callbacks.current = { onPaid, onClosed, onPrepared };
  const live = useRef(false);
  const checking = useRef(false);
  const finished = useRef(false);
  async function accept(order: BillingOrder) {
    if (!live.current || finished.current) return;
    if (order.status === "PAID" || order.status === "CANCELLED") {
      finished.current = true;
      await (order.status === "PAID" ? callbacks.current.onPaid(order) : callbacks.current.onClosed(order));
    }
  }
  async function query() {
    if (checking.current || finished.current || !live.current) return;
    checking.current = true;
    try { const result = await api.wechatQuery(orderId); if (live.current) setError(null); await accept(result); }
    catch (failure) { if (live.current) setError(failure); }
    finally { checking.current = false; }
  }
  useEffect(() => {
    let active = true;
    live.current = true; finished.current = false;
    setCode(""); setError(null); setExpired(false);
    void api.wechatPay(orderId).then(async result => {
      if (!active) return;
      if (result.status === "PAID" && result.order) { await accept(result.order); return; }
      if (result.order) callbacks.current.onPrepared?.(result.order);
      if (!result.code_url || !result.expires_at) throw new Error("未取得微信支付二维码，请重试原订单。");
      setCode(result.code_url); setExpires(Date.parse(result.expires_at));
    }).catch(failure => { if (active) setError(failure); });
    const timer = window.setInterval(() => { void query(); }, 4000);
    return () => { active = false; live.current = false; window.clearInterval(timer); };
  }, [orderId, retry]);
  useEffect(() => {
    const timer = window.setInterval(() => setExpired(Boolean(expires && Date.now() >= expires)), 1000);
    return () => window.clearInterval(timer);
  }, [expires]);
  async function close() {
    if (busy) return;
    setBusy(true);
    try { await accept(await api.wechatClose(orderId)); }
    catch (failure) { if (live.current) setError(failure); }
    finally { if (live.current) setBusy(false); }
  }
  return <section aria-label="微信扫码支付" style={{ textAlign: "center", padding: "16px 0" }}>
    <strong>请使用微信扫一扫付款</strong>
    {code ? <div style={{ display: "flex", justifyContent: "center", margin: "16px 0" }}>
      <QRCode value={code} size={200} status={expired ? "expired" : "active"} /></div> : !error ? <div style={{ padding: 24 }}><Spin /></div> : null}
    <p className="billing-payment-note" role="status">{expired ? "二维码已到期。请查询原订单结果，确认关闭后可重新下单。" : "支付后将自动确认到账。关闭此窗口仍可在购买记录继续支付。"}</p>
    <ErrorState error={error} />
    <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
      {!code && <button className="btn" disabled={busy} onClick={() => setRetry(v => v + 1)}>重试获取二维码</button>}
      <button className="btn" disabled={busy} onClick={() => void query()}>查询支付结果</button>
      <button className="btn" disabled={busy} onClick={() => void close()}>关闭此订单</button>
    </div>
  </section>;
}
