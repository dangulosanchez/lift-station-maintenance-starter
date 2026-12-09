import { PERMISSIONS, ROLES } from '@pm/contracts';
import { z } from 'zod';

export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'));
export const nameInput = z.string().trim().min(1, 'Enter a name.').max(120);
export const passwordInput = z.string().min(12, 'Use at least 12 characters for the password.').max(128);
export const objectIdInput = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid record ID.');

export const credentialsInput = z.strictObject({
  email: emailInput,
  password: z.string().min(1, 'Enter a password.').max(128),
});

const permissionList = z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length)
  .transform((permissions) => [...new Set(permissions)]);

const overridesInput = z.strictObject({ grant: permissionList, revoke: permissionList })
  .refine(({ grant, revoke }) => grant.every((permission) => !revoke.includes(permission)), {
    message: 'A permission cannot be both granted and revoked.',
  });

export const createAccountInput = z.strictObject({
  email: emailInput,
  name: nameInput,
  password: passwordInput,
  role: z.enum(ROLES),
  permissionOverrides: overridesInput.default({ grant: [], revoke: [] }),
});

export const updateAccessInput = z.strictObject({
  role: z.enum(ROLES),
  active: z.boolean(),
  permissionOverrides: overridesInput,
});
