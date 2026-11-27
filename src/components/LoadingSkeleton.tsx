export function LoadingSkeleton({
  count = 3,
  compact = false,
  label = "İçerik yükleniyor",
}: {
  count?: number;
  compact?: boolean;
  label?: string;
}) {
  return (
    <div
      className={`skeleton-list ${compact ? "skeleton-list-compact" : ""}`}
      role="status"
      aria-label={label}
    >
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-card" key={index}>
          <span className="skeleton-block skeleton-avatar" />
          <span className="skeleton-copy">
            <i className="skeleton-block skeleton-line" />
            <i className="skeleton-block skeleton-line skeleton-line-short" />
          </span>
        </div>
      ))}
    </div>
  );
}
