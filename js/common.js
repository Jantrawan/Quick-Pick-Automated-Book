/**
 * Quick-Pick Automated Book - Common Utilities & Components
 * Navbar, Footer, Modals, Theme Controller, and Toasts.
 */

/**
 * แปลงและตรวจสอบลิงก์ภาพหน้าปกให้รองรับทั้งคอมและมือถือ (รองรับลิงก์แชร์ Google Drive ทุกรูปแบบ)
 */
function resolveBookCoverUrl(rawUrl) {
  if (!rawUrl) return 'assets/logo.png';
  let url = String(rawUrl).trim();
  if (!url) return 'assets/logo.png';

  if (url.startsWith('http://')) {
    url = 'https://' + url.slice(7);
  }

  if (url.includes('drive.google.com') || url.includes('docs.google.com')) {
    const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
      return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w600`;
    }
  }

  return url;
}

// Shared DOM and URL helpers: never interpret user text as HTML.
function qpElement(tag, className = '', text = null) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== null) el.textContent = String(text);
  return el;
}
function qpSafeUrl(value, fallback = '', allowImageData = false) {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  if (allowImageData && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(raw)) return raw;
  try {
    const url = new URL(raw, document.baseURI);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return fallback;
    if (url.protocol === 'http:' && url.origin !== location.origin) return fallback;
    return url.href;
  } catch { return fallback; }
}
function qpAvatar(value, alt, className = '') {
  const fallback = qpElement('i', 'fi fi-rr-user');
  const src = qpSafeUrl(value, '', true);
  if (!src) return fallback;
  const image = qpElement('img', className);
  image.alt = String(alt || 'รูปโปรไฟล์');
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('error', () => image.replaceWith(fallback), { once: true });
  image.src = src;
  return image;
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  renderNavbar();
  renderFooter();
  initModals();

  if (typeof AppState !== 'undefined' && typeof firebaseAuth !== 'undefined' && firebaseAuth) {
    if (AppState.isHomePage()) AppState.recordVisit();
    else AppState.touchSession();
    let lastTouch = 0;
    const touch = () => {
      if (Date.now() - lastTouch < 10000) return;
      lastTouch = Date.now();
      AppState.touchSession();
    };
    ['pointerdown', 'keydown', 'scroll'].forEach(event => document.addEventListener(event, touch, { passive: true }));
    window.addEventListener('pageshow', e => { if (e.persisted) AppState.touchSession(); });
  }
});

/**
 * Theme Controller (Light / Dark Mode)
 */
function initTheme() {
  const savedTheme = localStorage.getItem('quickpick_theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);

  const themeToggles = document.querySelectorAll('.theme-toggle-input');
  themeToggles.forEach(toggle => {
    toggle.checked = savedTheme === 'dark';
    toggle.addEventListener('change', (e) => {
      const nextTheme = e.target.checked ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', nextTheme);
      localStorage.setItem('quickpick_theme', nextTheme);
      themeToggles.forEach(t => t.checked = (nextTheme === 'dark'));
    });
  });
}

/**
 * Dynamic Navbar Rendering (Adapts to Guest vs Member vs Admin)
 */
function renderNavbar() {
  const navContainer = document.getElementById('mainNavbar');
  if (!navContainer) return;

  const user = AppState.getUser();
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  let userActionHtml = '';

  if (user) {
    const isAdmin = user.role === 'admin';
    const isMainAdmin = isAdmin && user.isMainAdmin === true;
    const avatarHtml = '<span class="qp-avatar-slot" style="display:contents"></span>';

    let menuItemsHtml = '';

    if (isAdmin) {
      menuItemsHtml = `
        <a href="profile.html" class="dropdown-item">
          <i class="fi fi-rr-edit"></i> แก้ไขโปรไฟล์
        </a>
        <div class="dropdown-divider"></div>
        <div style="padding: 6px 18px 2px; font-size: 0.78rem; font-weight: 700; color: var(--color-purple); text-transform: uppercase; letter-spacing: 0.5px;">
          ส่วนจัดการแอดมิน
        </div>
        <a href="admin.html" class="dropdown-item" style="font-weight: 600;">
          <i class="fi fi-rr-apps"></i> หน้าหลักผู้ดูแล (Admin Hub)
        </a>
        <a href="admin-books.html" class="dropdown-item">
          <i class="fi fi-rr-book-alt"></i> จัดการรายการหนังสือ
        </a>
        <a href="admin-stats.html" class="dropdown-item">
          <i class="fi fi-rr-chart-histogram"></i> สถิติการใช้งาน
        </a>
        <a href="admin-comments.html" class="dropdown-item">
          <i class="fi fi-rr-comment-alt"></i> จัดการความคิดเห็น
        </a>
        ${isMainAdmin ? `
          <a href="admin-users.html" class="dropdown-item">
            <i class="fi fi-rr-users-alt"></i> จัดการสิทธิ์ผู้ใช้
          </a>
        ` : ''}
              `;
    } else {
      menuItemsHtml = `
        <a href="profile.html" class="dropdown-item">
          <i class="fi fi-rr-edit"></i> แก้ไขโปรไฟล์
        </a>
        <a href="favorites.html" class="dropdown-item">
          <i class="fi fi-rr-heart"></i> รายการโปรด
        </a>
        <a href="history.html" class="dropdown-item">
          <i class="fi fi-rr-time-past"></i> ประวัติการอ่าน
        </a>
      `;
    }

    userActionHtml = `
      <a href="index.html" class="nav-btn-icon" title="หน้าหลัก">
        <i class="fi fi-rr-home"></i>
      </a>
      <div class="user-menu-container">
        <button class="nav-btn-icon" id="userMenuBtn" title="บัญชีผู้ใช้">
          ${avatarHtml}
        </button>
        <div class="user-dropdown" id="userDropdown">
          <div class="dropdown-user-info" style="display: flex; align-items: center; gap: 12px;">
            <div style="width: 40px; height: 40px; min-width: 40px; border-radius: 50%; overflow: hidden; background: var(--color-purple-light); display: flex; align-items: center; justify-content: center; color: var(--color-purple-dark); font-size: 1.2rem;">
              ${avatarHtml}
            </div>
            <div>
              <div class="dropdown-user-name"></div>
              <div class="dropdown-user-role">${isAdmin ? 'ผู้ดูแลระบบ (Admin)' : 'สมาชิก'}</div>
            </div>
          </div>
          ${menuItemsHtml}
          <div class="dropdown-divider"></div>
          <a href="#" class="dropdown-item" onclick="handleLogout(); return false;" style="color: #ef4444;">
            <i class="fi fi-rr-sign-out-alt"></i> ออกจากระบบ
          </a>
        </div>
      </div>
    `;
  } else {
    userActionHtml = `
      <a href="login.html" class="nav-btn-login">
        <i class="fi fi-rr-sign-in-alt"></i> เข้าสู่ระบบ
      </a>
    `;
  }

  navContainer.innerHTML = `
    <a href="index.html" class="nav-brand">
      <img src="assets/logo.png" alt="Quick-Pick Automated Book Logo" class="nav-logo-img">
    </a>
    <div class="nav-actions">
      <label class="theme-switch" title="สลับโหมดมืด / ปกติ">
        <input type="checkbox" class="theme-toggle-input" ${isDark ? 'checked' : ''}>
        <span class="theme-slider"></span>
      </label>
      ${userActionHtml}
    </div>
  `;

  if (user) {
    navContainer.querySelector('.dropdown-user-name').textContent = user.name || user.username || 'สมาชิก';
    navContainer.querySelectorAll('.qp-avatar-slot').forEach(slot => {
      slot.replaceWith(qpAvatar(user.avatar, user.name || user.username, 'nav-avatar-img'));
    });
  }
  const toggle = navContainer.querySelector('.theme-toggle-input');
  if (toggle) {
    toggle.addEventListener('change', (e) => {
      const nextTheme = e.target.checked ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', nextTheme);
      localStorage.setItem('quickpick_theme', nextTheme);
    });
  }

  const userMenuBtn = document.getElementById('userMenuBtn');
  const userDropdown = document.getElementById('userDropdown');
  if (userMenuBtn && userDropdown) {
    userMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      userDropdown.classList.toggle('show');
    });

    document.addEventListener('click', (e) => {
      if (!userDropdown.contains(e.target) && e.target !== userMenuBtn) {
        userDropdown.classList.remove('show');
      }
    });
  }
}

/**
 * Footer Rendering
 */
function renderFooter() {
  const footerContainer = document.getElementById('mainFooter');
  if (!footerContainer) return;

  footerContainer.innerHTML = `
    <div class="footer-container">
      <div class="footer-brand">
        <img src="assets/logo.png" alt="Quick-Pick Logo" class="footer-logo">
        <p class="footer-desc">
          ตู้แนะนำหนังสืออัตโนมัติสำหรับคนมีเวลาน้อย เว็บแอปพลิเคชันสุ่มตัวอย่างนวนิยาย
          ที่พอดีกับช่วงเวลาว่าง 1, 3 หรือ 5 นาที พร้อมแสดงเลขเรียกหนังสือ
          ตำแหน่งชั้นวาง และลิงก์เช็กสถานะบน OPAC เพื่อชวนคุณไปยืมเล่มเต็มอ่านต่อในห้องสมุดได้ทันที
        </p>
      </div>

      <div class="footer-links">
        <div class="footer-links-title">ลิงก์</div>
        <ul class="footer-links-list">
          <li><a href="https://www.lib.buu.ac.th/" target="_blank" rel="noopener">BUU LIBRARY</a></li>
          <li><a href="https://webopac.lib.buu.ac.th/" target="_blank" rel="noopener">WEB OPAC</a></li>
          <li><a href="https://www.buu.ac.th/" target="_blank" rel="noopener">มหาวิทยาลัยบูรพา</a></li>
          <li><a href="admin-login.html">เข้าสู่ระบบแอดมิน</a></li>
        </ul>
      </div>

      <div class="footer-contact">
        <div class="footer-contact-title">ติดต่อ</div>
        <div class="footer-contact-info">
          <div>สำนักหอสมุด มหาวิทยาลัยบูรพา 169 ถ.ลงหาดบางแสน ต.แสนสุข อ.เมืองชลบุรี จ.ชลบุรี 20131</div>
          <div style="margin-top: 6px;">
            <div>วันจันทร์ - ศุกร์ เปิดบริการ 8:00 - 20:30 น.</div>
            <div>วันเสาร์ - อาทิตย์ เปิดบริการ 10:00 - 19:00 น.</div>
          </div>
          <div style="margin-top: 6px;"><strong>ช่องทางติดต่อ</strong></div>
          <div class="contact-row">
            <i class="fi fi-rr-envelope"></i>
            <span>buulibrary@buu.ac.th</span>
          </div>
          <div class="contact-row">
            <i class="fi fi-rr-phone-call"></i>
            <span>038 102 475</span>
          </div>
          <div class="contact-row">
            <i class="fi fi-rr-comment"></i>
            <span>@buulibrary</span>
          </div>
        </div>
      </div>
    </div>
    <div class="footer-bottom">
      &copy; 2026 Quick-Pick Automated Book - สำนักหอสมุด มหาวิทยาลัยบูรพา. สงวนลิขสิทธิ์ทุกประการ.
    </div>
  `;
}

/**
 * Toast Notifications
 */
function showToast(message, type = 'info') {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;

  const icon = qpElement('i', 'fi ' + (type === 'success' ? 'fi-rr-check' : type === 'error' ? 'fi-rr-cross-circle' : 'fi-rr-info'));
  toast.append(icon, document.createTextNode(' '), qpElement('span', '', message));
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideInRight 0.3s ease reverse forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

/**
 * Profile Edit & Modal handlers
 */
function initModals() {
  const modalRoot = document.createElement('div');
  modalRoot.id = 'commonModalRoot';
  document.body.appendChild(modalRoot);
}

function openProfileModal() {
  window.location.href = 'profile.html';
}

function saveProfileChanges(e) {
  e.preventDefault();
  const name = document.getElementById('profileNameInput').value;
  const email = document.getElementById('profileEmailInput').value;
  const pwd = document.getElementById('profilePasswordInput').value;

  const user = AppState.getUser();
  if (!user) return;

  user.name = name;
  user.email = email;
  if (pwd) user.password = pwd;

  AppState.setUser(user);
  closeCommonModal();
  renderNavbar();
  showToast('บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว', 'success');
}

function openFavoritesModal() {
  window.location.href = 'favorites.html';
}

function openHistoryModal() {
  window.location.href = 'history.html';
}

function closeCommonModal() {
  const root = document.getElementById('commonModalRoot');
  if (root) root.innerHTML = '';
}

async function handleLogout() {
  try {
    if (typeof firebaseAuth !== 'undefined' && firebaseAuth) await firebaseAuth.signOut();
    if (typeof BookAPI !== 'undefined') BookAPI.clearAdminCache();
    AppState.logout();
    window.location.replace('index.html');
  } catch (err) {
    console.error(err);
    showToast('ออกจากระบบไม่สำเร็จ', 'error');
  }
}

// ========================================
// Real-time Account Permission Guard
// ========================================

let accountProfileUnsubscribe = null;
let accountGuardBusy = false;
let accountGuardVersion = 0;
let accountGuardStarted = false;

// ยกเลิกการติดตามบัญชีเดิม
function stopAccountProfileListener() {
  if (accountProfileUnsubscribe) {
    accountProfileUnsubscribe();
    accountProfileUnsubscribe = null;
  }
}

// ระงับเซสชันของบัญชี
async function forceBlockedLogout(uid) {
  if (accountGuardBusy) return;
  if (firebaseAuth.currentUser?.uid !== uid) return;

  accountGuardBusy = true;

  stopAccountProfileListener();
  AppState.logout();

  sessionStorage.setItem(
    'quickpick_account_blocked',
    'true'
  );

  try {
    await firebaseAuth.signOut();
  } catch (err) {
    console.error('Blocked account sign out:', err);
  }

  const page = window.location.pathname
    .split('/')
    .pop()
    .toLowerCase();

  if (page === 'login.html' || page === 'admin-login.html') {
    window.location.reload();
  } else {
    window.location.replace('index.html');
  }
}

// เริ่มตรวจสอบสถานะบัญชี
function initAccountPermissionGuard() {
  if (accountGuardStarted) return;

  if (
    typeof firebaseAuth === 'undefined'
    || !firebaseAuth
    || typeof firebaseDb === 'undefined'
    || !firebaseDb
    || typeof AppState === 'undefined'
  ) return;

  accountGuardStarted = true;

  firebaseAuth.onAuthStateChanged(user => {
    const version = ++accountGuardVersion;

    stopAccountProfileListener();

    if (!user || user.isAnonymous) {
      AppState.logout();
      if (typeof renderNavbar === 'function') {
        renderNavbar();
      }
      return;
    }

    const uid = user.uid;

    accountProfileUnsubscribe = firebaseDb
      .collection('users')
      .doc(uid)
      .onSnapshot(
        { includeMetadataChanges: true },
        async snapshot => {
          if (version !== accountGuardVersion) return;
          if (firebaseAuth.currentUser?.uid !== uid) return;

          // ไม่ใช้ Cache เพื่อตัดสินสถานะบัญชี
          if (snapshot.metadata.fromCache) return;

          const page = window.location.pathname
            .split('/')
            .pop()
            .toLowerCase();

          const authPage = [
            'login.html',
            'admin-login.html'
          ].includes(page);

          // บัญชีที่เริ่มลบแล้วให้กลับมาดำเนินการต่อ แม้โปรไฟล์ถูกลบไปแล้ว
          try {
            const pending = await firebaseDb.collection('account_deletions').doc(uid).get({ source: 'server' });
            if (version !== accountGuardVersion || firebaseAuth.currentUser?.uid !== uid) return;
            if (pending.exists && pending.data().mode === 'self_v1') {
              AppState.logout();
              AppState.stopLibrarySync();
              if (page !== 'profile.html' && !authPage) window.location.replace('profile.html');
              return;
            }
          } catch (err) { console.error('Deletion recovery:', err); return; }
          // ยังไม่สร้างโปรไฟล์ระหว่างสมัครสมาชิก
          if (!snapshot.exists && authPage) return;
          if (!snapshot.exists) {
            AppState.logout();
            await firebaseAuth.signOut().catch(console.error);
            window.location.replace('index.html');
            return;
          }

          const profile = snapshot.data();

          // ตรวจสอบสถานะบล็อกแบบ Real-time
          if (profile.isBlocked === true) {
            await forceBlockedLogout(uid);
            return;
          }

          // ให้ระบบ Login เดิมจัดการหน้าเข้าสู่ระบบ
          if (authPage) return;

          const previousUser = AppState.getUser();

          const role = profile.role === 'admin'
            ? 'admin'
            : 'member';

          const updatedUser = {
            uid,
            username: profile.username || '',
            name: profile.name
              || user.displayName
              || profile.username
              || 'สมาชิก',
            email: user.email,
            avatar: profile.photoURL
              || user.photoURL
              || null,
            role,
            isMainAdmin: role === 'admin'
              && profile.isMainAdmin === true,
            isBlocked: false
          };

          AppState.setUser(updatedUser);

          // ปรับเมนูเมื่อสถานะหรือสิทธิ์เปลี่ยน
          if (
            JSON.stringify(previousUser)
            !== JSON.stringify(updatedUser)
          ) {
            if (typeof renderNavbar === 'function') {
              renderNavbar();
            }
          }

          // ป้องกันสมาชิกทั่วไปเข้าหน้าแอดมิน
          if (
            page.startsWith('admin')
            && page !== 'admin-login.html'
            && role !== 'admin'
          ) {
            window.location.replace('index.html');
            return;
          }

          // โหลดหน้าแอดมินใหม่เมื่อสิทธิ์หลัก/รองเปลี่ยน เพื่อปรับปุ่มเฉพาะสิทธิ์
          if (page.startsWith('admin') && page !== 'admin-login.html' && previousUser?.uid === uid && previousUser.role === 'admin' && role === 'admin' && Boolean(previousUser.isMainAdmin) !== updatedUser.isMainAdmin) {
            window.location.reload();
            return;
          }

          // จำกัดหน้าจัดการสิทธิ์เฉพาะแอดมินหลัก
          if (
            page === 'admin-users.html'
            && !updatedUser.isMainAdmin
          ) {
            window.location.replace(
              role === 'admin' ? 'admin-comments.html' : 'index.html'
            );
          }
        },
        error => {
          console.error('Account permission listener:', error);

          // หากไม่สามารถตรวจสอบสิทธิ์เพราะ Rules ปฏิเสธ
          if (
            error.code === 'permission-denied'
            && version === accountGuardVersion
            && firebaseAuth.currentUser?.uid === uid
          ) {
            AppState.logout();

            firebaseAuth.signOut()
              .catch(console.error)
              .finally(() => {
                window.location.replace('index.html');
              });
          }
        }
      );
  });
}

// เริ่มทำงานเมื่อเปิดหน้าเว็บไซต์
document.addEventListener('DOMContentLoaded', () => {
  initAccountPermissionGuard();

  if (
    sessionStorage.getItem('quickpick_account_blocked')
    === 'true'
  ) {
    sessionStorage.removeItem('quickpick_account_blocked');

    if (typeof showToast === 'function') {
      showToast(
        'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ',
        'error'
      );
    }
  }
});