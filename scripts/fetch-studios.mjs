// Vercel build helper. The studios are WebAssembly apps built by .github/workflows/studios.yml and kept on the
// `studios` branch. The GitHub Pages workflow copies that branch into public/studio before building; this script
// does the same for Vercel builds so the whole site (home + studios) ships from one `npm run vercel-build`.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const dest = 'public/studio';
rmSync(dest, { recursive: true, force: true });
execFileSync(
  'git',
  ['clone', '--depth', '1', '--branch', 'studios', 'https://github.com/aeldeary/shootcut.git', dest],
  { stdio: 'inherit' },
);
rmSync(`${dest}/.git`, { recursive: true, force: true });
rmSync(`${dest}/_shots`, { recursive: true, force: true });
