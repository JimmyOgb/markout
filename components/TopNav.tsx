'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';

const WalletMultiButton = dynamic(
  async () => (await import('@solana/wallet-adapter-react-ui')).WalletMultiButton,
  { ssr: false }
);

interface TopNavProps {
  showWallet?: boolean;
}

const NAV_LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/app', label: 'Workspace' },
  { href: '/proof', label: 'Feed Proof' },
];

export function TopNav({ showWallet = false }: TopNavProps) {
  const pathname = usePathname();

  return (
    <header className="border-b border-[#222730] bg-[#13161B]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="flex h-8 w-8 items-center justify-center rounded border border-[#14B8A6]/40 bg-[#14B8A6]/10 font-mono text-sm font-bold text-[#14B8A6] transition-colors group-hover:border-[#14B8A6]">
              M
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold tracking-widest text-[#F3F4F6]">
                  MARKOUT
                </span>
                <span className="hidden sm:inline-block rounded border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#14B8A6]">
                  EXECUTION ANALYTICS
                </span>
              </div>
              <p className="hidden md:block font-mono text-[11px] text-[#9CA3AF]">
                Solana LP Carry · Toxic Flow Audit · Jupiter V2 Markout
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-1 rounded-md border border-[#222730] bg-[#0D0F12] p-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                    active
                      ? 'bg-[#14B8A6]/15 text-[#14B8A6] font-semibold'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-block rounded border border-[#222730] bg-[#0D0F12] px-2.5 py-1 font-mono text-[11px] text-[#14B8A6]">
            Data by CoinGecko API
          </span>
          {showWallet ? (
            <WalletMultiButton />
          ) : (
            <Link
              href="/app"
              className="rounded border border-[#14B8A6]/40 bg-[#14B8A6]/15 px-3 py-1.5 font-mono text-xs font-semibold text-[#14B8A6] transition-colors hover:bg-[#14B8A6]/25"
            >
              Open Desk →
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
