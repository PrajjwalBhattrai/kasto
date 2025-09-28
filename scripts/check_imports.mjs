import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const exts = ['.ts', '.tsx', '.js', '.jsx', '.json', '.d.ts'];

function walk(dir, files = []) {
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const it of items) {
    if (it.name === 'node_modules' || it.name === '.git') continue;
    const full = path.join(dir, it.name);
    if (it.isDirectory()) walk(full, files);
    else if (/\.(js|ts|jsx|tsx)$/.test(it.name)) files.push(full);
  }
  return files;
}

function resolveImport(fileDir, importPath) {
  if (!importPath.startsWith('.')) return null;
  const abs = path.resolve(fileDir, importPath);
  // if exact file
  for (const e of exts) {
    if (fs.existsSync(abs + e)) return abs + e;
  }
  // if path points to a directory, check index
  for (const e of exts) {
    if (fs.existsSync(path.join(abs, 'index' + e))) return path.join(abs, 'index' + e);
  }
  // if import has extension already
  if (fs.existsSync(abs)) return abs;
  return null;
}

const files = walk(root);

const missing = {};
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  const dir = path.dirname(f);
  const lines = txt.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    const regex = /(?:import\s+(?:[^'\"]+from\s+)?|require\()\s*['\"](\.\/|\.\.\/)[^'\"]+['\"]/g;
    while ((m = regex.exec(line)) !== null) {
      const raw = m[0];
      const q = raw.match(/['\"](\.\/|\.\.\/)[^'\"]+['\"]/);
      if (!q) continue;
      const imp = q[0].slice(1, -1);
      const resolved = resolveImport(dir, imp);
      if (!resolved) {
        const key = `${path.relative(root, f)}:${i+1}`;
        missing[key] = missing[key] || [];
        missing[key].push(imp);
      }
    }
  }
}

if (Object.keys(missing).length === 0) {
  console.log('No unresolved relative imports found.');
  process.exit(0);
}
console.log('Unresolved relative imports:');
for (const k of Object.keys(missing)) {
  console.log('-', k);
  for (const imp of missing[k]) console.log('   ->', imp);
}
process.exit(0);
