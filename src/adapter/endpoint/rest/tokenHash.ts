const sha256Prefix = 'sha256:';

const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

// Reset and invitation tokens are random UUIDs, so a fast digest is enough
// to look them up by a single indexed value. Rows written before this format
// carry no prefix and are verified by scanning, see the callers.
export const sha256TokenHash = async (token: string): Promise<string> =>
  `${sha256Prefix}${toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))}`;

export const sha256TokenHashPattern = `${sha256Prefix}%`;
