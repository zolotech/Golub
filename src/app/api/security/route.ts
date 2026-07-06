import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  isEthereumAddress,
  jsonError,
  normalizeEthereumAddress,
  type SecurityResult
} from "@/lib/wallet-tools";

const HIDDEN_APPROVAL_CONTRACTS = new Set(["0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"]);

type EtherscanTransaction = {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  to: string;
  input: string;
  isError?: string;
};

function getApprovalMethod(input: string): string {
  const normalizedInput = input.toLowerCase();
  if (normalizedInput.startsWith("0x095ea7b3")) return "approve";
  if (normalizedInput.startsWith("0xa22cb465")) return "setApprovalForAll";
  if (normalizedInput.startsWith("0x39509351")) return "increaseAllowance";
  return "approval";
}

async function fetchAlchemyContractNames(contractAddresses: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!env.ALCHEMY_API_KEY || contractAddresses.length === 0) return names;

  const response = await fetch(`${env.ALCHEMY_NFT_API_BASE_URL}/${env.ALCHEMY_API_KEY}/getContractMetadataBatch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contractAddresses: contractAddresses.slice(0, 100) }),
    cache: "no-store"
  });

  if (!response.ok) return names;

  const data = await response.json();
  const metadataItems = Array.isArray(data) ? data : data.contracts || data.contractMetadata || [];

  for (const item of metadataItems) {
    const address = String(item.address || item.contractAddress || item.contract?.address || "").toLowerCase();
    const name = String(item.name || item.contractMetadata?.name || item.contract?.name || "").trim();
    if (address && name) {
      names.set(address, name);
    }
  }

  return names;
}

async function fetchEtherscanContractNames(contractAddresses: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!env.ETHERSCAN_API_KEY || contractAddresses.length === 0) return names;

  await Promise.all(
    contractAddresses.slice(0, 25).map(async (contractAddress) => {
      const url = new URL("https://api.etherscan.io/v2/api");
      url.searchParams.set("chainid", "1");
      url.searchParams.set("module", "contract");
      url.searchParams.set("action", "getsourcecode");
      url.searchParams.set("address", contractAddress);
      url.searchParams.set("apikey", env.ETHERSCAN_API_KEY);

      try {
        const response = await fetch(url.toString(), { cache: "no-store" });
        if (!response.ok) return;

        const data = await response.json();
        const contractName = String(data.result?.[0]?.ContractName || "").trim();
        if (contractName) {
          names.set(contractAddress, contractName);
        }
      } catch {
        // Name enrichment is best-effort only.
      }
    })
  );

  return names;
}

async function getApprovalContractNames(approvalTransactions: EtherscanTransaction[]) {
  const contractAddresses = Array.from(
    new Set(approvalTransactions.map((transaction) => transaction.to?.toLowerCase()).filter(Boolean))
  );

  const alchemyNames = await fetchAlchemyContractNames(contractAddresses);
  const missingAddresses = contractAddresses.filter((address) => !alchemyNames.has(address));
  const etherscanNames = await fetchEtherscanContractNames(missingAddresses);

  return new Map([...alchemyNames, ...etherscanNames]);
}

async function calculateSecurityMetrics(
  walletAddress: string,
  transactions: EtherscanTransaction[]
): Promise<SecurityResult> {
  let score = 100;
  const riskFactors: string[] = [];
  const positiveFactors: string[] = [];

  const approvalTransactions = transactions.filter((transaction) => {
    const input = (transaction.input || "").toLowerCase();
    const contractAddress = transaction.to?.toLowerCase();
    const isApproval =
      input.startsWith("0x095ea7b3") || input.startsWith("0xa22cb465") || input.startsWith("0x39509351");

    return isApproval && !HIDDEN_APPROVAL_CONTRACTS.has(contractAddress);
  });
  const approvalContractNames = await getApprovalContractNames(approvalTransactions);

  const failedTransactions = transactions.filter((transaction) => transaction.isError === "1");
  const approvalCount = approvalTransactions.length;

  if (approvalCount > 20) {
    score -= 20;
    riskFactors.push(`High number of token approvals (${approvalCount}).`);
  } else if (approvalCount > 5) {
    score -= 10;
    riskFactors.push(`Multiple token approvals detected (${approvalCount}).`);
  } else {
    positiveFactors.push("Low token approval count.");
  }

  if (failedTransactions.length > 10) {
    score -= 10;
    riskFactors.push(`Several failed transactions detected (${failedTransactions.length}).`);
  }

  const blockCounts = new Map<string, number>();
  transactions.forEach((transaction) => {
    blockCounts.set(transaction.blockNumber, (blockCounts.get(transaction.blockNumber) || 0) + 1);
  });

  const sameBlockActivity = Array.from(blockCounts.values()).filter((count) => count > 1).length;
  if (sameBlockActivity > 15) {
    score -= 15;
    riskFactors.push("High same-block activity, which can indicate bot-like behaviour.");
  } else {
    positiveFactors.push("Low same-block activity.");
  }

  let walletAgeMonths = 0;
  if (transactions.length > 0) {
    const oldestTimestamp = Number(transactions[transactions.length - 1].timeStamp);
    walletAgeMonths = Math.max(0, Math.floor((Date.now() / 1000 - oldestTimestamp) / (30 * 24 * 60 * 60)));

    if (walletAgeMonths >= 12) {
      score += 8;
      positiveFactors.push(`Established wallet age (${walletAgeMonths} months).`);
    } else if (walletAgeMonths < 1) {
      score -= 8;
      riskFactors.push("Very new wallet.");
    }
  }

  if (transactions.length > 50) {
    positiveFactors.push("Established transaction history.");
  } else if (transactions.length < 5) {
    score -= 8;
    riskFactors.push("Limited transaction history.");
  }

  score = Math.max(0, Math.min(100, score));

  return {
    walletAddress,
    score,
    transactionCount: transactions.length,
    walletAgeMonths,
    approvalCount,
    sameBlockActivity,
    approvalTransactions: approvalTransactions.map((transaction) => ({
      hash: transaction.hash,
      blockNumber: transaction.blockNumber,
      timestamp: transaction.timeStamp,
      contractAddress: transaction.to,
      contractName: approvalContractNames.get(transaction.to?.toLowerCase()) || "Unknown contract",
      method: getApprovalMethod(transaction.input || ""),
      etherscanTransactionUrl: `https://etherscan.io/tx/${transaction.hash}`,
      etherscanApprovalsUrl: `https://etherscan.io/tokenapprovalchecker?search=${walletAddress}`,
      revokeCashUrl: `https://revoke.cash/address/${walletAddress}?chainId=1`
    })),
    riskFactors,
    positiveFactors,
    metrics: [
      {
        label: "Safety score",
        value: `${score}/100`,
        tone: score >= 80 ? "good" : score >= 60 ? "warning" : "danger"
      },
      {
        label: "Transactions reviewed",
        value: transactions.length.toLocaleString(),
        tone: "neutral"
      },
      {
        label: "Wallet age",
        value: `${walletAgeMonths} months`,
        tone: walletAgeMonths >= 12 ? "good" : "warning"
      },
      {
        label: "Token approvals",
        value: approvalCount.toLocaleString(),
        tone: approvalCount > 20 ? "danger" : approvalCount > 5 ? "warning" : "good"
      }
    ]
  };
}

export async function POST(request: NextRequest) {
  const session = await requireSession(request);
  if (!session) {
    return jsonError("Authentication required.", 401);
  }

  try {
    const body = await request.json();
    const walletAddress = String(body.walletAddress || "");

    if (!isEthereumAddress(walletAddress)) {
      return jsonError("Please enter a valid Ethereum wallet address.");
    }

    if (!env.ETHERSCAN_API_KEY || env.ETHERSCAN_API_KEY === "your-etherscan-api-key") {
      return jsonError("ETHERSCAN_API_KEY is not configured.", 500);
    }

    const normalizedWalletAddress = normalizeEthereumAddress(walletAddress);
    const url = new URL("https://api.etherscan.io/v2/api");
    url.searchParams.set("chainid", "1");
    url.searchParams.set("module", "account");
    url.searchParams.set("action", "txlist");
    url.searchParams.set("address", normalizedWalletAddress);
    url.searchParams.set("startblock", "0");
    url.searchParams.set("endblock", "99999999");
    url.searchParams.set("sort", "desc");
    url.searchParams.set("apikey", env.ETHERSCAN_API_KEY);

    const response = await fetch(url.toString(), {
      next: { revalidate: 45 }
    });

    if (!response.ok) {
      return jsonError(`Etherscan request failed: ${response.status}`, 500);
    }

    const data = await response.json();
    if (data.status !== "1" || !Array.isArray(data.result)) {
      return jsonError(data.result || data.message || "Unable to read wallet transactions.", 500);
    }

    return Response.json(await calculateSecurityMetrics(normalizedWalletAddress, data.result.slice(0, 1000)));
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unable to run security scan.", 500);
  }
}
