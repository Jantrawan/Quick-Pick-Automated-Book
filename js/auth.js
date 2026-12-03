
/**
 * Quick-Pick Automated Book
 * Authentication Logic
 *
 * Firebase Authentication + Firestore
 * รองรับ Username และ Email
 * รองรับ Firebase Spark Plan
 */

let authBusy = false;

// ========================================
// 1. Username Utilities
// ========================================

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function isValidUsername(value) {
  const username = String(value || '').trim();
  const normalized = normalizeUsername(username);

  return username.length >= 1
    && username.length <= 100
    && normalized !== 'admin'
    && normalized !== '.'
    && normalized !== '..'
    && !/^__.*__$/.test(normalized)
    && !/[@/\\\x00-\x1F\x7F]/.test(username);
}

function createAuthError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function getUsernameRef(username) {
  return firebaseDb
    .collection('usernames')
    .doc(normalizeUsername(username));
}

function serverTimestamp() {
  return firebase.firestore.FieldValue.serverTimestamp();
}

// ========================================
// 2. Redirect User
// ========================================

function routeUser(user) {
  window.location.replace(
    user.role === 'admin'
      ? 'admin.html'
      : 'index.html'
  );
}

// ========================================
// 3. ตรวจสอบ Username ซ้ำ
// ========================================

async function isUsernameTaken(username) {

  if (!isValidUsername(username)) {
    return true;
  }

  const snapshot = await getUsernameRef(username).get({
    source: 'server'
  });

  return snapshot.exists;
}

// ========================================
// 4. ค้นหา Email จาก Username
// ========================================

async function resolveEmailFromUsername(usernameOrEmail) {

  const input = String(usernameOrEmail || '').trim();

  if (!input) {
    return null;
  }

  // กรณีเข้าสู่ระบบด้วย Email
  if (input.includes('@')) {
    return input.toLowerCase();
  }

  // กรณีเข้าสู่ระบบด้วย Username
  if (!isValidUsername(input)) {
    return null;
  }

  const snapshot = await getUsernameRef(input).get({
    source: 'server'
  });

  if (!snapshot.exists) {
    return null;
  }

  return snapshot.data().email || null;
}

// ========================================
// 5. สร้าง Username สำหรับ Google Login
// ========================================

function generateBaseUsername(fbUser) {

  let baseName = (
    fbUser.displayName
    || (fbUser.email || 'member').split('@')[0]
  )
    .trim()
    .replace(/[@#$%^&*()+=\[\]{};':"\\|,.<>\/?]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);

  if (!isValidUsername(baseName)) {
    baseName = 'member';
  }

  return baseName;
}

// ========================================
// 6. สร้างโปรไฟล์และ Username Index
// ด้วย Transaction ป้องกัน Username ซ้ำ
// ========================================

async function createUserProfile(fbUser, username) {

  if (!isValidUsername(username)) {
    throw createAuthError('app/invalid-username');
  }

  if (!fbUser.email) {
    throw createAuthError('app/email-required');
  }

  const userRef = firebaseDb
    .collection('users')
    .doc(fbUser.uid);

  const usernameRef = getUsernameRef(username);

  await firebaseDb.runTransaction(async transaction => {

    const profileSnapshot = await transaction.get(userRef);
    const usernameSnapshot = await transaction.get(usernameRef);

    if (profileSnapshot.exists) {
      throw createAuthError('app/profile-exists');
    }

    if (
      usernameSnapshot.exists
      && usernameSnapshot.data().uid !== fbUser.uid
    ) {
      throw createAuthError('app/username-taken');
    }

    transaction.set(userRef, {
      uid: fbUser.uid,
      username: username,
      usernameLower: normalizeUsername(username),
      name: fbUser.displayName || username,
      email: fbUser.email,
      photoURL: fbUser.photoURL || null,
      role: 'member',
      provider: fbUser.providerData[0]?.providerId || 'password',
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp()
    });

    transaction.set(usernameRef, {
      uid: fbUser.uid,
      email: fbUser.email
    });
  });
}

// ========================================
// 7. สร้าง Username อัตโนมัติ
// สำหรับสมาชิก Google ใหม่
// ========================================

async function createGoogleUserProfile(fbUser) {

  const baseName = generateBaseUsername(fbUser);

  for (let counter = 0; counter < 100; counter++) {

    const username = counter === 0
      ? baseName
      : `${baseName}${counter}`;

    try {

      await createUserProfile(fbUser, username);

      return;

    } catch (err) {

      if (err.code === 'app/profile-exists') {
        return;
      }

      if (err.code !== 'app/username-taken') {
        throw err;
      }
    }
  }

  throw createAuthError('app/username-unavailable');
}

// ========================================
// 8. ตรวจสอบ Username Index ของสมาชิกเดิม
// ========================================

async function ensureUsernameIndex(fbUser, profile) {

  // บัญชีเดิมที่ไม่มี Username ที่รองรับ
  // ยังสามารถเข้าสู่ระบบด้วย Email ได้
  if (!isValidUsername(profile.username)) {
    return false;
  }

  const normalized = normalizeUsername(profile.username);

  // สมาชิกเดิมที่ไม่มี usernameLower
  // ต้องให้ Admin ปรับข้อมูลก่อน
  if (profile.usernameLower !== normalized) {
    console.warn('Username index requires admin migration');
    return false;
  }

  // ป้องกันการบันทึก Email ที่ไม่ตรงกับ Auth
  if (profile.email !== fbUser.email) {
    console.warn('Profile email requires admin synchronization');
    return false;
  }

  const usernameRef = getUsernameRef(profile.username);

  return firebaseDb.runTransaction(async transaction => {

    const snapshot = await transaction.get(usernameRef);

    if (snapshot.exists) {

      const data = snapshot.data();

      if (data.uid !== fbUser.uid) {
        console.warn('Username belongs to another account');
        return false;
      }

      if (data.email !== fbUser.email) {

        transaction.update(usernameRef, {
          email: fbUser.email
        });
      }

      return true;
    }

    transaction.set(usernameRef, {
      uid: fbUser.uid,
      email: fbUser.email
    });

    return true;
  });
}

// ========================================
// 9. Synchronize User Profile
// ========================================

async function syncUser(fbUser) {

  const ref = firebaseDb
    .collection('users')
    .doc(fbUser.uid);

  let snapshot = await ref.get();

  // สร้างโปรไฟล์กรณีเป็นสมาชิกใหม่
  if (!snapshot.exists) {

    await createGoogleUserProfile(fbUser);

    snapshot = await ref.get();
  }

  if (!snapshot.exists) {
    throw createAuthError('app/profile-not-found');
  }

  const profile = snapshot.data();

  // สร้าง Username Index ให้สมาชิกเดิม
  // โดยไม่ทำให้ Email Login ล้มเหลว
  try {

    await ensureUsernameIndex(fbUser, profile);

  } catch (err) {

    console.warn('Username synchronization:', err);
  }

  const user = {
    uid: fbUser.uid,
    username: profile.username,
    name: profile.name
      || fbUser.displayName
      || profile.username,
    email: fbUser.email,
    avatar: profile.photoURL
      || fbUser.photoURL
      || null,
    role: profile.role === 'admin'
      ? 'admin'
      : 'member'
  };

  // อัปเดตเฉพาะข้อมูลที่ Rules อนุญาต
  await ref.update({
    name: user.name,
    photoURL: user.avatar,
    lastLogin: serverTimestamp()
  });

  AppState.setUser(user);

  return user;
}

// ========================================
// 10. Authentication State
// ========================================

document.addEventListener('DOMContentLoaded', () => {

  if (!firebaseAuth || !firebaseDb) {
    return;
  }

  firebaseAuth.onAuthStateChanged(async user => {

    if (authBusy) {
      return;
    }

    if (!user) {

      AppState.setUser(null);

      return;
    }

    authBusy = true;

    try {

      routeUser(await syncUser(user));

    } catch (err) {

      console.error('Profile synchronization:', err);

      await firebaseAuth.signOut().catch(console.error);

      AppState.setUser(null);

      showToast(
        'โหลดโปรไฟล์ไม่สำเร็จ: '
        + (err.code || 'UNKNOWN'),
        'error'
      );

    } finally {

      authBusy = false;
    }
  });
});

// ========================================
// 11. Switch Login / Register Tab
// ========================================

function switchAuthTab(tab) {

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const tabLogin = document.getElementById('tabAuthLogin');
  const tabRegister = document.getElementById('tabAuthRegister');

  const isLogin = tab === 'login';

  loginForm.style.display = isLogin ? 'block' : 'none';
  registerForm.style.display = isLogin ? 'none' : 'block';

  tabLogin.classList.toggle('active', isLogin);
  tabRegister.classList.toggle('active', !isLogin);
}

// ========================================
// 12. Toggle Password Visibility
// ========================================

function togglePasswordVisibility(inputId, btn) {

  const input = document.getElementById(inputId);

  if (!input) {
    return;
  }

  const isHidden = input.type === 'password';

  input.type = isHidden ? 'text' : 'password';

  const icon = btn.querySelector('i');

  if (icon) {

    icon.className = isHidden
      ? 'fi fi-rr-eye-crossed'
      : 'fi fi-rr-eye';
  }

  btn.setAttribute(
    'aria-label',
    isHidden ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'
  );
}

// ========================================
// 13. ตรวจสอบรหัสผ่านตรงกัน
// ========================================

function checkRegisterPasswordMatch() {

  const pass =
    document.getElementById('regPassword')?.value || '';

  const confirmPass =
    document.getElementById('regConfirmPassword')?.value || '';

  const msgEl =
    document.getElementById('regPasswordMatchMsg');

  if (!msgEl) {
    return;
  }

  if (!confirmPass) {

    msgEl.textContent = '';
    msgEl.className = 'password-match-msg';

    return;
  }

  if (pass !== confirmPass) {

    msgEl.innerHTML = `
      <i class="fi fi-rr-cross-circle"></i>
      รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน
    `;

    msgEl.className = 'password-match-msg error';

  } else {

    msgEl.innerHTML = `
      <i class="fi fi-rr-check-circle"></i>
      รหัสผ่านตรงกันแล้ว
    `;

    msgEl.className = 'password-match-msg success';
  }
}

// ========================================
// 14. Forgot Password Modal
// ========================================

function openForgotPasswordModal() {

  const root = document.getElementById('commonModalRoot');

  if (!root) {
    return;
  }

  const prefillValue = (
    document.getElementById('loginUsername')?.value || ''
  ).trim();

  root.innerHTML = `
    <div class="modal-backdrop show">

      <div class="modal-card" style="max-width: 440px;">

        <button
          class="modal-close-btn"
          onclick="closeCommonModal()"
          aria-label="ปิดหน้าต่าง">
          <i class="fi fi-rr-cross"></i>
        </button>

        <h2 style="
          margin-bottom: 6px;
          display: flex;
          align-items: center;
          gap: 8px;
        ">
          <i
            class="fi fi-rr-key"
            style="color: var(--color-purple);">
          </i>
          ลืมรหัสผ่าน
        </h2>

        <p style="
          color: var(--color-text-sub);
          font-size: 0.9rem;
          margin-bottom: 20px;
        ">
          กรอกอีเมลหรือชื่อผู้ใช้ที่ลงทะเบียนไว้
          ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่
          ไปยังอีเมลของคุณ
        </p>

        <form
          id="forgotPasswordForm"
          onsubmit="handleForgotPasswordSubmit(event)">

          <div
            class="form-group"
            style="margin-bottom: 20px;">

            <label
              class="form-label"
              for="forgotPasswordInput">
              <i class="fi fi-rr-envelope"></i>
              อีเมล หรือ ชื่อผู้ใช้
            </label>

            <input
              type="text"
              id="forgotPasswordInput"
              class="form-input"
              placeholder="Email หรือ Username"
              autocomplete="username"
              required>

          </div>

          <div style="
            display: flex;
            justify-content: flex-end;
            gap: 10px;
          ">

            <button
              type="button"
              class="btn-outline"
              onclick="closeCommonModal()">
              ยกเลิก
            </button>

            <button
              type="submit"
              id="btnSendResetEmail"
              class="btn-yellow">
              ส่งลิงก์รีเซ็ตรหัสผ่าน
            </button>

          </div>

        </form>

      </div>

    </div>
  `;

  // ใช้ value โดยตรง ป้องกัน HTML Injection
  const input = document.getElementById('forgotPasswordInput');

  if (input) {

    input.value = prefillValue;

    input.focus();
  }
}

// ========================================
// 15. Forgot Password Submit
// ========================================

async function handleForgotPasswordSubmit(e) {

  e.preventDefault();

  if (!firebaseAuth || !firebaseDb) {

    showToast('Firebase ยังไม่พร้อม', 'error');

    return;
  }

  const inputEl =
    document.getElementById('forgotPasswordInput');

  const submitBtn =
    document.getElementById('btnSendResetEmail');

  const input = (inputEl?.value || '').trim();

  if (!input) {

    showToast(
      'กรุณากรอกอีเมลหรือชื่อผู้ใช้',
      'error'
    );

    return;
  }

  if (submitBtn) {

    submitBtn.disabled = true;
    submitBtn.textContent = 'กำลังส่ง...';
  }

  try {

    const email = await resolveEmailFromUsername(input);

    if (email) {

      try {

        await firebaseAuth.sendPasswordResetEmail(email);

      } catch (err) {

        if (err.code !== 'auth/user-not-found') {
          throw err;
        }
      }
    }

    closeCommonModal();

    showToast(
      'หากพบข้อมูลบัญชีในระบบ '
      + 'ลิงก์รีเซ็ตรหัสผ่านจะถูกส่งไปยังอีเมลของคุณ',
      'success'
    );

  } catch (err) {

    console.error('Password reset:', err);

    const messages = {
      'auth/invalid-email':
        'รูปแบบอีเมลไม่ถูกต้อง',

      'auth/too-many-requests':
        'ส่งคำขอบ่อยเกินไป กรุณาลองใหม่ภายหลัง',

      'permission-denied':
        'ไม่สามารถค้นหาชื่อผู้ใช้ได้ กรุณาใช้อีเมลแทน',

      'auth/network-request-failed':
        'ไม่สามารถเชื่อมต่อเครือข่ายได้'
    };

    showToast(
      messages[err.code]
      || 'ส่งลิงก์รีเซ็ตรหัสผ่านไม่สำเร็จ',
      'error'
    );

  } finally {

    if (submitBtn) {

      submitBtn.disabled = false;

      submitBtn.textContent = 'ส่งลิงก์รีเซ็ตรหัสผ่าน';
    }
  }
}

// ========================================
// 16. Authentication Error Handling
// ========================================

async function runAuth(action) {

  if (authBusy) {
    return;
  }

  if (!firebaseAuth || !firebaseDb) {

    showToast('Firebase ยังไม่พร้อม', 'error');

    return;
  }

  authBusy = true;

  try {

    await action();

  } catch (err) {

    console.error('Firebase authentication:', err);

    if (firebaseAuth.currentUser) {

      await firebaseAuth.signOut().catch(console.error);
    }

    AppState.setUser(null);

    const messages = {

      'permission-denied':
        'Firestore ไม่อนุญาต กรุณาตรวจสอบ Security Rules',

      'auth/unauthorized-domain':
        'กรุณาเพิ่มโดเมนใน Firebase Authorized domains',

      'auth/popup-blocked':
        'กรุณาอนุญาต Popup',

      'auth/popup-closed-by-user':
        'ยกเลิกการเข้าสู่ระบบ',

      'auth/cancelled-popup-request':
        'ยกเลิกการเข้าสู่ระบบ',

      'auth/invalid-credential':
        'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',

      'auth/wrong-password':
        'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',

      'auth/user-not-found':
        'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',

      'auth/email-already-in-use':
        'อีเมลนี้ถูกใช้งานแล้ว',

      'auth/invalid-email':
        'รูปแบบอีเมลไม่ถูกต้อง',

      'auth/weak-password':
        'รหัสผ่านไม่ปลอดภัยเพียงพอ',

      'auth/user-disabled':
        'บัญชีนี้ถูกระงับการใช้งาน',

      'auth/too-many-requests':
        'ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่',

      'auth/network-request-failed':
        'ไม่สามารถเชื่อมต่อเครือข่ายได้',

      'auth/operation-not-allowed':
        'กรุณาเปิด Sign-in provider ใน Firebase',

      'auth/account-exists-with-different-credential':
        'อีเมลนี้ลงทะเบียนด้วยวิธีเข้าสู่ระบบอื่นแล้ว',

      'app/username-taken':
        'ชื่อผู้ใช้นี้ถูกใช้งานแล้ว',

      'app/invalid-username':
        'รูปแบบชื่อผู้ใช้ไม่ถูกต้อง',

      'app/username-unavailable':
        'ไม่สามารถสร้างชื่อผู้ใช้ได้ กรุณาลองใหม่',

      'app/email-required':
        'ไม่พบอีเมลที่เชื่อมโยงกับบัญชี',

      'app/profile-not-found':
        'ไม่พบข้อมูลโปรไฟล์สมาชิก'
    };

    showToast(
      messages[err.code]
      || 'เข้าสู่ระบบไม่สำเร็จ: '
      + (err.code || 'UNKNOWN'),
      'error'
    );

  } finally {

    authBusy = false;
  }
}

// ========================================
// 17. Login ด้วย Username หรือ Email
// ========================================

async function handleLoginSubmit(e) {

  e.preventDefault();

  const input =
    document.getElementById('loginUsername').value.trim();

  const pass =
    document.getElementById('loginPassword').value;

  if (!input || !pass) {

    showToast(
      'กรุณากรอกชื่อผู้ใช้หรืออีเมลและรหัสผ่าน',
      'error'
    );

    return;
  }

  await runAuth(async () => {

    const email = await resolveEmailFromUsername(input);

    if (!email) {

      showToast(
        'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',
        'error'
      );

      return;
    }

    const result =
      await firebaseAuth.signInWithEmailAndPassword(
        email,
        pass
      );

    const user = await syncUser(result.user);

    routeUser(user);
  });
}

// ========================================
// 18. Register
// ========================================

async function handleRegisterSubmit(e) {

  e.preventDefault();

  const username =
    document.getElementById('regUsername').value.trim();

  const email =
    document.getElementById('regEmail')
      .value.trim().toLowerCase();

  const pass =
    document.getElementById('regPassword').value;

  const confirmPass =
    document.getElementById('regConfirmPassword').value;

  if (!isValidUsername(username)) {

    showToast(
      'ชื่อผู้ใช้ไม่ถูกต้อง '
      + '(ห้ามใช้ @, /, \\ หรือคำว่า admin)',
      'error'
    );

    return;
  }

  if (!email) {

    showToast('กรุณากรอกอีเมล', 'error');

    return;
  }

  if (pass.length < 6) {

    showToast(
      'กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร',
      'error'
    );

    return;
  }

  if (pass !== confirmPass) {

    showToast(
      'รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน',
      'error'
    );

    checkRegisterPasswordMatch();

    return;
  }

  await runAuth(async () => {

    // ตรวจสอบ Username ก่อนสร้างบัญชี
    if (await isUsernameTaken(username)) {

      throw createAuthError('app/username-taken');
    }

    const { user } =
      await firebaseAuth.createUserWithEmailAndPassword(
        email,
        pass
      );

    try {

      await user.updateProfile({
        displayName: username
      });

      // บันทึก users และ usernames พร้อมกัน
      await createUserProfile(user, username);

    } catch (err) {

      // ลบบัญชี Auth ที่เพิ่งสร้าง
      // หากสร้างโปรไฟล์ไม่สำเร็จ
      await user.delete().catch(console.error);

      throw err;
    }

    routeUser(await syncUser(user));
  });
}

// ========================================
// 19. Google Login
// ========================================

async function handleFirebaseGoogleLogin() {

  await runAuth(async () => {

    const provider =
      new firebase.auth.GoogleAuthProvider();

    provider.setCustomParameters({
      prompt: 'select_account'
    });

    const result =
      await firebaseAuth.signInWithPopup(provider);

    routeUser(await syncUser(result.user));
  });
}
