// The providers offered once a driver types "@" in an email field.
export const EMAIL_DOMAINS: readonly string[] = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com'];

// The domains that complete what has been typed: none until there is a name
// and one "@", narrowed by what follows it ("seif@g" → gmail.com), and none
// once the domain is complete or the text has a space or a second "@".
export function suggestEmailDomains(email: string, domains: readonly string[] = EMAIL_DOMAINS): string[] {
  if (/\s/.test(email)) return [];
  const at = email.indexOf('@');
  if (at <= 0 || at !== email.lastIndexOf('@')) return [];
  const typed = email.slice(at + 1).toLowerCase();
  if (domains.includes(typed)) return [];
  return domains.filter((domain) => domain.startsWith(typed));
}

// The email with its domain replaced by the chosen one.
export function completeEmail(email: string, domain: string): string {
  const at = email.indexOf('@');
  const name = at < 0 ? email : email.slice(0, at);
  return `${name}@${domain}`;
}
