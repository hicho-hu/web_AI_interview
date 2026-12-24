import ProductLogo from '../components/common/ProductLogo';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import PhoneAuth from '../features/accounts/PhoneAuth';
import ResumeLibrary from '../features/resumes/ResumeLibrary';
import LegalFooter from '../components/common/LegalFooter';
import { useSession } from '../stores/session';
import { api } from '../services/api';
import { queryClient } from '../app/query';
import type { LoginResult } from '../types/domain';
import './ResumeImport.css';

export default function ResumeImport() {
  const [params] = useSearchParams();
  const expectedUid = params.get('expected_uid');
  const { token, user, mode, login, clear } = useSession();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState('');
  const live = !!token && !!user && mode === 'live';
  const matches = live && (!expectedUid || expectedUid === user.uid);

  async function complete(result: LoginResult) {
    queryClient.clear();
    login(result.access_token, result.user, 'live');
    try {
      await api.ensureConsents(['PRIVACY', 'TERMS', 'AI_PROCESSING']);
    } catch (error) {
      clear();
      throw error;
    }
  }
  function switchAccount() {
    clear();
    queryClient.clear();
    setUploaded('');
    setAgreed(false);
  }
  const agreement = (
    <label className="agreement auth-form-agreement">
      <input
        type="checkbox"
        checked={agreed}
        disabled={busy}
        onChange={(event) => setAgreed(event.target.checked)}
      />
      <span>
        我已阅读并同意{' '}
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          用户协议
        </a>{' '}
        与{' '}
        <a href="/privacy" target="_blank" rel="noopener noreferrer">
          隐私政策
        </a>
        ，同意必要的 AI 内容分析。
      </span>
    </label>
  );
  return (
    <main id="main-content" className="resume-import-page">
      <header className="resume-import-header">
        <span className="resume-import-icon">
          <ProductLogo alt="" />
        </span>
        <div>
          <small>天天AI面试</small>
          <h1>上传本地简历</h1>
        </div>
      </header>
      <p className="resume-import-description">从手机文件、下载或云盘中选择 PDF / DOCX 简历，最大 10 MB。</p>
      {!live ? (
        <section className="resume-import-panel">
          <h2>验证手机号</h2>
          <p className="muted">请使用小程序绑定的手机号登录，简历将保存到同一账号。</p>
          <PhoneAuth
            agreed={agreed}
            agreement={agreement}
            onComplete={complete}
            onBusy={setBusy}
            onModeChange={() => {}}
            allowRegistration={false}
          />
        </section>
      ) : !matches ? (
        <section className="resume-import-panel" role="alert">
          <h2>请切换到小程序账号</h2>
          <p>当前网页账号与小程序账号不同。请使用小程序绑定的手机号重新登录后上传。</p>
          <button className="btn primary full" onClick={switchAccount}>
            切换手机号登录
          </button>
        </section>
      ) : (
        <section className="resume-import-panel">
          <div className="resume-import-account">
            <span>当前账号：{user.nickname}</span>
            <button className="text-link" disabled={busy} onClick={switchAccount}>
              切换账号
            </button>
          </div>
          {uploaded && (
            <div className="resume-import-success" role="status">
              <CheckCircle2 size={21} />
              <div>
                <strong>简历已保存</strong>
                <p>{uploaded}</p>
                <p>点击顶部返回小程序，在简历库中即可查看。</p>
              </div>
            </div>
          )}
          <ResumeLibrary
            onBusy={setBusy}
            onUploaded={(record) => setUploaded(record.filename || '简历文件')}
          />
          <p className="resume-import-tip">上传完成后，点击顶部返回小程序，简历库会自动刷新。</p>
        </section>
      )}
      <LegalFooter compact />
    </main>
  );
}
