import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import projectConfig from "@/config/project";
import { DailyClaimButton } from "@/components/daily-claim-button";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getGameLeaderboard, getHolderGameProfile } from "@/lib/holder-game";

function formatDate(value: string | null) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

export default async function HolderGamePage() {
  if (!projectConfig.games.gameHubEnabled) notFound();
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");
  const [game, leaderboard] = await Promise.all([
    getHolderGameProfile(session.profileId, undefined, { network: session.network, address: session.wallet }),
    getGameLeaderboard()
  ]);
  const currentRank = leaderboard.find((entry) => entry.profileId === session.profileId)?.rank ?? null;
  const unlockedBadges = game.badges.filter((badge) => badge.unlocked).length;

  return <main className="game-page">
    <header className="game-hero">
      <div><p className="eyebrow">Golubiro Game Hub</p><h1>Build your detective rank</h1><p>Your Golubiro NFTs, holder loyalty and daily activity combine into one community power score.</p></div>
      <div className="power-orb"><span>Detective power</span><strong>{game.powerScore.toLocaleString()}</strong><small>{game.rankName}</small></div>
      <div className="game-stat-grid golubiro-game-stats">
        <div><span>Hub rank</span><strong>{currentRank ? `#${currentRank}` : "Unranked"}</strong></div>
        <div><span>Golubiro held</span><strong>{game.nftsHeld.toLocaleString()}</strong></div>
        <div><span>Holder days</span><strong>{game.holderDays.toLocaleString()}</strong><small>Since {formatDate(game.heldSince)}</small></div>
        <div><span>Game XP</span><strong>{game.xp.toLocaleString()}</strong></div>
        <div><span>Current streak</span><strong>{game.streak} day{game.streak === 1 ? "" : "s"}</strong></div>
        <div><span>Achievements</span><strong>{unlockedBadges}/{game.badges.length}</strong></div>
      </div>
    </header>

    {!game.persistenceEnabled && <section className="game-panel game-database-notice"><div><p className="eyebrow">Local setup needed</p><h2>Connect the new Golubiro database to save progress</h2><p>On-chain ownership and holder days already work. Daily XP, streaks and community ranks become active after the new project database is enabled.</p></div><Link className="button" href="/profile">View setup status</Link></section>}

    <section className="game-grid-two">
      <article className="game-panel daily-mission-panel"><p className="eyebrow">Daily stakeout</p><h2>Claim holder XP</h2><p>Return each UTC day. The reward grows with your streak up to {projectConfig.rewards.dailyClaimStreakCap} days.</p><div className="daily-mission-stats"><span>Total claims <strong>{game.totalClaims}</strong></span><span>Best streak <strong>{game.longestStreak} days</strong></span><span>Next reset <strong>00:00 UTC</strong></span></div><DailyClaimButton canClaim={game.canClaim} enabled={game.persistenceEnabled} streak={game.streak} /></article>
      <article className="game-panel power-breakdown"><p className="eyebrow">Power formula</p><h2>How your score is built</h2><div><span>Golubiro NFT points</span><strong>{game.nftPower.toLocaleString()}</strong></div><div><span>Holder loyalty</span><strong>+{game.holderDaysBonus.toLocaleString()}</strong></div><div><span>Daily activity XP</span><strong>+{game.xp.toLocaleString()}</strong></div><div className="power-total"><span>Total detective power</span><strong>{game.powerScore.toLocaleString()}</strong></div></article>
    </section>

    <section className="game-grid-two">
      <article className="game-panel"><div className="game-section-heading"><div><p className="eyebrow">Achievements</p><h2>Detective casebook</h2></div><strong>{unlockedBadges} unlocked</strong></div><div className="badge-cabinet">{game.badges.map((badge) => <div className={badge.unlocked ? "game-badge unlocked" : "game-badge"} key={badge.id}><div className="badge-artwork"><Image alt="" height={128} src={badge.imageUrl} width={128} /></div><div className="badge-copy"><span>{badge.unlocked ? "Unlocked" : "Locked"}</span><strong>{badge.name}</strong><small>{badge.description}</small></div></div>)}</div></article>
      <article className="game-panel"><p className="eyebrow">Community rankings</p><h2>Golubiro power board</h2>{leaderboard.length ? <div className="game-leaderboard">{leaderboard.map((entry) => <Link className={entry.profileId === session.profileId ? "game-rank-row current" : "game-rank-row"} href={`/profile/${entry.profilePath}`} key={entry.profileId}><span>#{entry.rank}</span>{entry.avatarUrl ? <img alt="" src={entry.avatarUrl} /> : <div className="rank-avatar-placeholder" />}<div><strong>{entry.displayName || "Golubiro holder"}</strong><small>{entry.rankName} · {entry.nftsHeld} held</small></div><b>{entry.powerScore.toLocaleString()}</b></Link>)}</div> : <div className="game-empty-state"><p>The community power board appears when the new Golubiro database is connected and holders sign in.</p></div>}</article>
    </section>
  </main>;
}
