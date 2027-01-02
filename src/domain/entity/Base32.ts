const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32Pattern = /^[A-Z2-7]*$/;

export const base32Encode = (bytes: Uint8Array): string => {
  let buffer = 0;
  let bitCount = 0;
  let output = '';
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xffffff;
    bitCount += 8;
    while (bitCount >= 5) {
      output += base32Alphabet[(buffer >> (bitCount - 5)) & 31];
      bitCount -= 5;
    }
  }
  if (bitCount > 0) output += base32Alphabet[(buffer << (5 - bitCount)) & 31];
  return output;
};

export const base32Decode = (text: string): Uint8Array | null => {
  if (!base32Pattern.test(text)) return null;
  let buffer = 0;
  let bitCount = 0;
  const output: number[] = [];
  for (const character of text) {
    buffer = ((buffer << 5) | base32Alphabet.indexOf(character)) & 0xffffff;
    bitCount += 5;
    if (bitCount >= 8) {
      output.push((buffer >> (bitCount - 8)) & 0xff);
      bitCount -= 8;
    }
  }
  return new Uint8Array(output);
};
