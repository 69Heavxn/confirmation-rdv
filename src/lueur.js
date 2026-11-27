// Survol : un halo discret glisse sur le bord du bloc en suivant la souris.
// Le CSS lit --x et --y ; ici on les fait suivre la souris avec un léger
// retard pour que le mouvement soit fluide. Rien au toucher, rien si le
// système demande moins d'animations.
export function lueur(el) {
  if (!el || el.__lueur) return;
  el.__lueur = true;
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch { /* vieux navigateur */ }
  let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
  const poser = () => {
    el.style.setProperty('--x', `${x.toFixed(1)}px`);
    el.style.setProperty('--y', `${y.toFixed(1)}px`);
  };
  const pas = () => {
    x += (tx - x) * 0.16;
    y += (ty - y) * 0.16;
    poser();
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.4 ? requestAnimationFrame(pas) : 0;
  };
  const viser = (e) => {
    const r = el.getBoundingClientRect();
    tx = e.clientX - r.left;
    ty = e.clientY - r.top;
  };
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    viser(e);
    x = tx; y = ty;
    poser();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    viser(e);
    if (!raf) raf = requestAnimationFrame(pas);
  });
}
