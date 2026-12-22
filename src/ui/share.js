// Save an image of what is on screen, and copy a link to it.
import { BASE, palette } from './color.js';
import { teamLogo } from './logo.js';

const load = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });

export async function saveImage(state, teams, stages) {
  const two = state.mode === 'matchup';
  const W = two ? 1920 : 1200, H = two ? 1200 : 1500, half = two ? W / 2 : W;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = BASE;
  ctx.fillRect(0, 0, W, H);
  const sides = two ? [0, 1] : [0];
  const strip = 190;
  for (const i of sides) {
    if (!stages[i]) continue;
    const img = await load(stages[i].snapshot({ width: half, height: H - strip }));
    // cover the half with the shot, whatever size it came back at
    const k = Math.max(half / img.width, (H - strip) / img.height);
    const w = half / k, h = (H - strip) / k;
    ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, i * half, 0, half, H - strip);
  }
  await document.fonts.load('800 90px "Mona Sans"').catch(() => null);
  for (const i of sides) {
    const team = teams[i], x0 = i * half;
    const p = palette(team);
    ctx.fillStyle = p.fill;
    ctx.fillRect(x0, H - strip, half, 8);
    const logo = (await teamLogo(team.id)).canvas;
    const right = i === 1;
    const box = 110, m = 48, y = H - strip + 8 + (strip - 8 - box) / 2;
    if (logo) {
      const k = Math.min(box / logo.width, box / logo.height);
      const w = logo.width * k, h = logo.height * k;
      ctx.drawImage(logo, right ? x0 + half - m - box + (box - w) / 2 : x0 + m + (box - w) / 2, y + (box - h) / 2, w, h);
    }
    ctx.textAlign = right ? 'right' : 'left';
    const tx = right ? x0 + half - m - box - 28 : x0 + m + box + 28;
    ctx.fillStyle = '#a9acb2';
    ctx.font = '500 26px "Mona Sans", sans-serif';
    ctx.fillText(team.city, tx, y + 12);
    ctx.fillStyle = '#f4f3f0';
    ctx.font = '850 104px "Mona Sans", "Barlow Condensed", sans-serif';
    if ('fontStretch' in ctx) ctx.fontStretch = 'condensed';
    ctx.fillText(team.name.toUpperCase(), tx, y + 108);
    if ('fontStretch' in ctx) ctx.fontStretch = 'normal';
  }
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${sides.map((i) => teams[i].name.toLowerCase().replace(/\W+/g, '-')).join('-at-')}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export async function shareLink(url, title) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title, url }); return ''; } catch (e) { if (e.name === 'AbortError') return ''; }
  }
  try { await navigator.clipboard.writeText(url); return 'Link copied'; } catch { /* no clipboard access */ }
  const t = document.createElement('textarea');
  t.value = url;
  t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t);
  t.select();
  const ok = document.execCommand?.('copy');
  t.remove();
  return ok ? 'Link copied' : 'Copying is blocked in this browser';
}
