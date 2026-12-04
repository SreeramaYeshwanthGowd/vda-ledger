"use client";

import { useEffect, useState } from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";

/**
 * A spinner, what's happening, and how long it has taken so far: from `since` (a Date.now() value)
 * when the wait began elsewhere, otherwise from when this appeared.
 */
export default function Waiting({ label, since }: { label: string; since?: number }) {
  const [start, setStart] = useState<number | null>(since ?? null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => {
      const t = Date.now();
      setStart((s) => s ?? t);
      setNow(t);
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const s = start === null ? 0 : Math.max(0, Math.round((now - start) / 1000));
  return (
    <HStack gap={2} vAlign="center">
      <Spinner size="sm" />
      <Text color="secondary" hasTabularNumbers>
        {label}
        {s > 0 ? ` ${s} second${s === 1 ? "" : "s"} so far.` : ""}
      </Text>
    </HStack>
  );
}
