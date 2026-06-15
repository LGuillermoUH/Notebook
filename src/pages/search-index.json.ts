import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export const GET: APIRoute = async () => {
  const notes = await getCollection('notes', (e) => !e.data.draft);

  const data = notes.map((note) => {
    const parts    = note.id.split('/');
    const category = parts[0];
    const slug     = parts.slice(1).join('/');

    return {
      id:          note.id,
      title:       note.data.title,
      description: note.data.description ?? '',
      category,
      topic:       note.data.topic ?? '',
      tags:        note.data.tags,
      url:         `/${category}/${slug}`,
      // Trim body for payload size; Fuse.js only needs a representative excerpt
      body:        (note.body ?? '').slice(0, 3000),
    };
  });

  return new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
