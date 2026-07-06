import type { Address } from "viem";
import projectConfig from "../../project.config";

export type BearBullContract = {
  id: string;
  name: string;
  shortName: string;
  address: Address;
  description: string;
  standard: "ERC721" | "ERC1155";
  tokenId?: bigint;
  chain?: "ethereum" | "base";
  supply?: number;
  firstTokenId?: number;
};

export const BEAR_BULL_CONTRACTS: BearBullContract[] = projectConfig.nftCollections
  .filter((collection) => collection.grantsAccess)
  .map((collection) => ({
    id: collection.id,
    name: collection.name,
    shortName: collection.shortName,
    address: collection.address as Address,
    description: collection.description,
    standard: collection.standard,
    tokenId: collection.tokenId ? BigInt(collection.tokenId) : undefined,
    chain: collection.network,
    supply: collection.supply,
    firstTokenId: collection.firstTokenId
  }));

export const CONTRACTS_BY_ADDRESS = new Map(BEAR_BULL_CONTRACTS.map((contract) => [contract.address.toLowerCase(), contract]));

export const TOTAL_CONTRACTS = BEAR_BULL_CONTRACTS.length;
