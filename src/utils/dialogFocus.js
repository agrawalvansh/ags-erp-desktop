// src/utils/dialogFocus.js
// Keyboard focus for modal dialogs, managed in ONE place for the whole app (installed once in Layout).
// A modal dialog is any element with role="dialog" (or "alertdialog") and aria-modal="true". While one is open:
//   - focus moves into it (the first control, unless the page already focused something inside)
//   - Tab / Shift+Tab stay inside it; focus can't wander to the page behind
//   - when it closes, focus returns to the control that opened it
// Closing with Escape is the job of each dialog (they all have visible Cancel / Close buttons as well).

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const DIALOG = '[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]';

export function installDialogFocusManager(doc = document) {
  const stack = []; // { dialog, opener } in the order the dialogs opened
  const isShown = (el) => el.getClientRects().length > 0;
  const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter(isShown);
  const topDialog = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (doc.contains(stack[i].dialog)) return stack[i].dialog;
    return null;
  };

  function moveFocusIn(dialog) {
    if (dialog.contains(doc.activeElement)) return;               // the page already focused something inside
    if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
    (focusables(dialog)[0] || dialog).focus();
  }

  function sync() {
    for (const dialog of doc.querySelectorAll(DIALOG)) {
      if (stack.some((e) => e.dialog === dialog)) continue;
      const active = doc.activeElement;
      stack.push({ dialog, opener: active && active !== doc.body ? active : null });
      // the page may focus the dialog itself in an effect that runs right after; check once that has happened
      (doc.defaultView?.requestAnimationFrame || setTimeout)(() => { if (doc.contains(dialog)) moveFocusIn(dialog); });
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      if (doc.contains(stack[i].dialog)) continue;
      const { opener } = stack.splice(i, 1)[0];
      if (opener && doc.contains(opener) && !topDialog()) opener.focus();   // back to where the user was
    }
  }

  function onKeyDown(e) {
    if (e.key !== 'Tab') return;
    const top = topDialog();
    if (!top) return;
    const items = focusables(top);
    if (items.length === 0) { e.preventDefault(); top.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = doc.activeElement;
    const outside = !top.contains(active);
    if (e.shiftKey && (active === first || active === top || outside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (active === last || outside)) { e.preventDefault(); first.focus(); }
  }

  function onFocusIn(e) {
    const top = topDialog();
    if (top && !top.contains(e.target)) moveFocusIn(top);          // something outside took focus: bring it back
  }

  const observer = new MutationObserver(sync);
  observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-modal'] });
  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('focusin', onFocusIn, true);
  sync();

  return function uninstall() {
    observer.disconnect();
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('focusin', onFocusIn, true);
    stack.length = 0;
  };
}
