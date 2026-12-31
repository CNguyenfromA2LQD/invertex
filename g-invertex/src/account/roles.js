import { isPhone } from '../app/viewport.js';
import { state } from '../app/state.js';
import { showToast } from '../tools/interaction.js';
import { closeModal, copyText, openModal } from '../export/exporters.js';
import { authState } from '../storage/project-state.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// === v15.4: PHÂN QUYỀN — ADMIN chỉ Owner, PRO cấp theo từng tài khoản ===
// Lưu ý kiến trúc: ứng dụng chạy hoàn toàn trên trình duyệt (Zero-Server) nên mọi kiểm tra
// quyền đều ở phía client. Danh tính lấy từ Google (userinfo qua access token), danh sách PRO
// lấy từ file tĩnh roles.json do Owner commit lên repo. Người dùng thường không có cách nào
// bật tag ADMIN qua giao diện hay localStorage.
export const OWNER_EMAIL = 'chi.nguyen@dnes.vn';
export const ROLES_URL = './roles.json';
export const SHOW_PRO_BADGE_KEY = 'ginvertex_show_pro_badge_v1';
export const TOUR_SEEN_KEY = 'ginvertex_tour_v13_seen';

export const rolesRegistry = { pro: new Set(), loaded: false, localDraft: null };
export let identityVerifying = false;

export function getVerifiedEmail() {
  if (!authState.accessToken || !authState.emailVerified) return '';
  return String(authState.user && authState.user.email || '').toLowerCase().trim();
}

export function isOwnerAccount() {
  const e = getVerifiedEmail();
  return !!e && e === OWNER_EMAIL.toLowerCase();
}

export function isProAccount() {
  const e = getVerifiedEmail();
  if (!e) return false;
  if (isOwnerAccount()) return true;
  return rolesRegistry.pro.has(e);
}

// Trả về 'owner' | 'pro' | '' (giữ tên cũ để tương thích hook kiểm thử)
export function resolveUserRole() {
  if (isOwnerAccount()) return 'owner';
  if (isProAccount()) return 'pro';
  return '';
}

export function getShowProBadgePref() {
  try { return localStorage.getItem(SHOW_PRO_BADGE_KEY) !== '0'; } catch (_) { return true; }
}
export function setShowProBadgePref(on, sync = true) {
  try { localStorage.setItem(SHOW_PRO_BADGE_KEY, on ? '1' : '0'); } catch (_) {}
  updateRoleBadgeUI();
  if (sync) scheduleSettingsSync();
}

export async function loadRolesRegistry() {
  try {
    const res = await fetch(ROLES_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const list = Array.isArray(data.pro) ? data.pro : [];
    rolesRegistry.pro = new Set(list.map((x) => String(x).toLowerCase().trim()).filter(Boolean));
    rolesRegistry.loaded = true;
  } catch (_) {
    rolesRegistry.loaded = false;
  }
  updateRoleBadgeUI();
}

// Xác thực lại danh tính bằng Google mỗi khi có token nhưng email chưa được xác nhận
// (ví dụ token khôi phục từ sessionStorage hoặc đồng bộ giữa các tab)
export async function verifyIdentityIfNeeded() {
  if (identityVerifying || !authState.accessToken || authState.emailVerified) return;
  identityVerifying = true;
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: 'Bearer ' + authState.accessToken },
    });
    if (res.ok) {
      const info = await res.json();
      authState.user = {
        name: info.name || info.email || 'Người dùng Google',
        email: info.email || '',
        picture: info.picture || '',
      };
      authState.emailVerified = !!info.email && info.email_verified !== false;
    }
  } catch (_) {}
  identityVerifying = false;
  updateRoleBadgeUI();
}

export function updateRoleBadgeUI() {
  const badge = document.getElementById('userRoleBadge');
  const proToggle = document.getElementById('btnMenuToggleRole');
  const ownerBtn = document.getElementById('btnMenuOwnerPanel');
  if (authState.accessToken && !authState.emailVerified) verifyIdentityIfNeeded();
  const owner = isOwnerAccount();
  const pro = isProAccount();
  if (ownerBtn) ownerBtn.style.display = owner ? '' : 'none';
  if (proToggle) {
    proToggle.style.display = pro ? '' : 'none';
    proToggle.textContent = getShowProBadgePref() ? 'Ẩn huy hiệu PRO' : 'Hiện huy hiệu PRO';
  }
  if (!badge) return;
  if (owner) {
    badge.style.display = 'inline-flex';
    badge.className = 'role-badge admin';
    badge.textContent = 'ADMIN';
  } else if (pro && getShowProBadgePref()) {
    badge.style.display = 'inline-flex';
    badge.className = 'role-badge pro';
    badge.textContent = 'PRO';
  } else {
    badge.style.display = 'none';
    badge.textContent = '';
  }
}

// Bảng điều khiển Owner: quản lý danh sách PRO (chỉ Owner nhìn thấy & mở được)
export function openOwnerPanel() {
  if (!isOwnerAccount()) return; // kiểm tra lại ở tầng trạng thái, không chỉ ẩn nút
  const draft = new Set(rolesRegistry.pro);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const renderRows = () => {
    const box = document.getElementById('ownerProList');
    if (!box) return;
    const arr = Array.from(draft).sort();
    box.innerHTML = arr.length
      ? arr.map((e) => `<div class="owner-row"><span>${esc(e)}</span><button type="button" class="mini-btn" data-owner-del="${esc(e)}">Tắt PRO</button></div>`).join('')
      : '<div class="owner-empty">Chưa có tài khoản PRO nào (Owner luôn có PRO).</div>';
  };
  const buildJson = () => JSON.stringify({ pro: Array.from(draft).sort() }, null, 2) + '\n';
  openModal(
    'Bảng điều khiển Owner',
    `<p class="owner-intro">Bật/tắt quyền <strong>PRO</strong> theo email Google. Vì ứng dụng không có máy chủ, danh sách có hiệu lực với mọi người sau khi bạn commit file <code>roles.json</code> bên dưới lên repo (Vercel tự deploy lại).</p>
     <div class="owner-add"><input type="email" id="ownerProEmail" class="expr-input" placeholder="email@gmail.com" /><button type="button" class="btn primary" id="ownerProAdd">Bật PRO</button></div>
     <div id="ownerProList" class="owner-list"></div>
     <textarea id="ownerJsonOut" class="code-box" readonly style="height:110px;"></textarea>`,
    [
      { label: 'Sao chép roles.json', onClick: () => copyText(buildJson()) },
      { label: 'Tải roles.json', onClick: () => {
          const blob = new Blob([buildJson()], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = 'roles.json'; a.click();
          URL.revokeObjectURL(url);
        } },
      { label: 'Áp dụng thử ngay trên máy này', primary: true, onClick: () => {
          rolesRegistry.pro = new Set(draft);
          updateRoleBadgeUI();
          showToast('Đã áp dụng tạm thời. Hãy commit roles.json để có hiệu lực cho mọi người.');
        } },
      { label: 'Đóng', onClick: closeModal },
    ]
  );
  const refreshOut = () => { const o = document.getElementById('ownerJsonOut'); if (o) o.value = buildJson(); };
  renderRows(); refreshOut();
  document.getElementById('ownerProAdd').addEventListener('click', () => {
    const inp = document.getElementById('ownerProEmail');
    const v = String(inp.value || '').toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { showToast('Email không hợp lệ'); return; }
    draft.add(v); inp.value = ''; renderRows(); refreshOut();
  });
  document.getElementById('ownerProList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-owner-del]');
    if (!b) return;
    draft.delete(b.dataset.ownerDel); renderRows(); refreshOut();
  });
}

export const TOUR_STEPS = [
  {
    title: '1/5 · Chào mừng đến với G-InverTeX',
    body: 'Cột bên trái mở các phần chính: <strong>Công cụ</strong>, <strong>Đối tượng</strong>, <strong>So sánh</strong>, <strong>Bài của tôi</strong> và <strong>Cài đặt</strong>. Trong bảng Công cụ, gõ vào ô <strong>Tìm công cụ</strong> để tìm nhanh, ví dụ "mixti" hay "doi cuc" (không cần dấu).',
  },
  {
    title: '2/5 · Thanh nhanh và chọn nhiều đối tượng',
    body: 'Thanh ở góc trái vùng vẽ giữ các công cụ hay dùng, bấm <strong>+</strong> để chọn công cụ ghim. Giữ <strong>Ctrl</strong> rồi bấm, hoặc <strong>kéo chuột phải</strong>, để chọn nhiều đối tượng; kéo một điểm trong nhóm thì cả nhóm đi theo. Kéo trực tiếp tên điểm để dời nhãn.',
  },
  {
    title: '3/5 · Gán tính chất, phép quay và công cụ riêng',
    body: '<strong>Gán tính chất</strong> cho điểm tự do chạy theo trực tâm H, tâm nội tiếp I… và gỡ ra bất cứ lúc nào. <strong>Tạo công cụ</strong> (nhóm Quản lý) đóng gói một chuỗi dựng hình thành công cụ của riêng bạn.',
  },
  {
    title: '4/5 · Bút nháp, ảnh đề bài và LaTeX trên hình',
    body: 'Nhấn <strong>Ctrl + V</strong> hoặc kéo thả ảnh đề bài vào vùng vẽ. Dùng <strong>Bút nháp</strong> để khoanh, tô, và <strong>Chữ, LaTeX</strong> để đặt công thức ngay trên hình. Cả hai ở nhóm Thao tác và Đo, ghi chú.',
  },
  {
    title: '5/5 · Giao diện tối, tọa độ Oxy và lưu bài',
    body: 'Nút mặt trăng đổi sáng / tối. Trong <strong>Cài đặt</strong> có trục Oxy tự chọn gốc, xuất SVG / TikZ / Asymptote và phím tắt. Bài tự lưu trên máy; đăng nhập Google để lưu thêm lên Drive.',
  },
];

// Trên điện thoại thanh công cụ khác hẳn, nên hai bước đầu có nội dung riêng.
const PHONE_STEPS = {
  0: 'Thanh ngang ở trên là toàn bộ công cụ. Chạm một nhóm, ví dụ <strong>Đường</strong>, để xổ các công cụ của nhóm; chọn xong khay tự đóng. Vuốt ngang để xem thêm nhóm, chạm <strong>Tìm</strong> để tìm theo tên, không cần dấu.',
  1: '<strong>Menu</strong> chứa danh sách đối tượng, bài đã lưu, LaTeX / PDF và cài đặt. Kéo bằng <strong>một ngón</strong> để dời điểm hoặc khung nhìn, chụm <strong>hai ngón</strong> để phóng to. Hoàn tác và làm lại nằm ở góc dưới bên phải.',
};

export function openOnboardingTour(stepIdx = 0) {
  let idx = Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIdx));
  const st = TOUR_STEPS[idx];
  const dots = TOUR_STEPS.map((_, i) => `<span class="tour-dot ${i === idx ? 'active' : ''}"></span>`).join('');
  openModal(
    st.title,
    `<div style="font-size:var(--fs-md); line-height:1.65;">${(isPhone() && PHONE_STEPS[stepIdx]) || st.body}</div><div class="tour-step-dots">${dots}</div>`,
    [
      ...(idx > 0 ? [{ label: '← Trước', onClick: () => openOnboardingTour(idx - 1) }] : []),
      idx < TOUR_STEPS.length - 1
        ? { label: 'Tiếp theo →', primary: true, onClick: () => openOnboardingTour(idx + 1) }
        : {
            label: 'Bắt đầu vẽ ngay!',
            primary: true,
            onClick: () => {
              try { localStorage.setItem(TOUR_SEEN_KEY, '1'); } catch (_) {}
              closeModal();
            },
          },
    ]
  );
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('btnMenuToggleRole').addEventListener('click', () => {
    document.getElementById('userDropdown').classList.remove('open');
    if (!isProAccount()) return;
    const next = !getShowProBadgePref();
    setShowProBadgePref(next);
    showToast(next ? 'Đã bật hiển thị huy hiệu PRO' : 'Đã ẩn huy hiệu PRO trên giao diện của bạn');
  });
  (function wireOwnerBtn() {
    const b = document.getElementById('btnMenuOwnerPanel');
    if (b) b.addEventListener('click', () => {
      document.getElementById('userDropdown').classList.remove('open');
      openOwnerPanel();
    });
  })();
  document.getElementById('btnOnboardingTour').addEventListener('click', () => openOnboardingTour(0));
  document.getElementById('mobActLoupe').addEventListener('click', (e) => {
    state.mobileLoupeEnabled = !state.mobileLoupeEnabled;
    e.currentTarget.classList.toggle('active', state.mobileLoupeEnabled);
    showToast(state.mobileLoupeEnabled ? 'Đã bật Kính lúp bắt điểm' : 'Đã tắt Kính lúp bắt điểm');
  });
}
