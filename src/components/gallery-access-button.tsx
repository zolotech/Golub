"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function GalleryAccessButton() {
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    void fetch("/api/me", {
      credentials: "include",
      cache: "no-store"
    }).then((response) => setAuthenticated(response.ok)).catch(() => setAuthenticated(false));

    function handleAuthenticated() {
      setAuthenticated(true);
    }

    window.addEventListener("project-authenticated", handleAuthenticated);
    return () => window.removeEventListener("project-authenticated", handleAuthenticated);
  }, []);

  return (
    <Link className="button primary" href={authenticated ? "/dashboard" : "#wallet-access"}>
      {authenticated ? "Open NFT gallery" : "Sign in to open gallery"}
    </Link>
  );
}
