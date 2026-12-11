import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import type { SourceRecord } from "@/ingestion/models";
import { dueCards, type ReviewCard } from "@/review/deck";
import { openLibrary } from "@/storage/library";

/** Notes and flashcards, reloaded every time a screen comes into view. */
export function useStudy() {
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [persistent, setPersistent] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const lib = await openLibrary();
      setPersistent(lib.persistent);
      setSources(await lib.store.listSources());
      setCards(await lib.store.listCards());
    } finally {
      setLoaded(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const pages = sources.reduce((n, s) => n + s.chunk_count, 0);
  return { sources, cards, due: dueCards(cards), pages, persistent, loaded, refresh };
}
