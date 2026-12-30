const CHROME_EXTENSION_ID = 'peapdeiljhemkeifmblpbnegnbfbhhgm';
export const CHROME_STORE_URL = `https://chromewebstore.google.com/detail/${CHROME_EXTENSION_ID}`;

/** The extension exposes its icon to web pages, even when the floating button is off. */
export async function hasAlmoniumExtension(unpackedId: string): Promise<boolean> {
  for (const id of [unpackedId, CHROME_EXTENSION_ID]) {
    if (!id) continue;
    try {
      const icon = await fetch(`chrome-extension://${id}/icons/icon48.png`, {cache: 'no-store'});
      if (icon.ok) return true;
    } catch {
      // Chrome rejects the request when this build is absent or disabled.
    }
  }
  return false;
}
