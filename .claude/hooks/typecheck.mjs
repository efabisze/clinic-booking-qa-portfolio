// PostToolUse hook: after Claude edits a TypeScript file, run the type-check.
// Exit code 2 sends the compiler errors back to Claude so it fixes them right away.
import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let filePath = '';
try {
  filePath = JSON.parse(raw)?.tool_input?.file_path ?? '';
} catch {
  process.exit(0); // not hook JSON: nothing to check
}
if (!/\.tsx?$/.test(filePath)) process.exit(0);

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
try {
  execSync('npm run --silent typecheck', { cwd: root, stdio: 'pipe', encoding: 'utf8' });
} catch (err) {
  const output = `${err.stdout ?? ''}${err.stderr ?? ''}`.trim();
  process.stderr.write(`Type-check failed after editing ${filePath}:\n${output}\n`);
  process.exit(2);
}
