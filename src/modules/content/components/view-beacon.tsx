"use client";

import { useEffect } from "react";

/**
 * Fires one `POST /api/views` per mounted post page. The server does the
 * counting and the dedupe: this component only sends the id, and if the
 * request fails (or is blocked) the page is unaffected.
 *
 * Not rendered for crawlers or without JS — view counts stay honest.
 */

export interface ViewBeaconProps {
  postId: string;
}

export function ViewBeacon({ postId }: ViewBeaconProps) {
  useEffect(() => {
    void fetch("/api/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId }),
      keepalive: true,
      // Same-origin credentials carry nothing here (the dedupe cookie is
      // httpOnly and the route uses no session), but cookies must be sent for
      // the dedupe cookie to be applicable.
      credentials: "same-origin",
    }).catch(() => {
      /* Counting is best-effort; never surface view failures. */
    });
  }, [postId]);

  return null;
}
