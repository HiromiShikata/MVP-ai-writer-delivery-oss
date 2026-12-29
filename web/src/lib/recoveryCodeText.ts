export function recoveryCodesText(recoveryCodes: string[]): string {
  return recoveryCodes.map((code) => `${code}\n`).join('');
}
