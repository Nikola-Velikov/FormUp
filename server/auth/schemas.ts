import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(10, "Използвай поне 10 знака.")
  .max(128, "Паролата е твърде дълга.")
  .regex(/[a-zа-я]/i, "Добави поне една буква.")
  .regex(/\d/, "Добави поне една цифра.");

export const registerSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    email: z.email(),
    password: passwordSchema,
    confirmPassword: z.string(),
    termsAccepted: z.literal(true, { error: "Приеми условията, за да продължиш." }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Паролите не съвпадат.",
  });

export const loginSchema = z.object({ email: z.email(), password: z.string().min(1).max(128) });
export const passwordResetRequestSchema = z.object({ email: z.email() });
export const passwordResetCompleteSchema = z.object({ token: z.string().min(32), password: passwordSchema });
