"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export type AdminWalletRow = {
  id: string;
  network: "EVM" | "SOLANA";
  address: string;
  label: string | null;
  isPrimary: boolean;
  verifiedAt: string;
};

export type AdminUserRow = {
  id: string;
  slug: string | null;
  displayName: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  wallets: AdminWalletRow[];
  xp: number;
  streak: number;
  battles: number;
  isAdmin: boolean;
};

export type AdminErrorRow = {
  id: string;
  event: string;
  wallet: string | null;
  path: string | null;
  message: string | null;
  status: number | null;
  createdAt: string;
};

type AdminDashboardProps = {
  initialUsers: AdminUserRow[];
  errors: AdminErrorRow[];
};

function shortAddress(address: string) {
  return `${address.slice(0, 7)}...${address.slice(-5)}`;
}

function formatDate(value: string | null) {
  if (!value) return "Never";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

async function deleteRequest(path: string) {
  const response = await fetch(path, { method: "DELETE", credentials: "include" });
  const result = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) throw new Error(result?.error ?? "Admin action failed.");
}

export function AdminDashboard({ initialUsers, errors }: AdminDashboardProps) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const filteredUsers = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return users;
    return users.filter((user) =>
      [user.displayName, user.slug, user.id, ...user.wallets.flatMap((wallet) => [wallet.address, wallet.label])]
        .some((value) => value?.toLowerCase().includes(search))
    );
  }, [query, users]);

  async function removeWallet(user: AdminUserRow, wallet: AdminWalletRow) {
    if (!window.confirm(`Remove ${wallet.network} wallet ${shortAddress(wallet.address)} from ${user.displayName || user.slug || "this account"}? Their active sessions will be revoked.`)) return;
    setBusyId(wallet.id);
    setFeedback(null);
    try {
      await deleteRequest(`/api/admin/wallets/${wallet.id}`);
      setUsers((current) => current.map((entry) => entry.id === user.id ? { ...entry, wallets: entry.wallets.filter((item) => item.id !== wallet.id) } : entry));
      setFeedback("Wallet removed and account sessions revoked.");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Wallet removal failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeUser(user: AdminUserRow) {
    const name = user.displayName || user.slug || "this unnamed account";
    if (!window.confirm(`Permanently remove ${name}, all linked wallets, profile data and game progress? This cannot be undone.`)) return;
    setBusyId(user.id);
    setFeedback(null);
    try {
      await deleteRequest(`/api/admin/users/${user.id}`);
      setUsers((current) => current.filter((entry) => entry.id !== user.id));
      setFeedback("Account and linked data removed.");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Account removal failed.");
    } finally {
      setBusyId(null);
    }
  }

  return <>
    <section className="admin-panel admin-users-panel">
      <div className="admin-panel-heading">
        <div><p className="eyebrow">Account management</p><h2>Users and linked wallets</h2></div>
        <label className="admin-search"><span>Search users</span><input onChange={(event) => setQuery(event.target.value)} placeholder="Name, slug or wallet" type="search" value={query} /></label>
      </div>
      {feedback && <p className="admin-feedback" role="status">{feedback}</p>}
      <div className="admin-user-list">
        {filteredUsers.map((user) => <article className={user.isAdmin ? "admin-user-card protected" : "admin-user-card"} key={user.id}>
          <div className="admin-user-summary">
            <div><span>{user.isAdmin ? "Protected admin" : "Collector account"}</span><h3>{user.displayName || user.slug || "Unnamed collector"}</h3><small>{user.slug ? `/profile/${user.slug}` : user.id}</small></div>
            <dl><div><dt>Joined</dt><dd>{formatDate(user.createdAt)}</dd></div><div><dt>Last login</dt><dd>{formatDate(user.lastLoginAt)}</dd></div><div><dt>XP</dt><dd>{user.xp.toLocaleString()}</dd></div><div><dt>Streak</dt><dd>{user.streak} days</dd></div><div><dt>Battles</dt><dd>{user.battles}</dd></div></dl>
            <button className="admin-danger-button" disabled={user.isAdmin || busyId === user.id} onClick={() => void removeUser(user)}>{busyId === user.id ? "Removing..." : "Remove account"}</button>
          </div>
          <div className="admin-wallet-list">
            {user.wallets.map((wallet) => <div className="admin-wallet-row" key={wallet.id}>
              <span className={`admin-network ${wallet.network.toLowerCase()}`}>{wallet.network}</span>
              <div><strong>{wallet.label || shortAddress(wallet.address)}</strong><code>{wallet.address}</code><small>{wallet.isPrimary ? "Primary · " : ""}Verified {formatDate(wallet.verifiedAt)}</small></div>
              <button
                disabled={user.isAdmin || busyId === wallet.id || busyId === user.id}
                onClick={() => void (user.wallets.length === 1 ? removeUser(user) : removeWallet(user, wallet))}
              >
                {busyId === wallet.id || busyId === user.id
                  ? "Removing..."
                  : user.wallets.length === 1
                    ? "Remove account + wallet"
                    : "Remove wallet"}
              </button>
            </div>)}
          </div>
        </article>)}
        {!filteredUsers.length && <p className="admin-empty">No users match that search.</p>}
      </div>
    </section>

    <section className="admin-panel admin-error-panel">
      <div className="admin-panel-heading"><div><p className="eyebrow">User incident log</p><h2>Recent errors and failed actions</h2></div><p>Newest first · up to 150 entries</p></div>
      <div className="admin-error-table-wrap">
        <table className="admin-error-table"><thead><tr><th>Time</th><th>Event</th><th>User / wallet</th><th>Page or API</th><th>Details</th></tr></thead>
          <tbody>{errors.map((error) => <tr key={error.id}><td>{formatDate(error.createdAt)}</td><td><span>{error.event.replaceAll("_", " ")}</span>{error.status && <small>HTTP {error.status}</small>}</td><td>{error.wallet ? shortAddress(error.wallet) : "Anonymous"}</td><td><code>{error.path || "—"}</code></td><td>{error.message || "No additional details"}</td></tr>)}</tbody>
        </table>
        {!errors.length && <p className="admin-empty">No user errors have been recorded yet.</p>}
      </div>
    </section>
  </>;
}
