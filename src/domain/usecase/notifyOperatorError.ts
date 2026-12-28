import type { MailSender } from './adapter-interface/MailSender';

export type OperatorErrorReport = {
  source:
    'http-request' | 'scheduled-task' | 'invitation-mail' | 'daily-digest';
  summary: string;
  detail: string;
  occurredAt: Date;
};

type OperatorErrorNotificationDependencies = {
  mailSender: MailSender;
  operatorNotificationEmail: string;
};

export async function notifyOperatorError(
  dependencies: OperatorErrorNotificationDependencies,
  report: OperatorErrorReport,
): Promise<void> {
  console.error(
    JSON.stringify({ ...report, occurredAt: report.occurredAt.toISOString() }),
  );
  if (!dependencies.operatorNotificationEmail) {
    console.error('Operator notification email is not configured');
    return;
  }
  try {
    await dependencies.mailSender.send({
      to: dependencies.operatorNotificationEmail,
      subject: `[MVP-ai-writer-delivery] ${report.summary}`,
      text: `source: ${report.source}\noccurredAt: ${report.occurredAt.toISOString()}\n\n${report.detail}`,
    });
  } catch (error) {
    console.error('Operator error notification failed', error);
  }
}
