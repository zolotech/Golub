"use client";

import { useEffect, useMemo, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useRouter } from "next/navigation";
import { SiweMessage } from "siwe";
import { useAccount, useSignMessage } from "wagmi";
import { publicEnv } from "@/lib/public-env";
import projectConfig from "../../project.config";

type VerifyState = "idle" | "loading" | "success" | "denied" | "error";
type AuthPanelProps = {
  variant?: "card" | "compact";
};

type AuthProfile = {
  wallet: string;
  tier: "HOLDER";
  totalOwned: number;
  totalPoints?: number;
  network: "EVM" | "SOLANA";
};

async function getAuthProfile() {
  const response = await fetch("/api/me", {
    credentials: "include",
    cache: "no-store"
  });

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as AuthProfile;
}

function extractErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  return "Unexpected error";
}

export function AuthPanel({ variant = "card" }: AuthPanelProps) {
  const router = useRouter();
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [state, setState] = useState<VerifyState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);

  const appUrl = useMemo(() => new URL(publicEnv.NEXT_PUBLIC_APP_URL), []);

  useEffect(() => {
    void getAuthProfile().then(setProfile).catch(() => setProfile(null));
  }, []);

  async function signInEvm() {
    if (!address) {
      return;
    }

    setState("loading");
    setErrorMessage(null);

    try {
      const nonceRes = await fetch("/api/auth/nonce", {
        method: "GET",
        credentials: "include"
      });

      if (!nonceRes.ok) {
        throw new Error("Failed to request SIWE nonce");
      }

      const { nonce } = (await nonceRes.json()) as { nonce: string };
      const message = new SiweMessage({
        domain: appUrl.host,
        address,
        statement: projectConfig.auth.signInStatement,
        uri: appUrl.origin,
        version: "1",
        chainId: publicEnv.NEXT_PUBLIC_ETHEREUM_CHAIN_ID,
        nonce,
        issuedAt: new Date().toISOString(),
        expirationTime: new Date(Date.now() + 5 * 60 * 1000).toISOString()
      });

      const signature = await signMessageAsync({
        message: message.prepareMessage()
      });

      const verifyRes = await fetch("/api/auth/siwe/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({
          message: message.prepareMessage(),
          signature
        })
      });

      if (verifyRes.status === 403) {
        const denied = (await verifyRes.json().catch(() => null)) as { error?: string } | null;
        setState("denied");
        setErrorMessage(denied?.error ?? null);
        return;
      }

      if (!verifyRes.ok) {
        const failed = (await verifyRes.json().catch(() => null)) as { reason?: string; error?: string } | null;
        throw new Error(failed?.reason ?? failed?.error ?? "SIWE verification failed.");
      }

      const authenticatedProfile = (await verifyRes.json()) as AuthProfile;
      setProfile(authenticatedProfile);
      setState("success");
      window.dispatchEvent(new CustomEvent("project-authenticated", { detail: authenticatedProfile }));
      router.refresh();
    } catch (error) {
      setState("error");
      setErrorMessage(extractErrorMessage(error));
    }
  }

  if (variant === "compact") {
    return (
      <ConnectButton.Custom>
        {({ account, chain, mounted, openAccountModal, openChainModal, openConnectModal }) => {
          const ready = mounted;
          const connected = ready && account && chain && address;
          const unsupported = connected && chain.unsupported;
          const authenticated = Boolean(
            connected && profile?.network === "EVM" && profile.wallet.toLowerCase() === address.toLowerCase()
          );

          function handleWalletClick() {
            if (!connected) {
              openConnectModal?.();
              return;
            }

            openAccountModal?.();
          }

          function handleSignMessage() {
            if (!connected) {
              openConnectModal?.();
              return;
            }

            if (unsupported) {
              openChainModal?.();
              return;
            }

            void signInEvm();
          }

          return (
            <div className="top-auth" id="wallet-access">
              <button
                className={connected ? "button wallet-button connected" : "button wallet-button"}
                disabled={!ready}
                onClick={handleWalletClick}
              >
                {connected ? account.displayName : "Connect Ethereum"}
              </button>
              {connected && !authenticated && (
                <button className="button primary" disabled={state === "loading"} onClick={handleSignMessage}>
                  {state === "loading" ? "Check wallet..." : unsupported ? "Switch network" : "Sign message"}
                </button>
              )}
              {authenticated && profile && (
                <a className="holder-summary" href="/dashboard">
                  <span>Total owned</span>
                  <strong>{profile.totalOwned}</strong>
                </a>
              )}
              {state === "success" && <p className="top-auth-success">Wallet verified</p>}
              {state === "denied" && <p className="top-auth-feedback">{errorMessage ?? "No qualifying asset found."}</p>}
              {state === "error" && <p className="top-auth-feedback">Sign-in failed: {errorMessage}</p>}
            </div>
          );
        }}
      </ConnectButton.Custom>
    );
  }

  return (
    <div className="auth-card">
      <div className="section-heading compact">
        <p className="eyebrow">Wallet authentication</p>
        <h2>Verify your holder access</h2>
      </div>
      <p className="muted">
        Connect your Ethereum wallet and sign a zero-gas SIWE message. Once signed in, additional EVM and
        Solana wallets can be securely linked from your profile.
      </p>
      <div className="auth-actions">
        <ConnectButton />
        <button className="button primary" disabled={!isConnected || state === "loading"} onClick={signInEvm}>
          {state === "loading" ? "Verifying..." : "Sign in with Ethereum"}
        </button>
      </div>
      {!isConnected && <p className="notice">Connect a wallet to request a one-time SIWE nonce.</p>}
      {state === "denied" && (
        <p className="notice error">{errorMessage ?? projectConfig.auth.accessDeniedMessage}</p>
      )}
      {state === "error" && <p className="notice error">Sign-in failed: {errorMessage}</p>}
    </div>
  );
}
