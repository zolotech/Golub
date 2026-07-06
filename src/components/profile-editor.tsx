"use client";

import bs58 from "bs58";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useEffect, useState } from "react";
import { SiweMessage } from "siwe";
import { useAccount, useSignMessage } from "wagmi";
import { publicEnv } from "@/lib/public-env";
import projectConfig from "../../project.config";
import { buildSolanaSignInMessage } from "@/lib/solana-message";

type Wallet = { id: string; network: "EVM" | "SOLANA"; address: string; label: string | null; isPrimary: boolean };
export type EditableProfile = {
  slug: string | null; displayName: string | null; bio: string | null; xHandle: string | null;
  discordUsername: string | null; avatarUrl: string | null; wallets: Wallet[];
};
type AvatarAsset = { key: string; name: string; collection: string; imageUrl: string; network: "EVM" | "SOLANA" };

type SolanaProvider = {
  publicKey?: { toString(): string };
  connect(): Promise<{ publicKey?: { toString(): string } }>;
  signMessage(message: Uint8Array, display?: string): Promise<Uint8Array | { signature: Uint8Array }>;
};

function solanaProvider() {
  const target = window as Window & {
    phantom?: { solana?: SolanaProvider }; solana?: SolanaProvider; solflare?: SolanaProvider;
  };
  return target.phantom?.solana ?? target.solana ?? target.solflare ?? null;
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function ProfileEditor({ initialProfile }: { initialProfile: EditableProfile }) {
  const [profile, setProfile] = useState(initialProfile);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarAssets, setAvatarAssets] = useState<AvatarAsset[]>([]);
  const [avatarsLoading, setAvatarsLoading] = useState(true);
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const appUrl = new URL(publicEnv.NEXT_PUBLIC_APP_URL);

  useEffect(() => {
    void fetch("/api/profile/assets", { credentials: "include", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ assets: AvatarAsset[] }> : { assets: [] })
      .then((result) => setAvatarAssets(result.assets))
      .catch(() => setAvatarAssets([]))
      .finally(() => setAvatarsLoading(false));
  }, [profile.wallets.length]);

  function updateField(field: "slug" | "displayName" | "bio" | "xHandle" | "discordUsername", value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
  }

  async function saveProfile() {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH", headers: { "content-type": "application/json" }, credentials: "include",
        body: JSON.stringify({
          slug: profile.slug ?? "",
          displayName: profile.displayName ?? "",
          bio: profile.bio ?? "",
          xHandle: profile.xHandle ?? "",
          discordUsername: profile.discordUsername ?? "",
          avatarUrl: profile.avatarUrl ?? ""
        })
      });
      const result = await response.json() as { error?: string; profile?: EditableProfile };
      if (!response.ok) throw new Error(result.error ?? "Profile update failed.");
      if (result.profile) setProfile(result.profile);
      setMessage("Profile saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Profile update failed.");
    } finally { setBusy(false); }
  }

  async function linkEvmWallet() {
    if (!address) return setMessage("Connect the EVM wallet you want to link first.");
    setBusy(true); setMessage(null);
    try {
      const nonceResponse = await fetch("/api/auth/nonce", { credentials: "include", cache: "no-store" });
      if (!nonceResponse.ok) throw new Error("Could not request a linking nonce.");
      const { nonce } = await nonceResponse.json() as { nonce: string };
      const siwe = new SiweMessage({
        domain: appUrl.host, address, statement: projectConfig.auth.linkEvmStatement,
        uri: appUrl.origin, version: "1", chainId: publicEnv.NEXT_PUBLIC_ETHEREUM_CHAIN_ID, nonce,
        issuedAt: new Date().toISOString(), expirationTime: new Date(Date.now() + 5 * 60 * 1000).toISOString()
      });
      const prepared = siwe.prepareMessage();
      const signature = await signMessageAsync({ message: prepared });
      const response = await fetch("/api/profile/wallets/evm", {
        method: "POST", headers: { "content-type": "application/json" }, credentials: "include",
        body: JSON.stringify({ message: prepared, signature })
      });
      const result = await response.json() as { error?: string; wallet?: string; walletId?: string };
      if (!response.ok) throw new Error(result.error ?? "Wallet linking failed.");
      if (result.wallet && !profile.wallets.some((wallet) => wallet.network === "EVM" && wallet.address === result.wallet)) {
        setProfile((current) => ({ ...current, wallets: [...current.wallets, { id: result.walletId ?? result.wallet!, network: "EVM", address: result.wallet!, label: null, isPrimary: false }] }));
      }
      setMessage("EVM wallet linked.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Wallet linking failed."); }
    finally { setBusy(false); }
  }

  async function linkSolanaWallet() {
    setBusy(true); setMessage(null);
    try {
      const provider = solanaProvider();
      if (!provider) throw new Error("Install Phantom or Solflare first.");
      const connected = await provider.connect();
      const wallet = connected.publicKey?.toString() ?? provider.publicKey?.toString();
      if (!wallet) throw new Error("The Solana wallet did not return an address.");
      const nonceResponse = await fetch("/api/auth/nonce", { credentials: "include", cache: "no-store" });
      if (!nonceResponse.ok) throw new Error("Could not request a linking nonce.");
      const { nonce } = await nonceResponse.json() as { nonce: string };
      const fields = {
        domain: appUrl.host, wallet, uri: appUrl.origin, nonce, purpose: "link" as const,
        issuedAt: new Date().toISOString(), expirationTime: new Date(Date.now() + 5 * 60 * 1000).toISOString()
      };
      const signedMessage = buildSolanaSignInMessage(fields);
      const signed = await provider.signMessage(new TextEncoder().encode(signedMessage), "utf8");
      const signature = signed instanceof Uint8Array ? signed : signed.signature;
      const response = await fetch("/api/profile/wallets/solana", {
        method: "POST", headers: { "content-type": "application/json" }, credentials: "include",
        body: JSON.stringify({ ...fields, message: signedMessage, signature: bs58.encode(signature) })
      });
      const result = await response.json() as { error?: string; wallet?: string; walletId?: string };
      if (!response.ok) throw new Error(result.error ?? "Wallet linking failed.");
      if (result.wallet && !profile.wallets.some((item) => item.network === "SOLANA" && item.address === result.wallet)) {
        setProfile((current) => ({ ...current, wallets: [...current.wallets, { id: result.walletId ?? result.wallet!, network: "SOLANA", address: result.wallet!, label: null, isPrimary: false }] }));
      }
      setMessage("Solana wallet linked.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Wallet linking failed."); }
    finally { setBusy(false); }
  }

  async function removeWallet(wallet: Wallet) {
    if (wallet.isPrimary || !window.confirm(`Remove ${wallet.network} wallet ${shortAddress(wallet.address)} from this profile?`)) return;
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/profile/wallets", {
        method: "DELETE", headers: { "content-type": "application/json" }, credentials: "include",
        body: JSON.stringify({ walletId: wallet.id })
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Wallet removal failed.");
      setProfile((current) => ({ ...current, wallets: current.wallets.filter((item) => item.id !== wallet.id) }));
      setMessage("Wallet removed.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Wallet removal failed."); }
    finally { setBusy(false); }
  }

  return <div className="profile-layout">
    <section className="profile-panel">
      <div className="section-heading compact"><p className="eyebrow">Public identity</p><h2>Edit your profile</h2></div>
      <div className="profile-form">
        <label>Display name<input maxLength={50} onChange={(event) => updateField("displayName", event.target.value)} value={profile.displayName ?? ""} /></label>
        <label>Profile URL<input maxLength={30} onChange={(event) => updateField("slug", event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="your-name" value={profile.slug ?? ""} /></label>
        <label className="profile-field-wide">Bio<textarea maxLength={500} onChange={(event) => updateField("bio", event.target.value)} rows={5} value={profile.bio ?? ""} /></label>
        <label>X username<input maxLength={31} onChange={(event) => updateField("xHandle", event.target.value)} placeholder="@username" value={profile.xHandle ?? ""} /></label>
        <label>Discord username<input maxLength={40} onChange={(event) => updateField("discordUsername", event.target.value)} value={profile.discordUsername ?? ""} /></label>
      </div>
      <div className="profile-avatar-picker">
        <h3>Profile picture</h3>
        {avatarsLoading ? <p className="muted">Loading NFTs from linked wallets...</p> : avatarAssets.length ? <div className="profile-avatar-grid">
          {avatarAssets.map((asset) => <button className={profile.avatarUrl === asset.imageUrl ? "profile-avatar-option selected" : "profile-avatar-option"} key={asset.key} onClick={() => setProfile((current) => ({ ...current, avatarUrl: asset.imageUrl }))} title={`${asset.name} · ${asset.collection}`} type="button">
            <img alt={asset.name} src={asset.imageUrl} /><span>{asset.name}</span><small>{asset.network}</small>
          </button>)}
        </div> : <p className="muted">No supported NFT artwork was found in the linked wallets.</p>}
        {profile.avatarUrl && <button className="button" onClick={() => setProfile((current) => ({ ...current, avatarUrl: null }))} type="button">Remove profile picture</button>}
      </div>
      <div className="profile-actions">
        <button className="button primary" disabled={busy} onClick={() => void saveProfile()} type="button">{busy ? "Saving..." : "Save profile"}</button>
      </div>
    </section>

    <section className="profile-panel">
      <div className="section-heading compact"><p className="eyebrow">Verified ownership</p><h2>Linked wallets</h2></div>
      <div className="linked-wallet-list">{profile.wallets.map((wallet) => <div className="linked-wallet" key={`${wallet.network}:${wallet.address}`}>
        <div className="linked-wallet-heading"><span>{wallet.network}{wallet.isPrimary ? " · Primary" : ""}</span>{!wallet.isPrimary && <button className="wallet-remove-button" disabled={busy} onClick={() => void removeWallet(wallet)} type="button">Remove</button>}</div><strong>{shortAddress(wallet.address)}</strong><small>{wallet.address}</small>
      </div>)}</div>
      <p className="muted">Connect and sign with each additional wallet. A wallet can belong to only one profile.</p>
      <div className="profile-actions"><ConnectButton /><button className="button primary" disabled={busy || !address} onClick={() => void linkEvmWallet()} type="button">Link connected EVM wallet</button>{projectConfig.solana.enabled && <button className="button" disabled={busy} onClick={() => void linkSolanaWallet()} type="button">Link Solana wallet</button>}</div>
      {message && <p className="notice">{message}</p>}
    </section>
  </div>;
}
