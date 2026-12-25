import { z } from 'zod';

// Removes `.default()` wrappers, keeping any optional/nullable wrapping around them.
function withoutDefault(schema: z.ZodType): z.ZodType {
  if (schema instanceof z.ZodDefault) return withoutDefault(schema.unwrap() as z.ZodType);
  if (schema instanceof z.ZodOptional) return withoutDefault(schema.unwrap() as z.ZodType).optional();
  if (schema instanceof z.ZodNullable) return withoutDefault(schema.unwrap() as z.ZodType).nullable();
  return schema;
}

/**
 * The update (PATCH) form of a create schema: every field optional, no defaults.
 *
 * zod 4 applies `.default()` values inside `.partial()`, so `create.partial()` would fill
 * every omitted field that has a default and the update would overwrite stored values.
 * zod 3 left omitted fields out, and the update endpoints rely on that.
 */
export function partialUpdate<S extends z.ZodRawShape, C extends z.core.$ZodObjectConfig>(schema: z.ZodObject<S, C>) {
  const partial = schema.partial();
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(partial.shape)) shape[key] = withoutDefault(field as z.ZodType);
  // extend keeps the schema's unknown-key handling; the field types only lose their defaults.
  return partial.extend(shape) as unknown as typeof partial;
}
