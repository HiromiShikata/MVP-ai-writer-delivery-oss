import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, Dialog, DropdownMenu } from './index';

afterEach(() => {
  cleanup();
});

// Expected values come from origin/main, where these elements carry no inline style.
const cases: Array<{
  name: string;
  mount: () => Promise<HTMLElement>;
  attribute: string;
  expectedOnMain: string | null;
}> = [
  {
    name: 'Dialog close button',
    mount: async () => {
      render(
        <Dialog open title="試験" onClose={vi.fn()}>
          本文
        </Dialog>,
      );
      return screen.getByRole('button', { name: '閉じる' });
    },
    attribute: 'style',
    expectedOnMain: null,
  },
  {
    name: 'DropdownMenu content',
    mount: async () => {
      render(<DropdownMenu label="操作">項目</DropdownMenu>);
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: '操作' }));
      return screen
        .getByText('項目')
        .closest('.dropdown-content') as HTMLElement;
    },
    attribute: 'style',
    expectedOnMain: null,
  },
];

describe('shared ui components with the web operation menus flag off', () => {
  it('render the same attributes as origin/main', async () => {
    const actual: Array<{ name: string; value: string | null }> = [];
    for (const current of cases) {
      cleanup();
      const element = await current.mount();
      actual.push({
        name: current.name,
        value: element.getAttribute(current.attribute),
      });
    }
    expect(actual).toEqual(
      cases.map((current) => ({
        name: current.name,
        value: current.expectedOnMain,
      })),
    );
  });
});

describe('dropdown menu with the web operation menus flag on', () => {
  it('keeps each menu label on one line', async () => {
    render(
      <DropdownMenu label="操作" webOperationMenusEnabled>
        版 2 を確定
      </DropdownMenu>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: '操作' }));
    const menu = screen.getByText('版 2 を確定').closest('.dropdown-content');
    expect(menu).not.toBeNull();
    expect(getComputedStyle(menu as HTMLElement).whiteSpace).toBe('nowrap');
  });
});

describe('dropdown menu placement and dialog actions with the flag on', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const rectAt = (left: number, width: number): DOMRect =>
    ({
      left,
      width,
      right: left + width,
      top: 0,
      bottom: 0,
      height: 0,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  it('places the flagged menu with fixed positioning below its button so table overflow cannot clip it', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      ...rectAt(100, 50),
      bottom: 40,
    } as DOMRect);
    render(
      <DropdownMenu label="操作" webOperationMenusEnabled>
        項目
      </DropdownMenu>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: '操作' }));
    const menu = screen
      .getByText('項目')
      .closest('.dropdown-content') as HTMLElement;
    expect(menu.style.position).toBe('fixed');
    expect(menu.style.top).toBe('44px');
    expect(menu.style.left).toBe('100px');
  });

  it('keeps the flagged menu inside the viewport when the button is at the right edge', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      rectAt(1300, 50),
    );
    render(
      <DropdownMenu label="操作" webOperationMenusEnabled>
        項目
      </DropdownMenu>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: '操作' }));
    const menu = screen
      .getByText('項目')
      .closest('.dropdown-content') as HTMLElement;
    // jsdom innerWidth is 1024; menu width is mocked to 50, so the left edge is clamped to 1024 - 50 - 8.
    expect(menu.style.left).toBe('966px');
  });

  it('lays the flagged dropdown wrapper out as the button itself so the menu aligns to the button edges', async () => {
    const { container } = render(
      <DropdownMenu label="操作" webOperationMenusEnabled>
        項目
      </DropdownMenu>,
    );
    const wrapper = container.querySelector('.dropdown') as HTMLElement;
    expect(wrapper).toHaveStyle({
      display: 'inline-block',
      position: 'relative',
    });
  });

  it('aligns the flagged menu right edge with the button when the button sits right of center', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1440,
    });
    try {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        rectAt(1300, 40),
      );
      render(
        <DropdownMenu label="操作" webOperationMenusEnabled>
          項目
        </DropdownMenu>,
      );
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: '操作' }));
      const menu = screen
        .getByText('項目')
        .closest('.dropdown-content') as HTMLElement;
      // The mock gives every element width 40, so the menu's left edge is 1340 - 40 = 1300.
      expect(menu.style.left).toBe('1300px');
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: originalWidth,
      });
    }
  });

  it('renders the dialog submit action and the close button in one action row', async () => {
    render(
      <Dialog
        open
        title="試験"
        onClose={vi.fn()}
        webOperationMenusEnabled
        actions={<Button>登録</Button>}
      >
        本文
      </Dialog>,
    );
    const submit = screen.getByRole('button', { name: '登録' });
    const close = screen.getByRole('button', { name: '閉じる' });
    expect(close.parentElement).toHaveClass('dialog-actions');
    expect(submit.parentElement).toBe(close.parentElement);
    expect(
      close.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(close.parentElement).toHaveStyle({ marginTop: '16px' });
  });
});
