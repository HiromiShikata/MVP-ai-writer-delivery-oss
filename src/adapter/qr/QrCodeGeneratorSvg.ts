import qrcode from 'qrcode-generator';

export const qrCodeGeneratorSvg = (text: string): string => {
  const generator = qrcode(0, 'M');
  generator.addData(text);
  generator.make();
  return generator.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
};
