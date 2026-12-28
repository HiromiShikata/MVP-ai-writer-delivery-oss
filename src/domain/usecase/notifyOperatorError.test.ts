import { describe, expect, it, vi } from 'vitest';
import type { MailSender } from './adapter-interface/MailSender';
import {
  notifyOperatorError,
  type OperatorErrorReport,
} from './notifyOperatorError';

const report: OperatorErrorReport = {
  source: 'http-request',
  summary: 'Request processing failed',
  detail: 'The fictional request could not be completed',
  occurredAt: new Date('2026-12-24T12:34:56.000Z'),
};

describe('notifyOperatorError', () => {
  it('sends a formatted operator report to a configured address', async () => {
    const mailSender: MailSender = {
      send: vi.fn().mockResolvedValue(undefined),
    };

    await notifyOperatorError(
      { mailSender, operatorNotificationEmail: 'ops@example.com' },
      report,
    );

    expect(mailSender.send).toHaveBeenCalledTimes(1);
    expect(mailSender.send).toHaveBeenCalledWith({
      to: 'ops@example.com',
      subject: expect.stringContaining(report.summary),
      text: expect.stringContaining(report.source),
    });
    const mail = vi.mocked(mailSender.send).mock.calls[0]?.[0];
    expect(mail?.text).toContain(report.occurredAt.toISOString());
    expect(mail?.text).toContain(report.detail);
  });

  it('logs the report instead of sending when the operator address is empty', async () => {
    const mailSender: MailSender = {
      send: vi.fn().mockResolvedValue(undefined),
    };
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    await expect(
      notifyOperatorError(
        { mailSender, operatorNotificationEmail: '' },
        report,
      ),
    ).resolves.toBeUndefined();

    expect(mailSender.send).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
    expect(consoleError.mock.calls.flat().map(String).join(' ')).toContain(
      report.detail,
    );
    consoleError.mockRestore();
  });

  it('logs the delivery failure and report without throwing', async () => {
    const mailSender: MailSender = {
      send: vi.fn().mockRejectedValue(new Error('mail service unavailable')),
    };
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    await expect(
      notifyOperatorError(
        { mailSender, operatorNotificationEmail: 'ops@example.com' },
        report,
      ),
    ).resolves.toBeUndefined();

    expect(mailSender.send).toHaveBeenCalledTimes(1);
    const output = consoleError.mock.calls.flat().map(String).join(' ');
    expect(output).toContain('mail service unavailable');
    expect(output).toContain(report.source);
    expect(output).toContain(report.detail);
    consoleError.mockRestore();
  });
});
