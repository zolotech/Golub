import { cookies } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import { AuthPanel } from "@/components/auth-panel";
import { LogoutButton } from "@/components/logout-button";
import { getSessionFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { isAdminWallet } from "@/lib/admin";
import { db } from "@/lib/db";
import projectConfig from "../../project.config";

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export async function SiteNavigation() {
  const cookieStore = await cookies();
  const session = await getSessionFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value).catch(() => null);
  const wallets = session
    ? await db.wallet.findMany({
        where: { userId: session.profileId },
        select: { network: true, address: true }
      }).catch(() => [{ network: session.network, address: session.wallet }])
    : [];
  const hasEvm = wallets.some((wallet) => wallet.network === "EVM");
  const hasSolana = wallets.some((wallet) => wallet.network === "SOLANA");
  const adminAccess = wallets.some((wallet) => wallet.network === "EVM" && isAdminWallet(wallet.address));

  return (
    <header className="site-navigation">
      <div className="site-navigation__inner">
        <Link className="site-navigation__brand" href="/">
          <span><Image alt="" height={30} src={projectConfig.logos.mark} width={30} /></span>
          <strong>{projectConfig.name}</strong>
        </Link>

        <nav className="site-navigation__links" aria-label="Site navigation">
          {projectConfig.navigation.map((group) => {
            if (group.visibility === "authenticated" && !session) return null;
            const items = group.items.filter((item) => !item.network
              || (item.network === "EVM" ? hasEvm : hasSolana));
            if (!items.length) return null;
            return (
              <div className="site-navigation__group" key={group.label}>
                <span className="site-navigation__label">{group.label}</span>
                {items.map((item) => <Link href={item.href} key={item.href}>{item.label}</Link>)}
              </div>
            );
          })}

          {adminAccess && (
            <div className="site-navigation__group admin-link">
              <span className="site-navigation__label">Manage</span>
              <Link href="/admin">Admin</Link>
            </div>
          )}
        </nav>

        <div className="site-navigation__account">
          {session ? (
            <>
              <div className="site-navigation__identity">
                <span>{session.network} holder</span>
                <strong>{shortAddress(session.wallet)}</strong>
              </div>
              <LogoutButton />
            </>
          ) : (
            <AuthPanel variant="compact" />
          )}
        </div>
      </div>
    </header>
  );
}
