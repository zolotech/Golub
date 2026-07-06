import { randomBytes } from "node:crypto";
import { SiweMessage } from "siwe";
import { env } from "@/lib/env";
import { redis } from "@/lib/redis";

function nonceKey(nonce: string) {
  return `siwe:nonce:${nonce}`;
}

export async function issueNonce() {
  const nonce = randomBytes(16).toString("hex");
  await redis.set(nonceKey(nonce), "1", "EX", env.SIWE_NONCE_TTL_SECONDS, "NX");
  return nonce;
}

export async function consumeNonce(nonce: string) {
  const result = await redis.del(nonceKey(nonce));
  return result === 1;
}

type VerifySiwePayload = {
  message: string;
  signature: string;
  expectedDomain: string;
  expectedStatement?: string;
};

export async function verifySiwePayload({ message, signature, expectedDomain, expectedStatement }: VerifySiwePayload) {
  const siwe = new SiweMessage(message);

  if (expectedStatement && siwe.statement !== expectedStatement) {
    throw new Error("SIWE statement does not match the requested action.");
  }

  const verified = await siwe.verify({
    signature,
    domain: expectedDomain,
    nonce: siwe.nonce,
    time: new Date().toISOString()
  });

  if (!verified.success) {
    throw new Error("SIWE signature verification failed.");
  }

  const nonceValid = await consumeNonce(siwe.nonce);
  if (!nonceValid) {
    throw new Error("SIWE nonce is invalid or already consumed.");
  }

  if (siwe.chainId !== env.NEXT_PUBLIC_ETHEREUM_CHAIN_ID) {
    throw new Error("Wrong network. Ethereum signature required.");
  }

  return {
    address: siwe.address.toLowerCase(),
    nonce: siwe.nonce
  };
}
