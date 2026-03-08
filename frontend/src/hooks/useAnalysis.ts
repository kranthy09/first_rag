"use client";

import { useCallback, useState } from "react";
import { createAnalysis } from "@/lib/api";
import type { Analysis } from "@/types";

export function useAnalysis() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (sessionId: string, type: string): Promise<Analysis> => {
      setLoading(true);
      setError(null);

      try {
        const created = await createAnalysis(sessionId, type);
        return created;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to start analysis";
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { loading, error, run };
}
