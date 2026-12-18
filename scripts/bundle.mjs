// Single-file edition. Keep the entry point and load order shared with the Mac app.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export function bundle(web = resolve(root, 'web')) {
  // Normalize before hashing: HTML parsers convert CR and CRLF to LF.
  function read(name) {
    if (!/^(?:[\w-]+\/)*[\w.-]+\.(?:html|css|js)$/.test(name)) {
      throw new Error('需要 web 目录内的资源文件：' + name);
    }
    return readFileSync(resolve(web, name), 'utf8').replace(/\r\n?/g, '\n');
  }

  const hashes = [];
  const html = read('index.html')
    .replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/gi,
      (_, name) => '<style>' + read(name) + '</style>')
    .replace(/<script\s+src="([^"]+)">\s*<\/script>/gi, (_, name) => {
      const code = read(name).replace(/<\/script/gi, tag => '<\\' + tag.slice(1));
      const digest = createHash('sha256').update(code).digest('base64');
      hashes.push("'sha256-" + digest + "'");
      return '<script>' + code + '</script>';
    });

  const policy = "script-src 'self';";
  if (!hashes.length || !html.includes(policy) || /<(?:link\b|script\b[^>]*\bsrc=)/i.test(html)) {
    throw new Error('请检查 web/index.html 中的资源引用和内容安全策略。');
  }
  return html.replace(policy, 'script-src ' + hashes.join(' ') + ';');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = bundle();
  mkdirSync(resolve(root, 'dist'), { recursive: true });
  writeFileSync(resolve(root, 'dist/FeltPoker.html'), html);
  console.log('已生成 dist/FeltPoker.html');
}
