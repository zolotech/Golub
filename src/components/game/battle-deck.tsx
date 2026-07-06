"use client";

import { useMemo, useState } from "react";
import { BattleCard } from "@/components/game/battle-card";
import { BATTLE_TRAINING_ITEMS } from "@/config/battle-progression";
import type { BattleAction, CombatState } from "@/lib/battle-engine";
import type { BattleCard as BattleCardData, BattleResult, DailyBattleEncounter } from "@/lib/battle-cards";

type BattleDeckProps = {
  cards: BattleCardData[];
  canBattle: boolean;
  initialBattle: BattleResult | null;
  initialSquadKeys: string[];
  initialSquadName: string;
  initialBattlePoints: number;
  lifetimeBattlePoints: number;
  dailyEncounter: DailyBattleEncounter;
  initialHistory: BattleResult[];
};

function sameSquad(left: string[], right: string[]) {
  return left.length === right.length && left.every((key, index) => key === right[index]);
}

function healthPercent(health: number, maximum: number) {
  return maximum > 0 ? Math.max(0, Math.min(100, Math.round((health / maximum) * 100))) : 0;
}

function CombatArena({ state, difficulty }: { state: CombatState; difficulty: string }) {
  const active = state.squad[state.activeCardIndex];
  return <div className="turn-combat-arena">
    <div className="combat-enemy-card">
      <div><span>{difficulty} daily enemy</span><h3>{state.enemy.name}</h3><small>{state.enemy.powerLevel} power · Turn {state.turn}</small></div>
      <strong>{state.enemy.health}/{state.enemy.maxHealth} HP</strong>
      <div className="combat-health-bar enemy"><i style={{ width: `${healthPercent(state.enemy.health, state.enemy.maxHealth)}%` }} /></div>
      {state.enemy.poisonTurns > 0 && <b>Poisoned · {state.enemy.poisonTurns} turns</b>}
    </div>
    <div className="combat-versus">VS</div>
    <div className="combat-squad-state">
      {state.squad.map((card, index) => <div className={`${index === state.activeCardIndex ? "active " : ""}${card.health === 0 ? "knocked-out" : ""}`} key={card.key}>
        <span>{index === state.activeCardIndex && card.health > 0 ? "Active fighter" : card.collectionName}</span>
        <strong>{card.name}</strong>
        <small>{card.health}/{card.maxHealth} HP{card.shield > 0 ? ` · ${card.shield} shield` : ""}</small>
        <div className="combat-health-bar"><i style={{ width: `${healthPercent(card.health, card.maxHealth)}%` }} /></div>
      </div>)}
    </div>
    {active && <div className="active-combat-summary"><span>Current fighter</span><strong>{active.name}</strong><small>{active.abilityName}{active.abilityCooldown ? ` · ready in ${active.abilityCooldown} turns` : " · ready"}</small></div>}
  </div>;
}

export function BattleDeck({ cards, canBattle, initialBattle, initialSquadKeys, initialSquadName, initialBattlePoints, lifetimeBattlePoints, dailyEncounter, initialHistory }: BattleDeckProps) {
  const [deckCards, setDeckCards] = useState(cards);
  const [squadKeys, setSquadKeys] = useState(initialSquadKeys);
  const [savedKeys, setSavedKeys] = useState(initialSquadKeys);
  const [squadName, setSquadName] = useState(initialSquadName);
  const [savedName, setSavedName] = useState(initialSquadName);
  const [battle, setBattle] = useState(initialBattle);
  const [history, setHistory] = useState(initialHistory);
  const [battlePoints, setBattlePoints] = useState(initialBattlePoints);
  const [lifetimePoints, setLifetimePoints] = useState(lifetimeBattlePoints);
  const [trainingCardKey, setTrainingCardKey] = useState(initialSquadKeys[0] ?? cards[0]?.key ?? "");
  const [busy, setBusy] = useState<"save" | "start" | "attack" | "ability" | "training" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const selectedCards = useMemo(() => squadKeys.map((key) => deckCards.find((card) => card.key === key)).filter((card): card is BattleCardData => Boolean(card)), [deckCards, squadKeys]);
  const squadChanged = !sameSquad(squadKeys, savedKeys);
  const combat = battle?.combatState ?? null;
  const activeCombatCard = combat?.squad[combat.activeCardIndex];

  function toggleCard(key: string) {
    if (battle?.status === "IN_PROGRESS") {
      setMessage("Finish today's battle before changing your saved squad.");
      return;
    }
    setMessage(null);
    setSquadKeys((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key);
      if (current.length >= 3) {
        setMessage("A battle squad contains exactly three cards. Remove one before adding another.");
        return current;
      }
      return [...current, key];
    });
  }

  async function saveSquad() {
    if (squadKeys.length !== 3) return;
    setBusy("save"); setMessage(null);
    try {
      const response = await fetch("/api/game/deck", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: squadName, cardKeys: squadKeys })
      });
      const result = await response.json() as { error?: string; loadout?: { name: string; cardKeys: string[] } };
      if (!response.ok || !result.loadout) throw new Error(result.error ?? "Squad could not be saved.");
      setSavedKeys(result.loadout.cardKeys);
      setSquadKeys(result.loadout.cardKeys);
      setSquadName(result.loadout.name);
      setSavedName(result.loadout.name);
      setMessage("Main Squad saved. These three cards are ready for the arena.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Squad could not be saved.");
    } finally { setBusy(null); }
  }

  async function battleCommand(command: "start" | "turn", action?: BattleAction) {
    setBusy(command === "start" ? "start" : action ?? "attack"); setMessage(null);
    try {
      const response = await fetch("/api/game/battle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(command === "start" ? { command } : { command, action })
      });
      const result = await response.json() as { error?: string; battle?: BattleResult; started?: boolean; advanced?: boolean };
      if (!response.ok || !result.battle) throw new Error(result.error ?? "Battle unavailable.");
      const completedNow = battle?.status === "IN_PROGRESS" && result.battle.status !== "IN_PROGRESS";
      setBattle(result.battle);
      setHistory((current) => [result.battle!, ...current.filter((entry) => entry.battleDay !== result.battle!.battleDay)].slice(0, 10));
      if (completedNow) {
        setBattlePoints((current) => current + result.battle!.leaderboardPoints);
        setLifetimePoints((current) => current + result.battle!.leaderboardPoints);
      }
      if (result.battle.status === "IN_PROGRESS") setMessage(command === "start" ? "Battle started. Choose your first action." : "Turn resolved by the server.");
      else setMessage(result.battle.didWin ? "Victory! Rewards and card mastery were added to your profile." : "Defeat. Participation rewards and card mastery were added to your profile.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Battle unavailable.");
    } finally { setBusy(null); }
  }

  async function trainCard(itemId: (typeof BATTLE_TRAINING_ITEMS)[number]["id"]) {
    if (!trainingCardKey) return;
    setBusy("training"); setMessage(null);
    try {
      const response = await fetch("/api/game/training", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ cardKey: trainingCardKey, itemId })
      });
      const result = await response.json() as { error?: string; battlePoints?: number; item?: { name: string; masteryXp: number }; card?: BattleCardData };
      if (!response.ok || result.battlePoints === undefined || !result.item || !result.card) throw new Error(result.error ?? "Training unavailable.");
      setBattlePoints(result.battlePoints);
      setDeckCards((current) => current.map((card) => card.key === result.card!.key ? result.card! : card));
      setMessage(`${result.item.name} complete: ${result.card.name} gained ${result.item.masteryXp} Mastery XP and reached Level ${result.card.masteryLevel}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Training unavailable.");
    } finally { setBusy(null); }
  }

  return <>
    <section className="squad-builder-panel game-panel">
      <div className="game-section-heading"><div><p className="eyebrow">Saved deck</p><h2>Build your Main Squad</h2><p>Choose exactly three owned NFTs. Their order decides who enters the arena first.</p></div><strong>{squadKeys.length}/3 selected</strong></div>
      <div className="squad-builder-controls">
        <label><span>Squad name</span><input maxLength={30} onChange={(event) => setSquadName(event.target.value)} value={squadName} /></label>
        <div className="selected-squad-preview">{selectedCards.map((card, index) => <button onClick={() => toggleCard(card.key)} type="button" key={card.key}><span>{index + 1}</span>{card.imageUrl ? <img alt="" src={card.imageUrl} /> : <i>?</i>}<strong>{card.name}</strong></button>)}{Array.from({ length: Math.max(0, 3 - selectedCards.length) }, (_, index) => <div className="empty-squad-slot" key={`empty-${index}`}>Choose fighter</div>)}</div>
        <button className="button primary" disabled={busy !== null || squadKeys.length !== 3 || !squadChanged && squadName === savedName} onClick={() => void saveSquad()} type="button">{busy === "save" ? "Saving..." : squadChanged || squadName !== savedName ? "Save Main Squad" : "Squad saved"}</button>
      </div>
    </section>

    <section className="daily-battle-panel turn-battle-panel">
      <div><p className="eyebrow">Turn-based daily arena</p><h2>{!battle ? "Your encounter is ready" : battle.status === "IN_PROGRESS" ? `Battle ${battle.enemyName}` : battle.didWin ? "Victory secured" : "Today's battle is complete"}</h2><p>One encounter per UTC day. Every attack, ability and reward is verified by the server with no token spending.</p></div>
      {!battle && <div className={`daily-enemy-preview ${dailyEncounter.difficulty.toLowerCase()}`}><span>{dailyEncounter.difficulty} encounter</span><strong>{dailyEncounter.name}</strong><small>{dailyEncounter.powerLevel} power</small><div><b>Win: +{dailyEncounter.victoryRewards.xp} XP · +{dailyEncounter.victoryRewards.battlePoints} BP · +{dailyEncounter.victoryRewards.masteryXp} Mastery</b><b>Defeat: +{dailyEncounter.defeatRewards.xp} XP · +{dailyEncounter.defeatRewards.battlePoints} BP · +{dailyEncounter.defeatRewards.masteryXp} Mastery</b></div></div>}
      {!battle && <div className="selected-fighter"><span>Saved squad</span><strong>{savedKeys.length === 3 ? `${savedKeys.length} fighters ready` : "Save three fighters"}</strong><small>{squadChanged ? "Unsaved squad changes" : squadName}</small></div>}
      {!battle && <button className="button primary battle-today-button" disabled={!canBattle || busy !== null || savedKeys.length !== 3 || squadChanged} onClick={() => void battleCommand("start")} type="button">{busy === "start" ? "Opening arena..." : "Start Daily Battle"}</button>}
      {combat && <CombatArena difficulty={battle?.difficulty ?? dailyEncounter.difficulty} state={combat} />}
      {combat?.status === "IN_PROGRESS" && activeCombatCard && <div className="combat-actions">
        <button className="button" disabled={busy !== null} onClick={() => void battleCommand("turn", "attack")} type="button">{busy === "attack" ? "Resolving..." : "Attack"}</button>
        <button className="button primary" disabled={busy !== null || activeCombatCard.abilityCooldown > 0} onClick={() => void battleCommand("turn", "ability")} type="button">{busy === "ability" ? "Resolving..." : activeCombatCard.abilityCooldown > 0 ? `${activeCombatCard.abilityName} · ${activeCombatCard.abilityCooldown}` : activeCombatCard.abilityName}</button>
      </div>}
      {message && <p className="notice">{message}</p>}
      {combat && <details className="combat-log" open={combat.status !== "IN_PROGRESS"}><summary>Battle log · {combat.log.length} events</summary><div>{[...combat.log].reverse().map((entry, index) => <p className={entry.actor} key={`${entry.turn}:${index}`}><span>Turn {entry.turn}</span>{entry.message}</p>)}</div></details>}
      {battle && battle.battleVersion === 2 && battle.status !== "IN_PROGRESS" && <div className={battle.didWin ? "battle-result victory" : "battle-result defeat"}>
        <p className="eyebrow">{battle.didWin ? "Victory" : "Defeat"}</p><h3>Your squad vs {battle.enemyName}</h3><p>{battle.damageDealt} total damage dealt and {battle.damageTaken} damage taken.</p>
        <div><span>Difficulty <strong>{battle.difficulty}</strong></span><span>XP <strong>+{battle.xpReward}</strong></span><span>Battle points <strong>+{battle.leaderboardPoints}</strong></span><span>Mastery per card <strong>+{battle.masteryXpReward}</strong></span><span>Turns <strong>{combat?.turn ?? 1}</strong></span></div>
      </div>}
      {battle && battle.battleVersion === 1 && <div className={battle.didWin ? "battle-result victory" : "battle-result defeat"}><p className="eyebrow">Legacy battle</p><h3>{battle.cardName} vs {battle.enemyName}</h3><p>Completed before turn-based combat launched.</p></div>}
    </section>

    <section className="battle-progression-grid">
      <article className="game-panel battle-training-shop"><div className="game-section-heading"><div><p className="eyebrow">Battle Point shop</p><h2>Train a card</h2><p>Spend available Battle Points without reducing your lifetime leaderboard score.</p></div><strong>{battlePoints} BP available</strong></div><label><span>Choose an owned fighter</span><select onChange={(event) => setTrainingCardKey(event.target.value)} value={trainingCardKey}>{deckCards.map((card) => <option key={card.key} value={card.key}>{card.name} · Level {card.masteryLevel}</option>)}</select></label><div className="training-item-grid">{BATTLE_TRAINING_ITEMS.map((item) => <button disabled={busy !== null || battle?.status === "IN_PROGRESS" || battlePoints < item.cost || deckCards.find((card) => card.key === trainingCardKey)?.masteryLevel === 10} key={item.id} onClick={() => void trainCard(item.id)} type="button"><span>{item.name}</span><strong>+{item.masteryXp} Mastery XP</strong><small>{item.description}</small><b>{item.cost} BP</b></button>)}</div><p className="rule-note">Lifetime Battle Points earned: {lifetimePoints}. Training never reduces that total.</p></article>
      <article className="game-panel battle-history-panel"><div className="game-section-heading"><div><p className="eyebrow">Arena record</p><h2>Battle history</h2></div><strong>{history.filter((entry) => entry.status !== "IN_PROGRESS" && entry.didWin).length} recent wins</strong></div><div className="battle-history-list">{history.length ? history.map((entry) => <div className={`${entry.status === "IN_PROGRESS" ? "active" : entry.didWin ? "victory" : "defeat"}`} key={entry.battleDay}><time>{new Date(entry.battleDay).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })}</time><div><strong>{entry.enemyName}</strong><small>{entry.difficulty} · {entry.status === "IN_PROGRESS" ? "In progress" : entry.didWin ? "Victory" : "Defeat"}</small></div><span>+{entry.xpReward} XP</span><b>+{entry.leaderboardPoints} BP</b></div>) : <p>No battles completed yet.</p>}</div></article>
    </section>

    <section><div className="battle-card-grid">{deckCards.map((card) => <BattleCard card={card} key={card.key} onSelect={() => toggleCard(card.key)} selected={squadKeys.includes(card.key)} />)}</div></section>
  </>;
}
