import type { BattleCard as BattleCardData } from "@/lib/battle-cards";

const STAT_LABELS = [
  ["attack", "Attack"],
  ["defence", "Defence"],
  ["speed", "Speed"],
  ["luck", "Luck"],
  ["health", "Health"],
  ["specialPower", "Special Power"]
] as const;

export function BattleCard({ card, selected, onSelect }: { card: BattleCardData; selected: boolean; onSelect(): void }) {
  return <article className={`nft-battle-card ${selected ? "selected" : ""} ${card.rarity.toLowerCase()}`}>
    <div className="battle-card-title">
      <div><small>{card.collectionName}</small><h3>{card.name}</h3></div>
      <div className="battle-power-badge"><span>Power</span><strong>{card.powerLevel}</strong></div>
    </div>
    <div className="battle-card-art">
      {card.imageUrl ? <img alt={card.name} src={card.imageUrl} /> : <div className="battle-card-art-placeholder">NFT</div>}
      <span>{card.rarity}</span>
    </div>
    <div className="battle-card-type"><strong>{card.className}</strong><span>{card.role}</span></div>
    <div className="battle-card-mastery"><div><span>Mastery</span><strong>Level {card.masteryLevel}</strong></div><div><span>{card.masteryXp.toLocaleString()} XP</span><small>{card.masteryXpToNext === null ? "Maximum level" : `${card.masteryXpToNext} XP to next level`}</small></div><div className="mastery-progress"><i style={{ width: `${card.masteryLevel >= 10 ? 100 : card.masteryXp % 100}%` }} /></div></div>
    <div className="battle-card-body">
      <div className="battle-ability"><strong>{card.ability.name}</strong><p>{card.ability.description}</p></div>
      <div className="battle-stats">{STAT_LABELS.map(([key, label]) => <div className="battle-stat" key={key}>
        <span>{label}</span><div><i style={{ width: `${Math.min(100, Math.round(card.stats[key] / 1.2))}%` }} /></div><strong>{card.stats[key]}</strong>
      </div>)}</div>
      <details className="battle-boost-details"><summary>Card boosts</summary>
        {card.usedTraits.length > 0 && <div><strong>Approved traits used</strong>{card.usedTraits.map((trait) => <span key={`${trait.traitType}:${trait.value}`}>{trait.traitType}: {trait.value}</span>)}</div>}
        {card.usedTraits.length === 0 && <div><strong>Metadata traits</strong><span>None used for game stats</span></div>}
        <div><strong>Applied boosts</strong>{card.boosts.length ? card.boosts.map((boost) => <span key={boost}>{boost}</span>) : <span>Base collection stats</span>}</div>
      </details>
      <div className="battle-card-actions"><a href={card.collectionUrl} rel="noreferrer" target="_blank">View collection</a><button className={selected ? "button primary" : "button"} onClick={onSelect} type="button">{selected ? "In squad" : "Add to squad"}</button></div>
    </div>
  </article>;
}
