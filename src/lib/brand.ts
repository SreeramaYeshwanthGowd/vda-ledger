// The brand as the share/blink card draws it (src/app/api/actions/tax/card/route.tsx): ledger ink on warm paper, one
// orange. #f26b1d is a fill with #14110f on it (about 6:1), never text on white (about 3:1).
export const BRAND = { orange: "#f26b1d", ink: "#14110f", paper: "#f5f1ea" } as const;

/** The ₹ tile in the app header: the card's mark at header size, the same in light and dark. */
export const headerMarkStyle = {
  width: 24,
  height: 24,
  borderRadius: 6,
  background: BRAND.orange,
  color: BRAND.ink,
  fontSize: 15,
  fontWeight: 700,
  lineHeight: 1,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
} as const;
