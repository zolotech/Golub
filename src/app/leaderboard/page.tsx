import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LeaderboardTable } from "@/components/leaderboard-table";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { BEAR_BULL_CONTRACTS } from "@/lib/bear-bull";
import { getHolderLeaderboard } from "@/lib/leaderboard";
import { getCollectionPointValue } from "@/lib/points";
import { getProfileDashboardData } from "@/lib/profile-summary";

const PAGE_SIZE = 50;

type LeaderboardPageProps = { searchParams: Promise<{ page?: string }> };

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatUpdatedAt(value: string) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function getPageNumber(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default async function LeaderboardPage({ searchParams }: LeaderboardPageProps) {
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");

  const params = await searchParams;
  const [leaderboard, profileData] = await Promise.all([
    getHolderLeaderboard(),
    getProfileDashboardData(session.profileId, { network: session.network, address: session.wallet })
  ]);
  if (!profileData.evmGallery || !profileData.evmWallets.length) redirect("/");

  const collection = BEAR_BULL_CONTRACTS[0];
  const gallery = profileData.evmGallery;
  const wallet = profileData.evmWallets[0].toLowerCase();
  const currentEntry = leaderboard.entries.find((entry) => entry.wallet === wallet);
  const currentCollection = gallery.collections.find((item) => item.id === collection.id);
  const totalPages = Math.max(1, Math.ceil(leaderboard.entries.length / PAGE_SIZE));
  const currentPage = Math.min(getPageNumber(params.page), totalPages);
  const visibleEntries = leaderboard.entries.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const currentOwned = currentCollection?.totalOwned ?? 0;
  const currentPoints = currentOwned * getCollectionPointValue(collection.id);

  return (
    <main className="dashboard-page leaderboard-page">
      <section className="compact-dashboard-header">
        <div className="leaderboard-header"><div><p className="eyebrow">Holder rankings</p><h1>Golubiro leaderboard</h1><p className="wallet-line">Scores refresh from on-chain ownership every 15 minutes.</p></div></div>
      </section>

      <section className="leaderboard-content">
        {leaderboard.warning && <p className="notice error">{leaderboard.warning}</p>}

        <section className="your-rank-card" aria-label="Your leaderboard position">
          <div><span>Your position</span><strong>{currentEntry?.rank ? `#${currentEntry.rank.toLocaleString()}` : "Unranked"}</strong></div>
          <div><span>Wallet</span><strong className="your-rank-wallet">{shortAddress(wallet)}</strong></div>
          <div><span>Golubiro owned</span><strong>{currentOwned.toLocaleString()}</strong></div>
          <div><span>Total points</span><strong>{currentPoints.toLocaleString()}</strong></div>
        </section>

        <section className="points-key" aria-label="Point value"><span>Golubiro: <strong>{getCollectionPointValue(collection.id)} pts</strong></span></section>

        <section className="leaderboard-panel">
          <div className="leaderboard-panel__head"><div><p className="eyebrow">Golubiro leaderboard</p><h2>{leaderboard.entries.length.toLocaleString()} ranked wallets</h2></div><p>Updated {formatUpdatedAt(leaderboard.updatedAt)}</p></div>
          <div className="leaderboard-table-wrap"><LeaderboardTable currentWallet={wallet} entries={visibleEntries} /></div>
          {totalPages > 1 && <nav className="leaderboard-pagination" aria-label="Leaderboard pages">
            {currentPage > 1 ? <Link href={`/leaderboard?page=${currentPage - 1}`}>Previous</Link> : <span />}
            <strong>Page {currentPage} of {totalPages}</strong>
            {currentPage < totalPages ? <Link href={`/leaderboard?page=${currentPage + 1}`}>Next</Link> : <span />}
          </nav>}
        </section>
      </section>
    </main>
  );
}
