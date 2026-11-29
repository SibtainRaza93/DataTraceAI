import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';

export interface PagePlaceholderProps {
  title: string;
  description: string;
  children?: ReactNode;
}

/**
 * Shared placeholder layout for planned modules prior to feature implementation.
 */
export default function PagePlaceholder({
  title,
  description,
  children,
}: PagePlaceholderProps) {
  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-lg border border-border-default bg-surface p-6 shadow-xs">
        <div className="inline-flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">
          <Layers className="h-3.5 w-3.5" />
          <span>Planned Module Placeholder</span>
        </div>

        <h2 className="mt-3 text-xl font-semibold tracking-tight text-ink">
          {title}
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
          {description}
        </p>

        {children && <div className="mt-5">{children}</div>}

        <div className="mt-5 border-t border-border-default pt-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand transition-colors hover:text-brand-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Dashboard</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
