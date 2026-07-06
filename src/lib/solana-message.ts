export type SolanaSignInFields = {
  domain: string;
  wallet: string;
  uri: string;
  nonce: string;
  issuedAt: string;
  expirationTime: string;
  purpose?: "signin" | "link";
};

export function buildSolanaSignInMessage(fields: SolanaSignInFields) {
  return [
    `${fields.domain} wants you to sign in with your Solana account:`,
    fields.wallet,
    "",
    fields.purpose === "link"
      ? projectConfig.auth.linkSolanaStatement
      : projectConfig.auth.signInStatement,
    "",
    `URI: ${fields.uri}`,
    "Version: 1",
    "Chain ID: solana:mainnet",
    `Nonce: ${fields.nonce}`,
    `Issued At: ${fields.issuedAt}`,
    `Expiration Time: ${fields.expirationTime}`
  ].join("\n");
}
import projectConfig from "../../project.config";
