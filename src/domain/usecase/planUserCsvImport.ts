import { parseCsvText } from './parseCsvText';

export const userCsvHeader = ['email', 'role', 'delivery_channels'];

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type UserCsvRoleReference = { id: string; name: string };
export type UserCsvChannelReference = { id: string; name: string };
export type UserCsvExistingUserReference = {
  id: string;
  email: string;
  inTenant?: boolean;
};

export type UserCsvImportOutcome =
  | { kind: 'create'; roleId: string; deliveryChannelIds: string[] }
  | {
      kind: 'update';
      userId: string;
      roleId: string;
      deliveryChannelIds: string[];
    }
  | { kind: 'error'; message: string };

export type UserCsvImportRow = {
  line: number;
  email: string;
  roleName: string;
  deliveryChannelNames: string[];
  outcome: UserCsvImportOutcome;
};

export type UserCsvImportPlan = {
  headerError: string | null;
  rows: UserCsvImportRow[];
};

type RowInput = {
  line: number;
  email: string;
  roleName: string;
  channelNames: string[];
  columnCount: number;
};

const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function planUserCsvImport(
  csvText: string,
  reference: {
    roles: UserCsvRoleReference[];
    deliveryChannels: UserCsvChannelReference[];
    existingUsers: UserCsvExistingUserReference[];
  },
): UserCsvImportPlan {
  const records = parseCsvText(csvText);
  const header = (records[0] ?? []).map((cell) => cell.trim());
  if (header.join(',') !== userCsvHeader.join(','))
    return {
      headerError: `1 行目は ${userCsvHeader.join(',')} にしてください`,
      rows: [],
    };
  const inputs: RowInput[] = records.slice(1).flatMap((cells, index) => {
    const trimmed = cells.map((cell) => cell.trim());
    if (trimmed.every((cell) => cell === '')) return [];
    return [
      {
        line: index + 2,
        email: trimmed[0] ?? '',
        roleName: trimmed[1] ?? '',
        channelNames: (trimmed[2] ?? '')
          .split(';')
          .map((name) => name.trim())
          .filter((name) => name !== ''),
        columnCount: trimmed.length,
      },
    ];
  });
  const emailCounts = new Map<string, number>();
  for (const input of inputs) {
    const key = normalizeEmail(input.email);
    emailCounts.set(key, (emailCounts.get(key) ?? 0) + 1);
  }
  const rows = inputs.map((input): UserCsvImportRow => {
    const base = {
      line: input.line,
      email: input.email,
      roleName: input.roleName,
      deliveryChannelNames: input.channelNames,
    };
    const emailKey = normalizeEmail(input.email);
    const role = reference.roles.find((item) => item.name === input.roleName);
    const channelIds = input.channelNames.map(
      (name) =>
        reference.deliveryChannels.find((item) => item.name === name)?.id,
    );
    const unknownChannel = input.channelNames.find(
      (_, index) => channelIds[index] === undefined,
    );
    const error = (message: string): UserCsvImportRow => ({
      ...base,
      outcome: { kind: 'error', message },
    });
    if (input.columnCount !== 3) return error('列数が 3 ではありません');
    if (!emailPattern.test(input.email))
      return error('メールアドレスの形式が正しくありません');
    if ((emailCounts.get(emailKey) ?? 0) > 1)
      return error('CSV 内でメールアドレスが重複しています');
    if (!role) return error(`ロール「${input.roleName}」が見つかりません`);
    if (unknownChannel !== undefined)
      return error(`デリバリーチャネル「${unknownChannel}」が見つかりません`);
    const deliveryChannelIds = channelIds.filter(
      (id): id is string => id !== undefined,
    );
    const existing = reference.existingUsers.find(
      (user) => normalizeEmail(user.email) === emailKey,
    );
    return existing && existing.inTenant !== false
      ? {
          ...base,
          outcome: {
            kind: 'update',
            userId: existing.id,
            roleId: role.id,
            deliveryChannelIds,
          },
        }
      : {
          ...base,
          outcome: { kind: 'create', roleId: role.id, deliveryChannelIds },
        };
  });
  return { headerError: null, rows };
}
