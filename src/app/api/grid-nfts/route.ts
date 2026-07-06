import type { NextRequest } from "next/server";
import { BEAR_BULL_CONTRACTS, CONTRACTS_BY_ADDRESS } from "@/lib/bear-bull";
import { env, hasAlchemyApiKey } from "@/lib/env";
import { asAddress, getEthereumClient } from "@/lib/chain";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security";
import {
  isEthereumAddress,
  jsonError,
  normalizeEthereumAddress,
  type NFTCollection,
  type NFTItem,
  type NFTWalletResult
} from "@/lib/wallet-tools";

const PAGE_SIZE = 100;
const DIRECT_PAGE_SIZE = 24;
const MAX_PAGES_PER_CONTRACT = 80;
const START_TOKEN_CURSOR_PREFIX = "start-token:";

type AlchemyNft = {
  contract?: {
    address?: string;
    name?: string;
  };
  tokenId?: string;
  name?: string;
  title?: string;
  description?: string;
  image?: {
    cachedUrl?: string;
    originalUrl?: string;
    pngUrl?: string;
    thumbnailUrl?: string;
  };
  raw?: {
    metadata?: {
      image?: string;
      image_url?: string;
      name?: string;
      description?: string;
    };
  };
  rawMetadata?: {
    image?: string;
    image_url?: string;
    name?: string;
    description?: string;
  };
};

type AlchemyNftResponse = {
  ownedNfts?: AlchemyNft[];
  nfts?: AlchemyNft[];
  pageKey?: string;
};

type GridNftResult = NFTWalletResult & {
  nextPageKey: string | null;
};

type TokenMetadata = {
  name?: string;
  description?: string;
  image?: string;
  image_url?: string;
};

const tokenUriAbi = [{
  name: "tokenURI",
  type: "function",
  stateMutability: "view",
  inputs: [{ name: "tokenId", type: "uint256" }],
  outputs: [{ name: "", type: "string" }]
}] as const;

function normalizeIpfsUrl(url: string) {
  if (url.startsWith("ipfs://ipfs/")) {
    return `https://ipfs.io/ipfs/${url.slice("ipfs://ipfs/".length)}`;
  }

  if (url.startsWith("ipfs://")) {
    return `https://ipfs.io/ipfs/${url.slice("ipfs://".length)}`;
  }

  return url;
}

async function fetchTokenMetadata(tokenUri: string): Promise<TokenMetadata> {
  if (tokenUri.startsWith("data:application/json;base64,")) {
    return JSON.parse(Buffer.from(tokenUri.slice("data:application/json;base64,".length), "base64").toString("utf8")) as TokenMetadata;
  }

  if (tokenUri.startsWith("data:application/json,")) {
    return JSON.parse(decodeURIComponent(tokenUri.slice("data:application/json,".length))) as TokenMetadata;
  }

  const response = await fetch(normalizeIpfsUrl(tokenUri), {
    headers: { accept: "application/json" },
    next: { revalidate: 3600 }
  });
  if (!response.ok) throw new Error(`Metadata returned ${response.status}.`);
  return response.json() as Promise<TokenMetadata>;
}

async function fetchContractNftsDirect(contractAddress: string, pageKey?: string) {
  const contract = CONTRACTS_BY_ADDRESS.get(contractAddress.toLowerCase());
  if (!contract) throw new Error("Collection is not configured.");

  const firstTokenId = BigInt(contract.firstTokenId ?? 1);
  const startToken = pageKey?.startsWith(START_TOKEN_CURSOR_PREFIX)
    ? BigInt(pageKey.slice(START_TOKEN_CURSOR_PREFIX.length))
    : firstTokenId;
  const supply = BigInt(contract.supply ?? 0);
  const lastToken = supply > 0n
    ? firstTokenId + supply - 1n
    : startToken + BigInt(DIRECT_PAGE_SIZE - 1);
  const endToken = startToken + BigInt(DIRECT_PAGE_SIZE - 1) < lastToken
    ? startToken + BigInt(DIRECT_PAGE_SIZE - 1)
    : lastToken;
  const tokenIds = Array.from(
    { length: Number(endToken >= startToken ? endToken - startToken + 1n : 0n) },
    (_, index) => startToken + BigInt(index)
  );
  const client = getEthereumClient();

  const results = await Promise.all(tokenIds.map(async (tokenId) => {
    try {
      const tokenUri = await client.readContract({
        address: asAddress(contractAddress),
        abi: tokenUriAbi,
        functionName: "tokenURI",
        args: [tokenId]
      });
      const metadata = await fetchTokenMetadata(tokenUri);
      return {
        id: `${contractAddress.toLowerCase()}-${tokenId}`,
        name: metadata.name ?? `${contract.name} #${tokenId}`,
        description: metadata.description,
        image: metadata.image || metadata.image_url ? normalizeIpfsUrl(metadata.image ?? metadata.image_url!) : undefined,
        tokenId: tokenId.toString(),
        contractAddress: contractAddress.toLowerCase()
      } satisfies NFTItem;
    } catch {
      return null;
    }
  }));

  return {
    nfts: results.flatMap((nft) => nft ?? []),
    nextPageKey: endToken < lastToken ? `${START_TOKEN_CURSOR_PREFIX}${endToken + 1n}` : null
  };
}

function getNftImage(nft: AlchemyNft): string | undefined {
  const metadata = nft.raw?.metadata ?? nft.rawMetadata;
  const image =
    nft.image?.cachedUrl ||
    nft.image?.pngUrl ||
    nft.image?.originalUrl ||
    nft.image?.thumbnailUrl ||
    metadata?.image ||
    metadata?.image_url;

  return image ? normalizeIpfsUrl(image) : undefined;
}

function normalizeTokenId(tokenId: string | undefined) {
  if (!tokenId) {
    return "unknown";
  }

  if (tokenId.startsWith("0x")) {
    return BigInt(tokenId).toString();
  }

  return tokenId;
}

function getNextTokenCursor(nfts: NFTItem[]) {
  const lastTokenId = nfts.at(-1)?.tokenId;
  if (!lastTokenId || !/^\d+$/.test(lastTokenId)) {
    return null;
  }

  return `${START_TOKEN_CURSOR_PREFIX}${BigInt(lastTokenId) + 1n}`;
}

function buildNft(nft: AlchemyNft, fallbackAddress?: string): NFTItem | null {
  const contractAddress = (nft.contract?.address ?? fallbackAddress ?? "").toLowerCase();
  const contract = CONTRACTS_BY_ADDRESS.get(contractAddress);
  if (!contract) {
    return null;
  }

  const metadata = nft.raw?.metadata ?? nft.rawMetadata;
  const tokenId = normalizeTokenId(nft.tokenId);
  const name = nft.name ?? nft.title ?? metadata?.name ?? `${contract.name} #${tokenId}`;

  return {
    id: `${contractAddress}-${tokenId}`,
    name,
    description: nft.description ?? metadata?.description,
    image: getNftImage(nft),
    tokenId,
    contractAddress
  };
}

function buildCollections(nfts: NFTItem[]): NFTCollection[] {
  return BEAR_BULL_CONTRACTS.map((contract) => {
    const contractAddress = contract.address.toLowerCase();
    return {
      id: contract.id,
      name: contract.name,
      contractAddress,
      tokenCount: nfts.filter((nft) => nft.contractAddress === contractAddress).length
    };
  });
}

function getAllowedContract(contractAddress: string) {
  if (!contractAddress) {
    return null;
  }

  const normalized = normalizeEthereumAddress(contractAddress);
  return CONTRACTS_BY_ADDRESS.get(normalized)?.address.toLowerCase() ?? null;
}

function getNftApiBaseUrl(contractAddress: string) {
  const contract = CONTRACTS_BY_ADDRESS.get(contractAddress.toLowerCase());
  return contract?.chain === "base"
    ? "https://base-mainnet.g.alchemy.com/nft/v3"
    : env.ALCHEMY_NFT_API_BASE_URL;
}

async function fetchWalletNfts(walletAddress: string, contractAddress?: string) {
  if (!hasAlchemyApiKey()) {
    throw new Error("Wallet lookup needs a new Golubiro Alchemy API key in .env.local. Collection browsing works without one.");
  }
  const selectedContracts = contractAddress
    ? BEAR_BULL_CONTRACTS.filter((contract) => contract.address.toLowerCase() === contractAddress)
    : BEAR_BULL_CONTRACTS;
  const contractGroups = ["ethereum", "base"].map((chain) =>
    selectedContracts.filter((contract) => (contract.chain ?? "ethereum") === chain)
  );

  const groups = await Promise.all(
    contractGroups.filter((contracts) => contracts.length > 0).map(async (contracts) => {
      const url = new URL(`${getNftApiBaseUrl(contracts[0].address)}/${env.ALCHEMY_API_KEY}/getNFTsForOwner`);
      url.searchParams.set("owner", walletAddress);
      url.searchParams.set("withMetadata", "true");
      url.searchParams.set("pageSize", String(PAGE_SIZE));
      contracts.forEach((contract) => url.searchParams.append("contractAddresses[]", contract.address));

      const nfts: NFTItem[] = [];
      let pageKey: string | undefined;
      for (let page = 0; page < MAX_PAGES_PER_CONTRACT; page += 1) {
        if (pageKey) url.searchParams.set("pageKey", pageKey);
        else url.searchParams.delete("pageKey");
        const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
        if (!response.ok) throw new Error(`Alchemy returned ${response.status}.`);
        const data = (await response.json()) as AlchemyNftResponse;
        nfts.push(...(data.ownedNfts ?? []).flatMap((nft) => buildNft(nft) ?? []));
        pageKey = data.pageKey;
        if (!pageKey) break;
      }
      return nfts;
    })
  );

  return groups.flat();
}

async function fetchContractNftsPage(contractAddress: string, pageKey?: string) {
  if (!hasAlchemyApiKey()) return fetchContractNftsDirect(contractAddress, pageKey);
  const url = new URL(`${getNftApiBaseUrl(contractAddress)}/${env.ALCHEMY_API_KEY}/getNFTsForContract`);
  url.searchParams.set("contractAddress", contractAddress);
  url.searchParams.set("withMetadata", "true");
  url.searchParams.set("limit", String(PAGE_SIZE));
  if (pageKey) {
    if (pageKey.startsWith(START_TOKEN_CURSOR_PREFIX)) {
      url.searchParams.set("startToken", pageKey.slice(START_TOKEN_CURSOR_PREFIX.length));
    } else {
      url.searchParams.set("pageKey", pageKey);
    }
  }

  const response = await fetch(url, {
    headers: { accept: "application/json" },
    cache: "no-store"
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) return fetchContractNftsDirect(contractAddress, pageKey);
    throw new Error(`Alchemy returned ${response.status}.`);
  }

  const data = (await response.json()) as AlchemyNftResponse;
  const nfts = (data.nfts ?? data.ownedNfts ?? []).flatMap((nft) => buildNft(nft, contractAddress) ?? []);

  return {
    nfts,
    nextPageKey: data.pageKey ?? (nfts.length === PAGE_SIZE ? getNextTokenCursor(nfts) : null)
  };
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"))) {
    return jsonError("Invalid origin.", 403);
  }

  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const limiter = await checkRateLimit(`public-grid:${ip ?? "unknown"}`);
  if (!limiter.allowed) {
    return jsonError("Too many grid requests. Please wait a minute and try again.", 429);
  }

  try {
    const body = await request.json();
    const mode = body.mode === "all" ? "all" : "wallet";
    const selectedContractAddress = body.contractAddress ? String(body.contractAddress) : "";
    const contractAddress = selectedContractAddress
      ? (getAllowedContract(selectedContractAddress) ?? undefined)
      : mode === "all"
        ? BEAR_BULL_CONTRACTS[0].address.toLowerCase()
        : undefined;
    const pageKey = typeof body.pageKey === "string" && body.pageKey.trim() ? body.pageKey.trim() : undefined;

    if (selectedContractAddress && !contractAddress) {
      return jsonError("Only configured Golubiro NFT contracts are supported.");
    }

    const page =
      mode === "all"
        ? await fetchContractNftsPage(contractAddress!, pageKey)
        : {
            nfts: await (async () => {
              const walletAddress = String(body.walletAddress || "");
              if (!isEthereumAddress(walletAddress)) {
                throw new Error("Enter a valid Ethereum wallet address starting with 0x.");
              }

              return fetchWalletNfts(normalizeEthereumAddress(walletAddress), contractAddress);
            })(),
            nextPageKey: null
          };

    const result: GridNftResult = {
      collections: buildCollections(page.nfts),
      nfts: page.nfts,
      totalNfts: page.nfts.length,
      transactionCount: 0,
      nextPageKey: page.nextPageKey
    };

    return Response.json(result, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unable to fetch NFTs.", 500);
  }
}
