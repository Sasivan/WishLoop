export const FEEDBACK_ADMIN_EMAIL = 'sasivan177@gmail.com';

export function isFeedbackAdmin(
  user?: { email?: string | null; emailVerified?: boolean | null } | null
): boolean {
  if (!user || !user.email) return false;
  return (
    user.email.trim().toLowerCase() === FEEDBACK_ADMIN_EMAIL &&
    user.emailVerified === true
  );
}
