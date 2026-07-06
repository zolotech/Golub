import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  isEthereumAddress,
  jsonError,
  normalizeEthereumAddress,
  type NFTItem,
  type NFTWalletResult
} from "@/lib/wallet-tools";

const MAX_PAGES = 100;

type AlchemyCollection = {
  address?: string;
  name?: string;
  totalBalance?: string | number;
  numDistinctTokensOwned?: string | number;
  contract?: {
    address?: string;
    name?: string;
  };
  contractMetadata?: {
    name?: string;
  };
  openSeaMetadata?: {
    collectionName?: string;
  };
};

type AlchemyNft = {
  contract?: {
    address?: string;
    name?: string;
  };
  tokenId?: string;
  name?: string;
  description?: string;
  image?: {
    cachedUrl?: string;
    originalUrl?: string;
    pngUrl?: string;
    thumbnailUrl?: string;
  };
  rawMetadata?: {
    image?: string;
  };
};

function getNftImage(nft: AlchemyNft): string | undefined {
  const image =
    nft.image?.cachedUrl ||
    nft.image?.pngUrl ||
    nft.image?.originalUrl ||
    nft.image?.thumbnailUrl ||
    nft.rawMetadata?.image;

  if (!image) return undefined;
  if (image.startsWith("ipfs://")) {
    return image.replace("ipfs://", "https://nftstorage.link/ipfs/");
  }
  return image;
}

function getNextPageKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmedValue = value.trim().replace(/^"+|"+$/g, "");
  if (!trimmedValue || trimmedValue.toLowerCase() === "null") return undefined;
  return trimmedValue;
}

async function getTransactionCount(walletAddress: string): Promise<number> {
  const response = await fetch(`https://eth-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "eth_getTransactionCount",
      params: [walletAddress, "latest"],
      id: 1
    })
  });

  if (!response.ok) return 0;
  const data = await response.json();
  return typeof data.result === "string" ? Number.parseInt(data.result, 16) : 0;
}

async function fetchEthereumNFTs(walletAddress: string, contractAddress?: string): Promise<NFTWalletResult> {
  if (!env.ALCHEMY_API_KEY || env.ALCHEMY_API_KEY === "your-alchemy-api-key") {
    throw new Error("ALCHEMY_API_KEY is not configured.");
  }

  const allNfts: AlchemyNft[] = [];
  let pageKey: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(`${env.ALCHEMY_NFT_API_BASE_URL}/${env.ALCHEMY_API_KEY}/getNFTsForOwner`);
    url.searchParams.set("owner", walletAddress);
    url.searchParams.set("withMetadata", "true");
    url.searchParams.set("orderBy", "transferTime");
    url.searchParams.set("pageSize", "100");
    if (contractAddress) {
      url.searchParams.append("contractAddresses[]", contractAddress);
    }

    if (pageKey) {
      url.searchParams.set("pageKey", pageKey);
    }

    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });

    if (!response.ok) {
      break;
    }

    const data = await response.json();
    allNfts.push(...(data.ownedNfts || []));
    pageKey = getNextPageKey(data.pageKey);

    if (!pageKey) break;
  }

  const collectionsMap = new Map<
    string,
    {
      name: string;
      nfts: NFTItem[];
    }
  >();

  for (const nft of allNfts) {
    const nftContractAddress = nft.contract?.address?.toLowerCase();
    if (!nftContractAddress) continue;

    const tokenId = nft.tokenId || "unknown";
    const collectionName = nft.contract?.name || `Collection ${nftContractAddress.slice(0, 8)}`;

    if (!collectionsMap.has(nftContractAddress)) {
      collectionsMap.set(nftContractAddress, {
        name: collectionName,
        nfts: []
      });
    }

    collectionsMap.get(nftContractAddress)!.nfts.push({
      id: `${nftContractAddress}-${tokenId}`,
      name: nft.name || `${collectionName} #${tokenId}`,
      description: nft.description,
      image: getNftImage(nft),
      tokenId,
      contractAddress: nftContractAddress
    });
  }

  const collections = Array.from(collectionsMap.entries())
    .map(([nftContractAddress, collection]) => ({
      id: nftContractAddress,
      name: collection.name,
      contractAddress: nftContractAddress,
      tokenCount: collection.nfts.length
    }))
    .sort((left, right) => right.tokenCount - left.tokenCount);

  const allCollections = contractAddress ? [] : await fetchEthereumContracts(walletAddress, collectionsMap);
  const collectionTotal = allCollections.reduce((total, collection) => total + collection.tokenCount, 0);

  return {
    collections: allCollections.length > 0 ? allCollections : collections,
    nfts: Array.from(collectionsMap.values()).flatMap((collection) => collection.nfts),
    totalNfts: Math.max(allNfts.length, collectionTotal),
    transactionCount: await getTransactionCount(walletAddress)
  };
}

async function fetchEthereumContracts(
  walletAddress: string,
  nftCollectionsMap: Map<string, { name: string; nfts: NFTItem[] }>
) {
  const collectionsMap = new Map<
    string,
    {
      name: string;
      tokenCount: number;
    }
  >();
  let pageKey: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(`${env.ALCHEMY_NFT_API_BASE_URL}/${env.ALCHEMY_API_KEY}/getContractsForOwner`);
    url.searchParams.set("owner", walletAddress);
    url.searchParams.set("withMetadata", "true");
    url.searchParams.set("pageSize", "100");

    if (pageKey) {
      url.searchParams.set("pageKey", pageKey);
    }

    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });

    if (!response.ok) break;

    const data = await response.json();

    for (const collection of (data.contracts || data.collections || []) as AlchemyCollection[]) {
      const nftContractAddress = (collection.address || collection.contract?.address)?.toLowerCase();
      if (!nftContractAddress) continue;

      const ownedCount = Number(collection.numDistinctTokensOwned || collection.totalBalance || 0);
      collectionsMap.set(nftContractAddress, {
        name:
          collection.name ||
          collection.contract?.name ||
          collection.contractMetadata?.name ||
          collection.openSeaMetadata?.collectionName ||
          nftCollectionsMap.get(nftContractAddress)?.name ||
          `Collection ${nftContractAddress.slice(0, 8)}`,
        tokenCount:
          Number.isFinite(ownedCount) && ownedCount > 0
            ? ownedCount
            : nftCollectionsMap.get(nftContractAddress)?.nfts.length || 0
      });
    }

    pageKey = getNextPageKey(data.pageKey);
    if (!pageKey) break;
  }

  for (const [nftContractAddress, collection] of nftCollectionsMap.entries()) {
    if (!collectionsMap.has(nftContractAddress)) {
      collectionsMap.set(nftContractAddress, {
        name: collection.name,
        tokenCount: collection.nfts.length
      });
    }
  }

  return Array.from(collectionsMap.entries())
    .map(([nftContractAddress, collection]) => ({
      id: nftContractAddress,
      name: collection.name,
      contractAddress: nftContractAddress,
      tokenCount: collection.tokenCount
    }))
    .sort((first, second) => first.name.localeCompare(second.name, undefined, { sensitivity: "base" }));
}

export async function POST(request: NextRequest) {
  const session = await requireSession(request);
  if (!session) {
    return jsonError("Authentication required.", 401);
  }

  try {
    const body = await request.json();
    const walletAddress = String(body.walletAddress || "");
    const contractAddress = body.contractAddress ? String(body.contractAddress) : "";

    if (!isEthereumAddress(walletAddress)) {
      return jsonError("Please enter a valid Ethereum wallet address.");
    }

    if (contractAddress && !isEthereumAddress(contractAddress)) {
      return jsonError("Please enter a valid NFT contract address.");
    }

    const result = await fetchEthereumNFTs(
      normalizeEthereumAddress(walletAddress),
      contractAddress ? normalizeEthereumAddress(contractAddress) : undefined
    );
    return Response.json(result, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unable to fetch NFTs.", 500);
  }
}
