import { readFile, writeFile } from 'node:fs/promises';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
});

const source = await readFile(new URL('./README.md', import.meta.url), 'utf8');
const content = md.render(source);

const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Руководство менеджера BismiTech Кейтеринг</title>
  <style>
    :root {
      color-scheme: light;
      --text: #16231f;
      --muted: #60706b;
      --border: #dfe7e2;
      --bg: #f6f8f5;
      --surface: #ffffff;
      --accent: #0c5a38;
      --accent-soft: #eaf4ee;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      line-height: 1.58;
      color: var(--text);
      background: var(--bg);
    }
    main {
      max-width: 1120px;
      margin: 0 auto;
      padding: 32px 22px 64px;
      background: var(--surface);
      min-height: 100vh;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.03);
    }
    h1, h2, h3 {
      line-height: 1.2;
      color: #0f1f1a;
    }
    h1 {
      margin: 0 0 16px;
      font-size: 34px;
    }
    h2 {
      margin-top: 44px;
      padding-top: 12px;
      font-size: 26px;
      border-top: 1px solid var(--border);
    }
    a { color: var(--accent); }
    img {
      display: block;
      width: 100%;
      height: auto;
      margin: 18px 0 28px;
      border: 1px solid var(--border);
      border-radius: 8px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0 26px;
      font-size: 15px;
    }
    th, td {
      padding: 10px 12px;
      border: 1px solid var(--border);
      vertical-align: top;
      text-align: left;
    }
    th {
      background: var(--accent-soft);
      color: #123c2a;
    }
    code {
      padding: 2px 5px;
      background: #eef2ef;
      border-radius: 4px;
    }
    pre {
      overflow-x: auto;
      padding: 16px;
      background: #f0f3f1;
      border: 1px solid var(--border);
      border-radius: 8px;
    }
    pre code {
      padding: 0;
      background: transparent;
    }
    hr {
      border: 0;
      border-top: 1px solid var(--border);
      margin: 28px 0;
    }
    ul, ol { padding-left: 24px; }
    blockquote {
      margin: 18px 0;
      padding: 12px 16px;
      border-left: 4px solid var(--accent);
      background: var(--accent-soft);
    }
    @media (max-width: 760px) {
      main { padding: 22px 14px 48px; }
      h1 { font-size: 27px; }
      h2 { font-size: 22px; }
      table { display: block; overflow-x: auto; }
    }
  </style>
</head>
<body>
  <main>
${content}
  </main>
</body>
</html>`;

await writeFile(new URL('./manager-guide.html', import.meta.url), html, 'utf8');
