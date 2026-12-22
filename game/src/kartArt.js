// kartArt.js — drawing one kart, one item box, one peel: pure canvas art.
// Karts read by colour first, number second, name third — at race speed.

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Kart faces +x. Drawn at origin, caller translates/rotates/scales.
export function drawKart(ctx, kart, time) {
  const c = kart.color, shrink = kart.shrinkT > 0 ? 0.62 : 1;
  ctx.save();
  ctx.scale(shrink, shrink);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(3, 7, 30, 17, 0, 0, Math.PI * 2); ctx.fill();
  // boost flames
  if (kart.boostT > 0) {
    const f = 22 + Math.sin(time * 40 + kart.seed) * 8;
    const grad = ctx.createLinearGradient(-26, 0, -26 - f, 0);
    grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.45, '#ff9f1c'); grad.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = grad;
    for (const oy of [-9, 9]) {
      ctx.beginPath();
      ctx.moveTo(-24, oy - 6); ctx.lineTo(-26 - f, oy); ctx.lineTo(-24, oy + 6);
      ctx.closePath(); ctx.fill();
    }
  }
  // wheels
  ctx.fillStyle = '#1c1c22';
  for (const [wx, wy] of [[16, -17], [16, 17], [-16, -18], [-16, 18]]) {
    roundRect(ctx, wx - 8, wy - 6, 16, 12, 4); ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath(); ctx.arc(wx, wy, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c1c22';
  }
  // body
  ctx.fillStyle = c;
  roundRect(ctx, -27, -16, 54, 32, 11); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  roundRect(ctx, 8, -16, 19, 32, 9); ctx.fill(); // nose stripe panel
  ctx.fillStyle = c;
  roundRect(ctx, 14, -5, 13, 10, 4); ctx.fill();
  // rear wing
  ctx.fillStyle = '#22222a';
  roundRect(ctx, -33, -19, 9, 38, 3); ctx.fill();
  ctx.fillStyle = c;
  roundRect(ctx, -33, -19, 9, 8, 3); ctx.fill();
  roundRect(ctx, -33, 11, 9, 8, 3); ctx.fill();
  // cockpit + driver
  ctx.fillStyle = '#22222a';
  ctx.beginPath(); ctx.ellipse(-4, 0, 15, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-4, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(20,30,50,0.9)';
  ctx.beginPath(); ctx.ellipse(1.5, 0, 5.5, 7.5, 0, -Math.PI / 2, Math.PI / 2); ctx.fill(); // visor
  ctx.fillStyle = c;
  roundRect(ctx, -13, -3, 18, 6, 3); ctx.fill(); // helmet stripe
  // number roundel
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-19, 0, 7.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#22222a';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.number), -19, 0.5);
  // star sparkle ring
  if (kart.starT > 0) {
    ctx.strokeStyle = 'hsl(' + ((time * 320 + kart.seed * 60) % 360) + ',95%,65%)';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 38, 26, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (kart.shieldT > 0) {
    ctx.strokeStyle = 'rgba(120,220,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

export function drawItemBox(ctx, x, y, time, seed) {
  const bob = Math.sin(time * 3 + seed) * 3;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.sin(time * 1.6 + seed) * 0.22);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(2, 16 - bob, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(-15, -15, 15, 15);
  grad.addColorStop(0, '#ffe66d'); grad.addColorStop(0.5, '#ff9f1c'); grad.addColorStop(1, '#ff5d8f');
  ctx.fillStyle = grad;
  roundRect(ctx, -15, -15, 30, 30, 7); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
  ctx.restore();
}

export const ITEMS = {
  boost: { icon: '🍄', name: 'Ember Boost', color: '#ff5d5d' },
  shell: { icon: '🐚', name: 'Homing Shell', color: '#2fbf71' },
  peel: { icon: '🍌', name: 'Banana Peel', color: '#ffd23f' },
  star: { icon: '⭐', name: 'Grudge Star', color: '#ffe66d' },
  bolt: { icon: '⚡', name: 'Ledger Bolt', color: '#7ad7ff' },
  shield: { icon: '🛡', name: 'Aegis Bubble', color: '#9be7ff' },
};
