import { Sparkles } from 'lucide-react';
import { AI_CONTENT_NOTICE, AI_CONTENT_HINT } from '../../features/legal/aiDisclosure';
import './AIContentNotice.css';

export default function AIContentNotice({ compact = false }: { compact?: boolean }) {
  return (
    <aside
      className={`ai-content-notice${compact ? ' ai-content-notice--compact' : ''}`}
      role="note"
      aria-label="AI生成内容提示"
    >
      <Sparkles size={18} aria-hidden="true" />
      <div>
        <strong>{AI_CONTENT_NOTICE}</strong>
        {!compact && <p>{AI_CONTENT_HINT}</p>}
      </div>
    </aside>
  );
}
