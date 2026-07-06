"use client";

/* eslint-disable @next/next/no-img-element */

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  isEthereumAddress,
  shortAddress,
  type NFTCollection,
  type NFTItem,
  type NFTWalletResult
} from "@/lib/wallet-tools";

type LayoutType = "grid" | "landscape" | "portrait" | "single";

const layoutOptions: Array<{ value: LayoutType; label: string }> = [
  { value: "grid", label: "Grid" },
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
  { value: "single", label: "Single hero" }
];

function addSetValue(current: Set<string>, value: string): Set<string> {
  const next = new Set(current);
  next.add(value);
  return next;
}

function getLayoutConfig(layout: LayoutType, itemCount: number) {
  const count = Math.max(1, itemCount);

  if (layout === "landscape") {
    const columns = count <= 2 ? count : 3;
    return {
      width: 1600,
      height: 900,
      columns,
      rows: Math.ceil(count / columns)
    };
  }

  if (layout === "portrait") {
    const columns = count === 1 ? 1 : 2;
    return {
      width: 1080,
      height: 1350,
      columns,
      rows: Math.ceil(count / columns)
    };
  }

  if (layout === "single") {
    return {
      width: 1200,
      height: 1200,
      columns: 1,
      rows: 1
    };
  }

  const columns = count < 3 ? count : Math.ceil(Math.sqrt(count));
  return {
    width: columns * 500,
    height: Math.ceil(count / columns) * 500,
    columns,
    rows: Math.ceil(count / columns)
  };
}

function proxiedImageUrl(url: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image failed to load."));
    image.src = src;
  });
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

export function NFTGalleryBuilder() {
  const [walletAddress, setWalletAddress] = useState("");
  const [result, setResult] = useState<NFTWalletResult | null>(null);
  const [selectedCollection, setSelectedCollection] = useState("");
  const [selectedNfts, setSelectedNfts] = useState<NFTItem[]>([]);
  const [layout, setLayout] = useState<LayoutType>("grid");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingCollection, setIsLoadingCollection] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const [fullyLoadedCollections, setFullyLoadedCollections] = useState<Set<string>>(() => new Set());
  const previewLayout = getLayoutConfig(layout, selectedNfts.length);

  const collectionNfts = useMemo(() => {
    if (!result || !selectedCollection) return [];
    return result.nfts.filter((nft) => nft.contractAddress === selectedCollection);
  }, [result, selectedCollection]);

  const selectedCollectionData = useMemo<NFTCollection | undefined>(() => {
    return result?.collections.find((collection) => collection.contractAddress === selectedCollection);
  }, [result, selectedCollection]);

  const sortedCollections = useMemo(() => {
    if (!result) return [];
    return [...result.collections].sort((first, second) =>
      first.name.localeCompare(second.name, undefined, { sensitivity: "base" })
    );
  }, [result]);

  useEffect(() => {
    if (!result || !selectedCollection || isLoadingCollection) return;
    if (fullyLoadedCollections.has(selectedCollection)) return;

    const selectedCollectionRecord = result.collections.find(
      (collection) => collection.contractAddress === selectedCollection
    );
    if (!selectedCollectionRecord || selectedCollectionRecord.tokenCount === 0) return;

    let isMounted = true;
    setIsLoadingCollection(true);
    setError("");

    fetch("/api/nfts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ walletAddress, contractAddress: selectedCollection })
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load this collection.");
        return data as NFTWalletResult;
      })
      .then((data) => {
        if (!isMounted) return;
        setResult((current) => {
          if (!current) return current;
          const otherNfts = current.nfts.filter((nft) => nft.contractAddress !== selectedCollection);
          return {
            ...current,
            collections: current.collections.map((collection) =>
              collection.contractAddress === selectedCollection
                ? {
                    ...collection,
                    tokenCount: Math.max(collection.tokenCount, data.nfts.length)
                  }
                : collection
            ),
            nfts: [...otherNfts, ...data.nfts]
          };
        });
        setFullyLoadedCollections((current) => addSetValue(current, selectedCollection));
      })
      .catch((requestError) => {
        if (!isMounted) return;
        setError(
          requestError instanceof Error
            ? `Unable to load NFTs for this collection: ${requestError.message}`
            : "Unable to load NFTs for this collection."
        );
      })
      .finally(() => {
        if (isMounted) setIsLoadingCollection(false);
      });

    return () => {
      isMounted = false;
    };
  }, [fullyLoadedCollections, isLoadingCollection, result, selectedCollection, walletAddress]);

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!isEthereumAddress(walletAddress)) {
      setError("Enter a valid Ethereum wallet address starting with 0x.");
      return;
    }

    setIsLoading(true);
    setResult(null);
    setSelectedCollection("");
    setSelectedNfts([]);
    setFullyLoadedCollections(new Set());

    try {
      const response = await fetch("/api/nfts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to fetch NFTs.");
      }

      setResult(data);
      const firstCollection = [...data.collections].sort((first, second) =>
        first.name.localeCompare(second.name, undefined, { sensitivity: "base" })
      )[0];
      setSelectedCollection(firstCollection?.contractAddress || "");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to fetch NFTs.");
    } finally {
      setIsLoading(false);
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
      const images = await Promise.all(exportableNfts.map((nft) => loadImage(proxiedImageUrl(nft.image!))));
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is not available in this browser.");

      const exportLayout = getLayoutConfig(layout, images.length);
      canvas.width = exportLayout.width;
      canvas.height = exportLayout.height;

      context.fillStyle = "#101820";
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
      link.download = "golubiro-nft-gallery.png";
      link.click();
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Unable to download gallery.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="tool-shell">
      <form className="tool-panel" onSubmit={handleLookup}>
        <div>
          <p className="eyebrow">Live wallet lookup</p>
          <h2>NFT grid gallery builder</h2>
          <p>
            Enter an Ethereum wallet address, choose a collection, select NFTs and download a polished gallery image.
          </p>
        </div>
        <label>
          Ethereum wallet address
          <input
            value={walletAddress}
            onChange={(event) => setWalletAddress(event.target.value)}
            placeholder="0x..."
            spellCheck={false}
          />
        </label>
        <button className="button primary" type="submit" disabled={isLoading}>
          {isLoading ? "Scanning wallet..." : "Load NFTs"}
        </button>
        {error && <p className="tool-error">{error}</p>}
      </form>

      {result && (
        <section className="tool-results">
          <div className="stats-row">
            <div>
              <strong>{result.totalNfts.toLocaleString()}</strong>
              <span>Total NFTs</span>
            </div>
            <div>
              <strong>{result.collections.length.toLocaleString()}</strong>
              <span>Collections</span>
            </div>
            <div>
              <strong>{result.transactionCount.toLocaleString()}</strong>
              <span>Wallet tx count</span>
            </div>
          </div>

          <div className="builder-controls">
            <label>
              Collection
              <select value={selectedCollection} onChange={(event) => setSelectedCollection(event.target.value)}>
                {sortedCollections.map((collection) => (
                  <option key={collection.contractAddress} value={collection.contractAddress}>
                    {collection.name} ({collection.tokenCount})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Layout
              <select value={layout} onChange={(event) => setLayout(event.target.value as LayoutType)}>
                {layoutOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button className="button secondary" type="button" onClick={() => setSelectedNfts([])}>
              Clear selected
            </button>
            <button className="button primary" type="button" onClick={downloadGallery} disabled={isExporting}>
              {isExporting ? "Creating PNG..." : "Download PNG"}
            </button>
          </div>

          {selectedCollectionData && (
            <p className="selected-note">
              Showing {selectedCollectionData.name} from {shortAddress(selectedCollectionData.contractAddress)}.
              {isLoadingCollection
                ? " Loading the full collection..."
                : ` Loaded ${collectionNfts.length.toLocaleString()} of ${selectedCollectionData.tokenCount.toLocaleString()} owned NFTs. Select up to 12.`}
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
                  {nft.image ? <img src={proxiedImageUrl(nft.image)} alt={nft.name} /> : <span>No image</span>}
                </div>
              ))}
            </div>
          )}

          <div className="nft-browser">
            {collectionNfts.map((nft) => {
              const isSelected = selectedNfts.some((item) => item.id === nft.id);
              return (
                <button
                  className={`nft-item ${isSelected ? "selected" : ""}`}
                  type="button"
                  key={nft.id}
                  onClick={() => toggleNft(nft)}
                >
                  {nft.image ? <img src={proxiedImageUrl(nft.image)} alt={nft.name} /> : <span>No image</span>}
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
