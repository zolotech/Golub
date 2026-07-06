"use client";

import { useState } from "react";

export function LogoutButton() {
  const [isLoading, setIsLoading] = useState(false);

  async function logout() {
    setIsLoading(true);
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include"
    }).catch(() => null);
    window.location.assign("/");
  }

  return (
    <button className="button secondary" disabled={isLoading} onClick={logout}>
      {isLoading ? "Signing out..." : "Sign out"}
    </button>
  );
}
