import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const notes = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './content',
  }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    topic: z.string().optional(),
    tags: z.array(z.string()).default([]),
    date: z.coerce.date().optional(),
    draft: z.boolean().default(false),
    order: z.number().optional(),
  }),
});

export const collections = { notes };
