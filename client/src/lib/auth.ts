export type AuthMode = "signin" | "signup";

export type FieldErrors = Partial<Record<string, string>>;

export interface SignInValues {
  identifier: string;
  password: string;
}

export interface SignUpValues {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;

export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(email)) return "Enter a valid email address.";
  return null;
}

export function validateIdentifier(value: string): string | null {
  const identifier = value.trim();
  if (!identifier) return "Enter your email or username.";
  if (identifier.length > 254) return "That email or username is too long.";
  return null;
}

export function validateUsername(value: string): string | null {
  const username = value.trim();
  if (!username) return "Choose a username.";
  if (username.length < 3) return "Usernames need at least 3 characters.";
  if (username.length > 16) return "Usernames can be at most 16 characters.";
  if (!USERNAME_PATTERN.test(username)) {
    return "Use only letters, numbers and underscores.";
  }
  return null;
}

export function validatePassword(value: string): string | null {
  if (!value) return "Enter a password.";
  if (value.length < 8) return "Passwords need at least 8 characters.";
  return null;
}

export function validateSignIn(values: SignInValues): FieldErrors {
  const errors: FieldErrors = {};
  const identifier = validateIdentifier(values.identifier);
  const password = validatePassword(values.password);
  if (identifier) errors.identifier = identifier;
  if (password) errors.password = password;
  return errors;
}

export function validateSignUp(values: SignUpValues): FieldErrors {
  const errors: FieldErrors = {};
  const username = validateUsername(values.username);
  const email = validateEmail(values.email);
  const password = validatePassword(values.password);
  if (username) errors.username = username;
  if (email) errors.email = email;
  if (password) {
    errors.password = password;
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = "Passwords do not match.";
  }
  if (!values.confirmPassword) {
    errors.confirmPassword = "Confirm your password.";
  }
  return errors;
}
