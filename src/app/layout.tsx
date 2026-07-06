import "@rainbow-me/rainbowkit/styles.css";
import "./globals.css";
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { Providers } from "@/app/providers";
import { ErrorMonitor } from "@/components/error-monitor";
import { SiteNavigation } from "@/components/site-navigation";
import projectConfig from "../../project.config";

export const metadata: Metadata = {
  title: projectConfig.name,
  description: projectConfig.description,
  icons: { icon: projectConfig.logos.mark }
};

const themeStyle = {
  "--bg": projectConfig.theme.background,
  "--surface": projectConfig.theme.surface,
  "--surface-warm": projectConfig.theme.surfaceAlt,
  "--ink": projectConfig.theme.text,
  "--muted": projectConfig.theme.muted,
  "--line": projectConfig.theme.border,
  "--teal": projectConfig.theme.primary,
  "--teal-dark": projectConfig.theme.primarySoft,
  "--crimson": projectConfig.theme.secondary,
  "--gold": projectConfig.theme.accent
} as CSSProperties;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={themeStyle}>
        <Providers><ErrorMonitor /><SiteNavigation />{children}</Providers>
      </body>
    </html>
  );
}
