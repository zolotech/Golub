import { z } from "zod";

function optionalText(maximum: number) {
  return z.preprocess((value) => value ?? "", z.string().trim().max(maximum));
}

export const profileInputSchema = z.object({
  slug: z.preprocess(
    (value) => value ?? "",
    z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/).max(30).or(z.literal(""))
  ),
  displayName: optionalText(50),
  bio: optionalText(500),
  xHandle: optionalText(31),
  discordUsername: optionalText(40),
  avatarUrl: z.preprocess((value) => value ?? "", z.string().trim().max(2000))
});

export type ProfileInput = z.infer<typeof profileInputSchema>;

export function profileValidationMessage(error: z.ZodError) {
  const issue = error.issues[0];
  const field = issue?.path.join(".") || "profile details";
  return `Check ${field}: ${issue?.message ?? "invalid value"}`;
}
