import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/api";
import { useSession } from "../../stores/session";
import { randomUUID } from "../../utils/uuid";
import type { FeedbackBody } from "./catalog";
export function useFeedbackSubmission() {
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const client = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: (body: FeedbackBody) => {
      const session = useSession.getState();
      const fingerprint = JSON.stringify([
        session.mode === "live" ? session.user?.id : null,
        body,
      ]);
      if (attempt.current?.fingerprint !== fingerprint)
        attempt.current = { fingerprint, key: randomUUID() };
      return api.submitSupport(body, attempt.current.key);
    },
    onSuccess: () => {
      attempt.current = null;
      void client.invalidateQueries({ queryKey: ["feedback-records"] });
      void client.invalidateQueries({ queryKey: ["legal-feedback"] });
    },
  });
}
