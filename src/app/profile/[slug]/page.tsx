import type { Prisma } from "@prisma/client";
import Image from "next/image";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getGameLeaderboard, getHolderGameProfile } from "@/lib/holder-game";
import { getProfileDashboardData } from "@/lib/profile-summary";

type PageProps = { params: Promise<{ slug: string }> };

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatDate(value: string | null) {
  if (!value) return "Not held";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { slug } = await params;
  const selection = {
    id: true, slug: true, displayName: true, bio: true, xHandle: true, discordUsername: true, avatarUrl: true,
    wallets: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { network: true, address: true, label: true, isPrimary: true } }
  } satisfies Prisma.UserSelect;
  const profileBySlug = await db.user.findUnique({ where: { slug }, select: selection });
  const walletMatch = profileBySlug ? null : await db.wallet.findFirst({
    where: { address: { equals: slug, mode: slug.startsWith("0x") ? "insensitive" : "default" } },
    select: { user: { select: selection } }
  });
  const profile = profileBySlug ?? walletMatch?.user;
  if (!profile) notFound();

  const dashboard = await getProfileDashboardData(profile.id);
  const [game, overallLeaderboard] = await Promise.all([
    getHolderGameProfile(profile.id, dashboard),
    getGameLeaderboard(100)
  ]);
  const summary = dashboard.summary;
  const overallRank = overallLeaderboard.find((entry) => entry.profileId === profile.id)?.rank ?? null;
  const earnedBadges = game.badges.filter((badge) => badge.unlocked);
  const profileName = profile.displayName || profile.slug || "Unnamed collector";

  return <main className="profile-page public-profile-page">
    <header className="public-profile-hero">
      <div className="public-profile-identity">{profile.avatarUrl ? <img alt={`${profileName} profile NFT`} src={profile.avatarUrl} /> : <div className="public-profile-avatar-placeholder">G</div>}<div><p className="eyebrow">Verified Golubiro collector</p><h1>{profileName}</h1>{profile.bio ? <p>{profile.bio}</p> : <p className="muted">Building a collection across the Golubiro community.</p>}</div></div>
      <div className="public-profile-power">
        <div className="public-power-score"><span>Verified Power Score</span><strong>{game.powerScore.toLocaleString()}</strong><small>{game.rankName}</small></div>
        <div><span>Overall position</span><strong>{overallRank ? `#${overallRank}` : "Unranked"}</strong><small>Game Hub leaderboard</small></div>
        <div><span>Game XP</span><strong>{game.xp.toLocaleString()}</strong><small>{game.streak}-day current streak</small></div>
        <div><span>Golubiro held</span><strong>{game.nftsHeld.toLocaleString()}</strong><small>{game.holderDays.toLocaleString()} holder days</small></div>
      </div>
      <div className="public-profile-stats compact">
        <div><span>NFTs held</span><strong>{summary.totalHeld.toLocaleString()}</strong></div>
        <div><span>On-chain points</span><strong>{summary.totalPoints.toLocaleString()}</strong></div>
        <div><span>Collections</span><strong>{summary.heldCollections}/{summary.totalCollections}</strong></div>
        <div><span>Holder days</span><strong>{summary.holderDays.toLocaleString()}</strong><small>Since {formatDate(summary.heldSince)}</small></div>
      </div>
    </header>

    <section className="profile-panel public-achievements"><div className="public-section-heading"><div><p className="eyebrow">Achievement cabinet</p><h2>Earned badges</h2></div><strong>{earnedBadges.length}/{game.badges.length} unlocked</strong></div>{earnedBadges.length ? <div className="public-badge-grid">{earnedBadges.map((badge) => <div key={badge.id}><Image alt="" height={112} src={badge.imageUrl} width={112} /><div><strong>{badge.name}</strong><small>{badge.description}</small></div></div>)}</div> : <p className="muted">No badges unlocked yet.</p>}</section>

    <section className="profile-panel public-holdings"><div className="public-section-heading"><div><p className="eyebrow">On-chain collection</p><h2>Holdings</h2></div><strong>{summary.heldCollections} active collections</strong></div>{summary.collections.length ? <div className="public-profile-collections">{summary.collections.map((collection) => <div key={collection.id}><span>{collection.name}</span><strong>{collection.owned.toLocaleString()} held</strong><small>{collection.points.toLocaleString()} points</small></div>)}</div> : <p className="muted">No qualifying collections found.</p>}</section>

    <section className="public-profile-grid">
      <article className="profile-panel"><p className="eyebrow">Verified wallets</p><h2>{profile.wallets.length} linked</h2><div className="linked-wallet-list">{profile.wallets.map((wallet) => {
        const href = wallet.network === "EVM" ? `https://opensea.io/${wallet.address}` : `https://solscan.io/account/${wallet.address}`;
        return <a className="linked-wallet" href={href} key={`${wallet.network}:${wallet.address}`} rel="noreferrer" target="_blank"><span>{wallet.network}{wallet.isPrimary ? " · Primary" : ""}</span><strong>{wallet.label || shortAddress(wallet.address)}</strong></a>;
      })}</div></article>
      <article className="profile-panel"><p className="eyebrow">Community identity</p><h2>Social accounts</h2><div className="public-profile-links">
        {profile.xHandle && <a href={`https://x.com/${profile.xHandle}`} rel="noreferrer" target="_blank">X · @{profile.xHandle}</a>}
        {profile.discordUsername && <span>Discord · {profile.discordUsername}</span>}
        {!profile.xHandle && !profile.discordUsername && <p className="muted">No social accounts added yet.</p>}
      </div></article>
    </section>
  </main>;
}
