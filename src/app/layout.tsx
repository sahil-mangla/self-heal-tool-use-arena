import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Mono, Host_Grotesk } from "next/font/google";
import "./globals.css";

const hostGrotesk = Host_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-host-grotesk",
  display: "swap",
});

const atkinsonMono = Atkinson_Hyperlegible_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-atkinson-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Self-Healing Tool-Use Arena",
  description:
    "Zero-login benchmark console: run messy OpenAPI and MCP tool schemas, inspect parameter failures, emit safe auto-patch diffs, and verify pass-rate delta.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${hostGrotesk.variable} ${atkinsonMono.variable}`}>
      <body className="bg-paper text-ink min-h-screen">{children}</body>
    </html>
  );
}
