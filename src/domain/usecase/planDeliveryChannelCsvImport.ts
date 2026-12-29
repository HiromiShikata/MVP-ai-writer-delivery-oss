import { parseCsvText } from './parseCsvText';

export const deliveryChannelCsvHeader = ['name', 'reader_description'];

export type DeliveryChannelCsvOutcome =
  { kind: 'create' } | { kind: 'error'; message: string };

export type DeliveryChannelCsvRow = {
  line: number;
  name: string;
  readerDescription: string;
  outcome: DeliveryChannelCsvOutcome;
};

export type DeliveryChannelCsvImportPlan = {
  headerError: string | null;
  rows: DeliveryChannelCsvRow[];
};

export function planDeliveryChannelCsvImport(
  csvText: string,
  existingChannelNames: string[],
): DeliveryChannelCsvImportPlan {
  const records = parseCsvText(csvText);
  const header = (records[0] ?? []).map((cell) => cell.trim());
  if (header.join(',') !== deliveryChannelCsvHeader.join(','))
    return {
      headerError: `1 行目は ${deliveryChannelCsvHeader.join(',')} にしてください`,
      rows: [],
    };
  const inputs = records.slice(1).flatMap((cells, index) => {
    const trimmed = cells.map((cell) => cell.trim());
    if (trimmed.every((cell) => cell === '')) return [];
    return [
      {
        line: index + 2,
        name: trimmed[0] ?? '',
        readerDescription: cells[1] ?? '',
        columnCount: trimmed.length,
      },
    ];
  });
  const nameCounts = new Map<string, number>();
  for (const input of inputs) {
    const nameKey = input.name.trim().toLowerCase();
    nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
  }
  const rows = inputs.map((input): DeliveryChannelCsvRow => {
    const base = {
      line: input.line,
      name: input.name,
      readerDescription: input.readerDescription,
    };
    const error = (message: string): DeliveryChannelCsvRow => ({
      ...base,
      outcome: { kind: 'error', message },
    });
    if (input.columnCount !== 2) return error('列数が 2 ではありません');
    if (input.name === '') return error('名前を入力してください');
    if (
      existingChannelNames.some(
        (name) => name.trim().toLowerCase() === input.name.trim().toLowerCase(),
      )
    )
      return error('同じ名前のデリバリーチャネルが既にあります');
    if ((nameCounts.get(input.name.trim().toLowerCase()) ?? 0) > 1)
      return error('CSV 内で名前が重複しています');
    return { ...base, outcome: { kind: 'create' } };
  });
  return { headerError: null, rows };
}
