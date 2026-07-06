import Link from "next/link";
import { BATTLE_CARD_COLLECTIONS, BATTLE_COLLECTION_ORDER } from "@/config/battle-card-collections";

const statLabels = {
  attack: "Attack",
  defence: "Defence",
  speed: "Speed",
  luck: "Luck",
  health: "Health",
  specialPower: "Special"
} as const;

const collectionRules = [
  {
    id: "alpha-pass",
    title: "AlphaPass trait bonuses",
    ignored: "Alpha Points, Epoch and 1UP are ignored completely.",
    rows: [
      ["Battle Score", "+2 to +15 Defence based on score ÷ 10, plus half that amount as Health"],
      ["Blue", "+7 Special"], ["Red", "+6 Attack"], ["Green", "+8 Health"],
      ["Gold / Yellow", "+7 Luck"], ["Black / Dark", "+6 Defence"], ["Other color", "+3 Defence"],
      ["Guardian", "+10 Defence"], ["Commander", "+9 Special"], ["Warrior", "+7 Attack"],
      ["Scout", "+8 Speed"], ["Other role", "+4 Defence"]
    ]
  },
  {
    id: "phase-blue",
    title: "Phase Blue trait bonuses",
    ignored: "Battle Score and Bullets are ignored completely.",
    rows: [
      ["Charger", "+9 Attack, +5 Speed"], ["Warrior", "+8 Attack"], ["Commander", "+9 Special"],
      ["Scout", "+9 Speed"], ["Berserker", "+14 Attack, -6 Defence"], ["Other role", "+4 Attack"],
      ["Red", "+8 Attack"], ["Blue", "+7 Special"], ["Yellow", "+7 Speed"],
      ["Black", "+8 Luck"], ["Gold", "+7 Attack, +6 Luck"], ["Other color", "+3 Attack"]
    ]
  },
  {
    id: "phase-2",
    title: "Phase Two trait bonuses",
    ignored: "Only 1/1, Horns, Head, Clothing, Fur and Accessories affect game stats.",
    rows: [
      ["1/1", "+15 Attack, +12 Defence, +15 Health, +15 Special and Legendary styling"],
      ["Horns", "+6 Attack, +3 Special before rarity bonus"],
      ["Helmet / cap / hat", "+8 Defence"], ["Crown", "+8 Luck, +7 Special"],
      ["Monster / skull / demon", "+9 Attack"], ["Other head", "+5 Luck"],
      ["Armour", "+9 Defence"], ["Hoodie / cloak", "+7 Speed"], ["Suit", "+6 Luck"],
      ["Other clothing", "+5 Health"], ["Gold fur", "+10 Health, +8 Luck, +5 Special"],
      ["Black / dark fur", "+7 Defence"], ["Bright / white / pink fur", "+7 Luck"],
      ["Other fur", "+6 Health"], ["Weapon accessory", "+10 Attack"],
      ["Glasses / goggles", "+5 Speed, +5 Luck"], ["Chain", "+5 Health, +6 Special"],
      ["Hat accessory", "+7 Luck"], ["Other accessory", "+6 Special"],
      ["Rare trait · 2.5–5%", "+4 to the trait category stat"],
      ["Epic trait · 1–2.5%", "+6 category stat, +3 Luck"],
      ["Legendary trait · 0.25–1%", "+9 category stat, +5 Special"],
      ["Mythic trait · below 0.25%", "+12 category stat, +8 Special, +5 Luck"],
      ["None / empty trait", "No trait or rarity bonus"]
    ]
  },
  {
    id: "toga-nft",
    title: "TOGA generated bonuses",
    ignored: "All metadata traits are ignored. The same NFT always receives the same deterministic profile.",
    rows: [
      ["Base variation", "+4 to +11 Luck, +3 to +10 Special, +0 to +5 Speed"],
      ["Profile digit 7", "+8 Luck"], ["Profile digit 3", "+8 Special"], ["Profile digit 0", "+10 Attack"]
    ]
  },
  {
    id: "plushie-pals",
    title: "Plushie Pals generated bonuses",
    ignored: "All metadata traits are ignored. The same NFT always receives the same deterministic profile.",
    rows: [
      ["Base variation", "+4 to +11 Speed, +3 to +9 Luck, +2 to +8 Special"],
      ["Profile digit 5", "+8 Speed"], ["Profile digit 8", "+8 Special"], ["Profile digit 0", "+8 Luck"]
    ]
  }
] as const;

const multiHoldRows = [
  ["AlphaPass", "+5 Defence", "+10 Defence", "+15 Health"],
  ["Phase Blue", "+5 Attack", "+10 Attack", "+15 Special"],
  ["Phase Two", "+5 Attack", "+10 Health", "+15 Special"],
  ["TOGA NFT", "+5 Luck", "+10 Luck", "+15 Special"],
  ["Plushie Pals", "+5 Speed", "+10 Speed", "+15 Special"]
] as const;

export default function BattleCardRulesPage() {
  return <main className="battle-rules-page">
    <header className="battle-rules-hero">
      <div><p className="eyebrow">Battle Cards guide</p><h1>How cards and combat work</h1><p>These are the exact rules used by the server to build cards, save squads and resolve turn-based daily battles.</p></div>
      <div className="game-actions"><Link className="button primary" href="/battle-cards">Back to cards</Link></div>
    </header>

    <nav className="battle-rules-nav"><a href="#base">Base stats</a><a href="#traits">Trait boosts</a><a href="#loyalty">Loyalty</a><a href="#multi-hold">Multi-hold</a><a href="#toga">TOGA</a><a href="#power">Power formula</a><a href="#mastery">Mastery</a><a href="#squad">Saved squad</a><a href="#battle">Combat</a></nav>

    <section className="battle-rule-section" id="base"><p className="eyebrow">Starting point</p><h2>Collection base stats</h2><p>Every card begins with its collection values before approved traits and account bonuses are added.</p>
      <div className="rules-table-wrap"><table className="rules-table"><thead><tr><th>Collection</th>{Object.values(statLabels).map((label) => <th key={label}>{label}</th>)}<th>Rating factor</th></tr></thead><tbody>{BATTLE_COLLECTION_ORDER.map((id) => {
        const config = BATTLE_CARD_COLLECTIONS[id];
        return <tr key={id}><th>{config.name}</th>{Object.keys(statLabels).map((stat) => <td key={stat}>{config.baseStats[stat as keyof typeof config.baseStats]}</td>)}<td>×{config.powerRatingMultiplier.toFixed(2)}</td></tr>;
      })}</tbody></table></div>
    </section>

    <section className="battle-rule-section" id="traits"><p className="eyebrow">Allowlist system</p><h2>Trait and generated boosts</h2><p>Only the traits listed here can affect a card. Unapproved metadata never changes stats, rarity, rewards or battle results.</p>
      <div className="collection-rule-grid">{collectionRules.map((rule) => <details className="collection-rule-card" key={rule.id} open={rule.id === "alpha-pass"}><summary>{rule.title}</summary><p>{rule.ignored}</p><div>{rule.rows.map(([label, effect]) => <span key={`${label}:${effect}`}><strong>{label}</strong><small>{effect}</small></span>)}</div></details>)}</div>
    </section>

    <section className="battle-rule-section" id="loyalty"><p className="eyebrow">Linked-wallet loyalty</p><h2>Holder-days bonuses</h2><p>Milestones stack, so a 365-day holder receives every earlier bonus as well.</p><div className="rule-chip-grid"><span><strong>30 days</strong>+2 Health</span><span><strong>90 days</strong>+3 Main Stat</span><span><strong>180 days</strong>+5 Main Stat</span><span><strong>365 days</strong>+10 Special</span></div><p className="rule-note">Main Stat: AlphaPass Defence, Phase Blue/Phase Two Attack, TOGA Luck and Plushie Pals Speed.</p></section>

    <section className="battle-rule-section" id="multi-hold"><p className="eyebrow">Collection strength</p><h2>Multi-hold bonuses</h2><p>The highest reached tier applies to every card from that collection.</p><div className="rules-table-wrap"><table className="rules-table"><thead><tr><th>Collection</th><th>3 held</th><th>5 held</th><th>10 held</th></tr></thead><tbody>{multiHoldRows.map((row) => <tr key={row[0]}>{row.map((cell, index) => index === 0 ? <th key={cell}>{cell}</th> : <td key={cell}>{cell}</td>)}</tr>)}</tbody></table></div></section>

    <section className="battle-rules-two" id="toga">
      <article className="battle-rule-section"><p className="eyebrow">Optional token power</p><h2>TOGA Coin card boost</h2><div className="rule-chip-grid compact"><span><strong>0–199,999</strong>No boost</span><span><strong>200,000+</strong>+5% Power</span><span><strong>1,000,000+</strong>+10% Power</span><span><strong>2,500,000+</strong>+15% Power</span></div><p className="rule-note">TOGA is read-only and never spent.</p></article>
      <article className="battle-rule-section"><p className="eyebrow">Collection coverage</p><h2>Total deck bonus</h2><div className="rule-chip-grid compact"><span><strong>2 collections</strong>+5% · Duo Fighter</span><span><strong>3 collections</strong>+10% · Squad Holder</span><span><strong>4 collections</strong>+15% · Elite Collector</span><span><strong>All 5</strong>+25% · Five Collection Warrior</span></div><p className="rule-note">This increases total deck power, not each individual card.</p></article>
    </section>

    <section className="battle-rule-section" id="power"><p className="eyebrow">Final card rating</p><h2>Power Level formula</h2><div className="power-formula">(Attack × 1.2 + Defence × 1.2 + Speed + Luck + Health × 0.8 + Special × 1.3) × collection rating factor</div><p>The collection factor keeps the intended base strength order: AlphaPass, Phase Blue, Phase Two, Plushie Pals, then TOGA NFT. Trait and account bonuses can still make an exceptional card outperform another collection&apos;s standard card. The TOGA percentage is applied after this total is calculated.</p></section>

    <section className="battle-rule-section" id="mastery"><p className="eyebrow">Permanent card progression</p><h2>Mastery levels and training</h2><p>Every saved fighter earns Mastery XP when a battle finishes. Cards begin at Level 1, gain one level every 100 Mastery XP and stop at Level 10.</p><div className="rule-chip-grid"><span><strong>Every level</strong>+2 collection main stat and +1 Health</span><span><strong>Every 3 levels</strong>+2 additional Special Power</span><span><strong>Field Drill · 10 BP</strong>+25 Mastery XP</span><span><strong>Power Session · 25 BP</strong>+75 Mastery XP</span><span><strong>Elite Camp · 50 BP</strong>+175 Mastery XP</span></div><p className="rule-note">Training spends available Battle Points. Lifetime Battle Points remain on the leaderboard and in the Game Hub power score.</p></section>

    <section className="battle-rule-section" id="squad"><p className="eyebrow">Persistent deck</p><h2>Your saved three-card squad</h2><div className="rule-chip-grid"><span><strong>Exactly 3 cards</strong>Each card must be held by a linked wallet</span><span><strong>Order matters</strong>Slot one enters the arena first</span><span><strong>Ownership rechecked</strong>Transferred cards cannot be used</span><span><strong>Saved for tomorrow</strong>Change the squad after today&apos;s fight</span></div><p className="rule-note">A battle already in progress keeps the verified squad that entered the arena.</p></section>

    <section className="battle-rule-section" id="battle"><p className="eyebrow">One rotating encounter per UTC day</p><h2>Turn-based combat and difficulty rewards</h2><div className="battle-formula-grid"><div><strong>Initiative</strong><span>Speed plus a server roll decides who moves first</span></div><div><strong>Attack</strong><span>Attack and Speed deal damage against Defence</span></div><div><strong>Class ability</strong><span>Shield, Charge, Poison, Smash or Dodge with cooldown</span></div><div><strong>Rookie victory</strong><span>+35 XP · +6 BP · +15 Mastery XP per card</span></div><div><strong>Veteran victory</strong><span>+50 XP · +10 BP · +25 Mastery XP per card</span></div><div><strong>Elite victory</strong><span>+80 XP · +18 BP · +40 Mastery XP per card</span></div></div><p className="rule-note">Defeats still grant smaller participation rewards. Combat ends when the enemy or all three cards reach zero Health, with a maximum of 20 turns. Every turn and reward is calculated server-side.</p></section>
  </main>;
}
