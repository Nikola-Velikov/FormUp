"use client";
import { X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

export function Card({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <section className={`card ${className}`} style={style}>
      {children}
    </section>
  );
}
export function CardHead({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="card-head">
      <h3>{title}</h3>
      {action}
    </div>
  );
}
export function Progress({ value }: { value: number }) {
  return (
    <div className="progress" aria-label={`${Math.round(value)} процента`}>
      <i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
export function PageIntro({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-intro">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div style={{ textAlign: "center", padding: "45px 18px" }}>
      <div className="brand-mark" style={{ margin: "0 auto 17px" }}>
        F
      </div>
      <h3>{title}</h3>
      <p
        className="muted"
        style={{ maxWidth: 440, margin: "8px auto 20px", lineHeight: 1.6 }}
      >
        {body}
      </p>
      {action}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="card-head">
          <h3>{title}</h3>
          <button className="icon-btn" aria-label="Затвори" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export const formatNumber = (n: number) =>
  new Intl.NumberFormat("bg-BG").format(Math.round(n));
