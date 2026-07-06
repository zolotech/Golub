import type { Metadata } from "next";
import { cookies } from "next/headers";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import projectConfig from "@/config/project";
import { PoopManGame } from "@/components/games/poop-man-game";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";

export const metadata: Metadata = {
  title: "POOP MAN V2: Bourverse Maze Run",
  description: "Choose your character, conquer three mazes, collect SHEESH and escape the Bourverse."
};

export default async function PoopManPage() {
  if (!projectConfig.games.arcadeEnabled) notFound();
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");

  return <main className="poop-man-page">
    <header className="poop-man-page-header">
      <div><p className="eyebrow">Bourverse Arcade · Version 2</p><h1>POOP MAN</h1><h2>Bourverse Maze Run</h2><p>Choose a BBNFT character skin and conquer three increasingly chaotic mazes. Collect every POOP and Gateway Key, hunt SHEESH Diamonds, trigger Bourish Mode and blast animated enemies with Booger Bombs.</p></div>
      <Image alt="POOP MAN Bourverse Maze Run concept artwork" height={1024} priority src="/games/poop-man/assets/poop-man-concept.png" width={1536} />
    </header>

    <PoopManGame />

    <section className="poop-man-how-to">
      <div><p className="eyebrow">How to play V2</p><h2>Collect. Power up. Conquer.</h2><p>Use arrows, WASD, on-screen controls or swipe over the maze. Press B or tap Fire Bomb to use a stored Booger Bomb. Complete a level to unlock the next gateway.</p></div>
      <div className="poop-man-rule-grid">
        <article><span>01</span><h3>Clear the POOP</h3><p>Each POOP is worth 10 points. SHEESH Diamonds and the key add larger bonuses.</p></article>
        <article><span>02</span><h3>Use your powers</h3><p>Diamond Hands defeats enemies, Bear Armour blocks one hit and Bourish Mode doubles collected points.</p></article>
        <article><span>03</span><h3>Fire Booger Bombs</h3><p>Collect a Booger Bomb and fire it to blast nearby Paper Hands, Rug Pullers and Fake Minters.</p></article>
        <article><span>04</span><h3>Unlock three levels</h3><p>Escape Bour Cave, Bull Run Street and the five-enemy Gateway Core.</p></article>
        <article><span>05</span><h3>Choose your skin</h3><p>Run as Bourey, Bulley, Phase Two, Toga Bear, Alpha Bear or Phase Blue.</p></article>
        <article><span>06</span><h3>Protect your lives</h3><p>You have three lives. Faster escapes and higher levels earn larger completion bonuses.</p></article>
      </div>
    </section>

    <details className="poop-man-field-guide">
      <summary>Open the POOP MAN character and asset field guide</summary>
      <Image alt="POOP MAN character, enemy, collectible and maze artwork guide" height={1024} src="/games/poop-man/assets/poop-man-field-guide.png" width={1536} />
    </details>
  </main>;
}
