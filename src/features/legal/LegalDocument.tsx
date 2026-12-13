import { Link } from "react-router-dom";
import { legalDocuments, operator, type LegalKind } from "./content";
export default function LegalDocument({ kind }: { kind: LegalKind }) {
  const document = legalDocuments[kind];
  return (
    <article className="legal-document">
      <p>{document.summary}</p>
      <div className="legal-notice">{document.notice}</div>
      {document.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </section>
      ))}
      {kind === "privacy" && (
        <section>
          <h2>第三方服务官方说明</h2>
          <ul className="legal-source-links">
            <li>
              <a
                href="https://help.aliyun.com/zh/model-studio/privacy-notice"
                target="_blank"
                rel="noopener noreferrer"
              >
                阿里云百炼隐私说明（AI分析、语音处理）
              </a>
            </li>
            <li>
              <a
                href="https://www.aliyun.com/product/sms"
                target="_blank"
                rel="noopener noreferrer"
              >
                阿里云短信服务（手机号验证）
              </a>
            </li>
            <li>
              <a
                href="https://www.aliyun.com/product/oss"
                target="_blank"
                rel="noopener noreferrer"
              >
                阿里云对象存储OSS（上传文件存储）
              </a>
            </li>
          </ul>
        </section>
      )}
      <div className="legal-contact">
        <strong>{operator}</strong>
        <p>
          需要提交意见、侵权投诉或个人信息请求？
          <Link to="/support">联系运营方</Link>，或前往
          <Link to="/profile">个人中心</Link>管理资料与授权。
        </p>
      </div>
    </article>
  );
}
