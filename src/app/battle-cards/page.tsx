import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import projectConfig from "@/config/project";
import { BattleDeck } from "@/components/game/battle-deck";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getBattleDeck } from "@/lib/battle-cards";

export default async function BattleCardsPage() {
  if (!projectConfig.games.battleCardsEnabled) notFound();
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");
  const deck = await getBattleDeck(session.profileId);

  return <main className="battle-cards-page">
    <header className="battle-cards-hero">
      <div><p className="eyebrow">Bourverse battle cards</p><h1>Your NFTs. Your squad. Your moves.</h1><p>Build a saved three-card squad from five collections, then use attacks and class abilities in one server-verified turn-based battle each day.</p></div>
      <div className="battle-deck-summary">
        <div><span>Total deck power</span><strong>{deck.totalDeckPower.toLocaleString()}</strong><small>{deck.collectionBonusPercent}% collection bonus</small></div>
        <div><span>Battle cards</span><strong>{deck.cards.length}</strong><small>{deck.selectedCollectionsHeld}/5 collections</small></div>
        <div><span>TOGA tier</span><strong>{deck.coinTier}</strong><small>+{deck.coinBoostPercent}% card power</small></div>
        <div><span>Battle record</span><strong>{deck.battleWins}W / {deck.battleLosses}L</strong><small>{deck.battlePoints} available · {deck.lifetimeBattlePoints} earned</small></div>
      </div>
      {deck.collectionBadge && <div className="collection-fighter-badge"><span>Collection achievement</span><strong>{deck.collectionBadge}</strong></div>}
    </header>

    <Link className="battle-rules-callout" href="/battle-cards/rules"><div><span>How is my card power calculated?</span><strong>View every base stat, trait boost, loyalty bonus and battle formula</strong></div><b>Open scoring guide →</b></Link>

    {deck.cards.length ? <BattleDeck canBattle={deck.canBattle} cards={deck.cards} dailyEncounter={deck.dailyEncounter} initialBattle={deck.lastBattle} initialBattlePoints={deck.battlePoints} initialHistory={deck.battleHistory} initialSquadKeys={deck.savedSquadKeys} initialSquadName={deck.savedSquadName} lifetimeBattlePoints={deck.lifetimeBattlePoints} /> : <section className="game-panel empty-battle-deck"><p className="eyebrow">No fighters found</p><h2>Your battle deck is empty</h2><p>Link a wallet holding AlphaPass, Phase Blue, TOGA NFT, Phase Two or Plushie Pals to generate cards.</p><Link className="button primary" href="/profile">Manage linked wallets</Link></section>}
  </main>;
}
