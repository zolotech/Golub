import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NftThumbnail } from "@/components/nft-thumbnail";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getHolderLeaderboard } from "@/lib/leaderboard";
import { getCollectionPoints, getCollectionPointValue } from "@/lib/points";
import { getProfileDashboardData } from "@/lib/profile-summary";
import { getSolanaLeaderboard, TOGA_COIN_UNIT, TOGA_NFT_POINTS } from "@/lib/solana-assets";
import projectConfig from "@/config/project";

async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatHeldDate(value: string | null) {
  if (!value) return "Calculating";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function formatHolderDays(value: number | null) {
  return value === null ? "Calculating" : value.toLocaleString();
}

function openSeaItemUrl(contractAddress: string, tokenId: string, chain: "ethereum" | "base") {
  return `https://opensea.io/assets/${chain}/${contractAddress}/${tokenId}`;
}

function formatRank(rank: number | null | undefined) {
  return rank ? `#${rank.toLocaleString()}` : "Unranked";
}

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) {
    redirect("/");
  }
  const [profileData, leaderboard, solanaLeaderboard] = await Promise.all([
    getProfileDashboardData(session.profileId, { network: session.network, address: session.wallet }),
    getHolderLeaderboard(),
    projectConfig.solana.enabled ? getSolanaLeaderboard() : Promise.resolve(null)
  ]);
  const { summary, evmGallery: nftGallery, solanaSummary } = profileData;
  const evmRanks = profileData.evmWallets.map((wallet) => ({
    wallet,
    entry: leaderboard.entries.find((entry) => entry.wallet === wallet.toLowerCase())
  }));
  const solanaRanks = profileData.solanaWallets.map((wallet) => ({
    wallet,
    entry: solanaLeaderboard?.entries.find((entry) => entry.wallet === wallet)
  }));

  return (
    <main className="dashboard-page dashboard-screen">
      <section className="compact-dashboard-header">
        <div className="compact-dashboard-header__inner">
          <div className="compact-dashboard-copy">
            <p className="eyebrow">Holder dashboard</p>
            <h1>Your Golubiro vault</h1>
            <p className="wallet-line">Signed in with {session.network}: {session.wallet} · {summary.walletCount} linked wallet{summary.walletCount === 1 ? "" : "s"}</p>
          </div>

          <div className="compact-dashboard-side">
            <div className="compact-stat">
              <span>Total held</span>
              <strong>{summary.totalHeld}</strong>
            </div>
            <div className="compact-stat compact-stat-points">
              <span>Total points</span>
              <strong>{summary.totalPoints.toLocaleString()}</strong>
            </div>
            <div className="compact-stat">
              <span>Holder days</span>
              <strong>{formatHolderDays(summary.holderDays)}</strong>
            </div>
            <div className="compact-stat">
              <span>Held since</span>
              <strong className="compact-stat-date">{formatHeldDate(summary.heldSince)}</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="dashboard-workspace">
        {nftGallery?.warning && <p className="notice">{nftGallery.warning}</p>}
        {leaderboard.warning && <p className="notice error">{leaderboard.warning}</p>}

        {(evmRanks.length > 0 || solanaRanks.length > 0) && <section className="dashboard-rank-strip" aria-label="Linked wallet leaderboard positions">
          {evmRanks.map(({ wallet, entry }) => <Link href="/leaderboard?view=overall" key={`evm-${wallet}`}><span>EVM {shortAddress(wallet)}</span><strong>{formatRank(entry?.rank)}</strong></Link>)}
          {solanaRanks.map(({ wallet, entry }) => <Link href="/solana-leaderboard?view=overall" key={`sol-${wallet}`}><span>Solana {shortAddress(wallet)}</span><strong>{formatRank(entry?.rank)}</strong></Link>)}
        </section>}

        {nftGallery && <div className={nftGallery.collections.length === 1 ? "collection-board collection-board--single" : "collection-board"}>
          {nftGallery.collections.map((collection) => (
            <section className="collection-panel compact-collection-panel" key={collection.id}>
              <div className="collection-panel__head">
                <div>
                  <h2>{collection.collectionName}</h2>
                  <code>{collection.contractAddress}</code>
                </div>
                <div className={collection.totalOwned > 0 ? "collection-count active" : "collection-count"}>
                  <span>Owned</span>
                  <strong>{collection.totalOwned}</strong>
                  <small className="collection-points-total">
                    {getCollectionPoints(collection.id, collection.totalOwned).toLocaleString()} points
                    {` (${getCollectionPointValue(collection.id)} each)`}
                  </small>
                  <small>Since {formatHeldDate(collection.heldSince)}{collection.holderDays !== null ? ` (${formatHolderDays(collection.holderDays)} days)` : ""}</small>
                </div>
              </div>

              {collection.warning && <p className="notice">{collection.warning}</p>}

              {collection.items.length > 0 ? (
                <div className="compact-nft-grid">
                  {collection.items.map((nft) => (
                    <article className="compact-nft-card" key={`${collection.id}-${nft.tokenId}`}>
                      <div className="compact-nft-card__image">
                        <NftThumbnail imageUrl={nft.imageUrl} name={nft.name} />
                      </div>
                      <div className="compact-nft-card__body">
                        <span>
                          {collection.collectionName} #{nft.tokenId}
                          {nft.quantity > 1 ? ` · ${nft.quantity} owned` : ""}
                        </span>
                        <h3>
                          <a
                            className="nft-opensea-link"
                            href={openSeaItemUrl(collection.contractAddress, nft.tokenId, collection.chain)}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {nft.name}
                          </a>
                        </h3>
                        {nft.description && <p>{nft.description}</p>}

                        <details className="traits-disclosure">
                          <summary>Traits</summary>
                          <div className="compact-trait-grid">
                            {nft.traits.length > 0 ? (
                              nft.traits.map((trait) => (
                                <div
                                  className="trait-pill"
                                  key={`${collection.id}-${nft.tokenId}-${trait.traitType}-${trait.value}`}
                                >
                                  <span>{trait.traitType}</span>
                                  <strong>{trait.value}</strong>
                                </div>
                              ))
                            ) : (
                              <div className="trait-pill empty">
                                <span>Traits</span>
                                <strong>No traits returned</strong>
                              </div>
                            )}
                          </div>
                        </details>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="empty-collection">
                  No NFTs displayed from {collection.collectionName} in the linked EVM wallets.
                </p>
              )}
            </section>
          ))}
        </div>}

        {solanaSummary && <>
          <section className="solana-summary-grid unified-solana-summary">
            <article className="compact-collection-panel">
              <div className="collection-panel__head"><div><p className="eyebrow">Solana NFT</p><h2>TOGA NFT</h2></div><div className={solanaSummary.nftCount > 0 ? "collection-count active" : "collection-count"}><span>Owned</span><strong>{solanaSummary.nftCount}</strong><small>{solanaSummary.nftPoints.toLocaleString()} points ({TOGA_NFT_POINTS} each)</small></div></div>
            </article>
            <article className="compact-collection-panel">
              <div className="collection-panel__head"><div><p className="eyebrow">Solana token</p><h2>The Open Gateway Ahead</h2></div><div className={Number(solanaSummary.coinBalance) > 0 ? "collection-count active" : "collection-count"}><span>Balance</span><strong>{Number(solanaSummary.coinBalance).toLocaleString()}</strong><small>{solanaSummary.coinPoints.toLocaleString()} points (1 per {TOGA_COIN_UNIT.toLocaleString()})</small></div></div>
            </article>
          </section>
          <section className="compact-collection-panel solana-nft-section unified-solana-nfts">
            <div className="section-heading compact"><p className="eyebrow">Solana held items</p><h2>TOGA NFTs across linked wallets</h2></div>
            {solanaSummary.nfts.length ? <div className="solana-nft-grid">{solanaSummary.nfts.map((nft) => <a className="solana-nft-card" href={`https://magiceden.io/item-details/${nft.id}`} key={nft.id} rel="noreferrer" target="_blank">{nft.imageUrl ? <img alt={nft.name} src={nft.imageUrl} /> : <div className="solana-nft-placeholder">TOGA</div>}<strong>{nft.name}</strong><small>{shortAddress(nft.id)}</small></a>)}</div> : <p className="notice">No TOGA NFTs held. TOGA coin holdings still contribute points.</p>}
          </section>
        </>}
      </section>
    </main>
  );
}
