import { z } from "zod";

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const sortSchema = z.object({
  sort: z.string().regex(/^-?[a-zA-Z][a-zA-Z0-9_]*$/).optional(),
});

export type Pagination = z.infer<typeof paginationSchema>;

export function toSkipTake({ page, pageSize }: Pagination) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export const uuidSchema = z.string().uuid();

/** `YYYY-MM-DD`, validated as a real calendar date, kept as UTC midnight for `@db.Date` columns. */
export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), "Not a valid date")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));
