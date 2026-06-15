import type { APIRoute } from 'astro';
import { unlink } from 'node:fs/promises';
import { join, normalize } from 'node:path';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const { id } = await request.json();

    if (!id || typeof id !== 'string') return json({ error: 'ID requerido' }, 400);

    // Security: reject path traversal attempts
    const safeId = id.replace(/\\/g, '/').replace(/\.\./g, '').replace(/^\/+/, '');
    if (!safeId) return json({ error: 'ID inválido' }, 400);

    const contentDir = join(process.cwd(), 'content');
    const filePath   = normalize(join(contentDir, safeId + '.md'));

    // Ensure the resolved path is still inside content/
    if (!filePath.startsWith(contentDir)) return json({ error: 'Ruta no permitida' }, 403);

    await unlink(filePath);
    return json({ success: true });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
