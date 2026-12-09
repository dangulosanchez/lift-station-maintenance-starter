import mongoose from 'mongoose';
import { z } from 'zod';
import { readConfig } from './config.js';
import { AccountModel, connectDatabase } from './models.js';
import { hashPassword } from './password.js';
import { emailInput, nameInput, passwordInput } from './validation.js';

const input = z.object({
  BOOTSTRAP_ADMIN_EMAIL: emailInput,
  BOOTSTRAP_ADMIN_NAME: nameInput,
  BOOTSTRAP_ADMIN_PASSWORD: passwordInput,
});

try {
  const env = input.parse(process.env);
  await connectDatabase(readConfig().mongoUri);

  const existing = await AccountModel.findOne({ bootstrapAdmin: true });
  if (existing) {
    console.log('The protected administrator already exists.');
  } else {
    await AccountModel.create({
      name: env.BOOTSTRAP_ADMIN_NAME,
      email: env.BOOTSTRAP_ADMIN_EMAIL,
      passwordHash: await hashPassword(env.BOOTSTRAP_ADMIN_PASSWORD),
      role: 'admin',
      bootstrapAdmin: true,
    });
    console.log('Protected administrator created.');
  }
} catch (error) {
  if (error instanceof z.ZodError) {
    console.error(error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('\n'));
  } else {
    console.error('Could not create the administrator. Check MongoDB and confirm the email is unused.');
  }
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
