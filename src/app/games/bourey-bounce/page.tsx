import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import projectConfig from "@/config/project";
import { BoureyBounceGame } from "@/components/games/bourey-bounce-game";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Bourey Bounce: Gateway Run",
  description: "A playable BBNFT arcade run through the Bourverse Gateway."
};

export default async function BoureyBouncePage() {
  if (!projectConfig.games.arcadeEnabled) notFound();
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");

  return <main className="bourey-page">
    <header className="bourey-page-header">
      <div><p className="eyebrow">Bourverse Arcade · Version 1</p><h1>Bourey Bounce: Gateway Run</h1><p>A one-button BBNFT survival run built for desktop and mobile. Collect POOP Coins, clear glowing gateways and chase your local high score.</p></div>
    </header>
    <BoureyBounceGame />
    <section className="bourey-coming-soon">
      <div><span>Next collectible</span><strong>SHEESH Diamonds</strong><small>Rare bonus-score drops</small></div>
      <div><span>Next power-up</span><strong>Diamond Hands</strong><small>Block one collision</small></div>
      <div><span>Future skins</span><strong>Bulley · Phase Two · TOGA Bear</strong><small>Holder unlocks planned</small></div>
      <div><span>Competition mode</span><strong>Online Leaderboard</strong><small>Verified personal bests are live</small></div>
    </section>
  </main>;
}
