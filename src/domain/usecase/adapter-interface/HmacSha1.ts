export type HmacSha1 = (
  key: Uint8Array,
  message: Uint8Array,
) => Promise<Uint8Array>;
