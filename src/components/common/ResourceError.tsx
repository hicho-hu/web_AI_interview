import { useErrorToast } from './useErrorToast';
export default function ResourceError() {
  useErrorToast('页面资源加载中断，请重新加载页面继续。');
  return <main className="fatal-error" role="alert"><h1>页面资源加载中断</h1><p>请重新加载页面继续，登录状态会保留。</p><button className="btn primary" onClick={() => window.location.reload()}>重新加载页面</button><a className="btn secondary" href="/dashboard">返回首页</a></main>;
}
