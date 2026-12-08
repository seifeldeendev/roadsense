import type { EmailSuggestions } from '@/viewmodels/shared/useEmailSuggestions';
import { KeyboardSuggestionBar } from '../ui/KeyboardSuggestionBar';

// The "@" domain chips for an email field, docked above the keyboard.
export function EmailDomainBar({ suggestions }: { suggestions: EmailSuggestions }) {
  return (
    <KeyboardSuggestionBar
      suggestions={suggestions.domains}
      onChoose={suggestions.choose}
      accessibilityLabelFor={(domain) => `Complete email with ${domain}`}
    />
  );
}
