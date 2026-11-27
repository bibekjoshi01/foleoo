import { z } from "zod";

export const locationNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a location name.")
  .max(40)
  .regex(
    /^[^\u0000-\u001f\u007f]+$/u,
    "Use a single line for the location name.",
  );
export const locationInputSchema = z
  .object({ name: locationNameSchema })
  .strict();
export const locationIdSchema = z.uuid();
export interface OrderLocation {
  id: string;
  name: string;
}
