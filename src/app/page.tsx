import Image from "next/image";
import Link from "next/link";
import projectConfig from "../../project.config";
import { getCollectionPointValue } from "@/lib/points";

const collection = projectConfig.nftCollections[0];

export default function HomePage() {
  return (
    <main className="home-page">
      <section className="hero home-hero">
        <Image
          alt="Golubiro detective pigeon"
          className="hero-background"
          height={1024}
          priority
          src={projectConfig.logos.hero}
          width={1536}
        />
        <div className="hero-shade" />
        <div className="shell hero-grid home-hero-grid">
          <div className="hero-copy home-hero-copy">
            <p className="eyebrow">5,555 hand-drawn PFPs · Ethereum</p>
            <h1>Golubiro is everywhere.</h1>
            <p className="lead">{projectConfig.description}</p>
            <div className="hero-actions">
              <a className="button primary" href="https://opensea.io/collection/golubiro" rel="noreferrer" target="_blank">View on OpenSea</a>
              <Link className="button secondary" href="/grid-maker">Make an NFT grid</Link>
              <a className="home-text-link" href="https://x.com/GolubiroNFT" rel="noreferrer" target="_blank">Follow @GolubiroNFT →</a>
            </div>
            <div className="home-hero-proof" aria-label="Collection highlights">
              <div><strong>5,555</strong><span>Golubiro NFTs</span></div>
              <div><strong>ETH</strong><span>Ethereum collection</span></div>
              <div><strong>PFP</strong><span>Hand-drawn artwork</span></div>
            </div>
          </div>
        </div>
      </section>

      <section className="shell home-section home-start" id="about">
        <div className="home-section-heading">
          <div><p className="eyebrow">Meet Golubiro</p><h2>The detective pigeon has arrived.</h2></div>
          <p>Inspired by Spioniro Golubiro and built around collectible artwork, community identity and memes.</p>
        </div>
        <div className="home-path-grid">
          <article><span>01</span><div><h3>Collect</h3><p>Discover 5,555 hand-drawn Golubiro PFPs on Ethereum.</p></div></article>
          <article><span>02</span><div><h3>Connect</h3><p>Verify a holder wallet with a gas-free signature and open your collector dashboard.</p></div></article>
          <article><span>03</span><div><h3>Create</h3><p>Build shareable NFT grids and join the Golubiro meme community.</p></div></article>
        </div>
      </section>

      <section className="shell home-section" id="collection">
        <div className="home-section-heading">
          <div><p className="eyebrow">Official collection</p><h2>{collection.name} on Ethereum</h2></div>
          <p>One verified collection grants access to the Golubiro holder area.</p>
        </div>
        <div className="home-access-summary">
          <div><strong>{collection.supply?.toLocaleString()}</strong><span>Total supply</span></div>
          <div><strong>{collection.standard}</strong><span>Token standard</span></div>
          <div><strong>{getCollectionPointValue(collection.id)}</strong><span>Holder point per NFT</span></div>
        </div>
        <details className="home-contract-details">
          <summary>View verified contract</summary>
          <div className="home-contract-grid">
            <article><span>Ethereum</span><h3>{collection.name}</h3><strong>{collection.description}</strong><code>{collection.address}</code></article>
          </div>
        </details>
      </section>

      <section className="home-community-section" id="community">
        <div className="shell home-section">
          <div className="home-section-heading">
            <div><p className="eyebrow">Join the flock</p><h2>Find Golubiro everywhere.</h2></div>
            <p>Follow the project, browse the collection and explore community-created memes.</p>
          </div>
          <div className="home-feature-grid">
            {projectConfig.externalLinks.map((link, index) => (
              <a className="home-feature-card" href={link.url} key={link.url} rel="noreferrer" target="_blank">
                <span className="home-feature-number">0{index + 1}</span>
                <p className="eyebrow">Official link</p>
                <h3>{link.label}</h3>
                <p>Open the official Golubiro destination.</p>
                <strong>Visit →</strong>
              </a>
            ))}
          </div>
        </div>
      </section>

      <footer className="home-footer">
        <div className="shell">
          <div><Link className="brand-wordmark" href="/">{projectConfig.name}</Link><p>Golubiro is everywhere.</p></div>
          <nav aria-label="Footer links">{projectConfig.externalLinks.map((link) => <a href={link.url} key={link.url} rel="noreferrer" target="_blank">{link.label}</a>)}</nav>
        </div>
      </footer>
    </main>
  );
}
