# Golubiro NFT Hub

An isolated Golubiro holder hub based on the working CyberWeb application. The source project at `C:\Users\dawne\Documents\CyberWeb` was read only and was not modified.

Project identity and reusable settings live in [`project.config.ts`](./project.config.ts). Source-specific modules retained as examples are listed in [`MIGRATION_CHECKLIST.md`](./MIGRATION_CHECKLIST.md).

## Golubiro configuration

- Collection: 5,555 hand-drawn Ethereum ERC-721 PFPs
- Contract: `0xD8Af292491E850Eb6E299ACec5530b9693d06dCD`
- Website: `https://golubiro.xyz/`
- OpenSea: `https://opensea.io/collection/golubiro`
- X: `https://x.com/GolubiroNFT`
- Meme Depot: `https://memedepot.com/d/golubiro`

## Safety defaults

- No `.env` or `.env.local` file was copied from the source project.
- Database writes default to `false`.
- Remote PostgreSQL and Redis URLs are rejected unless separately enabled.
- The default database is local: `golub_starter`.
- The admin wallet is unset.
- The configured EVM collection is the verified Golubiro contract supplied for this project.
- Solana, Battle Cards and inherited arcade games are disabled in `project.config.ts` until reconfigured.
- The Golubiro Game Hub can display live ownership and holder-day power without database access, but saving XP and streaks is disabled by default.

## Local setup

Requirements: Node.js 20+, npm, and optionally local PostgreSQL and Redis.

```powershell
npm install
Copy-Item .env.local.example .env.local
npm run dev
```

Open `http://localhost:3000`.

The included Git-ignored `.env.local` contains nonfunctional local-build placeholders and no production credentials. Replace its local values as needed. The landing page and public UI can start with these safe defaults. Features that require persistence need a new local database:

The Grid Maker can browse Golubiro directly through public Ethereum metadata without an Alchemy key. Looking up NFTs by wallet still requires a new project-specific `ALCHEMY_API_KEY`.

```powershell
npm run prisma:migrate
```

### Local PostgreSQL with Docker

```powershell
docker run --name golubiro-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=golub_starter -p 5432:5432 -d postgres:16
npm run prisma:migrate
```

Then set `ENABLE_DATABASE_WRITES=true` in `.env.local`, restart the app, sign out and sign in again. Keep `ALLOW_REMOTE_DATABASE=false` and `ALLOW_REMOTE_REDIS=false` for local services.

This also activates Game Hub daily XP, streaks, achievements and the community power board. Game settings such as rank thresholds, ownership milestones and holder-day milestones live under `games` in `project.config.ts`.

If you use a new hosted PostgreSQL database instead, put its new-project pooled URL in `DATABASE_URL`, its direct URL in `DIRECT_URL`, and set `ALLOW_REMOTE_DATABASE=true` before running `npm run prisma:migrate`. Never use the original project's database URLs.

## Configure the new project

1. Edit `project.config.ts`: name, description, theme, logos, navigation, collections, rewards, games, links, wallet text and admin wallet.
2. Replace files under `public/branding` and remove or replace source artwork under `public/images`, `public/badges` and `public/games`.
3. Complete every item in `MIGRATION_CHECKLIST.md`.
4. Add only new-project credentials to `.env.local`.
5. Run `npm run build` and the relevant tests before deployment.

## Environment rules

Use `.env.local` for local secrets; it is ignored by Git. `.env.example` and `.env.local.example` contain placeholders only.

To use a remote service belonging to the new project, explicitly set the matching guard after verifying the hostname:

```dotenv
ALLOW_REMOTE_DATABASE=true
ALLOW_REMOTE_REDIS=true
```

These flags permit remote URLs; they do not verify ownership. Never reuse the original project's production URLs, database credentials, Redis URL, JWT secret, WalletConnect ID or API keys.

## Commands

```powershell
npm run dev
npm run build
npm run test:profile
npm run test:battle
npm run test:arcade
npm run test:poop-man
```
