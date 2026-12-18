// Jarvis sürüm bilgisi: güncelleme kaynağı (package.json → repository), yerel sürüm ve GitHub'daki son sürüm.
// Güncelleme sihirbazı (scripts/guncelle.mjs) ve BASLAT'taki "yeni sürüm var" uyarısı kullanır.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const DAL = 'main';
export const KAYIT = '.guncelleme'; // ZIP kurulumlarında sürüm, dosya listesi ve yedek burada tutulur

/** package.json'daki GitHub deposu: { sahip, depo } ya da null */
export function kaynak(kok) {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(kok, 'package.json'), 'utf8'));
    const u = typeof p.repository === 'string' ? p.repository : p.repository?.url ?? '';
    const m = u.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
    return m ? { sahip: m[1], depo: m[2] } : null;
  } catch { return null; }
}

/** ZIP kurulumunun bilinen sürümü (ilk güncellemeden önce yok) */
export function zipSurumu(kok) {
  try { return JSON.parse(fs.readFileSync(path.join(kok, KAYIT, 'surum.json'), 'utf8')); } catch { return null; }
}

/** GitHub'daki ana daldaki son commit */
export async function sonSurum(k, ms = 10_000) {
  const r = await fetch(`https://api.github.com/repos/${k.sahip}/${k.depo}/commits/${DAL}`, {
    headers: { accept: 'application/vnd.github.sha', 'user-agent': 'jarvis-guncelleme' },
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw new Error(r.status === 403 ? 'GitHub istek sınırı doldu, bir saat sonra yeniden dene' : `GitHub yanıtı ${r.status}`);
  const sha = (await r.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('GitHub beklenmeyen bir yanıt verdi');
  return sha;
}

export const git = (kok, args, ms = 120_000) => execFileSync('git', args, { cwd: kok, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: ms }).trim();

/** Klasör git ile indirilmiş ve git kurulu mu */
export function gitKurulumu(kok) {
  if (!fs.existsSync(path.join(kok, '.git'))) return false;
  try { git(kok, ['--version'], 5000); return true; } catch { return false; }
}

/** Yeni sürüm var mı: true / false; bilinemiyorsa null (internet yok, ZIP kurulumu henüz hiç güncellenmemiş…) */
export async function yeniSurumVar(kok, ms = 3000) {
  const k = kaynak(kok);
  if (!k) return null;
  try {
    const son = await sonSurum(k, ms);
    if (gitKurulumu(kok)) {
      try { git(kok, ['cat-file', '-e', `${son}^{commit}`], 5000); } catch { return true; } // o commit bu bilgisayarda yok
      try { git(kok, ['merge-base', '--is-ancestor', son, 'HEAD'], 5000); return false; } catch { return true; }
    }
    const z = zipSurumu(kok);
    return z ? z.sha !== son : null;
  } catch { return null; }
}
