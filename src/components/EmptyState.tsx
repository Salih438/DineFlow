import type { ReactNode } from "react";

export function EmptyState({
  icon,
  title,
  description,
  className = "",
}: {
  icon: ReactNode;
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <div className={`app-empty-state ${className}`}>
      <span className="app-empty-icon" aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}
