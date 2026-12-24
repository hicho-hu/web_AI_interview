import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";
import { Brand } from "../components/layout/Shell";
import LegalFooter from "../components/common/LegalFooter";
import LegalDocument from "../features/legal/LegalDocument";
import LegalSupport from "../features/legal/LegalSupport";
import {
  legalDocuments,
  operator,
  type LegalKind,
} from "../features/legal/content";
export default function LegalPage({ kind }: { kind: LegalKind | "support" }) {
  const title = kind === "support" ? "联系运营方" : legalDocuments[kind].title;
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · 天天AI面试`;
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, [title]);
  return (
    <div className="legal-page">
      <header className="legal-page-header">
        <Brand />
        <Link to="/dashboard">
          <ArrowLeft size={15} />
          返回天天AI面试
        </Link>
      </header>
      <main id="main-content" className="legal-page-main">
        <aside className="legal-page-nav" aria-label="法律文件导航">
          <span>
            <ShieldCheck size={16} />
            协议与声明
          </span>
          {(
            Object.entries(legalDocuments) as [LegalKind, { title: string }][]
          ).map(([key, value]) => (
            <Link
              key={key}
              to={`/${key}`}
              aria-current={key === kind ? "page" : undefined}
            >
              {value.title}
            </Link>
          ))}
          <Link
            to="/support"
            aria-current={kind === "support" ? "page" : undefined}
          >
            联系运营方
          </Link>
        </aside>
        <div className="legal-page-card">
          <span className="legal-page-eyebrow">
            <FileText size={15} />
            天天AI面试
          </span>
          <h1>{title}</h1>
          <p className="legal-operator">运营主体：{operator}</p>
          {kind === "support" ? (
            <LegalSupport />
          ) : (
            <LegalDocument kind={kind} />
          )}
        </div>
      </main>
      <LegalFooter />
    </div>
  );
}
