import './ProductLogo.css';

export const PRODUCT_LOGO_URL = '/brand/tiantian-ai-interview.png';

export default function ProductLogo({
  alt = '天天AI面试',
  className = '',
}: {
  alt?: string;
  className?: string;
}) {
  return (
    <img
      className={`product-logo ${className}`}
      src={PRODUCT_LOGO_URL}
      alt={alt}
      width={144}
      height={144}
      decoding="async"
    />
  );
}
