import { useCallback, useMemo, useState } from 'react';
import { completeEmail, suggestEmailDomains } from '@/models/logic/auth/emailDomainSuggestions';

export type EmailSuggestions = {
  // Domains to offer above the keyboard; empty when the bar is hidden.
  domains: string[];
  // Wire to the email field's onFocus / onBlur.
  onFocus: () => void;
  onBlur: () => void;
  // Completes the email with the chosen domain.
  choose: (domain: string) => void;
};

// The "@" domain bar for one email field: shown only while that field has focus.
export function useEmailSuggestions(email: string, setEmail: (value: string) => void): EmailSuggestions {
  const [focused, setFocused] = useState(false);
  const domains = useMemo(() => (focused ? suggestEmailDomains(email) : []), [focused, email]);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  const choose = useCallback((domain: string) => setEmail(completeEmail(email, domain)), [email, setEmail]);
  return { domains, onFocus, onBlur, choose };
}
