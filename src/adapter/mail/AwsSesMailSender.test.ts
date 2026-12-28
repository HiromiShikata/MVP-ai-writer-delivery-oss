import { describe, expect, it, vi } from 'vitest';
import { AwsSesMailSender } from './AwsSesMailSender';

describe('AWS SES mail sender adapter', () => {
  it('signs and sends the expected SES JSON request', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await new AwsSesMailSender(
      'ap-northeast-1',
      'access',
      'secret',
      'from@example.test',
    ).send({
      to: 'to@example.test',
      subject: '件名',
      text: '本文',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [request] = fetchMock.mock.calls[0];
    expect(request.url).toBe(
      'https://email.ap-northeast-1.amazonaws.com/v2/email/outbound-emails',
    );
    expect(request.method).toBe('POST');
    expect(JSON.parse(await request.text())).toEqual({
      FromEmailAddress: 'from@example.test',
      Destination: { ToAddresses: ['to@example.test'] },
      Content: {
        Simple: { Subject: { Data: '件名' }, Body: { Text: { Data: '本文' } } },
      },
    });
  });

  it('maps an SES error response', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const fetchMock = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(
        new AwsSesMailSender(
          'ap-northeast-1',
          'access',
          'secret',
          'from@example.test',
        ).send({
          to: 'to@example.test',
          subject: '件名',
          text: '本文',
        }),
      ).rejects.toThrow('SES request failed: 503');
      expect(fetchMock).toHaveBeenCalledTimes(11);
    } finally {
      randomSpy.mockRestore();
    }
  });
});
