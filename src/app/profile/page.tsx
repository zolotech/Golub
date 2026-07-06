import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProfileEditor } from "@/components/profile-editor";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { db } from "@/lib/db";
import { shouldWriteDatabase } from "@/lib/env";

function DatabaseNotice({ wallet, connectionFailed = false }: { wallet: string; connectionFailed?: boolean }) {
  return <main className="profile-page">
    <header className="leaderboard-header">
      <div><p className="eyebrow">Collector profile</p><h1>Profile storage is not ready</h1><p className="muted">Your Golubiro dashboard still works without profile storage.</p></div>
    </header>
    <section className="profile-panel database-setup-panel">
      <div className="section-heading compact"><p className="eyebrow">New Golubiro database</p><h2>{connectionFailed ? "PostgreSQL could not be reached" : "Enable persistent profiles"}</h2></div>
      <p>Profiles, linked wallets and public usernames need a PostgreSQL database created only for Golubiro.</p>
      <p className="notice">Signed-in wallet: <code>{wallet}</code></p>
      <ol>
        <li>Start a local PostgreSQL database named <code>golub_starter</code>.</li>
        <li>Run <code>npm run prisma:migrate</code>.</li>
        <li>Set <code>ENABLE_DATABASE_WRITES=true</code> in <code>.env.local</code>.</li>
        <li>Restart the app, sign out, then sign in again to create your profile.</li>
      </ol>
      <p className="muted">Remote database connections remain blocked unless <code>ALLOW_REMOTE_DATABASE=true</code> is also set.</p>
    </section>
  </main>;
}

export default async function ProfilePage() {
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");
  if (!shouldWriteDatabase()) return <DatabaseNotice wallet={session.wallet} />;
  if (session.profileId.startsWith("wallet:")) return <DatabaseNotice wallet={session.wallet} />;

  let profile;
  try {
    profile = await db.user.findUnique({
      where: { id: session.profileId },
      select: {
        slug: true, displayName: true, bio: true, xHandle: true, discordUsername: true, avatarUrl: true,
        wallets: {
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          select: { id: true, network: true, address: true, label: true, isPrimary: true }
        }
      }
    });
  } catch {
    return <DatabaseNotice connectionFailed wallet={session.wallet} />;
  }
  if (!profile) return <DatabaseNotice wallet={session.wallet} />;

  return <main className="profile-page">
    <header className="leaderboard-header">
      <div><p className="eyebrow">Collector profile</p><h1>{profile.displayName || "Your profile"}</h1><p className="muted">Combine verified wallets and manage your public collector identity.</p></div>
      {profile.slug && <div className="leaderboard-actions"><Link className="button" href={`/profile/${profile.slug}`}>View public profile</Link></div>}
    </header>
    <ProfileEditor initialProfile={profile} />
  </main>;
}
