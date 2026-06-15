import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import { parseFrontmatter, markdownToBlocks } from '../../utils/editorjs-to-md';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('id');

  if (!id) return json({ error: 'ID requerido' }, 400);

  const safeId = id.replace(/\\/g, '/').replace(/\.\./g, '').replace(/^\/+/, '');
  if (!safeId) return json({ error: 'ID inválido' }, 400);

  const contentDir = join(process.cwd(), 'content');
  const filePath   = normalize(join(contentDir, safeId + '.md'));

  if (!filePath.startsWith(contentDir)) return json({ error: 'Ruta no permitida' }, 403);

  try {
    const raw = await readFile(filePath, 'utf-8');
    const { fm, body } = parseFrontmatter(raw);
    const blocks = markdownToBlocks(body);
    const parts  = safeId.split('/');

    return json({ category: parts[0], slug: parts.slice(1).join('/'), fm, blocks });
  } catch {
    return json({ error: 'Artículo no encontrado' }, 404);
  }
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
