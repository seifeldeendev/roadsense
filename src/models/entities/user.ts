export type Gender = 'male' | 'female';

export type User = {
  id: string;
  // The display name: first and last name together.
  name: string;
  firstName?: string | undefined;
  lastName?: string | undefined;
  email: string;
  // Unique handle, lowercase (every Supabase account has one).
  username?: string | undefined;
  // Chosen at sign-up; accounts made before it existed pick it on Profile.
  gender?: Gender | undefined;
  // Optional profile details, edited on the Profile screen.
  phone?: string | undefined;
  // Local image URI of the profile photo.
  avatarUri?: string | undefined;
};

// What sign-up sends.
export type SignUpDetails = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  username: string;
  gender: Gender;
};

// The answer to "can I have this username?".
export type UsernameCheck = {
  // The candidate as it would be saved (trimmed, lowercase).
  username: string;
  valid: boolean;
  available: boolean;
  // Free alternatives when it is taken (none when it is free).
  suggestions: string[];
};
