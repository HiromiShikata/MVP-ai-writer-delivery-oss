import { AwsClient } from 'aws4fetch';
import type { MailSender } from '../../domain/usecase/adapter-interface/MailSender';
export class AwsSesMailSender implements MailSender {
  constructor(
    private readonly region: string,
    private readonly accessKeyId: string,
    private readonly secretAccessKey: string,
    private readonly from: string,
  ) {}
  async send(mail: {
    to: string;
    subject: string;
    text: string;
  }): Promise<void> {
    const client = new AwsClient({
      accessKeyId: this.accessKeyId,
      secretAccessKey: this.secretAccessKey,
      region: this.region,
      service: 'ses',
    });
    const response = await client.fetch(
      `https://email.${this.region}.amazonaws.com/v2/email/outbound-emails`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          FromEmailAddress: this.from,
          Destination: { ToAddresses: [mail.to] },
          Content: {
            Simple: {
              Subject: { Data: mail.subject },
              Body: { Text: { Data: mail.text } },
            },
          },
        }),
      },
    );
    if (!response.ok) throw new Error(`SES request failed: ${response.status}`);
  }
}
