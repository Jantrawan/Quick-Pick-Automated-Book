/**
 * Quick-Pick Automated Book - Authentication Logic
 * Real Authentication with Firebase Auth & Firestore (No Mock/Offline Fallback)
 */

let authBusy = false;

function routeUser(user) {
  window.location.replace(user.role === 'admin' ? 'admin.html' : 'index.html');
}

async function syncUser(fbUser) {
  const ref = firebaseDb.collection('users').doc(fbUser.uid);
  const snap = await ref.get();
  const p = snap.exists ? snap.data() : {};

  let username = p.username;
  if (!username) {
    let baseName = (fbUser.displayName || (fbUser.email || 'member').split('@')[0])
      .trim()
      .replace(/[@#$%^&*()+=\[\]{};':"\\|,.<>\/?]/g, '');
    if (!baseName || baseName.toLowerCase() === 'admin') baseName = 'member';

    username = baseName;
    let counter = 1;
    while (!(await firebaseDb.collection('users').where('usernameLower', '==', username.toLowerCase()).limit(1).get()).empty) {
      username = `${baseName}${counter++}`;
    }
  }

  const user = {
    uid: fbUser.uid,
    username,
    name: p.name || fbUser.displayName || username,
    email: fbUser.email,
    avatar: p.photoURL || fbUser.photoURL || null,
    role: p.role === 'admin' ? 'admin' : 'member'
  };

  const update = {
    uid: user.uid,
    username,
    usernameLower: username.toLowerCase(),
    name: user.name,
    email: user.email,
    photoURL: user.avatar,
    lastLogin: firebase.firestore.FieldValue.serverTimestamp()
  };

  if (!snap.exists) {
    Object.assign(update, {
      role: 'member',
      provider: fbUser.providerData[0]?.providerId || 'password',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  }

  await ref.set(update, { merge: true });
  AppState.setUser(user);
  return user;
}

document.addEventListener('DOMContentLoaded', () => {
  if (!firebaseAuth || !firebaseDb) return;
  firebaseAuth.onAuthStateChanged(async (user) => {
    if (authBusy) return;
    if (!user) {
      AppState.setUser(null);
      return;
    }
    try {
      routeUser(await syncUser(user));
    } catch (err) {
      console.error(err);
      AppState.setUser(null);
      showToast('โหลดโปรไฟล์ไม่สำเร็จ: ' + (err.code || 'UNKNOWN'), 'error');
    }
  });
});

function switchAuthTab(tab) {
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const tabLogin = document.getElementById('tabAuthLogin');
  const tabRegister = document.getElementById('tabAuthRegister');

  if (tab === 'login') {
    loginForm.style.display = 'block';
    registerForm.style.display = 'none';
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
  } else {
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
    tabLogin.classList.remove('active');
    tabRegister.classList.add('active');
  }
}

/**
 * Toggle password visibility (Eye icon)
 */
function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;

  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';

  const icon = btn.querySelector('i');
  if (icon) {
    icon.className = isHidden ? 'fi fi-rr-eye-crossed' : 'fi fi-rr-eye';
  }
  btn.setAttribute('aria-label', isHidden ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน');
}

/**
 * Live check for Register password & confirm password match
 */
function checkRegisterPasswordMatch() {
  const pass = document.getElementById('regPassword')?.value || '';
  const confirmPass = document.getElementById('regConfirmPassword')?.value || '';
  const msgEl = document.getElementById('regPasswordMatchMsg');
  if (!msgEl) return;

  if (!confirmPass) {
    msgEl.textContent = '';
    msgEl.className = 'password-match-msg';
    return;
  }

  if (pass !== confirmPass) {
    msgEl.innerHTML = '<i class="fi fi-rr-cross-circle"></i> รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน';
    msgEl.className = 'password-match-msg error';
  } else {
    msgEl.innerHTML = '<i class="fi fi-rr-check-circle"></i> รหัสผ่านตรงกันแล้ว';
    msgEl.className = 'password-match-msg success';
  }
}

/**
 * Open Forgot Password Modal (Firebase Password Reset)
 */
function openForgotPasswordModal() {
  const root = document.getElementById('commonModalRoot');
  if (!root) return;

  const prefillValue = (document.getElementById('loginUsername')?.value || '').trim();

  root.innerHTML = `
    <div class="modal-backdrop show">
      <div class="modal-card" style="max-width: 440px;">
        <button class="modal-close-btn" onclick="closeCommonModal()"><i class="fi fi-rr-cross"></i></button>
        <h2 style="margin-bottom: 6px; display: flex; align-items: center; gap: 8px;">
          <i class="fi fi-rr-key" style="color: var(--color-purple);"></i> ลืมรหัสผ่าน
        </h2>
        <p style="color: var(--color-text-sub); font-size: 0.9rem; margin-bottom: 20px;">
          กรอกอีเมลหรือชื่อผู้ใช้ (Username) ที่ลงทะเบียนไว้ ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปยังอีเมลของคุณ
        </p>
        <form id="forgotPasswordForm" onsubmit="handleForgotPasswordSubmit(event)">
          <div class="form-group" style="margin-bottom: 20px;">
            <label class="form-label"><i class="fi fi-rr-envelope"></i> อีเมล หรือ ชื่อผู้ใช้</label>
            <input type="text" id="forgotPasswordInput" class="form-input" placeholder="เช่น student@buu.ac.th หรือ username" value="${prefillValue.replace(/"/g, '&quot;')}" required autofocus>
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 10px;">
            <button type="button" class="btn-outline" onclick="closeCommonModal()">ยกเลิก</button>
            <button type="submit" id="btnSendResetEmail" class="btn-yellow">ส่งลิงก์รีเซ็ตรหัสผ่าน</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * Handle Forgot Password submission via Firebase Auth
 */
async function handleForgotPasswordSubmit(e) {
  e.preventDefault();
  if (!firebaseAuth || !firebaseDb) {
    showToast('Firebase ยังไม่พร้อม', 'error');
    return;
  }

  const inputEl = document.getElementById('forgotPasswordInput');
  const submitBtn = document.getElementById('btnSendResetEmail');
  const input = (inputEl?.value || '').trim();

  if (!input) {
    showToast('กรุณากรอกอีเมลหรือชื่อผู้ใช้', 'error');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'กำลังส่ง...';
  }

  try {
    const email = await resolveEmailFromUsername(input);
    if (!email) {
      showToast('ไม่พบชื่อผู้ใช้หรืออีเมลนี้ในระบบ', 'error');
      return;
    }

    await firebaseAuth.sendPasswordResetEmail(email);
    closeCommonModal();
    showToast(`ส่งลิงก์รีเซ็ตรหัสผ่านไปยัง ${email} แล้ว กรุณาตรวจสอบอีเมล (รวมถึงกล่องจดหมายขยะ)`, 'success');
  } catch (err) {
    console.error('Password reset error:', err);
    const messages = {
      'auth/invalid-email': 'รูปแบบอีเมลไม่ถูกต้อง',
      'auth/user-not-found': 'ไม่พบบัญชีผู้ใช้ที่ใช้อีเมลนี้',
      'auth/too-many-requests': 'ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่',
      'permission-denied': 'Firestore ไม่อนุญาตให้ค้นหาชื่อผู้ใช้ กรุณากรอกเป็นอีเมลแทน'
    };
    showToast(messages[err.code] || 'ส่งลิงก์รีเซ็ตรหัสผ่านไม่สำเร็จ: ' + (err.code || 'UNKNOWN'), 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'ส่งลิงก์รีเซ็ตรหัสผ่าน';
    }
  }
}

/**
 * Look up registered email from Firestore using Username
 */
async function resolveEmailFromUsername(usernameOrEmail) {
  if (usernameOrEmail.includes('@')) {
    return usernameOrEmail.trim().toLowerCase();
  }

  if (typeof firebaseDb === 'undefined' || !firebaseDb) {
    throw new Error('FIRESTORE_UNAVAILABLE');
  }

  const normalized = usernameOrEmail.trim().toLowerCase();

  // 1. Search by lowercase username (case-insensitive match)
  let snapshot = await firebaseDb
    .collection('users')
    .where('usernameLower', '==', normalized)
    .limit(1)
    .get();

  // 2. Fallback search by exact username (for older records without usernameLower)
  if (snapshot.empty) {
    snapshot = await firebaseDb
      .collection('users')
      .where('username', '==', usernameOrEmail.trim())
      .limit(1)
      .get();
  }

  if (snapshot.empty) {
    return null;
  }

  const userDoc = snapshot.docs[0].data();
  return userDoc.email || null;
}

/**
 * Handle Member Login & Registration with Firebase
 */
async function runAuth(action) {
  if (authBusy) return;
  if (!firebaseAuth || !firebaseDb) {
    showToast('Firebase ยังไม่พร้อม', 'error');
    return;
  }
  authBusy = true;
  try {
    await action();
  } catch (err) {
    console.error('Firebase authentication:', err);
    if (firebaseAuth.currentUser) await firebaseAuth.signOut().catch(console.error);
    AppState.setUser(null);
    const messages = {
      'permission-denied': 'Firestore ไม่อนุญาต กรุณาตรวจสอบ Security Rules',
      'auth/unauthorized-domain': 'กรุณาเพิ่มโดเมนใน Authorized domains',
      'auth/popup-blocked': 'กรุณาอนุญาต Popup',
      'auth/popup-closed-by-user': 'ยกเลิกการเข้าสู่ระบบ',
      'auth/invalid-credential': 'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',
      'auth/email-already-in-use': 'อีเมลนี้ถูกใช้งานแล้ว',
      'auth/operation-not-allowed': 'กรุณาเปิด Sign-in provider ใน Firebase'
    };
    showToast(messages[err.code] || 'เข้าสู่ระบบไม่สำเร็จ: ' + (err.code || 'UNKNOWN'), 'error');
  } finally {
    authBusy = false;
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('loginUsername').value.trim();
  const pass = document.getElementById('loginPassword').value;
  await runAuth(async () => {
    const email = await resolveEmailFromUsername(input);
    if (!email) {
      showToast('ไม่พบชื่อผู้ใช้', 'error');
      return;
    }
    const result = await firebaseAuth.signInWithEmailAndPassword(email, pass);
    routeUser(await syncUser(result.user));
  });
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('regUsername').value.trim();
  const email = document.getElementById('regEmail').value.trim().toLowerCase();
  const pass = document.getElementById('regPassword').value;
  const confirmPass = document.getElementById('regConfirmPassword').value;

  if (!username || username.includes('@') || username.toLowerCase() === 'admin') {
    showToast('ชื่อผู้ใช้ไม่ถูกต้อง (ห้ามมีเครื่องหมาย @ และห้ามใช้คำว่า admin)', 'error');
    return;
  }

  if (pass.length < 6) {
    showToast('กรุณาตั้งรหัสผ่านให้มีความยาวอย่างน้อย 6 ตัวอักษร', 'error');
    return;
  }

  if (pass !== confirmPass) {
    showToast('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน', 'error');
    checkRegisterPasswordMatch();
    return;
  }

  await runAuth(async () => {
    if (await resolveEmailFromUsername(username)) {
      showToast('ชื่อผู้ใช้นี้ถูกใช้งานแล้ว', 'error');
      return;
    }
    const { user } = await firebaseAuth.createUserWithEmailAndPassword(email, pass);
    try {
      await user.updateProfile({ displayName: username });
      await firebaseDb.collection('users').doc(user.uid).set({
        uid: user.uid,
        username,
        usernameLower: username.toLowerCase(),
        name: username,
        email,
        photoURL: null,
        role: 'member',
        provider: 'password',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        lastLogin: firebase.firestore.FieldValue.serverTimestamp()
      });
    } catch (err) {
      await user.delete().catch(console.error);
      throw err;
    }
    routeUser(await syncUser(user));
  });
}

async function handleFirebaseGoogleLogin() {
  await runAuth(async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await firebaseAuth.signInWithPopup(provider);
    routeUser(await syncUser(result.user));
  });
}