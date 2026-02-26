import type { ReactNode } from "react";

interface PageHeaderProps {
  kicker: string;
  title: string;
  description: string;
  actions?: ReactNode;
}

export function PageHeader({ kicker, title, description, actions }: PageHeaderProps) {
  return (
    <section className="panel bg-gradient-to-r from-slate-900 to-brand-700 text-white">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-200">{kicker}</p>
          <h2 className="mt-2 text-2xl font-semibold leading-tight md:text-3xl">{title}</h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-200 md:text-base">{description}</p>
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
    </section>
  );
}
