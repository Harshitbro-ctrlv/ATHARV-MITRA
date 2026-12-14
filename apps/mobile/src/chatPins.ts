import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import { useCopy, useSession } from "./session";

const storedPins = z.array(z.string().regex(/^[a-f\d]{24}$/i));
const pinLimit = 40;

export function useChatPins() {
  const { profile } = useSession();
  const t = useCopy();
  const cache = useQueryClient();
  const email = profile?.email.toLowerCase() ?? "";
  const storageKey =
    "atharv.chat-pins." +
    encodeURIComponent(email).replace(/_/g, "%5F").replace(/%/g, "_");
  const queryKey = ["chat-pins", email];

  async function read() {
    const raw = await SecureStore.getItemAsync(storageKey);
    if (raw === null) return [];
    return storedPins.parse(JSON.parse(raw));
  }

  const query = useQuery({ queryKey, queryFn: read, enabled: Boolean(email) });
  const mutation = useMutation({
    scope: { id: storageKey },
    mutationFn: async ({ id, pinned }: { id: string; pinned: boolean }) => {
      const previous = await read();
      const remaining = previous.filter((item) => item !== id);
      if (pinned && remaining.length >= pinLimit)
        throw new Error(
          t(
            "Unpin a chat before adding another.",
            "दूसरी चैट पिन करने से पहले एक चैट अनपिन करें।",
          ),
        );
      const next = pinned ? [id, ...remaining] : remaining;
      await SecureStore.setItemAsync(storageKey, JSON.stringify(next));
      return next;
    },
    onSuccess: (pins) => cache.setQueryData(queryKey, pins),
  });

  return { query, mutation };
}
