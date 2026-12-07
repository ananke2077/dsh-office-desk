// Styles, icons and tiny visual primitives. Concatenated after client.js inside
// the same ModuleLoader factory, so these share the closure scope.

const CSS = String.raw`
.odk-root {
  --odk-bg: var(--dsw-alias-bg-base, #ffffff);
  --odk-panel: var(--dsw-alias-bg-layer-1, #ffffff);
  --odk-panel2: var(--dsw-alias-bg-layer-2, #f4f6f9);
  --odk-line: var(--dsw-alias-border-l1, #e4e7ec);
  --odk-line2: var(--dsw-alias-border-l2, #cfd5de);
  --odk-text: var(--dsw-alias-label-primary, #1f2329);
  --odk-muted: var(--dsw-alias-label-secondary, #6b7280);
  --odk-brand: var(--dsw-alias-brand-primary, #3b6fe0);
  --odk-warn: var(--dsw-alias-state-warn-primary, #b7791f);
  --odk-err: var(--dsw-alias-state-error-primary, #d14343);
  --odk-ok: var(--dsw-alias-state-success-primary, #2f855a);
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--odk-bg);
  color: var(--odk-text);
  font-size: 12px;
  line-height: 1.45;
  outline: none;
}
.odk-root *, .odk-portal * { box-sizing: border-box; }
.odk-portal, .odk-pill {
  --odk-bg: var(--dsw-alias-bg-base, #ffffff);
  --odk-panel: var(--dsw-alias-bg-layer-1, #ffffff);
  --odk-panel2: var(--dsw-alias-bg-layer-2, #f4f6f9);
  --odk-line: var(--dsw-alias-border-l1, #e4e7ec);
  --odk-line2: var(--dsw-alias-border-l2, #cfd5de);
  --odk-text: var(--dsw-alias-label-primary, #1f2329);
  --odk-muted: var(--dsw-alias-label-secondary, #6b7280);
  --odk-brand: var(--dsw-alias-brand-primary, #3b6fe0);
  --odk-warn: var(--dsw-alias-state-warn-primary, #b7791f);
  --odk-err: var(--dsw-alias-state-error-primary, #d14343);
  --odk-ok: var(--dsw-alias-state-success-primary, #2f855a);
  color: var(--odk-text);
  font-size: 12px;
  line-height: 1.45;
}
.odk-head {
  display: flex; align-items: center; gap: 6px; flex: 0 0 auto;
  min-height: 32px; padding: 3px 6px 3px 8px;
  background: var(--odk-panel); border-bottom: 1px solid var(--odk-line);
}
.odk-glyph { flex: 0 0 auto; color: var(--odk-brand); display: inline-flex; }
.odk-titles { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.odk-title { font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.odk-sub { font-size: 10.5px; color: var(--odk-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.odk-toolbar {
  display: flex; align-items: center; flex-wrap: wrap; gap: 1px 2px;
  padding: 2px 6px; flex: 0 0 auto; position: relative;
  background: var(--odk-panel); border-bottom: 1px solid var(--odk-line);
}
.odk-group { display: inline-flex; align-items: center; gap: 1px; }
.odk-sep { width: 1px; height: 16px; background: var(--odk-line); margin: 0 4px; flex: 0 0 auto; }
.odk-spacer { flex: 1; }
.odk-btn {
  width: 24px; height: 22px; padding: 0; flex: 0 0 auto;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid transparent; border-radius: 5px; background: transparent;
  color: var(--odk-text); cursor: pointer; font: inherit;
}
.odk-btn:hover { background: var(--odk-panel2); border-color: var(--odk-line); }
.odk-btn:focus-visible { outline: 2px solid var(--odk-brand); outline-offset: 1px; }
.odk-btn[disabled] { opacity: .38; cursor: default; background: transparent; border-color: transparent; }
.odk-btn.on { background: var(--odk-panel2); border-color: var(--odk-line2); color: var(--odk-brand); }
.odk-btn.wide { width: auto; padding: 0 7px; gap: 4px; font-size: 11px; }
.odk-btn .odk-badge-dot {
  position: absolute; right: -3px; top: -3px;
  min-width: 13px; height: 13px; padding: 0 3px; border-radius: 7px;
  background: var(--odk-brand); color: #fff; font-size: 8.5px; line-height: 13px; text-align: center;
  pointer-events: none;
}
.odk-btnwrap { position: relative; display: inline-flex; }
.odk-pct { min-width: 40px; height: 22px; padding: 0 5px; border-radius: 5px; border: 1px solid transparent; background: transparent; color: var(--odk-text); font: inherit; font-size: 11px; cursor: pointer; }
.odk-pct:hover { background: var(--odk-panel2); border-color: var(--odk-line); }
.odk-pct[disabled] { opacity: .38; cursor: default; background: transparent; border-color: transparent; }
.odk-pct:focus-visible, .odk-row:focus-visible, .odk-menuitem:focus-visible, .odk-iconbtn:focus-visible,
.odk-primary:focus-visible, .odk-secondary:focus-visible, .odk-clip:focus-visible, .odk-crumbs:focus-visible {
  outline: 2px solid var(--odk-brand); outline-offset: 1px;
}
.odk-pageind { font-size: 10.5px; color: var(--odk-muted); padding: 0 3px; white-space: nowrap; }
.odk-body { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.odk-tree {
  flex: 0 0 auto; height: 38%; min-height: 112px; max-height: 58%;
  display: flex; flex-direction: column; background: var(--odk-panel);
  border-bottom: 1px solid var(--odk-line);
}
.odk-treehead { display: flex; align-items: center; gap: 4px; padding: 4px 6px; border-bottom: 1px solid var(--odk-line); }
.odk-crumbs {
  flex: 1; min-width: 0; font-size: 10.5px; color: var(--odk-muted);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; direction: ltr;
  border: 0; background: transparent; padding: 0; text-align: left; cursor: pointer; font-family: inherit;
}
.odk-crumbs:hover { color: var(--odk-text); }
.odk-list { flex: 1; min-height: 0; overflow: auto; padding: 2px 4px 6px; }
.odk-row { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 5px; cursor: pointer; user-select: none; }
.odk-row:hover { background: var(--odk-panel2); }
.odk-row.active { background: var(--odk-panel2); box-shadow: inset 2px 0 0 var(--odk-brand); }
.odk-row .odk-name { flex: 1; min-width: 0; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.odk-row .odk-size { flex: 0 0 auto; font-size: 10px; color: var(--odk-muted); }
.odk-row.dir .odk-name { font-weight: 500; }
.odk-badge {
  flex: 0 0 auto; width: 20px; height: 20px; border-radius: 4px;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 8px; font-weight: 700; letter-spacing: .2px;
  background: var(--odk-panel2); color: var(--odk-muted); border: 1px solid var(--odk-line);
}
.odk-badge.w { color: #4a78d0; }
.odk-badge.p { color: #c26b2b; }
.odk-badge.x { color: #2f8a55; }
.odk-badge.pdf { color: #c94444; }
.odk-badge.img { color: #7a5bc4; }
.odk-badge.txt { color: #5d718c; }
.odk-stage {
  flex: 1; min-height: 0; overflow: auto; display: flex; align-items: flex-start; justify-content: center;
  padding: 12px; background: var(--odk-panel2);
}
.odk-stage-text { padding: 0; overflow: hidden; align-items: stretch; justify-content: stretch; }
.odk-page {
  display: block; flex: 0 0 auto; background: #fff; border-radius: 2px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, .16);
}
.odk-textwrap { flex: 1; min-height: 0; display: flex; flex-direction: column; background: var(--odk-panel); }
.odk-text {
  flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 12px;
  white-space: pre-wrap; word-break: break-word; tab-size: 2;
  font-family: ui-monospace, SFMono-Regular, Consolas, "Cascadia Mono", monospace;
  line-height: 1.65; color: var(--odk-text); background: transparent;
}
.odk-mark { background: rgba(250, 204, 21, .42); color: inherit; border-radius: 2px; padding: 0; }
.odk-mark.on { background: #f4b400; color: #111; }
.odk-searchbar { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; padding: 4px 2px; }
.odk-input {
  flex: 1; min-width: 0; height: 24px; padding: 0 8px; font: inherit; font-size: 11.5px;
  color: var(--odk-text); background: var(--odk-bg); border: 1px solid var(--odk-line2); border-radius: 6px; outline: none;
}
.odk-input:focus { border-color: var(--odk-brand); }
.odk-count { min-width: 42px; text-align: center; font-size: 10.5px; color: var(--odk-muted); }
.odk-status {
  flex: 0 0 auto; display: flex; align-items: center; gap: 8px; min-height: 20px;
  padding: 2px 8px; border-top: 1px solid var(--odk-line); background: var(--odk-panel);
  font-size: 10.5px; color: var(--odk-muted); white-space: nowrap; overflow: hidden;
}
.odk-status .odk-grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.odk-warn { color: var(--odk-warn); }
.odk-errtext { color: var(--odk-err); }
.odk-empty {
  flex: 1; min-height: 160px; display: flex; flex-direction: column; gap: 8px;
  align-items: center; justify-content: center; padding: 24px 16px; text-align: center; color: var(--odk-muted);
}
.odk-empty .odk-empty-title { color: var(--odk-text); font-weight: 600; font-size: 12.5px; }
.odk-loading {
  position: absolute; inset: 0; z-index: 15; display: flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--odk-panel2) 72%, transparent); gap: 8px; color: var(--odk-muted);
  font-size: 11px; pointer-events: none;
}
.odk-busy {
  position: absolute; inset: 0; z-index: 55; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 10px; padding: 24px;
  background: rgba(15, 23, 42, .28); color: var(--odk-text); font-size: 12px;
}
.odk-busy .odk-busy-label {
  display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 10px;
  background: var(--odk-panel); border: 1px solid var(--odk-line2); box-shadow: 0 10px 30px rgba(15, 23, 42, .18);
}
.odk-spinner {
  width: 18px; height: 18px; border-radius: 50%;
  border: 2px solid var(--odk-line2); border-top-color: var(--odk-brand);
  animation: odk-spin .8s linear infinite;
}
@keyframes odk-spin { to { transform: rotate(360deg); } }
.odk-menu {
  position: absolute; z-index: 45; min-width: 196px; padding: 4px;
  background: var(--odk-panel); border: 1px solid var(--odk-line2); border-radius: 8px;
  box-shadow: 0 14px 34px rgba(15, 23, 42, .2); color: var(--odk-text);
}
.odk-menuitem {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px;
  border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit;
  font-size: 12px; text-align: left; cursor: pointer; white-space: nowrap;
}
.odk-menuitem:hover { background: var(--odk-panel2); }
.odk-menuitem[disabled] { opacity: .38; cursor: default; background: transparent; }
.odk-menuitem .odk-kbd { margin-left: auto; font-size: 10px; color: var(--odk-muted); }
.odk-menu-sep { height: 1px; background: var(--odk-line); margin: 4px 2px; }
.odk-drawer {
  position: absolute; inset: 0 0 0 auto; width: min(320px, 92%); z-index: 30;
  display: flex; flex-direction: column; background: var(--odk-panel);
  border-left: 1px solid var(--odk-line2); box-shadow: -10px 0 28px rgba(15, 23, 42, .14);
}
.odk-drawerhead { display: flex; align-items: center; gap: 4px; padding: 5px 6px 5px 10px; border-bottom: 1px solid var(--odk-line); }
.odk-drawertitle { flex: 1; font-weight: 600; font-size: 12px; }
.odk-drawerbody { flex: 1; min-height: 0; overflow: auto; padding: 6px; }
.odk-clip {
  border: 1px solid var(--odk-line); border-radius: 8px; padding: 6px 8px; margin-bottom: 6px;
  background: var(--odk-bg); cursor: pointer;
}
.odk-clip:hover { border-color: var(--odk-line2); }
.odk-clip.pinned { border-color: var(--odk-line2); box-shadow: inset 2px 0 0 var(--odk-brand); }
.odk-cliptext { font-size: 11.5px; white-space: pre-wrap; word-break: break-word; max-height: 76px; overflow: hidden; }
.odk-clipfoot { display: flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 10px; color: var(--odk-muted); }
.odk-clipfoot .odk-grow { flex: 1; min-width: 0; }
.odk-iconbtn { width: 22px; height: 22px; padding: 0; border: 1px solid transparent; border-radius: 5px; background: transparent; color: var(--odk-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.odk-iconbtn:hover { color: var(--odk-text); background: var(--odk-panel2); border-color: var(--odk-line); }
.odk-toasts { position: absolute; left: 8px; right: 8px; bottom: 28px; z-index: 40; display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
.odk-toast {
  pointer-events: auto; display: flex; gap: 8px; align-items: flex-start;
  padding: 7px 9px; border-radius: 8px; font-size: 11.5px;
  background: var(--odk-panel); color: var(--odk-text);
  border: 1px solid var(--odk-line2); border-left: 3px solid var(--odk-brand);
  box-shadow: 0 8px 22px rgba(15, 23, 42, .16);
}
.odk-toast.err { border-left-color: var(--odk-err); }
.odk-toast.warn { border-left-color: var(--odk-warn); }
.odk-toast.ok { border-left-color: var(--odk-ok); }
.odk-toast .odk-grow { flex: 1; min-width: 0; word-break: break-word; }
.odk-overlay {
  position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center;
  padding: 20px; background: rgba(15, 23, 42, .36);
}
.odk-modal {
  width: min(560px, 94vw); max-height: 80vh; display: flex; flex-direction: column; overflow: hidden;
  background: var(--odk-panel); color: var(--odk-text); border: 1px solid var(--odk-line2);
  border-radius: 12px; box-shadow: 0 24px 64px rgba(15, 23, 42, .28);
}
.odk-modalhead { display: flex; align-items: center; gap: 8px; padding: 9px 10px 9px 14px; border-bottom: 1px solid var(--odk-line); }
.odk-modaltitle { flex: 1; font-weight: 600; font-size: 13px; }
.odk-modalbody { flex: 1; min-height: 0; overflow: auto; padding: 12px 14px; }
.odk-modalfoot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 9px 14px; border-top: 1px solid var(--odk-line); }
.odk-primary {
  height: 28px; padding: 0 14px; border-radius: 6px; border: 1px solid var(--odk-brand);
  background: var(--odk-brand); color: #fff; font: inherit; font-size: 12px; cursor: pointer;
}
.odk-primary[disabled] { opacity: .45; cursor: default; }
.odk-secondary {
  height: 28px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--odk-line2);
  background: var(--odk-panel); color: var(--odk-text); font: inherit; font-size: 12px; cursor: pointer;
}
.odk-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; }
.odk-label { font-size: 11px; color: var(--odk-muted); }
.odk-hint { font-size: 10.5px; color: var(--odk-muted); }
.odk-checklist { max-height: 240px; overflow: auto; border: 1px solid var(--odk-line); border-radius: 8px; padding: 4px; }
.odk-checkrow { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 5px; cursor: pointer; }
.odk-checkrow:hover { background: var(--odk-panel2); }
.odk-pill {
  position: fixed; z-index: 95; display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 10px; border-radius: 14px; border: 1px solid var(--odk-line2);
  background: var(--odk-panel); color: var(--odk-text); font-size: 11.5px;
  box-shadow: 0 8px 22px rgba(15, 23, 42, .22); cursor: pointer;
}
.odk-pill:hover { border-color: var(--odk-brand); color: var(--odk-brand); }
.odk-floating {
  position: fixed; z-index: 96; min-width: 172px; padding: 4px;
  background: var(--odk-panel); border: 1px solid var(--odk-line2); border-radius: 8px;
  box-shadow: 0 14px 34px rgba(15, 23, 42, .22); color: var(--odk-text);
}
.odk-portal { font-size: 12px; line-height: 1.45; }
.odk-compact .odk-hide-compact { display: none; }
.odk-nowrap { white-space: nowrap; }
.odk-link { color: var(--odk-brand); cursor: pointer; text-decoration: none; background: none; border: 0; font: inherit; padding: 0; }
.odk-link:hover { text-decoration: underline; }
.odk-textbtn { border: 0; background: none; color: var(--odk-brand); font: inherit; cursor: pointer; padding: 0 2px; }
@media (prefers-reduced-motion: reduce) {
  .odk-spinner { animation-duration: 2.4s; }
}
`

const STYLE_ID = 'dsh-office-desk-styles'

function installStyles(doc) {
  if (!doc) return
  const existing = doc.getElementById(STYLE_ID)
  if (existing) {
    existing.textContent = CSS
    return
  }
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  doc.head.appendChild(style)
}

// ---------------------------------------------------------------------------
// Icons: 24x24 line glyphs, currentColor, rounded caps.
// ---------------------------------------------------------------------------

const ICONS = {
  zoomIn: [['circle', { cx: 11, cy: 11, r: 6.5 }], ['path', { d: 'M16.2 16.2 21 21' }], ['path', { d: 'M8 11h6M11 8v6' }]],
  zoomOut: [['circle', { cx: 11, cy: 11, r: 6.5 }], ['path', { d: 'M16.2 16.2 21 21' }], ['path', { d: 'M8 11h6' }]],
  fit: [['path', { d: 'M4 12h16' }], ['path', { d: 'M8 8l-4 4 4 4' }], ['path', { d: 'M16 8l4 4-4 4' }]],
  prev: [['path', { d: 'M14.5 6 8.5 12l6 6' }]],
  next: [['path', { d: 'M9.5 6l6 6-6 6' }]],
  search: [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15l5 5' }]],
  clipboard: [['rect', { x: 5, y: 4, width: 14, height: 17, rx: 2 }], ['path', { d: 'M9 4.5V3h6v1.5' }], ['path', { d: 'M8.5 10h7M8.5 13.5h7M8.5 17h4' }]],
  more: [['circle', { cx: 5, cy: 12, r: 1.2 }], ['circle', { cx: 12, cy: 12, r: 1.2 }], ['circle', { cx: 19, cy: 12, r: 1.2 }]],
  folder: [['path', { d: 'M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h14A1.5 1.5 0 0 0 20.5 18V9A1.5 1.5 0 0 0 19 7.5h-7L10 5H5A1.5 1.5 0 0 0 3.5 6.5z' }]],
  refresh: [['path', { d: 'M20 12a8 8 0 1 1-2.4-5.7' }], ['path', { d: 'M20 4v4h-4' }]],
  convert: [['path', { d: 'M6 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20z' }], ['path', { d: 'M13 3.5v5h5' }], ['path', { d: 'M9 14h6M13 11.5 15.5 14 13 16.5' }]],
  image: [['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2 }], ['circle', { cx: 9, cy: 10, r: 1.6 }], ['path', { d: 'M4.5 17.5 10 12l3.5 3.5 2.5-2 3.5 4' }]],
  text: [['path', { d: 'M5 6h14' }], ['path', { d: 'M12 6v14' }], ['path', { d: 'M9 20h6' }]],
  extract: [['rect', { x: 4.5, y: 5, width: 10, height: 14, rx: 1.5 }], ['path', { d: 'M17 8v11.5a1.5 1.5 0 0 1-1.5 1.5H8' }], ['path', { d: 'M7.5 9h4M7.5 12h4M7.5 15h2.5' }]],
  merge: [['rect', { x: 3.5, y: 5, width: 8, height: 11, rx: 1.5 }], ['rect', { x: 12.5, y: 8, width: 8, height: 11, rx: 1.5 }], ['path', { d: 'M10 21h4' }]],
  reveal: [['path', { d: 'M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h8' }], ['path', { d: 'M3.5 7.5V6.5A1.5 1.5 0 0 1 5 5h5l2 2.5h7A1.5 1.5 0 0 1 20.5 9v3' }], ['circle', { cx: 17, cy: 15, r: 3.2 }], ['path', { d: 'M19.4 17.4 22 20' }]],
  external: [['path', { d: 'M14 4h6v6' }], ['path', { d: 'M20 4l-8 8' }], ['path', { d: 'M19 14v5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V6.5A1.5 1.5 0 0 1 5 5h5' }]],
  close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
  pin: [['path', { d: 'M9 4h6l-1 6 4 4H6l4-4z' }], ['path', { d: 'M12 14v6' }]],
  trash: [['path', { d: 'M5 7h14' }], ['path', { d: 'M9 7V4.5h6V7' }], ['path', { d: 'M7 7l1 13h8l1-13' }], ['path', { d: 'M10 11v5M14 11v5' }]],
  copy: [['rect', { x: 8, y: 8, width: 11, height: 12, rx: 1.5 }], ['path', { d: 'M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8' }]],
  check: [['path', { d: 'M4.5 12.5 9 17l10.5-10.5' }]],
  warning: [['path', { d: 'M12 3.5 21 20H3z' }], ['path', { d: 'M12 9v5' }], ['circle', { cx: 12, cy: 17, r: 0.8 }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  chevronDown: [['path', { d: 'M6 9l6 6 6-6' }]],
  book: [['path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z' }], ['path', { d: 'M4 18.5V5.5' }], ['path', { d: 'M8 7h8M8 10.5h6' }]],
  pause: [['rect', { x: 7, y: 5, width: 3.5, height: 14, rx: 1 }], ['rect', { x: 13.5, y: 5, width: 3.5, height: 14, rx: 1 }]],
  play: [['path', { d: 'M8 5l11 7-11 7z' }]],
  file: [['path', { d: 'M6 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20z' }], ['path', { d: 'M13 3.5v5h5' }]],
  eye: [['path', { d: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  download: [['path', { d: 'M12 4v11' }], ['path', { d: 'M7.5 11 12 15.5 16.5 11' }], ['path', { d: 'M5 20h14' }]],
  up: [['path', { d: 'M12 20V5' }], ['path', { d: 'M6.5 10.5 12 5l5.5 5.5' }]],
}

function Icon({ name, size = 18, className }) {
  const paths = ICONS[name] || ICONS.file
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': 'true',
  }, paths.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })))
}

function OfficeGlyph({ size = 20, className }) {
  return h(Icon, { name: 'convert', size, className })
}

const BADGE_LABEL = {
  word: 'W', slides: 'P', sheet: 'X', pdf: 'PDF', image: 'IMG', text: 'TXT', other: '?',
}
const BADGE_CLASS = {
  word: 'w', slides: 'p', sheet: 'x', pdf: 'pdf', image: 'img', text: 'txt', other: '',
}

function FileBadge({ kind, name }) {
  const label = BADGE_LABEL[kind] || '?'
  return h('span', { className: cx('odk-badge', BADGE_CLASS[kind]), title: name || label }, label)
}

function Spinner() {
  return h('span', { className: 'odk-spinner', 'aria-hidden': 'true' })
}

function InlineMessage({ title, children, action }) {
  return h('div', { className: 'odk-empty' },
    h('div', { className: 'odk-empty-title' }, title),
    h('div', null, children),
    action || null)
}

function ToastStack({ items, onDismiss }) {
  if (!items.length) return null
  return h('div', { className: 'odk-toasts', role: 'status', 'aria-live': 'polite' },
    items.map(item => h('div', { key: item.id, className: cx('odk-toast', item.type) },
      h('div', { className: 'odk-grow' }, item.message),
      h('button', {
        type: 'button', className: 'odk-iconbtn', title: '关闭', onClick: () => onDismiss(item.id),
      }, h(Icon, { name: 'close', size: 14 })))))
}
