"use client";

import { FormEvent, useState } from "react";
import { isEthereumAddress, shortAddress, type SecurityResult } from "@/lib/wallet-tools";

function scoreLabel(score: number): string {
  if (score >= 80) return "Low visible risk";
  if (score >= 60) return "Review recommended";
  return "High caution";
}

function formatDate(timestamp: string): string {
  const numericTimestamp = Number(timestamp);
  if (!Number.isFinite(numericTimestamp)) return "Unknown date";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(numericTimestamp * 1000));
}

export function WalletSecurityScanner() {
  const [walletAddress, setWalletAddress] = useState("");
  const [result, setResult] = useState<SecurityResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [visibleApprovalCount, setVisibleApprovalCount] = useState(10);

  async function handleScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setVisibleApprovalCount(10);

    if (!isEthereumAddress(walletAddress)) {
      setError("Enter a valid Ethereum wallet address starting with 0x.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to scan wallet.");
      }

      setResult(data);
      setVisibleApprovalCount(10);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to scan wallet.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="tool-shell">
      <form className="tool-panel" onSubmit={handleScan}>
        <div>
          <p className="eyebrow">Live ETH security scan</p>
          <h2>Wallet security dashboard</h2>
          <p>
            Enter an Ethereum wallet address to review wallet age, approvals, transaction history and basic risk
            signals.
          </p>
        </div>
        <label>
          Ethereum wallet address
          <input
            value={walletAddress}
            onChange={(event) => setWalletAddress(event.target.value)}
            placeholder="0x..."
            spellCheck={false}
          />
        </label>
        <button className="button primary" type="submit" disabled={isLoading}>
          {isLoading ? "Scanning wallet..." : "Run security scan"}
        </button>
        {error && <p className="tool-error">{error}</p>}
      </form>

      {result && (
        <section className="security-results">
          <div className="score-panel">
            <div>
              <span>Safety score</span>
              <strong>{result.score}</strong>
              <p>{scoreLabel(result.score)}</p>
            </div>
            <a
              className="button secondary"
              href={`https://etherscan.io/address/${result.walletAddress}`}
              target="_blank"
              rel="noreferrer"
            >
              View on Etherscan
            </a>
          </div>

          <p className="selected-note">Analysed wallet {shortAddress(result.walletAddress)}.</p>

          <div className="stats-row">
            {result.metrics.map((metric) => (
              <div className={`metric-${metric.tone}`} key={metric.label}>
                <strong>{metric.value}</strong>
                <span>{metric.label}</span>
              </div>
            ))}
          </div>

          <div className="security-columns">
            <article>
              <h3>Risk factors</h3>
              {result.riskFactors.length > 0 ? (
                <ul className="feature-list">
                  {result.riskFactors.map((factor) => (
                    <li key={factor}>{factor}</li>
                  ))}
                </ul>
              ) : (
                <p>No major risk factors found in this scan.</p>
              )}
            </article>
            <article>
              <h3>Positive indicators</h3>
              {result.positiveFactors.length > 0 ? (
                <ul className="feature-list">
                  {result.positiveFactors.map((factor) => (
                    <li key={factor}>{factor}</li>
                  ))}
                </ul>
              ) : (
                <p>No positive indicators found yet.</p>
              )}
            </article>
          </div>

          <article className="approval-list">
            <div className="approval-list-heading">
              <div>
                <h3>Approval transactions</h3>
                <p>
                  These are transactions that look like token or NFT approval calls. Use Revoke.cash or Etherscan to
                  review active approvals.
                </p>
              </div>
              <a
                className="button secondary"
                href={`https://etherscan.io/tokenapprovalchecker?search=${result.walletAddress}`}
                target="_blank"
                rel="noreferrer"
              >
                Open all approvals
              </a>
            </div>

            {result.approvalTransactions.length > 0 ? (
              <>
                <div className="approval-table">
                  {result.approvalTransactions.slice(0, visibleApprovalCount).map((approval) => (
                    <div className="approval-row" key={approval.hash}>
                      <div>
                        <strong>{approval.method}</strong>
                        <span>{formatDate(approval.timestamp)}</span>
                      </div>
                      <div>
                        <strong>{approval.contractName}</strong>
                        <span>{shortAddress(approval.contractAddress)}</span>
                      </div>
                      <div className="approval-links">
                        <a href={approval.etherscanTransactionUrl} target="_blank" rel="noreferrer">
                          View tx
                        </a>
                        <a href={approval.revokeCashUrl} target="_blank" rel="noreferrer">
                          Revoke.cash
                        </a>
                        <a href={approval.etherscanApprovalsUrl} target="_blank" rel="noreferrer">
                          Etherscan approvals
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
                {visibleApprovalCount < result.approvalTransactions.length && (
                  <button
                    className="button secondary approval-load-more"
                    type="button"
                    onClick={() => setVisibleApprovalCount((current) => current + 10)}
                  >
                    Load 10 more approvals
                  </button>
                )}
              </>
            ) : (
              <p>No approval transactions were found in the transactions reviewed.</p>
            )}
          </article>

          <p className="tool-disclaimer">
            This scan is an educational signal check, not a guarantee of safety. Always verify approvals and contract
            interactions before connecting or signing.
          </p>
        </section>
      )}
    </div>
  );
}
