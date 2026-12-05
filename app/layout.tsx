import type { Metadata } from "next";
import "./globals.css";
import { SolanaWalletProvider } from "@/components/SolanaWalletProvider";

export const metadata: Metadata = {
  title: "MARKOUT — Solana LP Risk Planner & Execution-Quality Desk",
  description:
    "Institutional-grade cross-DEX LP risk simulation, wallet markout audit, and Jupiter V2 execution desk for Solana crypto & xStocks.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="min-h-full bg-[#0D0F12] text-[#F3F4F6] flex flex-col">
        <SolanaWalletProvider>{children}</SolanaWalletProvider>
      </body>
    </html>
  );
}
