import { mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve(process.cwd(), 'public');
const target = path.resolve(process.cwd(), 'dist');

if (existsSync(target)) {
  rmSync(target, { recursive: true, force: true });
}

mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });

console.log(`static files written to ${target}`);

