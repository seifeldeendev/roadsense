import { useCallback, useMemo, useState } from 'react';
import { router } from 'expo-router';
import type { FieldErrors } from '@/models/logic/auth/validateAuthForm';
import { fullName, splitName } from '@/models/logic/auth/names';
import { validateProfile, type ProfileField } from '@/models/logic/auth/validateProfile';
import { pickProfilePhoto, type PhotoSource } from '@/models/services/imagePicker';
import { useStores } from '@/models/di/DependenciesProvider';
import { useEmailSuggestions, type EmailSuggestions } from '../shared/useEmailSuggestions';
import { initialsOf } from './initials';

export type ProfileViewModel = {
  emailSuggestions: EmailSuggestions;
  firstName: string;
  lastName: string;
  // The header shows the first name alone (as saved, not as being typed).
  headerName: string;
  // Permanent after sign-up: shown, never edited.
  usernameLabel: string;
  genderLabel: string;
  email: string;
  phone: string;
  avatarUri: string | undefined;
  initials: string;
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  setEmail: (value: string) => void;
  setPhone: (value: string) => void;
  errorFor: (field: ProfileField) => string | undefined;
  photoSheetOpen: boolean;
  openPhotoSheet: () => void;
  closePhotoSheet: () => void;
  choosePhoto: (source: PhotoSource) => void;
  removePhoto: () => void;
  hasChanges: boolean;
  formError: string | null;
  // Shown after saving a new email that still has to be confirmed.
  notice: string | null;
  saving: boolean;
  save: () => void;
};

const GENERIC_SAVE_ERROR = 'Could not save your profile — try again';

export function useProfileViewModel(): ProfileViewModel {
  const { useSessionStore } = useStores();
  const user = useSessionStore((s) => s.user);
  const updateProfile = useSessionStore((s) => s.updateProfile);
  // Accounts saved before first/last names existed: split the display name.
  const savedNames = {
    firstName: user?.firstName ?? splitName(user?.name ?? '').firstName,
    lastName: user?.lastName ?? splitName(user?.name ?? '').lastName,
  };
  const [firstName, setFirstName] = useState(savedNames.firstName);
  const [lastName, setLastName] = useState(savedNames.lastName);
  const [email, setEmail] = useState(user?.email ?? '');
  const emailSuggestions = useEmailSuggestions(email, setEmail);
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [avatarUri, setAvatarUri] = useState(user?.avatarUri);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const errors = useMemo<FieldErrors<ProfileField>>(
    () => validateProfile({ firstName, lastName, email, phone }),
    [firstName, lastName, email, phone],
  );

  // Errors appear once the driver has tried to save, like the sign-up form.
  const errorFor = useCallback((field: ProfileField) => (submitted ? errors[field] : undefined), [submitted, errors]);

  const hasChanges =
    firstName !== savedNames.firstName ||
    lastName !== savedNames.lastName ||
    email !== (user?.email ?? '') ||
    phone !== (user?.phone ?? '') ||
    avatarUri !== user?.avatarUri;

  const choosePhoto = useCallback((source: PhotoSource) => {
    setPhotoSheetOpen(false);
    void pickProfilePhoto(source).then((uri) => {
      if (uri !== null) setAvatarUri(uri);
    });
  }, []);

  const removePhoto = useCallback(() => {
    setPhotoSheetOpen(false);
    setAvatarUri(undefined);
  }, []);

  const save = useCallback(() => {
    setSubmitted(true);
    if (Object.keys(errors).length > 0) return;
    setFormError(null);
    setNotice(null);
    setSaving(true);
    updateProfile({ firstName, lastName, email, phone, avatarUri })
      .then(({ emailChangePending }) => {
        if (!emailChangePending) {
          router.back();
          return;
        }
        // Everything else is saved; the email waits for its confirmation link.
        setEmail(user?.email ?? email);
        setNotice(`Saved. To change your email, open the confirmation link we sent to ${email.trim()}.`);
      })
      .catch((error: unknown) => {
        setFormError(error instanceof Error && error.message.length > 0 ? error.message : GENERIC_SAVE_ERROR);
      })
      .finally(() => setSaving(false));
  }, [errors, updateProfile, firstName, lastName, email, phone, avatarUri, user?.email]);

  return {
    firstName,
    lastName,
    headerName: savedNames.firstName.length > 0 ? savedNames.firstName : 'Driver',
    usernameLabel: user?.username === undefined ? 'Not set' : `@${user.username}`,
    genderLabel: user?.gender === 'male' ? 'Male' : user?.gender === 'female' ? 'Female' : 'Not set',
    email,
    phone,
    avatarUri,
    initials: initialsOf(fullName(firstName, lastName) || (user?.name ?? '')),
    setFirstName,
    setLastName,
    setEmail,
    setPhone,
    errorFor,
    photoSheetOpen,
    openPhotoSheet: () => setPhotoSheetOpen(true),
    closePhotoSheet: () => setPhotoSheetOpen(false),
    choosePhoto,
    removePhoto,
    hasChanges,
    formError,
    notice,
    saving,
    save,
    emailSuggestions,
  };
}
