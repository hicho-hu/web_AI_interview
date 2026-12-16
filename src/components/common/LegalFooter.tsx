import { Link } from "react-router-dom";
import IcpRecord from "./IcpRecord";
import { operator } from "../../features/legal/content";
export default function LegalFooter({
  compact = false,
  showRegistration = true,
}: {
  compact?: boolean;
  showRegistration?: boolean;
}) {
  return (
    <footer
      className={`legal-footer ${compact ? "legal-footer--compact" : ""}`}
    >
      <nav aria-label="协议与声明">
        <Link to="/terms" target="_blank" rel="noopener noreferrer">
          用户协议
        </Link>
        <Link to="/privacy" target="_blank" rel="noopener noreferrer">
          隐私政策
        </Link>
        <Link to="/disclaimer" target="_blank" rel="noopener noreferrer">
          免责声明与版权
        </Link>
        <Link to="/support" target="_blank" rel="noopener noreferrer">
          联系运营方
        </Link>
      </nav>
      <p>
        © {new Date().getFullYear()} {operator} 版权所有
      </p>
      {showRegistration && <p className="legal-footer-registration"><IcpRecord /></p>}
      {!compact && (
        <p>AI生成内容仅供面试练习参考，不构成招聘评价或录用承诺。</p>
      )}
    </footer>
  );
}
