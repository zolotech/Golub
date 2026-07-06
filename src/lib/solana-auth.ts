import bs58 from "bs58";
import nacl from "tweetnacl";
import { consumeNonce } from "@/lib/siwe";
import { buildSolanaSignInMessage, type SolanaSignInFields } from "@/lib/solana-message";

type VerifySolanaPayload = SolanaSignInFields & {
  message: string;
  signature: string;
  expectedDomain: string;
  expectedOrigin: string;
};

export async function verifySolanaPayload(payload: VerifySolanaPayload) {
  if (payload.domain !== payload.expectedDomain || payload.uri !== payload.expectedOrigin) {
    throw new Error("Solana sign-in origin does not match.");
  }

  const issuedAt = new Date(payload.issuedAt).getTime();
  const expirationTime = new Date(payload.expirationTime).getTime();
  const now = Date.now();
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expirationTime) || issuedAt > now + 60_000 || expirationTime < now) {
    throw new Error("Solana sign-in message has expired.");
  }

  const expectedMessage = buildSolanaSignInMessage(payload);
  if (payload.message !== expectedMessage) {
    throw new Error("Solana sign-in message was modified.");
  }

  const publicKey = bs58.decode(payload.wallet);
  const signature = bs58.decode(payload.signature);
  if (publicKey.length !== 32 || signature.length !== 64) {
    throw new Error("Invalid Solana signature format.");
  }
  const verified = nacl.sign.detached.verify(new TextEncoder().encode(payload.message), signature, publicKey);
  if (!verified) {
    throw new Error("Solana signature verification failed.");
  }

  if (!(await consumeNonce(payload.nonce))) {
    throw new Error("Solana nonce is invalid or already consumed.");
  }
  return { address: payload.wallet };
}
