"use client";

import { useEffect, useState } from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";

/** A spinner, what's happening, and how long it has taken so far (from `since`, a Date.now() value). */
export default function Waiting({ label, since }: { label: string; since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const s = Math.max(0, Math.round((now - since) / 1000));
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
