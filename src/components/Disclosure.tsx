import { Text } from "@astryxdesign/core/Text";

/** A short label that opens to more: detail a newcomer can skip, one tap away. A native <details>, so it works with a keyboard and a screen reader. */
export default function Disclosure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details>
      <summary style={{ cursor: "pointer", width: "fit-content" }}>
        <Text as="span" type="supporting" weight="semibold">
          {label}
        </Text>
      </summary>
      <div style={{ marginTop: 8 }}>{typeof children === "string" ? <Text color="secondary">{children}</Text> : children}</div>
    </details>
  );
}
