interface Block {
  type: string;
  data: Record<string, unknown>;
}

interface Frontmatter {
  title: string;
  description?: string;
  topic?: string;
  tags?: string[];
  date?: string;
  order?: number;
  draft?: boolean;
}

export function buildMarkdownFile(frontmatter: Frontmatter, blocks: Block[]): string {
  const fm = serializeFrontmatter(frontmatter);
  const body = blocksToMarkdown(blocks);
  return body ? `${fm}\n\n${body}\n` : `${fm}\n`;
}

function serializeFrontmatter(fm: Frontmatter): string {
  const lines = ['---', `title: ${JSON.stringify(fm.title)}`];
  if (fm.description) lines.push(`description: ${JSON.stringify(fm.description)}`);
  if (fm.topic)       lines.push(`topic: ${JSON.stringify(fm.topic)}`);
  if (fm.tags?.length) lines.push(`tags: [${fm.tags.map(t => JSON.stringify(t)).join(', ')}]`);
  if (fm.date)        lines.push(`date: ${fm.date}`);
  if (fm.order != null) lines.push(`order: ${fm.order}`);
  if (fm.draft)       lines.push(`draft: true`);
  lines.push('---');
  return lines.join('\n');
}

export function blocksToMarkdown(blocks: Block[]): string {
  return blocks.map(blockToMd).filter(Boolean).join('\n\n');
}

function blockToMd(block: Block): string {
  switch (block.type) {
    case 'paragraph':
      return htmlInlineToMd(block.data.text as string);

    case 'header': {
      const level = Math.max(2, Math.min(6, (block.data.level as number) ?? 2));
      return `${'#'.repeat(level)} ${htmlInlineToMd(block.data.text as string)}`;
    }

    case 'list': {
      const ordered = block.data.style === 'ordered';
      // @editorjs/list v2 items are { content, items }, v1 are plain strings
      const rawItems = block.data.items as Array<string | { content: string }>;
      return rawItems
        .map((item, i) => {
          const text = typeof item === 'string' ? item : item.content;
          return ordered ? `${i + 1}. ${htmlInlineToMd(text)}` : `- ${htmlInlineToMd(text)}`;
        })
        .join('\n');
    }

    case 'code': {
      const lang = (block.data.language as string) ?? '';
      const code = (block.data.code as string) ?? '';
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }

    default:
      return '';
  }
}

// ─── Parse markdown file → frontmatter + EditorJS blocks ────────────────────

export function parseFrontmatter(raw: string): { fm: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { fm: {}, body: raw };

  const body = match[2].trim();
  const fm: Record<string, unknown> = {};

  for (const line of match[1].split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx < 1) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (!key) continue;

    if (val.startsWith('[')) {
      const inner = val.slice(1, -1).trim();
      fm[key] = inner
        ? inner.split(',').map(v => v.trim().replace(/^["']|["']$/g, ''))
        : [];
    } else if (val === 'true')  fm[key] = true;
    else if (val === 'false') fm[key] = false;
    else if (val !== '' && !isNaN(Number(val))) fm[key] = Number(val);
    else fm[key] = val.replace(/^["']|["']$/g, '');
  }

  return { fm, body };
}

export function markdownToBlocks(body: string): Block[] {
  const blocks: Block[] = [];
  const lines = body.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') { i++; continue; }

    // Fenced code block
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const language = fence[1] ?? '';
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) { code.push(lines[i]); i++; }
      i++; // skip closing ```
      blocks.push({ type: 'code', data: { language, code: code.join('\n') } });
      continue;
    }

    // Any heading (H1 → H2, H4+ → H3 to fit EditorJS levels 2–3)
    const hMatch = line.match(/^(#{1,6})\s+(.+)/);
    if (hMatch) {
      const level = hMatch[1].length <= 2 ? 2 : 3;
      blocks.push({ type: 'header', data: { level, text: mdInlineToHtml(hMatch[2]) } });
      i++; continue;
    }

    // Unordered list
    if (line.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith('- ')) { items.push(lines[i].slice(2)); i++; }
      blocks.push({ type: 'list', data: { style: 'unordered', meta: {}, items: items.map(c => ({ content: mdInlineToHtml(c), meta: {}, items: [] })) } });
      continue;
    }

    // Ordered list
    if (line.match(/^\d+\.\s/)) {
      const items: string[] = [];
      while (i < lines.length && lines[i].match(/^\d+\.\s/)) { items.push(lines[i].replace(/^\d+\.\s/, '')); i++; }
      blocks.push({ type: 'list', data: { style: 'ordered', meta: {}, items: items.map(c => ({ content: mdInlineToHtml(c), meta: {}, items: [] })) } });
      continue;
    }

    // Paragraph (stop at blank lines or block-level markers)
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !lines[i].match(/^#{1,6}\s/) && !lines[i].startsWith('```') && !lines[i].startsWith('- ') && !lines[i].match(/^\d+\.\s/)) {
      para.push(lines[i]); i++;
    }
    if (para.length) { blocks.push({ type: 'paragraph', data: { text: mdInlineToHtml(para.join(' ')) } }); continue; }

    i++; // fallback: skip unrecognized lines to prevent infinite loops
  }

  return blocks;
}

function mdInlineToHtml(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/`(.*?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}

// ─────────────────────────────────────────────────────────────────────────────

function htmlInlineToMd(html: string): string {
  return html
    .replace(/<b>(.*?)<\/b>/gi, '**$1**')
    .replace(/<strong>(.*?)<\/strong>/gi, '**$1**')
    .replace(/<i>(.*?)<\/i>/gi, '*$1*')
    .replace(/<em>(.*?)<\/em>/gi, '*$1*')
    .replace(/<code>(.*?)<\/code>/gi, '`$1`')
    .replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');
}
