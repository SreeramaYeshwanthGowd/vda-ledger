// Phone browsers and in-app browsers (X, Telegram) have no wallet extension. These links open a page inside the
// Phantom or Solflare app instead, where the wallet is already there (each wallet's "browse" universal link).

const browse = (base: string) => (url: string) => `${base}${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;

export const phantomBrowseLink = browse("https://phantom.app/ul/browse/");
export const solflareBrowseLink = browse("https://solflare.com/ul/v1/browse/");
