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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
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

    // アンティーク羊皮紙＆胡桃木フレーム背景
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#221810');
    bg.addColorStop(0.5, '#17100b');
    bg.addColorStop(1, '#100b07');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 二重真鍮飾り枠
    ctx.strokeStyle = '#c8a256';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, W - 36, H - 36);
    ctx.strokeStyle = '#7c5d27';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    // 羊皮紙タイトル銘板
    ctx.fillStyle = '#efe2c6';
    ctx.fillRect(54, 44, W - 108, 68);
    ctx.strokeStyle = '#8f6e3d';
    ctx.lineWidth = 2;
    ctx.strokeRect(54, 44, W - 108, 68);

    ctx.fillStyle = '#1d1208';
    ctx.font = 'bold 28px "Shippori Mincho", serif';
    ctx.textAlign = 'center';
    ctx.fillText(chimera.name, W / 2, 82);

    if (chimera.ultimateName) {
      ctx.fillStyle = '#852119';
      ctx.font = 'bold 15px "Shippori Mincho", serif';
      ctx.fillText(`奥義「${chimera.ultimateName}」`, W / 2, 104);
    }

    // 3分割キメラ肖像画描画
    const [rImg, bImg, lImg, eqImg] = await Promise.all([
      loadImage(chimera.right.imageUrl),
      loadImage(chimera.body.imageUrl),
      loadImage(chimera.left.imageUrl),
      chimera.equipment ? loadImage(chimera.equipment.imageUrl) : Promise.resolve(null),
    ]);

    const frameX = 65;
    const frameY = 128;
    const partW = 170;
    const partH = 264;

    ctx.fillStyle = '#0c0805';
    ctx.fillRect(frameX - 4, frameY - 4, partW * 3 + 8, partH + 8);
    ctx.strokeStyle = '#c8a256';
    ctx.lineWidth = 3;
    ctx.strokeRect(frameX - 4, frameY - 4, partW * 3 + 8, partH + 8);

    const drawSlice = (img: HTMLImageElement | null, sliceIdx: 0 | 1 | 2, dx: number) => {
      if (!img || !img.naturalWidth || !img.naturalHeight) {
        ctx.fillStyle = '#1f1610';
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
      ctx.fillStyle = '#140e09';
      ctx.fillRect(W - 134, frameY + partH - 86, 76, 76);
      ctx.strokeStyle = '#c8a256';
      ctx.lineWidth = 3;
      ctx.strokeRect(W - 134, frameY + partH - 86, 76, 76);
      ctx.drawImage(eqImg, W - 130, frameY + partH - 82, 68, 68);
    }

    // ステータス刻印プレート
    ctx.fillStyle = '#150e09';
    ctx.fillRect(54, 410, W - 108, 54);
    ctx.strokeStyle = '#7c5d27';
    ctx.lineWidth = 2;
    ctx.strokeRect(54, 410, W - 108, 54);

    ctx.font = 'bold 22px "Shippori Mincho", serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#df6859';
    ctx.fillText(`武力 ${chimera.stats.might}`, 145, 445);
    ctx.fillStyle = '#6fa8dc';
    ctx.fillText(`知力 ${chimera.stats.wisdom}`, 320, 445);
    ctx.fillStyle = '#ebd089';
    ctx.fillText(`総合 ${chimera.stats.total}`, 495, 445);

    // 羊皮紙解説スクロール
    ctx.fillStyle = '#efe2c6';
    ctx.fillRect(54, 480, W - 108, 170);
    ctx.strokeStyle = '#8f6e3d';
    ctx.strokeRect(54, 480, W - 108, 170);

    ctx.fillStyle = '#21160d';
    ctx.font = '18px "Shippori Mincho", serif';
    ctx.textAlign = 'left';
    wrapText(ctx, `「${chimera.description}」`, 74, 516, W - 148, 28);

    const tags = [...(chimera.synergies ?? []), ...(chimera.badges ?? [])].slice(0, 4).join(' ／ ');
    if (tags) {
      ctx.fillStyle = '#78221a';
      ctx.font = 'bold 14px "Shippori Mincho", serif';
      ctx.textAlign = 'center';
      ctx.fillText(tags, W / 2, 634);
    }

    if (chimera.chronicle) {
      ctx.fillStyle = '#c9b799';
      ctx.font = '14px "Shippori Mincho", serif';
      ctx.textAlign = 'left';
      wrapText(ctx, chimera.chronicle, 56, 688, W - 112, 22);
    }

    ctx.fillStyle = '#9e8456';
    ctx.font = 'bold 13px "Shippori Mincho", serif';
    ctx.textAlign = 'center';
    ctx.fillText('キメラ偉人バトル — SOKRAVS', W / 2, H - 40);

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
