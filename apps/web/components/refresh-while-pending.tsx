"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Rendered only while an order is PENDING: re-fetches the page every 2s so
// the outcome (normally seconds away) appears without a manual reload.
// Gives up after a minute; the page still says it's confirming.
export function RefreshWhilePending() {
  const router = useRouter();

  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 30) {
        clearInterval(timer);
        return;
      }
      router.refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, [router]);

  return null;
}
