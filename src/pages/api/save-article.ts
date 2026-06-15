import type { APIRoute } from 'astro';
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { buildMarkdownFile } from '../../utils/editorjs-to-md';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const { category, slug, frontmatter, blocks } = await request.json();

    if (!category?.trim() || !slug?.trim() || !frontmatter?.title?.trim()) {
      return json({ error: 'Categoría, slug y título son requeridos' }, 400);
    }

    const safeCategory = toSlug(category);
    const safeSlug     = toSlug(slug);

    if (!safeCategory || !safeSlug) {
      return json({ error: 'Categoría o slug inválidos' }, 400);
    }

    const markdown = buildMarkdownFile(frontmatter, blocks ?? []);
    const dir = join(process.cwd(), 'content', safeCategory);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${safeSlug}.md`), markdown, 'utf-8');

    return json({ success: true, url: `/${safeCategory}/${safeSlug}` });
  } catch (err) {
    console.error('[save-article]', err);
    return json({ error: String(err) }, 500);
  }
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}
