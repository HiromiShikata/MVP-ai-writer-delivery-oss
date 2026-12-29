const sha256Prefix = 'sha256:';

const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

export const sha256TokenHash = async (token: string): Promise<string> =>
  `${sha256Prefix}${toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))}`;

export const sha256TokenHashPattern = `${sha256Prefix}%`;
