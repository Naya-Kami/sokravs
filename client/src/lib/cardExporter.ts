import type { Chimera } from '../types';
import { resolveAssetUrl } from './assets';

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = resolveAssetUrl(url);
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let line = '';
  let curY = y;
  for (const ch of text) {
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, x, curY);
}

export async function exportChimeraCardPng(chimera: Chimera): Promise<boolean> {
  try {
    const canvas = document.createElement('canvas');
    const W = 640;
    const H = 860;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // 背景グラデーション
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1e1b4b');
    bg.addColorStop(0.5, '#111827');
    bg.addColorStop(1, '#090d16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 金枠
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, W - 28, H - 28);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // ヘッダータイトル
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chimera.name, W / 2, 74);

    if (chimera.ultimateName) {
      ctx.fillStyle = '#f97316';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText(`奥義: ${chimera.ultimateName}`, W / 2, 104);
    }

    // 3分割キメラ画像描画
    const [rImg, bImg, lImg, eqImg] = await Promise.all([
      loadImage(chimera.right.imageUrl),
      loadImage(chimera.body.imageUrl),
      loadImage(chimera.left.imageUrl),
      chimera.equipment ? loadImage(chimera.equipment.imageUrl) : Promise.resolve(null),
    ]);

    const frameX = 64;
    const frameY = 124;
    const partW = 170;
    const partH = 260;

    ctx.fillStyle = '#030712';
    ctx.fillRect(frameX - 4, frameY - 4, partW * 3 + 8, partH + 8);

    const drawSlice = (img: HTMLImageElement | null, sliceIdx: 0 | 1 | 2, dx: number) => {
      if (!img || !img.naturalWidth || !img.naturalHeight) {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(dx, frameY, partW, partH);
        return;
      }
      const sw = img.naturalWidth / 3;
      const sh = img.naturalHeight;
      ctx.drawImage(img, sw * sliceIdx, 0, sw, sh, dx, frameY, partW, partH);
    };

    drawSlice(rImg, 0, frameX);
    drawSlice(bImg, 1, frameX + partW);
    drawSlice(lImg, 2, frameX + partW * 2);

    if (eqImg && eqImg.naturalWidth) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(W - 134, frameY + partH - 86, 76, 76);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 3;
      ctx.strokeRect(W - 134, frameY + partH - 86, 76, 76);
      ctx.drawImage(eqImg, W - 130, frameY + partH - 82, 68, 68);
    }

    // ステータスバー
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(48, 404, W - 96, 56);
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f87171';
    ctx.fillText(`⚔️ 武力 ${chimera.stats.might}`, 72, 440);
    ctx.fillStyle = '#60a5fa';
    ctx.fillText(`🧠 知力 ${chimera.stats.wisdom}`, 248, 440);
    ctx.fillStyle = '#c084fc';
    ctx.fillText(`合計 ${chimera.stats.total}`, 435, 440);

    // バッジ・コンボ
    const tags = [...(chimera.synergies ?? []), ...(chimera.badges ?? [])].slice(0, 4).join(' / ');
    if (tags) {
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tags, W / 2, 492);
    }

    // 説明文
    ctx.fillStyle = '#e5e7eb';
    ctx.font = '19px sans-serif';
    ctx.textAlign = 'left';
    wrapText(ctx, `「${chimera.description}」`, 56, 535, W - 112, 28);

    // うそ年表
    if (chimera.chronicle) {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '14px sans-serif';
      wrapText(ctx, chimera.chronicle, 56, 680, W - 112, 22);
    }

    // フッター
    ctx.fillStyle = '#6b7280';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('キメラ偉人バトル (sokravs)', W / 2, H - 38);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `chimera-${chimera.name.replace(/[\\/:*?"<>|]/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}
