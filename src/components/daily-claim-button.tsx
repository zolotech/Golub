"use client";

import { useState } from "react";

export function DailyClaimButton({ canClaim, enabled = true, streak }: { canClaim: boolean; enabled?: boolean; streak: number }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function claim() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/game/daily-claim", { method: "POST", credentials: "include" });
      const result = await response.json() as { error?: string; claimed?: boolean; rewardXp?: number; streak?: number };
      if (!response.ok) throw new Error(result.error ?? "Already claimed today.");
      setMessage(`+${result.rewardXp} XP · ${result.streak} day streak`);
      setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Claim failed.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="daily-claim-action">
    <div className="claim-streak-display"><span>Current streak</span><strong>{streak} day{streak === 1 ? "" : "s"}</strong></div>
    <button className="button primary" disabled={!enabled || !canClaim || busy} onClick={() => void claim()} type="button">
      {busy ? "Claiming..." : !enabled ? "Database required" : canClaim ? "Claim daily XP" : "Claimed today"}
    </button>
    {message && <span>{message}</span>}
  </div>;
}
