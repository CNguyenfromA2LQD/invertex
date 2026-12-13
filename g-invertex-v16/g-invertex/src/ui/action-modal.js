// --- 9.6 In-Page Action Modal (Replaces prompt/confirm cleanly) ---
export let pendingActionCb = null;
export function openProjActionModal({ title, desc, showInput = false, defaultValue = '', confirmText = 'Xác nhận', danger = false }, onConfirm) {
  document.getElementById('projActionTitle').textContent = title;
  document.getElementById('projActionDesc').textContent = desc;
  const inp = document.getElementById('projActionInput');
  inp.style.display = showInput ? 'block' : 'none';
  inp.value = defaultValue;
  const btn = document.getElementById('btnConfirmProjAction');
  btn.textContent = confirmText;
  btn.style.background = danger ? '#b91c1c' : '';
  btn.style.borderColor = danger ? '#b91c1c' : '';
  pendingActionCb = onConfirm;
  document.getElementById('projActionModal').classList.add('open');
  if (showInput) setTimeout(() => { inp.focus(); inp.select(); }, 30);
}

export function closeProjActionModal() {
  document.getElementById('projActionModal').classList.remove('open');
  pendingActionCb = null;
}

