"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

const queryClientOptions = {
  defaultOptions: {
    // Server components own initial data, so the client cache starts fresh.
    queries: {
      staleTime: 60 * 1000,
      gcTime: 5 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
} as const satisfies ConstructorParameters<typeof QueryClient>[0];

export function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  // New client per browser session (never reused across users on the server).
  const [queryClient] = useState(() => new QueryClient(queryClientOptions));

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
