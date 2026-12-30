import type { Interview } from '../../types/domain';
import { interviewLifetime } from './lifecycle';

export default function InterviewLifetime({ item }: { item: Interview }) {
  const text = interviewLifetime(item);
  return text ? (
    <p className="info-banner" role="note" aria-label="面试有效期">
      {text}
    </p>
  ) : null;
}
