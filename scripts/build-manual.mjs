#!/usr/bin/env node
/**
 * Build a self-contained static HTML version of the WeAreHere manuals.
 * Reads Markdown from docs/manual/{en,fa,ar} and writes docs/manual/site/.
 */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manualDir = path.join(root, 'docs/manual');
const siteDir = path.join(manualDir, 'site');

const languages = [
  { code: 'en', dir: 'ltr', label: 'English', admin: 'Admin guide', user: 'User guide' },
  { code: 'fa', dir: 'rtl', label: 'فارسی', admin: 'راهنمای مدیر', user: 'راهنمای کاربر' },
  { code: 'ar', dir: 'rtl', label: 'العربية', admin: 'دليل المسؤول', user: 'دليل المستخدم' },
];

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function slugify(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

function rewriteHref(href, lang) {
  if (/^(https?:|mailto:|#)/.test(href)) {
    return href;
  }
  if (href.startsWith('../images/')) {
    return href.replace('../images/', '../images/');
  }
  if (href.startsWith('./') && href.endsWith('.md')) {
    return href.replace(/\.md$/, '.html');
  }
  if (href.endsWith('.md')) {
    const base = path.basename(href, '.md');
    if (base === 'admin-guide' || base === 'user-guide') {
      return `./${base}.html`;
    }
    return href.replace(/\.md$/, '.html');
  }
  if (href.includes(`/${lang}/`) && href.endsWith('.md')) {
    return href.replace(/\.md$/, '.html');
  }
  return href;
}

function renderInline(text, lang) {
  let html = escapeHtml(text);
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => {
    const resolved = src.startsWith('../images/') ? src : src;
    return `<img src="${escapeHtml(resolved)}" alt="${alt}" />`;
  });
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    return `<a href="${escapeHtml(rewriteHref(href, lang))}">${label}</a>`;
  });
  html = html.replace(/`([^`]+)`/g, '<code dir="ltr">$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(
    /&lt;span dir=&quot;ltr&quot;&gt;([\s\S]*?)&lt;\/span&gt;/g,
    '<span dir="ltr">$1</span>',
  );
  return html;
}

function renderMarkdown(markdown, lang) {
  const source = markdown
    .replace(/^<div dir="rtl" lang="(?:fa|ar)">\s*/u, '')
    .replace(/\s*<\/div>\s*$/u, '');
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const out = [];
  let i = 0;
  let inList = false;
  let listType = 'ul';

  const closeList = () => {
    if (inList) {
      out.push(listType === 'ol' ? '</ol>' : '</ul>');
      inList = false;
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      closeList();
      const fence = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        fence.push(lines[i]);
        i += 1;
      }
      out.push(`<pre dir="ltr"><code>${escapeHtml(fence.join('\n'))}</code></pre>`);
      i += 1;
      continue;
    }

    if (/^\|.+\|$/.test(line) && i + 1 < lines.length && /^\|?\s*:?-+:?\s*\|/.test(lines[i + 1])) {
      closeList();
      const rows = [];
      while (i < lines.length && /^\|.+\|$/.test(lines[i])) {
        rows.push(lines[i]);
        i += 1;
      }
      const parseRow = (row) =>
        row
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim());
      const header = parseRow(rows[0]);
      const body = rows.slice(2).map(parseRow);
      out.push('<div class="table-wrap"><table><thead><tr>');
      for (const cell of header) {
        out.push(`<th>${renderInline(cell, lang)}</th>`);
      }
      out.push('</tr></thead><tbody>');
      for (const row of body) {
        out.push('<tr>');
        for (const cell of row) {
          out.push(`<td>${renderInline(cell, lang)}</td>`);
        }
        out.push('</tr>');
      }
      out.push('</tbody></table></div>');
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      const text = heading[2];
      const id = slugify(text);
      out.push(`<h${level} id="${escapeHtml(id)}">${renderInline(text, lang)}</h${level}>`);
      i += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      closeList();
      const quote = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quote.push(lines[i].slice(2));
        i += 1;
      }
      const joined = quote.join(' ');
      const kind =
        joined.startsWith('**Warning:**') ||
        joined.startsWith('**هشدار:**') ||
        joined.startsWith('**تحذير:**')
          ? 'warning'
          : joined.startsWith('**Tip:**') ||
              joined.startsWith('**نکته:**') ||
              joined.startsWith('**نصيحة:**')
            ? 'tip'
            : 'note';
      out.push(
        `<blockquote class="callout ${kind}"><p>${renderInline(joined, lang)}</p></blockquote>`,
      );
      continue;
    }

    const unordered = /^[-*]\s+(.+)$/.exec(line);
    const ordered = /^(\d+)\.\s+(.+)$/.exec(line);
    if (unordered || ordered) {
      const nextType = ordered ? 'ol' : 'ul';
      if (!inList || listType !== nextType) {
        closeList();
        listType = nextType;
        inList = true;
        out.push(nextType === 'ol' ? '<ol>' : '<ul>');
      }
      out.push(`<li>${renderInline((unordered ?? ordered)[ordered ? 2 : 1], lang)}</li>`);
      i += 1;
      continue;
    }

    if (line.trim() === '') {
      closeList();
      i += 1;
      continue;
    }

    closeList();
    out.push(`<p>${renderInline(line, lang)}</p>`);
    i += 1;
  }

  closeList();
  return out.join('\n');
}

function layout({ lang, dir, title, body, current }) {
  const otherLangs = languages
    .map((item) => {
      const href =
        current === 'index' ? `./${item.code}/admin-guide.html` : `../${item.code}/${current}.html`;
      const active = item.code === lang ? ' aria-current="page"' : '';
      return `<a href="${href}"${active}>${item.label}</a>`;
    })
    .join('');

  const guideLinks =
    current === 'index'
      ? ''
      : `<nav class="guides">
          <a href="./admin-guide.html"${current === 'admin-guide' ? ' aria-current="page"' : ''}>${
            languages.find((item) => item.code === lang)?.admin
          }</a>
          <a href="./user-guide.html"${current === 'user-guide' ? ' aria-current="page"' : ''}>${
            languages.find((item) => item.code === lang)?.user
          }</a>
        </nav>`;

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="${current === 'index' ? './manual.css' : '../manual.css'}" />
  </head>
  <body>
    <header class="top">
      <a class="brand" href="${current === 'index' ? './index.html' : '../index.html'}">WeAreHere</a>
      <nav class="langs">${otherLangs}</nav>
      ${guideLinks}
    </header>
    <main>
      ${body}
    </main>
  </body>
</html>
`;
}

const css = `@font-face {
  font-family: Vazirmatn;
  src: url("./fonts/Vazirmatn-Regular.woff2") format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: Vazirmatn;
  src: url("./fonts/Vazirmatn-Medium.woff2") format("woff2");
  font-weight: 500;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: Vazirmatn;
  src: url("./fonts/Vazirmatn-Bold.woff2") format("woff2");
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
:root {
  color: #10231c;
  background: #f4f7f5;
  font-family: Vazirmatn, "Segoe UI", Tahoma, "Noto Naskh Arabic", "Noto Sans Arabic", sans-serif;
  line-height: 1.7;
}
* { box-sizing: border-box; }
body { margin: 0; }
.top {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.25rem;
  align-items: center;
  padding: 1rem 1.5rem;
  background: #12352a;
  color: #f4f7f5;
}
.brand, .top a { color: #f4f7f5; text-decoration: none; }
.brand { font-weight: 700; letter-spacing: 0.04em; }
.langs, .guides { display: flex; gap: 0.75rem; flex-wrap: wrap; }
.top a[aria-current="page"] { font-weight: 700; text-decoration: underline; }
main { max-width: 860px; margin: 0 auto; padding: 1.5rem; }
h1, h2, h3 { line-height: 1.3; }
a { color: #1d6b4f; }
img { max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 8px 24px rgb(16 35 28 / 8%); }
pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
pre {
  background: #10231c;
  color: #f4f7f5;
  padding: 1rem;
  overflow: auto;
  border-radius: 12px;
}
code { background: #e4eee8; padding: 0.1rem 0.35rem; border-radius: 6px; }
pre code { background: transparent; padding: 0; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; background: #fff; }
th, td { border-bottom: 1px solid #e4eee8; padding: 0.6rem; text-align: start; vertical-align: top; }
.callout { margin: 1rem 0; padding: 0.8rem 1rem; border-radius: 12px; background: #fff; }
.callout.tip { border-inline-start: 4px solid #1d6b4f; }
.callout.note { border-inline-start: 4px solid #3d6b8a; }
.callout.warning { border-inline-start: 4px solid #9b2c2c; }
.cards { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.card { background: #fff; padding: 1rem 1.2rem; border-radius: 12px; box-shadow: 0 8px 24px rgb(16 35 28 / 8%); }
`;

async function main() {
  await rm(siteDir, { recursive: true, force: true });
  await mkdir(siteDir, { recursive: true });
  await mkdir(path.join(siteDir, 'fonts'), { recursive: true });
  await mkdir(path.join(siteDir, 'images'), { recursive: true });
  await writeFile(path.join(siteDir, 'manual.css'), css);
  await cp(path.join(manualDir, 'fonts'), path.join(siteDir, 'fonts'), { recursive: true });
  await cp(path.join(manualDir, 'images'), path.join(siteDir, 'images'), { recursive: true });

  const indexCards = languages
    .map(
      (item) => `<article class="card" lang="${item.code}" dir="${item.dir}">
        <h2>${item.label}</h2>
        <p><a href="./${item.code}/admin-guide.html">${item.admin}</a></p>
        <p><a href="./${item.code}/user-guide.html">${item.user}</a></p>
      </article>`,
    )
    .join('\n');

  await writeFile(
    path.join(siteDir, 'index.html'),
    layout({
      lang: 'en',
      dir: 'ltr',
      title: 'WeAreHere manuals',
      current: 'index',
      body: `<h1>WeAreHere manuals</h1>
        <p>Choose a language. Guides describe implemented platform behavior. The traveler client app is still in development.</p>
        <div class="cards">${indexCards}</div>`,
    }),
  );

  for (const language of languages) {
    const langDir = path.join(siteDir, language.code);
    await mkdir(langDir, { recursive: true });
    for (const guide of ['admin-guide', 'user-guide']) {
      const markdown = await readFile(path.join(manualDir, language.code, `${guide}.md`), 'utf8');
      const title = markdown.match(/^#\s+(.+)$/m)?.[1] ?? guide;
      const html = renderMarkdown(markdown, language.code);
      await writeFile(
        path.join(langDir, `${guide}.html`),
        layout({
          lang: language.code,
          dir: language.dir,
          title: `${title} · WeAreHere`,
          current: guide,
          body: html,
        }),
      );
    }
  }

  const written = await readdir(siteDir);
  process.stdout.write(`Manual site written to docs/manual/site (${written.join(', ')})\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
