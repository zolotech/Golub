export type ProjectNetwork = "ethereum" | "base" | "solana";

export type ProjectNavigationItem = {
  label: string;
  href: string;
  network?: "EVM" | "SOLANA";
};

export type ProjectNavigationGroup = {
  label: string;
  visibility: "public" | "authenticated";
  items: readonly ProjectNavigationItem[];
};

export type ProjectNftCollection = {
  id: string;
  name: string;
  shortName: string;
  description: string;
  network: Exclude<ProjectNetwork, "solana">;
  address: `0x${string}`;
  standard: "ERC721" | "ERC1155";
  tokenId?: string;
  pointsPerToken: number;
  grantsAccess: boolean;
  marketplaceUrl?: string;
  supply?: number;
  firstTokenId?: number;
};

export type ProjectConfig = {
  name: string;
  shortName: string;
  description: string;
  theme: {
    background: string;
    surface: string;
    surfaceAlt: string;
    text: string;
    muted: string;
    border: string;
    primary: string;
    primarySoft: string;
    secondary: string;
    accent: string;
  };
  logos: {
    mark: string;
    wordmark: string;
    hero: string;
  };
  navigation: readonly ProjectNavigationGroup[];
  nftCollections: readonly ProjectNftCollection[];
  rewards: {
    dailyClaimBaseXp: number;
    dailyClaimStreakXp: number;
    dailyClaimStreakCap: number;
    battle: Record<"ROOKIE" | "VETERAN" | "ELITE", {
      victory: { xp: number; battlePoints: number; masteryXp: number };
      defeat: { xp: number; battlePoints: number; masteryXp: number };
    }>;
  };
  games: {
    gameHubEnabled: boolean;
    battleCardsEnabled: boolean;
    arcadeEnabled: boolean;
    dailyBattleLimit: number;
    battleSquadSize: number;
    holderDayPowerCap: number;
    ownershipMilestones: readonly number[];
    holderDayMilestones: readonly number[];
    ranks: readonly { name: string; minimumPower: number }[];
  };
  wallet: {
    chainName: string;
    nativeCurrencyName: string;
    nativeCurrencySymbol: string;
    adminEvmWallet: `0x${string}` | null;
  };
  solana: {
    enabled: boolean;
    collectionAddress: string;
    rewardTokenMint: string;
    pointsPerNft: number;
    rewardTokenUnit: number;
  };
  auth: {
    signInStatement: string;
    linkEvmStatement: string;
    linkSolanaStatement: string;
    accessDeniedMessage: string;
  };
  externalLinks: readonly { label: string; url: string }[];
};

const projectConfig: ProjectConfig = {
  name: "Golubiro",
  shortName: "G",
  description: "A hand-drawn NFT collection inspired by the brainrot character Spioniro Golubiro.",
  theme: {
    background: "#070707",
    surface: "#3e3c3a",
    surfaceAlt: "#454341",
    text: "#fff8ec",
    muted: "#a4a5c5",
    border: "#644a37",
    primary: "#78bea2",
    primarySoft: "#d8d1c6",
    secondary: "#644a37",
    accent: "#a4a5c5"
  },
  logos: {
    mark: "/branding/golubiro-favicon.png",
    wordmark: "/branding/golubiro-logo.png",
    hero: "/branding/golubiro-hero.png"
  },
  navigation: [
    {
      label: "Explore",
      visibility: "public",
      items: [
        { label: "Home", href: "/" },
        { label: "Grid Maker", href: "/grid-maker" }
      ]
    },
    {
      label: "Holder",
      visibility: "authenticated",
      items: [
        { label: "Dashboard", href: "/dashboard" },
        { label: "Game Hub", href: "/game" },
        { label: "Profile", href: "/profile" }
      ]
    },
    {
      label: "Rankings",
      visibility: "authenticated",
      items: [
        { label: "EVM", href: "/leaderboard", network: "EVM" },
        { label: "Solana", href: "/solana-leaderboard", network: "SOLANA" }
      ]
    }
  ],
  nftCollections: [
    {
      id: "golubiro",
      name: "Golubiro",
      shortName: "Golubiro",
      description: "A hand-drawn PFP collection inspired by Spioniro Golubiro.",
      network: "ethereum",
      address: "0xD8Af292491E850Eb6E299ACec5530b9693d06dCD",
      standard: "ERC721",
      pointsPerToken: 1,
      grantsAccess: true,
      marketplaceUrl: "https://opensea.io/collection/golubiro",
      supply: 5555,
      firstTokenId: 1
    }
  ],
  rewards: {
    dailyClaimBaseXp: 25,
    dailyClaimStreakXp: 5,
    dailyClaimStreakCap: 7,
    battle: {
      ROOKIE: {
        victory: { xp: 35, battlePoints: 6, masteryXp: 15 },
        defeat: { xp: 15, battlePoints: 2, masteryXp: 6 }
      },
      VETERAN: {
        victory: { xp: 50, battlePoints: 10, masteryXp: 25 },
        defeat: { xp: 20, battlePoints: 3, masteryXp: 10 }
      },
      ELITE: {
        victory: { xp: 80, battlePoints: 18, masteryXp: 40 },
        defeat: { xp: 30, battlePoints: 5, masteryXp: 15 }
      }
    }
  },
  games: {
    gameHubEnabled: true,
    battleCardsEnabled: false,
    arcadeEnabled: false,
    dailyBattleLimit: 1,
    battleSquadSize: 3,
    holderDayPowerCap: 365,
    ownershipMilestones: [1, 5, 10, 25, 50],
    holderDayMilestones: [7, 30, 90, 365],
    ranks: [
      { name: "Nest Watcher", minimumPower: 0 },
      { name: "Street Scout", minimumPower: 100 },
      { name: "Feathered Agent", minimumPower: 250 },
      { name: "Master Detective", minimumPower: 500 },
      { name: "Golubiro Legend", minimumPower: 1_000 }
    ]
  },
  wallet: {
    chainName: "Ethereum",
    nativeCurrencyName: "Ether",
    nativeCurrencySymbol: "ETH",
    adminEvmWallet: null
  },
  solana: {
    enabled: false,
    collectionAddress: "",
    rewardTokenMint: "",
    pointsPerNft: 0,
    rewardTokenUnit: 0
  },
  auth: {
    signInStatement: "Sign in to the Golubiro holder dashboard.",
    linkEvmStatement: "Link this EVM wallet to your Golubiro profile.",
    linkSolanaStatement: "Link this Solana wallet to your Golubiro profile.",
    accessDeniedMessage: "Wallet verified, but no Golubiro NFT was found."
  },
  externalLinks: [
    { label: "Official Site", url: "https://golubiro.xyz/" },
    { label: "OpenSea", url: "https://opensea.io/collection/golubiro" },
    { label: "X / Twitter", url: "https://x.com/GolubiroNFT" },
    { label: "Meme Depot", url: "https://memedepot.com/d/golubiro" }
  ]
};

export default projectConfig;
