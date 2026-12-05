// Draws iOS-style native controls (action sheet, alert) over the real preview render.
// The preview runs in a browser, where React Native's ActionSheetIOS and Alert do not
// render, so these are drawn here to match iOS dark mode. They are MOCKUP pixels.
module.exports = function overlay(spec) {
  const old = document.getElementById('mock-overlay');
  if (old) old.remove();
  const root = document.createElement('div');
  root.id = 'mock-overlay';
  root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;font-family:-apple-system,"SF Pro Text",Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;';
  const dim = document.createElement('div');
  dim.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,.45);';
  root.appendChild(dim);
  const BLUE = '#0A84FF', RED = '#FF453A', GLASS = 'rgba(44,44,46,.86)', SEP = 'rgba(255,255,255,.14)';
  const btn = (label, style, extra = '') => {
    const b = document.createElement('div');
    const col = style === 'destructive' ? RED : style === 'disabled' ? 'rgba(235,235,245,.3)' : BLUE;
    b.textContent = label;
    b.style.cssText = `text-align:center;color:${col};font-size:20px;line-height:24px;padding:16px 12px;${style === 'cancel' || style === 'bold' ? 'font-weight:600;' : 'font-weight:400;'}${extra}`;
    return b;
  };
  if (spec.kind === 'sheet') {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:absolute;left:8px;right:8px;bottom:26px;display:flex;flex-direction:column;gap:8px;';
    const card = document.createElement('div');
    card.style.cssText = `background:${GLASS};backdrop-filter:blur(30px);border-radius:26px;overflow:hidden;`;
    if (spec.title || spec.message) {
      const h = document.createElement('div');
      h.style.cssText = `padding:14px 16px 12px;text-align:center;border-bottom:1px solid ${SEP};`;
      if (spec.title) h.innerHTML += `<div style="color:rgba(235,235,245,.6);font-size:13px;font-weight:600;line-height:18px">${spec.title}</div>`;
      if (spec.message) h.innerHTML += `<div style="color:rgba(235,235,245,.6);font-size:13px;line-height:18px;margin-top:2px">${spec.message}</div>`;
      card.appendChild(h);
    }
    spec.actions.forEach((a, i) => {
      const b = btn(a.label, a.style);
      if (i > 0 || spec.title || spec.message) b.style.borderTop = `1px solid ${SEP}`;
      card.appendChild(b);
    });
    wrap.appendChild(card);
    const cancel = document.createElement('div');
    cancel.style.cssText = `background:${GLASS};backdrop-filter:blur(30px);border-radius:26px;overflow:hidden;`;
    cancel.appendChild(btn(spec.cancel || 'Close', 'cancel'));
    wrap.appendChild(cancel);
    root.appendChild(wrap);
  } else {
    const a = document.createElement('div');
    a.style.cssText = `position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:300px;background:${GLASS};backdrop-filter:blur(30px);border-radius:28px;overflow:hidden;`;
    const h = document.createElement('div');
    h.style.cssText = 'padding:22px 20px 18px;text-align:center;';
    h.innerHTML = `<div style="color:#fff;font-size:17px;font-weight:600;line-height:22px">${spec.title}</div>` +
      (spec.message ? `<div style="color:rgba(255,255,255,.92);font-size:13px;line-height:18px;margin-top:4px">${spec.message}</div>` : '');
    a.appendChild(h);
    const row = document.createElement('div');
    const stack = spec.buttons.length > 2;
    row.style.cssText = `display:flex;flex-direction:${stack ? 'column' : 'row'};border-top:1px solid ${SEP};`;
    spec.buttons.forEach((b, i) => {
      const el = btn(b.label, b.style, 'flex:1;font-size:17px;padding:14px 8px;');
      if (i > 0) el.style[stack ? 'borderTop' : 'borderLeft'] = `1px solid ${SEP}`;
      row.appendChild(el);
    });
    a.appendChild(row);
    root.appendChild(a);
  }
  document.body.appendChild(root);
};
