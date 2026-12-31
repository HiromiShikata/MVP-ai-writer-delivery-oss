import { describe, expect, it } from 'vitest';
import { planDeliveryChannelCsvImport } from './planDeliveryChannelCsvImport';

const existingChannelNames = ['架空制作メールマガジン'];
const header = 'name,reader_description';

describe('planDeliveryChannelCsvImport', () => {
  it('rejects a file whose first row is not the expected header', () => {
    expect(
      planDeliveryChannelCsvImport('name,description\nX,', existingChannelNames)
        .headerError,
    ).toBe('1 行目は name,reader_description にしてください');
  });

  it.each([
    {
      name: 'plans a new channel as a create',
      csv: `${header}\nX 投稿,展示会の来場者`,
      expected: { line: 2, outcome: { kind: 'create' } },
    },
    {
      name: 'accepts an empty reader description',
      csv: `${header}\nX 投稿,`,
      expected: { line: 2, outcome: { kind: 'create' } },
    },
    {
      name: 'reports an empty name as an error',
      csv: `${header}\n ,説明`,
      expected: {
        line: 2,
        outcome: { kind: 'error', message: '名前を入力してください' },
      },
    },
    {
      name: 'reports a name already used in the tenant as an error',
      csv: `${header}\n架空制作メールマガジン,説明`,
      expected: {
        line: 2,
        outcome: {
          kind: 'error',
          message: '同じ名前のデリバリーチャネルが既にあります',
        },
      },
    },
    {
      name: 'reports a row without exactly two columns as an error',
      csv: `${header}\nX 投稿,説明,余分`,
      expected: {
        line: 2,
        outcome: { kind: 'error', message: '列数が 2 ではありません' },
      },
    },
  ])('$name', ({ csv, expected }) => {
    const plan = planDeliveryChannelCsvImport(csv, existingChannelNames);
    expect(plan.headerError).toBeNull();
    expect(plan.rows[0]).toMatchObject(expected);
  });

  it.each([
    [
      'newsletter,説明',
      { kind: 'error', message: '同じ名前のデリバリーチャネルが既にあります' },
    ],
    ['Other,説明', { kind: 'create' }],
  ])(
    'handles names against an existing Newsletter entry: %s',
    (row, outcome) => {
      const plan = planDeliveryChannelCsvImport(`${header}\n${row}`, [
        'Newsletter',
      ]);
      expect(plan.rows[0]?.outcome).toMatchObject(outcome);
    },
  );

  it('marks every row of a name repeated in the same CSV as an error', () => {
    const plan = planDeliveryChannelCsvImport(
      `${header}\nX 投稿,a\nx 投稿,b\n`,
      existingChannelNames,
    );
    expect(plan.rows.map((row) => row.outcome.kind)).toEqual([
      'error',
      'error',
    ]);
  });
});
