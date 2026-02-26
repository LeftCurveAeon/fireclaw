"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

interface NavItem {
  href: string;
  label: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: "Executive",
    items: [{ href: "/", label: "Command Center" }],
  },
  {
    title: "Configuration",
    items: [
      { href: "/settings/presets", label: "Preset Profiles" },
      { href: "/settings/custom", label: "Custom Settings" },
      { href: "/settings/database", label: "Database" },
    ],
  },
  {
    title: "Policy",
    items: [
      { href: "/policies/rules", label: "Rules" },
      { href: "/policies/blacklist", label: "Blacklist" },
    ],
  },
  {
    title: "Operations",
    items: [{ href: "/operations/quarantine", label: "Quarantine" }],
  },
];

const isActive = (pathname: string, href: string): boolean => {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname.startsWith(href);
};

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex max-w-[1600px] gap-4 px-4 py-4 lg:px-8 lg:py-6">
        <aside className="hidden w-72 shrink-0 rounded-2xl border border-slate-200 bg-white/95 p-5 shadow-panel lg:flex lg:flex-col">
          <div className="mb-8 flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-sm font-bold text-white">OF</div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Control Plane</p>
              <h1 className="text-lg font-semibold text-slate-900">OC Firewall</h1>
            </div>
          </div>

          <nav className="space-y-6">
            {navSections.map((section) => (
              <div key={section.title} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{section.title}</p>
                <div className="flex flex-col gap-1.5">
                  {section.items.map((item) => {
                    const active = isActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
                          active
                            ? "bg-brand-50 text-brand-700"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-panel sm:flex-row sm:items-center sm:justify-between lg:hidden">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">OC Firewall</p>
              <p className="text-lg font-semibold text-slate-900">Dashboard Navigation</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {navSections.flatMap((section) => section.items).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    isActive(pathname, item.href)
                      ? "bg-brand-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </header>

          <main className="space-y-5">{children}</main>
        </div>
      </div>
    </div>
  );
}
