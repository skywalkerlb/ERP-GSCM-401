interface Props {
  name: string;
  src: string | null;
  compact?: boolean;
}

export function ProductImage({ name, src, compact = false }: Props) {
  return (
    <div className={`shop-product-image${compact ? ' shop-product-image--compact' : ''}`}>
      {src ? <img src={src} alt={name} loading="lazy" /> : <span className="text-body-sm gz-muted">Photo coming soon</span>}
    </div>
  );
}
