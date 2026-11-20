import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Job Hunter Agent for Nouhaila El Mouhadeb",
  description:
    "A personal workspace for discovering, evaluating and preparing your next marketing internship. Every application stays in your control.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
