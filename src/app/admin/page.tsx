import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { isAdminProfile, isAdminWallet } from "@/lib/admin";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { db } from "@/lib/db";
import { simulateCollectionBalance } from "@/lib/battle-engine";
import { AdminDashboard, type AdminErrorRow, type AdminUserRow } from "@/components/admin-dashboard";

export const dynamic = "force-dynamic";

const errorWhere = {
  OR: [
    { event: { contains: "error", mode: "insensitive" } },
    { event: { contains: "failed", mode: "insensitive" } },
    { event: { contains: "denied", mode: "insensitive" } },
    { event: { contains: "rate_limited", mode: "insensitive" } },
    { event: { equals: "gate_fail" } }
  ]
} satisfies Prisma.AuditLogWhereInput;

function metadataDetails(metadata: Prisma.JsonValue | null) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return { path: null, message: null, status: null };
  const path = typeof metadata.path === "string" ? metadata.path : typeof metadata.source === "string" ? metadata.source : null;
  const message = typeof metadata.message === "string" ? metadata.message : typeof metadata.reason === "string" ? metadata.reason : null;
  const status = typeof metadata.status === "number" ? metadata.status : null;
  return { path, message, status };
}

export default async function AdminPage() {
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/");
  if (!(await isAdminProfile(session.profileId))) notFound();

  const sinceYesterday = new Date(Date.now() - 86_400_000);
  const [users, errorLogs, userCount, walletCount, evmWallets, solanaWallets, activeSessions, battles, errorsToday] = await Promise.all([
    db.user.findMany({
      orderBy: [{ lastLoginAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: {
        id: true, slug: true, displayName: true, createdAt: true, lastLoginAt: true,
        wallets: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { id: true, network: true, address: true, label: true, isPrimary: true, verifiedAt: true } },
        gameProgress: { select: { xp: true, currentStreak: true, battleWins: true, battleLosses: true } }
      }
    }),
    db.auditLog.findMany({ where: errorWhere, orderBy: { createdAt: "desc" }, take: 150 }),
    db.user.count(),
    db.wallet.count(),
    db.wallet.count({ where: { network: "EVM" } }),
    db.wallet.count({ where: { network: "SOLANA" } }),
    db.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    db.gameBattle.count(),
    db.auditLog.count({ where: { AND: [errorWhere, { createdAt: { gte: sinceYesterday } }] } })
  ]);

  const userRows: AdminUserRow[] = users.map((user) => ({
    id: user.id,
    slug: user.slug,
    displayName: user.displayName,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    wallets: user.wallets.map((wallet) => ({ ...wallet, verifiedAt: wallet.verifiedAt.toISOString() })),
    xp: user.gameProgress?.xp ?? 0,
    streak: user.gameProgress?.currentStreak ?? 0,
    battles: (user.gameProgress?.battleWins ?? 0) + (user.gameProgress?.battleLosses ?? 0),
    isAdmin: user.wallets.some((wallet) => wallet.network === "EVM" && isAdminWallet(wallet.address))
  }));
  const errorRows: AdminErrorRow[] = errorLogs.map((log) => ({
    id: log.id,
    event: log.event,
    wallet: log.wallet,
    createdAt: log.createdAt.toISOString(),
    ...metadataDetails(log.metadata)
  }));
  const balanceReport = simulateCollectionBalance(250);

  return <main className="admin-page">
    <header className="admin-hero">
      <div><p className="eyebrow">Private administration</p><h1>Site control room</h1><p>Manage collector accounts, inspect linked wallets and review user-facing errors.</p></div>
      <div className="admin-stat-grid">
        <div><span>Users</span><strong>{userCount.toLocaleString()}</strong></div><div><span>Linked wallets</span><strong>{walletCount.toLocaleString()}</strong><small>{evmWallets} EVM · {solanaWallets} SOL</small></div><div><span>Active sessions</span><strong>{activeSessions.toLocaleString()}</strong></div><div><span>Battles fought</span><strong>{battles.toLocaleString()}</strong></div><div className={errorsToday ? "warning" : undefined}><span>Errors · 24h</span><strong>{errorsToday.toLocaleString()}</strong></div>
      </div>
    </header>
    <div className="admin-content">
      <section className="admin-panel battle-balance-panel"><div className="admin-panel-heading"><div><p className="eyebrow">Battle balance lab</p><h2>Base-squad simulation</h2></div><p>250 deterministic fights per collection · target band 20–80%</p></div><div className="battle-balance-grid">{balanceReport.map((row) => <div className={row.winRate >= 20 && row.winRate <= 80 ? "balanced" : "review"} key={row.collectionId}><span>{row.collectionName}</span><strong>{row.winRate}% wins</strong><small>{row.wins}W / {row.losses}L · {row.averageTurns} average turns</small></div>)}</div></section>
      <AdminDashboard errors={errorRows} initialUsers={userRows} />
    </div>
  </main>;
}
