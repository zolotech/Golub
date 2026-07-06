"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

type NftThumbnailProps = {
  imageUrl: string;
  name: string;
};

export function NftThumbnail({ imageUrl, name }: NftThumbnailProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const titleId = useId();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <>
      <button
        aria-label={`Open ${name} image`}
        className="nft-thumbnail-button"
        onClick={() => setIsOpen(true)}
        type="button"
      >
        <img alt={name} className="nft-thumbnail-image" loading="lazy" src={imageUrl} />
      </button>

      {isOpen && isMounted && createPortal(
        <div
          aria-labelledby={titleId}
          aria-modal="true"
          className="nft-lightbox"
          onClick={() => setIsOpen(false)}
          role="dialog"
        >
          <div className="nft-lightbox__panel" onClick={(event) => event.stopPropagation()}>
            <div className="nft-lightbox__header">
              <h2 id={titleId}>{name}</h2>
              <button aria-label="Close image preview" className="nft-lightbox__close" onClick={() => setIsOpen(false)} type="button">
                Close
              </button>
            </div>
            <img alt={name} className="nft-lightbox__image" src={imageUrl} />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
