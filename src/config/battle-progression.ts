export type BattleTrainingItem = {
  id: "field-drill" | "power-session" | "elite-camp";
  name: string;
  description: string;
  cost: number;
  masteryXp: number;
};

export const BATTLE_TRAINING_ITEMS: readonly BattleTrainingItem[] = [
  { id: "field-drill", name: "Field Drill", description: "A quick workout for one owned card.", cost: 10, masteryXp: 25 },
  { id: "power-session", name: "Power Session", description: "Focused training with a larger mastery gain.", cost: 25, masteryXp: 75 },
  { id: "elite-camp", name: "Elite Camp", description: "The best Battle Point value for serious fighters.", cost: 50, masteryXp: 175 }
];
