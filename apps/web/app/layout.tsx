import "./globals.css";
import type { Metadata } from "next";
import { DashboardShell } from "../components/dashboard-shell";

export const metadata: Metadata = {
  title: "OC Firewall Console",
  description: "Configure SMTP/IMAP firewall rules and quarantine behavior",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <DashboardShell>{children}</DashboardShell>
      </body>
    </html>
  );
}
