export interface MailSender {
  send(mail: { to: string; subject: string; text: string }): Promise<void>;
}
