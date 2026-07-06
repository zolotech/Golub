export type NFTCollection = {
  id: string;
  name: string;
  contractAddress: string;
  tokenCount: number;
};

export type NFTItem = {
  id: string;
  name: string;
  description?: string;
  image?: string;
  tokenId: string;
  contractAddress: string;
};

export type NFTWalletResult = {
  collections: NFTCollection[];
  nfts: NFTItem[];
  totalNfts: number;
  transactionCount: number;
};

export type SecurityMetric = {
  label: string;
  value: string;
  tone: "good" | "warning" | "danger" | "neutral";
};

export type ApprovalTransaction = {
  hash: string;
  blockNumber: string;
  timestamp: string;
  contractAddress: string;
  contractName: string;
  method: string;
  etherscanTransactionUrl: string;
  etherscanApprovalsUrl: string;
  revokeCashUrl: string;
};

export type SecurityResult = {
  walletAddress: string;
  score: number;
  transactionCount: number;
  walletAgeMonths: number;
  approvalCount: number;
  sameBlockActivity: number;
  approvalTransactions: ApprovalTransaction[];
  riskFactors: string[];
  positiveFactors: string[];
  metrics: SecurityMetric[];
};

const ethereumAddressPattern = /^0x[a-fA-F0-9]{40}$/;

export function isEthereumAddress(value: string): boolean {
  return ethereumAddressPattern.test(value.trim());
}

export function normalizeEthereumAddress(value: string): string {
  return value.trim().toLowerCase();
}

export function shortAddress(value: string): string {
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

export function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}
