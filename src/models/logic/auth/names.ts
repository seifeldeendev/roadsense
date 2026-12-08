// A driver's name is saved as a first and last name; `name` is the two together.

// The display name saved as profiles.name: "First Last", spaces tidied.
export function fullName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`.replace(/\s+/g, ' ').trim();
}

// "Seif El-Deen Elattar" -> first "Seif", last "El-Deen Elattar" (for accounts
// saved before first and last names existed).
export function splitName(name: string): { firstName: string; lastName: string } {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const space = trimmed.indexOf(' ');
  return space < 0
    ? { firstName: trimmed, lastName: '' }
    : { firstName: trimmed.slice(0, space), lastName: trimmed.slice(space + 1) };
}
