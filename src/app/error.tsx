"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportUserError } from "@/components/error-monitor";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportUserError({
      kind: "boundary",
      message: error.message || "A page failed to render.",
      stack: error.stack,
      source: error.digest ? `Next digest ${error.digest}` : undefined
    });
  }, [error]);

  return <main className="site-error-page"><section><p className="eyebrow">Something went wrong</p><h1>This page hit an unexpected error.</h1><p>The problem has been recorded for the site administrator. You can try again or return home.</p><div><button className="button primary" onClick={reset}>Try again</button><Link className="button secondary" href="/">Return home</Link></div></section></main>;
}
