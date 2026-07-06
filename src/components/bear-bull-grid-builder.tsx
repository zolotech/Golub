"use client";

/* eslint-disable @next/next/no-img-element */

import { FormEvent, useEffect, useMemo, useState } from "react";
import { BEAR_BULL_CONTRACTS } from "@/lib/bear-bull";
import {
  isEthereumAddress,
  shortAddress,
  type NFTCollection,
  type NFTItem,
  type NFTWalletResult
} from "@/lib/wallet-tools";

type LayoutType = "grid" | "landscape" | "portrait" | "single";
type SourceMode = "wallet" | "all";
type GridNftResult = NFTWalletResult & {
  nextPageKey?: string | null;
};

const COLLECTION_PAGE_SIZE = 100;
const START_TOKEN_CURSOR_PREFIX = "start-token:";

const layoutOptions: Array<{ value: LayoutType; label: string }> = [
  { value: "grid", label: "Grid" },
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
  { value: "single", label: "Single hero" }
];

const contractOptions = BEAR_BULL_CONTRACTS.map((contract) => ({
  label: contract.name,
  value: contract.address.toLowerCase()
}));

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "string" && error.trim()) {
    return error;
  }

  return fallback;
}

function getLayoutConfig(layout: LayoutType, itemCount: number) {
  const count = Math.max(1, itemCount);

  if (layout === "landscape") {
    const columns = count <= 2 ? count : 3;
    return { width: 1600, height: 900, columns, rows: Math.ceil(count / columns) };
  }

  if (layout === "portrait") {
    const columns = count === 1 ? 1 : 2;
    return { width: 1080, height: 1350, columns, rows: Math.ceil(count / columns) };
  }

  if (layout === "single") {
    return { width: 1200, height: 1200, columns: 1, rows: 1 };
  }

  const columns = count < 3 ? count : Math.ceil(Math.sqrt(count));
  return { width: columns * 500, height: Math.ceil(count / columns) * 500, columns, rows: Math.ceil(count / columns) };
}

function getClientNextPageKey(result: GridNftResult | null, mode: SourceMode) {
  if (!result || mode !== "all") {
    return null;
  }

  if (result.nextPageKey) {
    return result.nextPageKey;
  }

  if (result.nfts.length === 0 || result.nfts.length % COLLECTION_PAGE_SIZE !== 0) {
    return null;
  }

  const lastTokenId = result.nfts.at(-1)?.tokenId;
  if (!lastTokenId || !/^\d+$/.test(lastTokenId)) {
    return null;
  }

  return `${START_TOKEN_CURSOR_PREFIX}${BigInt(lastTokenId) + 1n}`;
}

function proxiedImageUrl(url: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Image failed to load: ${src}`));
    image.src = src;
  });
}

function SafeNftImage({ alt, src }: { alt: string; src?: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <span>No image</span>;
  }

  return (
    <img
      alt={alt}
      onError={() => {
        setFailed(true);
      }}
      src={proxiedImageUrl(src)}
    />
  );
}

function drawCover(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number
) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const scaledWidth = image.naturalWidth * scale;
  const scaledHeight = image.naturalHeight * scale;
  const offsetX = x + (width - scaledWidth) / 2;
  const offsetY = y + (height - scaledHeight) / 2;
  context.drawImage(image, offsetX, offsetY, scaledWidth, scaledHeight);
}

export function BearBullGridBuilder() {
  const [walletAddress, setWalletAddress] = useState("");
  const [mode, setMode] = useState<SourceMode>("wallet");
  const [contractAddress, setContractAddress] = useState("");
  const [result, setResult] = useState<GridNftResult | null>(null);
  const [selectedCollection, setSelectedCollection] = useState("");
  const [selectedNfts, setSelectedNfts] = useState<NFTItem[]>([]);
  const [layout, setLayout] = useState<LayoutType>("grid");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const previewLayout = getLayoutConfig(layout, selectedNfts.length);
  const nextPageKey = getClientNextPageKey(result, mode);

  useEffect(() => {
    if (mode === "all" && !contractAddress) {
      setContractAddress(contractOptions[0]?.value ?? "");
    }
  }, [contractAddress, mode]);

  const sortedCollections = useMemo(() => {
    if (!result) return [];
    return result.collections.filter((collection) => collection.tokenCount > 0);
  }, [result]);

  const collectionNfts = useMemo(() => {
    if (!result) return [];
    if (!selectedCollection) return result.nfts;
    return result.nfts.filter((nft) => nft.contractAddress === selectedCollection);
  }, [result, selectedCollection]);

  const selectedCollectionData = useMemo<NFTCollection | undefined>(() => {
    return result?.collections.find((collection) => collection.contractAddress === selectedCollection);
  }, [result, selectedCollection]);

  function changeMode(nextMode: SourceMode) {
    setMode(nextMode);
    setContractAddress(nextMode === "all" ? contractOptions[0]?.value ?? "" : "");
    setResult(null);
    setSelectedCollection("");
    setSelectedNfts([]);
    setError("");
  }

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (mode === "wallet" && !isEthereumAddress(walletAddress)) {
      setError("Enter a valid Ethereum wallet address starting with 0x.");
      return;
    }

    setIsLoading(true);
    setResult(null);
    setSelectedCollection("");
    setSelectedNfts([]);

    try {
      const requestContractAddress = mode === "all" ? contractAddress || contractOptions[0]?.value || "" : contractAddress;
      const response = await fetch("/api/grid-nfts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          walletAddress,
          contractAddress: requestContractAddress
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to fetch Golubiro NFTs.");
      }

      setResult(data);
      const firstCollection = data.collections.find((collection: NFTCollection) => collection.tokenCount > 0);
      setSelectedCollection(requestContractAddress || firstCollection?.contractAddress || "");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Unable to fetch Golubiro NFTs."));
    } finally {
      setIsLoading(false);
    }
  }

  async function loadMoreCollection() {
    const currentNextPageKey = getClientNextPageKey(result, mode);
    if (!currentNextPageKey || mode !== "all") {
      return;
    }

    setError("");
    setIsLoadingMore(true);

    try {
      const response = await fetch("/api/grid-nfts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "all",
          contractAddress: selectedCollection || contractAddress || contractOptions[0]?.value,
          pageKey: currentNextPageKey
        })
      });

      const data = (await response.json()) as GridNftResult & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Unable to load more NFTs.");
      }

      setResult((current) => {
        if (!current) return data;
        const nextNfts = [...current.nfts, ...data.nfts];
        return {
          ...current,
          nfts: nextNfts,
          totalNfts: nextNfts.length,
          nextPageKey: data.nextPageKey,
          collections: current.collections.map((collection) =>
            collection.contractAddress === (selectedCollection || contractAddress)
              ? {
                  ...collection,
                  tokenCount: collection.tokenCount + data.nfts.length
                }
              : collection
          )
        };
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Unable to load more NFTs."));
    } finally {
      setIsLoadingMore(false);
    }
  }

  function toggleNft(nft: NFTItem) {
    setSelectedNfts((current) => {
      if (current.some((item) => item.id === nft.id)) {
        return current.filter((item) => item.id !== nft.id);
      }
      return [...current, nft].slice(0, 12);
    });
  }

  async function downloadGallery() {
    const exportableNfts = selectedNfts.filter((nft) => nft.image);
    if (exportableNfts.length === 0) {
      setError("Select at least one NFT with an image before downloading.");
      return;
    }

    setError("");
    setIsExporting(true);

    try {
      const imageResults = await Promise.allSettled(exportableNfts.map((nft) => loadImage(proxiedImageUrl(nft.image!))));
      const images = imageResults.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
      if (images.length === 0) {
        throw new Error("None of the selected NFT images could be loaded for export.");
      }

      if (images.length < exportableNfts.length) {
        setError(`Exported ${images.length} of ${exportableNfts.length} selected NFTs because some images failed to load.`);
      }

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is not available in this browser.");

      const exportLayout = getLayoutConfig(layout, images.length);
      canvas.width = exportLayout.width;
      canvas.height = exportLayout.height;

      context.fillStyle = "#15110d";
      context.fillRect(0, 0, canvas.width, canvas.height);

      const cellWidth = canvas.width / exportLayout.columns;
      const cellHeight = canvas.height / exportLayout.rows;

      images.forEach((image, index) => {
        const x = (index % exportLayout.columns) * cellWidth;
        const y = Math.floor(index / exportLayout.columns) * cellHeight;
        drawCover(context, image, x, y, cellWidth, cellHeight);
      });

      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = "bear-bull-nft-grid.png";
      link.click();
    } catch (downloadError) {
      setError(getErrorMessage(downloadError, "Unable to download gallery."));
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="grid-maker-shell">
      <form className="grid-maker-panel" onSubmit={handleLookup}>
        <div>
          <p className="eyebrow">Public creator tool</p>
          <h1>Golubiro NFT Grid Maker</h1>
          <p>
            Build a gallery image from wallet Golubiro NFTs, or browse the collection and choose
            favourites from there.
          </p>
        </div>

        <div className="grid-maker-controls">
          <label>
            Source
            <select value={mode} onChange={(event) => changeMode(event.target.value as SourceMode)}>
              <option value="wallet">Wallet holdings</option>
              <option value="all">All collection NFTs</option>
            </select>
          </label>

          <label>
            Contract
            <select value={contractAddress} onChange={(event) => setContractAddress(event.target.value)}>
              {mode === "wallet" && <option value="">All approved access contracts</option>}
              {contractOptions.map((contract) => (
                <option key={contract.value} value={contract.value}>
                  {contract.label}
                </option>
              ))}
            </select>
          </label>

          {mode === "wallet" && (
            <label>
              Wallet
              <input
                value={walletAddress}
                onChange={(event) => setWalletAddress(event.target.value)}
                placeholder="0x..."
                spellCheck={false}
              />
            </label>
          )}

          <button className="button primary" type="submit" disabled={isLoading}>
            {isLoading ? "Loading NFTs..." : mode === "wallet" ? "Load wallet" : "Load first page"}
          </button>
        </div>

        {error && <p className="tool-error">{error}</p>}
      </form>

      {result && (
        <section className="grid-maker-results">
          <div className="grid-maker-sidebar">
            <div className="grid-maker-stats">
              <div>
                <span>NFTs loaded</span>
                <strong>{result.totalNfts.toLocaleString()}</strong>
              </div>
              <div>
                <span>Selected</span>
                <strong>{selectedNfts.length}/12</strong>
              </div>
            </div>

            <label>
              View collection
              <select value={selectedCollection} onChange={(event) => setSelectedCollection(event.target.value)}>
                <option value="">All loaded NFTs</option>
                {sortedCollections.map((collection) => (
                  <option key={collection.contractAddress} value={collection.contractAddress}>
                    {collection.name} ({collection.tokenCount})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Export layout
              <select value={layout} onChange={(event) => setLayout(event.target.value as LayoutType)}>
                {layoutOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid-maker-actions">
              <button className="button secondary" type="button" onClick={() => setSelectedNfts([])}>
                Clear
              </button>
              <button className="button primary" type="button" onClick={downloadGallery} disabled={isExporting}>
                {isExporting ? "Creating..." : "Download PNG"}
              </button>
            </div>

            {mode === "all" && nextPageKey && (
              <button className="button secondary" type="button" onClick={loadMoreCollection} disabled={isLoadingMore}>
                {isLoadingMore ? "Loading more..." : "Load more NFTs"}
              </button>
            )}

            {selectedCollectionData && (
              <p className="selected-note">
                Showing {selectedCollectionData.name} from {shortAddress(selectedCollectionData.contractAddress)}.
                {mode === "all" ? " Loading 100 at a time keeps the page fast." : ""}
              </p>
            )}

            {selectedNfts.length > 0 && (
              <div
                className={`gallery-preview ${layout}`}
                style={{
                  gridTemplateColumns: `repeat(${previewLayout.columns}, minmax(0, 1fr))`,
                  aspectRatio: `${previewLayout.width} / ${previewLayout.height}`
                }}
              >
                {selectedNfts.map((nft) => (
                  <div className="preview-tile" key={nft.id}>
                    <SafeNftImage alt={nft.name} src={nft.image} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid-maker-browser">
            {collectionNfts.map((nft) => {
              const isSelected = selectedNfts.some((item) => item.id === nft.id);
              return (
                <button
                  className={`grid-maker-nft ${isSelected ? "selected" : ""}`}
                  key={nft.id}
                  onClick={() => toggleNft(nft)}
                  type="button"
                >
                  <SafeNftImage alt={nft.name} src={nft.image} />
                  <strong>{nft.name}</strong>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
