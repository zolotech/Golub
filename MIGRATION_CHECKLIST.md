# New Project Migration Checklist

This file is both the project-specific audit and the handoff checklist. Items marked **centralized** are controlled by `project.config.ts`; items marked **example module** still contain source-specific design or game logic and must be replaced, removed or deliberately retained.

## 1. Identity and branding

- [x] **Centralized:** Set Golubiro `name`, `shortName` and verified public description in `project.config.ts`.
- [x] **Centralized:** Apply the official-site palette through `project.config.ts`.
- [x] **Centralized:** Add the official Golubiro logo, favicon and banner under `public/branding`.
- [ ] **Example module:** Replace/remove original images in `public/images`, badges in `public/badges`, and artwork in `public/games`.
- [ ] Review remaining branded copy found by: `rg -n -i "bear and bull|bbnft|bourverse|bourey|poop man|toga|cybermaster" src public`.
- [ ] Review `src/app/globals.css`; core colors are configurable, but the inherited design still contains component-specific color literals.

## 2. Navigation, copy and domains

- [ ] **Centralized:** Edit `navigation` and `externalLinks` in `project.config.ts`.
- [ ] Replace source copy in landing, dashboard, profile, leaderboard, Grid Maker, Battle Cards and arcade pages under `src/app`.
- [ ] Replace source-specific download names in `src/components/nft-gallery-builder.tsx`.
- [ ] Confirm `NEXT_PUBLIC_APP_URL` is `http://localhost:3000` locally and the new HTTPS domain in deployment.
- [ ] Review marketplace and explorer links (OpenSea, Magic Eden, Etherscan, Solscan, revoke.cash) before launch.

## 3. NFT and wallet configuration

- [x] **Centralized:** Configure the supplied Golubiro Ethereum contract in `nftCollections`.
- [ ] Verify each collection's network, standard, optional ERC-1155 token ID, points, access flag and marketplace URL.
- [ ] **Centralized:** Configure or leave disabled the `solana` section. Original Solana collection and token addresses were removed from active runtime configuration.
- [ ] **Centralized:** Review chain labels and currency settings under `wallet`.
- [ ] **Centralized:** Add the new admin wallet only after it is approved; `adminEvmWallet` defaults to `null`.
- [ ] Obtain a new WalletConnect project ID and set it only in the new project's `.env.local`.
- [ ] Review SIWE and wallet-link statements under `auth`.

## 4. Rewards and games

- [ ] **Centralized:** Review daily XP and battle rewards under `rewards`.
- [ ] **Centralized:** Review feature flags and limits under `games`; Battle Cards and arcade default to disabled.
- [ ] **Example module:** Replace collection slugs, marketplace URLs, traits, stats and abilities in `src/config/battle-card-collections.ts`.
- [ ] **Example module:** Replace enemies and source-themed text in `src/lib/battle-engine.ts` and Battle Card pages.
- [ ] **Example module:** Replace/remove Bourey Bounce and Poop Man routes, components, tests, database fields and public assets.
- [ ] Review badge thresholds and source-specific collection totals in `src/lib/holder-game.ts` and the landing page.

## 5. APIs and external services

Review every retained API route before deployment:

- Authentication: `/api/auth/nonce`, `/api/auth/siwe/verify`, `/api/auth/logout`
- Profiles: `/api/profile`, `/api/profile/assets`, `/api/profile/wallets`, `/api/profile/wallets/evm`, `/api/profile/wallets/solana`
- NFT tools: `/api/nfts`, `/api/grid-nfts`, `/api/image-proxy`, `/api/security`
- Games: `/api/game/battle`, `/api/game/deck`, `/api/game/daily-claim`, `/api/game/training`, `/api/games/bourey-bounce`, `/api/games/poop-man`
- Other: `/api/me`, `/api/leaderboard/names`, `/api/errors`, `/api/courses`, `/api/exams/*`, `/api/admin/*`

- [ ] Remove routes the new project does not need.
- [ ] Confirm rate limits, cache keys and error messages are project-neutral.
- [ ] Create new Alchemy, Helius, Etherscan and OpenSea credentials where those integrations are retained.
- [ ] Verify RPC networks and provider endpoints belong to the intended chains.

## 6. Database, Redis and environment

Environment variables used by the starter:

`NODE_ENV`, `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_ETHEREUM_CHAIN_ID`, `NEXT_PUBLIC_ETHEREUM_RPC_URL`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `JWT_SECRET`, `JWT_TTL_SECONDS`, `REDIS_URL`, `ALLOW_REMOTE_REDIS`, `SIWE_NONCE_TTL_SECONDS`, `HOLDER_CACHE_TTL_SECONDS`, `RATE_LIMIT_TTL_SECONDS`, `RATE_LIMIT_MAX_ATTEMPTS`, `ENABLE_DATABASE_WRITES`, `ALLOW_REMOTE_DATABASE`, `DATABASE_URL`, `DIRECT_URL`, `ETHEREUM_RPC_PRIMARY`, `ETHEREUM_RPC_FALLBACK_1`, `ETHEREUM_RPC_FALLBACK_2`, `BASE_RPC_PRIMARY`, `BASE_RPC_FALLBACK`, `ALCHEMY_API_KEY`, `ALCHEMY_NFT_API_BASE_URL`, `ETHERSCAN_API_KEY`, `OPENSEA_API_KEY`, `HELIUS_API_KEY`.

- [ ] Copy `.env.local.example` to `.env.local`; do not copy the source project's environment files.
- [ ] Create a new `golub_starter` local database or rename it for the new project.
- [ ] Keep `ENABLE_DATABASE_WRITES=false` until migrations have run against the new database.
- [ ] Keep both remote-service guards `false` during local setup.
- [ ] Inspect the hostname and database name before setting `ALLOW_REMOTE_DATABASE=true`.
- [ ] Inspect the Redis hostname before setting `ALLOW_REMOTE_REDIS=true`.
- [ ] Generate a unique JWT secret; never share session secrets between projects.
- [ ] Review `prisma/schema.prisma` and migrations for source-specific arcade, battle, profile and audit models.

## 7. Final verification

- [ ] Search for old names, addresses, domains and asset filenames.
- [ ] Run `npm run build`.
- [ ] Run relevant unit tests.
- [ ] Test with database writes disabled.
- [ ] Test against a newly created local database before any remote database.
- [ ] Confirm the original `C:\Users\dawne\Documents\CyberWeb` Git status is unchanged.
