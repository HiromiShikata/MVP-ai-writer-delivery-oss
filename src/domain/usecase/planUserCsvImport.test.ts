import { describe, expect, it } from 'vitest';
import { planUserCsvImport } from './planUserCsvImport';

const reference = {
  roles: [
    { id: 'role-writer', name: '記事担当' },
    { id: 'role-owner', name: 'Owner' },
  ],
  deliveryChannels: [
    { id: 'channel-mail', name: '架空制作メールマガジン' },
    { id: 'channel-x', name: 'X 投稿' },
  ],
  existingUsers: [{ id: 'user-existing', email: 'existing@example.test' }],
};

const header = 'email,role,delivery_channels';

describe('planUserCsvImport', () => {
  it('rejects a file whose first row is not the expected header', () => {
    expect(
      planUserCsvImport('mail,role\nnew@example.test,記事担当,', reference),
    ).toEqual({
      headerError: '1 行目は email,role,delivery_channels にしてください',
      rows: [],
    });
  });

  it('rejects an empty file with the header message', () => {
    expect(planUserCsvImport('', reference).headerError).not.toBeNull();
  });

  it.each([
    {
      name: 'plans a new email as a create with its role and channels',
      csv: `${header}\nnew@example.test,記事担当,架空制作メールマガジン;X 投稿`,
      expected: {
        line: 2,
        outcome: {
          kind: 'create',
          roleId: 'role-writer',
          deliveryChannelIds: ['channel-mail', 'channel-x'],
        },
      },
    },
    {
      name: 'plans an email already registered as an update',
      csv: `${header}\nEXISTING@example.test,Owner,`,
      expected: {
        line: 2,
        outcome: {
          kind: 'update',
          userId: 'user-existing',
          roleId: 'role-owner',
          deliveryChannelIds: [],
        },
      },
    },
    {
      name: 'reports an unknown role name as an error',
      csv: `${header}\nnew@example.test,存在しないロール,`,
      expected: {
        line: 2,
        outcome: {
          kind: 'error',
          message: 'ロール「存在しないロール」が見つかりません',
        },
      },
    },
    {
      name: 'reports an unknown delivery channel name as an error',
      csv: `${header}\nnew@example.test,記事担当,存在しないチャネル`,
      expected: {
        line: 2,
        outcome: {
          kind: 'error',
          message: 'デリバリーチャネル「存在しないチャネル」が見つかりません',
        },
      },
    },
    {
      name: 'reports an invalid email as an error',
      csv: `${header}\nnot-an-email,記事担当,`,
      expected: {
        line: 2,
        outcome: {
          kind: 'error',
          message: 'メールアドレスの形式が正しくありません',
        },
      },
    },
    {
      name: 'reports a row without exactly three columns as an error',
      csv: `${header}\nnew@example.test,記事担当`,
      expected: {
        line: 2,
        outcome: {
          kind: 'error',
          message: '列数が 3 ではありません',
        },
      },
    },
  ])('$name', ({ csv, expected }) => {
    const plan = planUserCsvImport(csv, reference);
    expect(plan.headerError).toBeNull();
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0]).toMatchObject(expected);
  });

  it('marks every row of an email repeated in the same CSV as an error and keeps the other rows', () => {
    const plan = planUserCsvImport(
      `${header}\ndup@example.test,記事担当,\nDUP@example.test,Owner,\nok@example.test,記事担当,`,
      reference,
    );
    expect(plan.rows.map((row) => row.outcome.kind)).toEqual([
      'error',
      'error',
      'create',
    ]);
    expect(plan.rows[0].outcome).toEqual({
      kind: 'error',
      message: 'CSV 内でメールアドレスが重複しています',
    });
  });

  it('skips blank rows without reporting them', () => {
    const plan = planUserCsvImport(
      `${header}\n\nnew@example.test,記事担当,\n`,
      reference,
    );
    expect(plan.rows.map((row) => row.line)).toEqual([3]);
  });
});
