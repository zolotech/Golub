import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProfileDashboardData } from "@/lib/profile-summary";
import { getSolanaLeaderboard } from "@/lib/solana-assets";

const PAGE_SIZE = 50;
type View = "overall" | "nft" | "coin";
type PageProps = { searchParams: Promise<{ page?: string; view?: string }> };

async function getSession() {
  const cookieStore = await cookies();
  return getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function parseView(value?: string): View {
  return value === "nft" || value === "coin" ? value : "overall";
}

export default async function SolanaLeaderboardPage({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/");

  const params = await searchParams;
  const view = parseView(params.view);
  const requestedPage = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const [leaderboard, profileData] = await Promise.all([getSolanaLeaderboard(), getProfileDashboardData(session.profileId)]);
  if (!profileData.solanaSummary || !profileData.solanaWallets.length) redirect("/leaderboard");
  const summary = profileData.solanaSummary;
  const currentWallet = profileData.solanaWallets[0];
  const current = leaderboard.entries.find((entry) => entry.wallet === currentWallet);
  const ranked = leaderboard.entries
    .filter((entry) => view === "overall" || (view === "nft" ? entry.nftCount > 0 : entry.coinPoints > 0))
    .sort((left, right) => {
      const leftRank = view === "overall" ? left.rank : view === "nft" ? left.nftRank : left.coinRank;
      const rightRank = view === "overall" ? right.rank : view === "nft" ? right.nftRank : right.coinRank;
      return (leftRank ?? Number.MAX_SAFE_INTEGER) - (rightRank ?? Number.MAX_SAFE_INTEGER);
    });
  const totalPages = Math.max(1, Math.ceil(ranked.length / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const visible = ranked.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const linkedProfiles = await db.wallet.findMany({
    where: { network: "SOLANA", address: { in: visible.map((entry) => entry.wallet) } },
    select: { address: true, user: { select: { slug: true, displayName: true } } }
  }).catch(() => []);
  const profilesByWallet = new Map(linkedProfiles.map((wallet) => [wallet.address, wallet.user]));
  const currentRank = view === "overall" ? current?.rank : view === "nft" ? current?.nftRank : current?.coinRank;

  return (
    <main className="leaderboard-page">
      <header className="leaderboard-header">
        <div><p className="eyebrow">Solana rankings</p><h1>TOGA leaderboard</h1><p className="wallet-line">Linked Solana wallet: {shortAddress(currentWallet)}</p></div>
      </header>

      <nav className="leaderboard-tabs">
        <Link className={view === "overall" ? "active" : ""} href="/solana-leaderboard?view=overall">Overall</Link>
        <Link className={view === "nft" ? "active" : ""} href="/solana-leaderboard?view=nft">TOGA NFT</Link>
        <Link className={view === "coin" ? "active" : ""} href="/solana-leaderboard?view=coin">TOGA coin</Link>
      </nav>

      <section className="your-rank-card">
        <div><span>Your position</span><strong>{currentRank ? `#${currentRank.toLocaleString()}` : "Unranked"}</strong></div>
        <div><span>TOGA NFTs</span><strong>{summary.nftCount.toLocaleString()}</strong></div>
        <div><span>TOGA balance</span><strong>{Number(summary.coinBalance).toLocaleString()}</strong></div>
        <div><span>Total points</span><strong>{summary.totalPoints.toLocaleString()}</strong></div>
      </section>

      <section className="leaderboard-panel">
        <div className="leaderboard-table-wrap">
          <table className="leaderboard-table">
            <thead><tr><th>Position</th><th>Wallet</th><th>TOGA NFTs</th><th>TOGA balance</th><th>Points</th></tr></thead>
            <tbody>{visible.map((entry) => {
              const rank = view === "overall" ? entry.rank : view === "nft" ? entry.nftRank : entry.coinRank;
              const points = view === "overall" ? entry.totalPoints : view === "nft" ? entry.nftPoints : entry.coinPoints;
              return <tr className={profileData.solanaWallets.includes(entry.wallet) ? "current-holder-row" : undefined} key={entry.wallet}>
                <td>#{rank?.toLocaleString()}</td><td>{profilesByWallet.has(entry.wallet)
                  ? <Link href={`/profile/${profilesByWallet.get(entry.wallet)!.slug ?? entry.wallet}`}>{profilesByWallet.get(entry.wallet)!.displayName || shortAddress(entry.wallet)}</Link>
                  : <a href={`https://solscan.io/account/${entry.wallet}`} rel="noreferrer" target="_blank">{shortAddress(entry.wallet)}</a>}</td>
                <td>{entry.nftCount.toLocaleString()}</td><td>{Number(entry.coinBalance).toLocaleString()}</td><td className="leaderboard-points">{points.toLocaleString()}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <div className="leaderboard-pagination">
          {page > 1 ? <Link className="button" href={`/solana-leaderboard?view=${view}&page=${page - 1}`}>Previous</Link> : <span />}
          <strong>Page {page} of {totalPages}</strong>
          {page < totalPages ? <Link className="button" href={`/solana-leaderboard?view=${view}&page=${page + 1}`}>Next</Link> : <span />}
        </div>
      </section>
    </main>
  );
}
