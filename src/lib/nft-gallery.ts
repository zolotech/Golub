import { env } from "@/lib/env";
import { getHolderCollectionCounts } from "@/lib/gate";
import { redis } from "@/lib/redis";
import { BEAR_BULL_CONTRACTS, type BearBullContract } from "@/lib/bear-bull";

const FALLBACK_IMAGE = "/images/bear-bull-hero.png";
const MAX_ITEMS_PER_CONTRACT = 48;
const MAX_HOLDING_DATE_ITEMS_PER_CONTRACT = 250;
const TRANSFER_PAGE_SIZE_HEX = "0x3e8";
const MAX_TRANSFER_PAGES_PER_CONTRACT = 8;
const GALLERY_REQUEST_BATCH_SIZE = 3;

type NftMetadata = {
  name?: unknown;
  description?: unknown;
  image?: unknown;
  image_url?: unknown;
  attributes?: unknown;
};

type AlchemyOwnedNft = {
  balance?: string | number;
  tokenId?: string;
  name?: string;
  title?: string;
  description?: string;
  image?: {
    cachedUrl?: string;
    thumbnailUrl?: string;
    pngUrl?: string;
    originalUrl?: string;
  };
  tokenUri?: string | { gateway?: string; raw?: string };
  raw?: {
    metadata?: NftMetadata;
  };
};

type AlchemyOwnedNftsResponse = {
  ownedNfts?: AlchemyOwnedNft[];
  totalCount?: number;
  pageKey?: string;
};

type AlchemyTransfer = {
  to?: string;
  erc721TokenId?: string;
  tokenId?: string;
  metadata?: {
    blockTimestamp?: string;
  };
  rawContract?: {
    address?: string;
  };
};

type AlchemyTransfersResponse = {
  result?: {
    transfers?: AlchemyTransfer[];
    pageKey?: string;
  };
};

type BlockscoutTokenTransfer = {
  timestamp?: string;
  to?: { hash?: string };
  token?: { address_hash?: string };
  total?: { token_id?: string };
};

type BlockscoutTransfersResponse = {
  items?: BlockscoutTokenTransfer[];
  next_page_params?: Record<string, string | number> | null;
};

export type AccessNftTrait = {
  traitType: string;
  value: string;
  prevalence?: number;
};

export type AccessNft = {
  tokenId: string;
  name: string;
  description: string | null;
  imageUrl: string;
  tokenUri: string | null;
  traits: AccessNftTrait[];
  quantity: number;
};

export type AccessNftCollectionGallery = {
  id: BearBullContract["id"];
  collectionName: string;
  contractAddress: string;
  description: string;
  totalOwned: number;
  displayed: number;
  items: AccessNft[];
  heldSince: string | null;
  holderDays: number | null;
  warning: string | null;
  chain: "ethereum" | "base";
};

function getNftApiBaseUrl(contract: BearBullContract) {
  return contract.chain === "base"
    ? "https://base-mainnet.g.alchemy.com/nft/v3"
    : env.ALCHEMY_NFT_API_BASE_URL;
}

function getAlchemyRpcUrl(contract: BearBullContract) {
  const network = contract.chain === "base" ? "base-mainnet" : "eth-mainnet";
  return `https://${network}.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`;
}

export type AccessNftGallery = {
  wallet: string;
  totalOwned: number;
  heldSince: string | null;
  holderDays: number | null;
  collections: AccessNftCollectionGallery[];
  warning: string | null;
};

function normalizeIpfsUrl(url: string) {
  if (url.startsWith("ipfs://ipfs/")) {
    return `https://ipfs.io/ipfs/${url.slice("ipfs://ipfs/".length)}`;
  }

  if (url.startsWith("ipfs://")) {
    return `https://ipfs.io/ipfs/${url.slice("ipfs://".length)}`;
  }

  return url;
}

function metadataText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeTraitValue(value: unknown) {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
    return String(value);
  }

  return null;
}

function normalizeTraits(attributes: unknown): AccessNftTrait[] {
  if (!Array.isArray(attributes)) {
    return [];
  }

  return attributes.flatMap((attribute) => {
    if (!attribute || typeof attribute !== "object") {
      return [];
    }

    const record = attribute as Record<string, unknown>;
    const traitType = metadataText(record.trait_type) ?? metadataText(record.traitType) ?? metadataText(record.type);
    const value = normalizeTraitValue(record.value);

    if (!traitType || !value) {
      return [];
    }

    return [{ traitType, value }];
  });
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

function getOwnedQuantity(nft: AlchemyOwnedNft) {
  const quantity = Number(nft.balance ?? 1);
  return Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 1;
}

function getHolderDays(heldSince: string | null) {
  if (!heldSince) {
    return null;
  }

  const startedAt = new Date(heldSince).getTime();
  if (!Number.isFinite(startedAt)) {
    return null;
  }

  return Math.max(0, Math.floor((Date.now() - startedAt) / 86_400_000));
}

function getEarliestDate(dates: Array<string | null | undefined>) {
  const sorted = dates
    .filter((date): date is string => Boolean(date))
    .sort((left, right) => new Date(left).getTime() - new Date(right).getTime());

  return sorted[0] ?? null;
}

function getTransferTokenId(transfer: AlchemyTransfer) {
  return normalizeTokenId(transfer.erc721TokenId ?? transfer.tokenId);
}

function getAlchemyTokenUri(nft: AlchemyOwnedNft) {
  if (typeof nft.tokenUri === "string") {
    return nft.tokenUri;
  }

  return nft.tokenUri?.gateway ?? nft.tokenUri?.raw ?? null;
}

async function addBlockscoutHeldDates(
  wallet: string,
  contract: BearBullContract,
  wantedTokenIds: Set<string>,
  heldSinceByToken: Map<string, string>
) {
  let nextPageParams: Record<string, string | number> | null = null;

  for (let page = 0; page < MAX_TRANSFER_PAGES_PER_CONTRACT; page += 1) {
    const url = new URL(`https://eth.blockscout.com/api/v2/addresses/${wallet}/token-transfers`);
    url.searchParams.set("type", "ERC-721");
    url.searchParams.set("token", contract.address);
    Object.entries(nextPageParams ?? {}).forEach(([key, value]) => url.searchParams.set(key, String(value)));

    const response = await fetch(url, {
      headers: { accept: "application/json" },
      next: { revalidate: 60 * 10 }
    });
    if (!response.ok) break;

    const data = (await response.json()) as BlockscoutTransfersResponse;
    for (const transfer of data.items ?? []) {
      const tokenId = transfer.total?.token_id;
      const timestamp = transfer.timestamp;
      const isCorrectContract = transfer.token?.address_hash?.toLowerCase() === contract.address.toLowerCase();
      const isInbound = transfer.to?.hash?.toLowerCase() === wallet.toLowerCase();
      if (tokenId && timestamp && isCorrectContract && isInbound && wantedTokenIds.has(tokenId) && !heldSinceByToken.has(tokenId)) {
        heldSinceByToken.set(tokenId, timestamp);
      }
    }

    if (heldSinceByToken.size >= wantedTokenIds.size || !data.next_page_params) break;
    nextPageParams = data.next_page_params;
  }
}

function buildAlchemyNft(nft: AlchemyOwnedNft, contract: BearBullContract): AccessNft {
  const metadata = nft.raw?.metadata;
  const tokenId = normalizeTokenId(nft.tokenId);
  const metadataImage = metadataText(metadata?.image) ?? metadataText(metadata?.image_url);
  const imageUrl =
    nft.image?.cachedUrl ??
    nft.image?.thumbnailUrl ??
    nft.image?.pngUrl ??
    nft.image?.originalUrl ??
    (metadataImage ? normalizeIpfsUrl(metadataImage) : FALLBACK_IMAGE);

  return {
    tokenId,
    name: nft.name ?? nft.title ?? metadataText(metadata?.name) ?? `${contract.name} #${tokenId}`,
    description: nft.description ?? metadataText(metadata?.description),
    imageUrl: normalizeIpfsUrl(imageUrl),
    tokenUri: getAlchemyTokenUri(nft),
    traits: normalizeTraits(metadata?.attributes),
    quantity: getOwnedQuantity(nft)
  };
}

async function getHeldSinceByToken(wallet: string, contract: BearBullContract, tokenIds: string[]) {
  const wantedTokenIds = new Set(tokenIds);
  const heldSinceByToken = new Map<string, string>();

  if (wantedTokenIds.size === 0) {
    return heldSinceByToken;
  }

  if (contract.standard === "ERC1155") {
    return heldSinceByToken;
  }

  let pageKey: string | undefined;

  for (let page = 0; page < MAX_TRANSFER_PAGES_PER_CONTRACT; page += 1) {
    const response = await fetch(getAlchemyRpcUrl(contract), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "alchemy_getAssetTransfers",
        params: [
          {
            fromBlock: "0x0",
            toBlock: "latest",
            toAddress: wallet,
            contractAddresses: [contract.address],
            category: ["erc721"],
            withMetadata: true,
            excludeZeroValue: false,
            maxCount: TRANSFER_PAGE_SIZE_HEX,
            order: "desc",
            ...(pageKey ? { pageKey } : {})
          }
        ]
      }),
      next: { revalidate: 60 * 10 }
    });

    if (!response.ok) {
      break;
    }

    const data = (await response.json()) as AlchemyTransfersResponse;
    const transfers = data.result?.transfers ?? [];

    for (const transfer of transfers) {
      const tokenId = getTransferTokenId(transfer);
      const timestamp = transfer.metadata?.blockTimestamp;
      if (wantedTokenIds.has(tokenId) && timestamp && !heldSinceByToken.has(tokenId)) {
        heldSinceByToken.set(tokenId, timestamp);
      }
    }

    if (heldSinceByToken.size >= wantedTokenIds.size) {
      break;
    }

    pageKey = data.result?.pageKey;
    if (!pageKey) {
      break;
    }
  }

  if (heldSinceByToken.size < wantedTokenIds.size && contract.chain !== "base") {
    await addBlockscoutHeldDates(wallet, contract, wantedTokenIds, heldSinceByToken).catch(() => undefined);
  }

  return heldSinceByToken;
}

async function getAlchemyCollectionGallery(
  wallet: string,
  contract: BearBullContract
): Promise<AccessNftCollectionGallery> {
  if (!env.ALCHEMY_API_KEY || env.ALCHEMY_API_KEY === "your-alchemy-api-key") {
    return {
      id: contract.id,
      collectionName: contract.name,
      contractAddress: contract.address,
      description: contract.description,
      totalOwned: 0,
      displayed: 0,
      items: [],
      heldSince: null,
      holderDays: null,
      warning: "Add ALCHEMY_API_KEY to .env to display NFT images, metadata, and traits for this contract.",
      chain: contract.chain ?? "ethereum"
    };
  }

  const ownedNfts: AlchemyOwnedNft[] = [];
  let pageKey: string | undefined;
  let totalCount = 0;

  try {
    do {
      const url = new URL(`${getNftApiBaseUrl(contract)}/${env.ALCHEMY_API_KEY}/getNFTsForOwner`);
      url.searchParams.set("owner", wallet);
      url.searchParams.append("contractAddresses[]", contract.address);
      url.searchParams.set("withMetadata", "true");
      url.searchParams.set("pageSize", "100");
      if (pageKey) {
        url.searchParams.set("pageKey", pageKey);
      }

      const response = await fetch(url, {
        headers: { accept: "application/json" },
        next: { revalidate: 60 * 10 }
      });

      if (!response.ok) {
        throw new Error(`Alchemy returned ${response.status}`);
      }

      const data = (await response.json()) as AlchemyOwnedNftsResponse;
      totalCount = data.totalCount ?? ownedNfts.length + (data.ownedNfts?.length ?? 0);
      ownedNfts.push(...(data.ownedNfts ?? []));
      pageKey = data.pageKey;
    } while (pageKey && ownedNfts.length < MAX_HOLDING_DATE_ITEMS_PER_CONTRACT);

    const items = ownedNfts.slice(0, MAX_ITEMS_PER_CONTRACT).map((nft) => buildAlchemyNft(nft, contract));
    const heldSinceByToken = await getHeldSinceByToken(
      wallet,
      contract,
      ownedNfts.slice(0, MAX_HOLDING_DATE_ITEMS_PER_CONTRACT).map((nft) => normalizeTokenId(nft.tokenId))
    );
    const heldSince = getEarliestDate(Array.from(heldSinceByToken.values()));
    const totalOwned =
      contract.standard === "ERC1155"
        ? ownedNfts.reduce((total, nft) => total + getOwnedQuantity(nft), 0)
        : totalCount || ownedNfts.length;

    return {
      id: contract.id,
      collectionName: contract.name,
      contractAddress: contract.address,
      description: contract.description,
      totalOwned,
      displayed: items.length,
      items,
      heldSince,
      holderDays: getHolderDays(heldSince),
      warning:
        ownedNfts.length > MAX_ITEMS_PER_CONTRACT
          ? `Showing the first ${MAX_ITEMS_PER_CONTRACT} NFTs from ${contract.name}.`
          : null,
      chain: contract.chain ?? "ethereum"
    };
  } catch {
    return {
      id: contract.id,
      collectionName: contract.name,
      contractAddress: contract.address,
      description: contract.description,
      totalOwned: 0,
      displayed: 0,
      items: [],
      heldSince: null,
      holderDays: null,
      warning: `${contract.name} ownership is verified for access when held, but gallery metadata could not load right now.`,
      chain: contract.chain ?? "ethereum"
    };
  }
}

export async function getAccessNftGallery(wallet: string): Promise<AccessNftGallery> {
  const cacheKey = `gallery:bear-bull:v5:${wallet.toLowerCase()}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as AccessNftGallery;
    } catch {
      await redis.del(cacheKey);
    }
  }

  const collections: AccessNftCollectionGallery[] = [];
  for (let index = 0; index < BEAR_BULL_CONTRACTS.length; index += GALLERY_REQUEST_BATCH_SIZE) {
    const batch = BEAR_BULL_CONTRACTS.slice(index, index + GALLERY_REQUEST_BATCH_SIZE);
    collections.push(...(await Promise.all(batch.map((contract) => getAlchemyCollectionGallery(wallet, contract)))));
  }

  const onChainCounts = await getHolderCollectionCounts(wallet);
  const collectionsWithFallback = collections.map((collection) =>
    collection.warning?.includes("gallery metadata could not load")
      ? { ...collection, totalOwned: onChainCounts[collection.id] }
      : collection
  );
  const gallery = {
    wallet,
    totalOwned: collectionsWithFallback.reduce((total, collection) => total + collection.totalOwned, 0),
    heldSince: getEarliestDate(collectionsWithFallback.map((collection) => collection.heldSince)),
    holderDays: getHolderDays(getEarliestDate(collectionsWithFallback.map((collection) => collection.heldSince))),
    collections: collectionsWithFallback,
    warning: collectionsWithFallback.every((collection) => collection.warning?.startsWith("Add ALCHEMY_API_KEY"))
      ? "NFT display requires Alchemy. The token gate still checks balances directly through Ethereum RPC."
      : null
  };

  const hasTransientFailure = collectionsWithFallback.some((collection) =>
    collection.warning?.includes("gallery metadata could not load")
  );
  if (!hasTransientFailure) {
    await redis.set(cacheKey, JSON.stringify(gallery), "EX", 60 * 10);
  }
  return gallery;
}
