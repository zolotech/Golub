"use client";

import { useEffect, useMemo, useState } from "react";
import { BEAR_BULL_CONTRACTS } from "@/lib/bear-bull";
import type { LeaderboardEntry } from "@/lib/leaderboard";
import type { WalletNames } from "@/lib/wallet-names";

type LeaderboardTableProps = {
  currentWallet: string;
  entries: LeaderboardEntry[];
};

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function WalletIdentity({ names, wallet }: { names?: WalletNames; wallet: string }) {
  const href = names?.profileLinked ? `/profile/${names.profileSlug ?? wallet}` : `https://opensea.io/${wallet}`;
  return (
    <a className="wallet-identity" href={href} rel={names?.profileLinked ? undefined : "noreferrer"} target={names?.profileLinked ? undefined : "_blank"}>
      {names?.profileAvatarUrl && <img alt="Profile NFT" src={names.profileAvatarUrl} />}
      {names?.profileName ? <strong>{names.profileName}</strong> : names?.ensName && <strong>{names.ensName}</strong>}
      {names?.profileLinked && <span>View profile</span>}
      {names?.openSeaName && <span>OpenSea: {names.openSeaName}</span>}
      <small>{shortAddress(wallet)}</small>
    </a>
  );
}

export function LeaderboardTable({ currentWallet, entries }: LeaderboardTableProps) {
  const [names, setNames] = useState<Record<string, WalletNames>>({});
  const wallets = useMemo(() => entries.map((entry) => entry.wallet), [entries]);
  const collection = BEAR_BULL_CONTRACTS[0];

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/leaderboard/names", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ wallets }),
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) return;
        const result = (await response.json()) as { names?: Record<string, WalletNames> };
        setNames(result.names ?? {});
      })
      .catch(() => null);

    return () => controller.abort();
  }, [wallets]);

  return (
    <table className="leaderboard-table leaderboard-table-collection">
      <thead><tr><th>Position</th><th>Wallet</th><th>{collection.name}</th><th>Points</th></tr></thead>
      <tbody>
        {entries.map((entry) => (
          <tr className={entry.wallet === currentWallet ? "current-holder-row" : undefined} key={entry.wallet}>
            <td>#{entry.rank.toLocaleString()}</td>
            <td><WalletIdentity names={names[entry.wallet]} wallet={entry.wallet} /></td>
            <td>{entry.collections[collection.id].owned.toLocaleString()}</td>
            <td className="leaderboard-points">{entry.totalPoints.toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
