import { describe, expect, it } from 'vitest';
import { qrCodeGeneratorSvg } from './QrCodeGeneratorSvg';

describe('qrCodeGeneratorSvg', () => {
  it('renders the text as an inline SVG without any external reference', () => {
    const svg = qrCodeGeneratorSvg(
      'otpauth://totp/AI%20Writer%20Delivery:a%40example.test?secret=MZXW6YTBOI',
    );
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(
      /https?:\/\//,
    );
    expect(svg).not.toMatch(/href=|src=/);
  });

  it('renders different text as a different symbol', () => {
    expect(qrCodeGeneratorSvg('first')).not.toBe(qrCodeGeneratorSvg('second'));
  });
});
