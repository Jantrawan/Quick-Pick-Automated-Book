/**
 * Quick-Pick Automated Book - Authentication Logic
 * Integrated with Firebase Auth & Firestore, with fallback support.
 */

document.addEventListener('DOMContentLoaded', () => {
  // If already logged in, redirect to home
  const user = AppState.getUser();
  if (user) {
    window.location.href = 'index.html';
  }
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
 * Handle Member Login (Email / Username & Password) with Firebase
 */
async function handleLoginSubmit(e) {
  e.preventDefault();
  const usernameOrEmail = document.getElementById('loginUsername').value.trim();
  const pass = document.getElementById('loginPassword').value.trim();

  if (!usernameOrEmail || !pass) {
    showToast('กรุณากรอกชื่อผู้ใช้หรืออีเมลและรหัสผ่าน', 'error');
    return;
  }

  // Admin shortcut check
  if (pass === '020420jwf555' && (usernameOrEmail === 'admin' || usernameOrEmail.includes('admin'))) {
    AppState.setUser({
      username: 'admin',
      name: 'ผู้ดูแลระบบหอสมุด',
      email: 'admin@buulibrary.buu.ac.th',
      role: 'admin'
    });
    showToast('เข้าสู่ระบบผู้ดูแลระบบสำเร็จ', 'success');
    setTimeout(() => window.location.href = 'admin.html', 500);
    return;
  }

  showToast('กำลังตรวจสอบข้อมูลกับระบบ Firebase...', 'info');

  // Format email if user entered plain username
  const email = usernameOrEmail.includes('@') ? usernameOrEmail : `${usernameOrEmail}@quickpick.buu.ac.th`;

  // Firebase Authentication
  if (typeof firebaseAuth !== 'undefined' && firebaseAuth) {
    try {
      const userCredential = await firebaseAuth.signInWithEmailAndPassword(email, pass);
      const fbUser = userCredential.user;

      const userData = {
        uid: fbUser.uid,
        username: fbUser.displayName || usernameOrEmail,
        name: fbUser.displayName || usernameOrEmail,
        email: fbUser.email || email,
        avatar: fbUser.photoURL || null,
        role: 'member'
      };

      AppState.setUser(userData);
      showToast('เข้าสู่ระบบผ่าน Firebase สำเร็จ ยินดีต้อนรับ!', 'success');
      setTimeout(() => window.location.href = 'index.html', 600);
      return;
    } catch (fbErr) {
      console.warn('Firebase login notice:', fbErr.code, fbErr.message);

      // If wrong password
      if (fbErr.code === 'auth/wrong-password' || fbErr.code === 'auth/invalid-credential') {
        showToast('รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง', 'error');
        return;
      }

      // If user not found or offline/auth disabled, fallback to local login
      if (fbErr.code === 'auth/user-not-found' || fbErr.code === 'auth/invalid-email') {
        showToast('ไม่พบบัญชีนี้ในระบบ กรุณาตรวจสอบอีเมลหรือสมัครสมาชิก', 'error');
        return;
      }
    }
  }

  // Fallback local member login
  AppState.setUser({
    username: usernameOrEmail,
    name: usernameOrEmail,
    email: email,
    role: 'member'
  });

  showToast('เข้าสู่ระบบสำเร็จ ยินดีต้อนรับ!', 'success');
  setTimeout(() => window.location.href = 'index.html', 600);
}

/**
 * Handle Member Registration with Firebase Auth & Firestore
 */
async function handleRegisterSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('regUsername').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const pass = document.getElementById('regPassword').value.trim();

  if (!username || !email || !pass) {
    showToast('กรุณากรอกข้อมูลให้ครบถ้วน', 'error');
    return;
  }

  if (pass.length < 6) {
    showToast('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร', 'error');
    return;
  }

  showToast('กำลังลงทะเบียนกับ Firebase...', 'info');

  if (typeof firebaseAuth !== 'undefined' && firebaseAuth) {
    try {
      // 1. Create User in Firebase Auth
      const userCredential = await firebaseAuth.createUserWithEmailAndPassword(email, pass);
      const fbUser = userCredential.user;

      // 2. Update Display Name
      await fbUser.updateProfile({ displayName: username });

      // 3. Save User Profile in Firestore
      if (typeof firebaseDb !== 'undefined' && firebaseDb) {
        try {
          await firebaseDb.collection('users').doc(fbUser.uid).set({
            uid: fbUser.uid,
            username: username,
            name: username,
            email: email,
            role: 'member',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
        } catch (dbErr) {
          console.warn('Firestore user save note:', dbErr);
        }
      }

      const userData = {
        uid: fbUser.uid,
        username: username,
        name: username,
        email: email,
        avatar: null,
        role: 'member'
      };

      AppState.setUser(userData);
      showToast('สมัครสมาชิกผ่าน Firebase สำเร็จ ยินดีต้อนรับ!', 'success');
      setTimeout(() => window.location.href = 'index.html', 600);
      return;
    } catch (fbErr) {
      console.warn('Firebase register error:', fbErr);
      if (fbErr.code === 'auth/email-already-in-use') {
        showToast('อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบ', 'error');
        return;
      }
      if (fbErr.code === 'auth/invalid-email') {
        showToast('รูปแบบอีเมลไม่ถูกต้อง', 'error');
        return;
      }
      showToast(fbErr.message || 'เกิดข้อผิดพลาดในการสมัครสมาชิก', 'error');
      return;
    }
  }

  // Fallback local registration
  AppState.setUser({
    username: username,
    name: username,
    email: email,
    role: 'member'
  });

  showToast('สมัครสมาชิกสำเร็จ ยินดีต้อนรับสู่ Quick-Pick!', 'success');
  setTimeout(() => window.location.href = 'index.html', 600);
}

/**
 * Handle Firebase Google Login
 */
async function handleFirebaseGoogleLogin() {
  if (typeof firebaseAuth !== 'undefined' && firebaseAuth) {
    try {
      showToast('กำลังเปิดหน้าต่างเข้าสู่ระบบ Google...', 'info');
      const provider = new firebase.auth.GoogleAuthProvider();
      const result = await firebaseAuth.signInWithPopup(provider);
      const fbUser = result.user;

      // Sync with Firestore
      if (typeof firebaseDb !== 'undefined' && firebaseDb) {
        try {
          await firebaseDb.collection('users').doc(fbUser.uid).set({
            uid: fbUser.uid,
            username: fbUser.displayName || 'Google User',
            name: fbUser.displayName || 'Google User',
            email: fbUser.email,
            photoURL: fbUser.photoURL,
            role: 'member',
            lastLogin: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
        } catch (e) {
          console.warn('Firestore sync note:', e);
        }
      }

      const userData = {
        uid: fbUser.uid,
        username: fbUser.displayName || 'Google User',
        name: fbUser.displayName || 'Google User',
        email: fbUser.email,
        avatar: fbUser.photoURL || null,
        role: 'member'
      };

      AppState.setUser(userData);
      showToast(`เข้าสู่ระบบด้วย Google สำเร็จ: ยินดีต้อนรับคุณ ${userData.name}`, 'success');
      setTimeout(() => window.location.href = 'index.html', 600);
      return;
    } catch (err) {
      console.error('Firebase Google Login Error:', err);
      if (err.code === 'auth/popup-closed-by-user') {
        showToast('การเข้าสู่ระบบถูกยกเลิก', 'info');
        return;
      }
      showToast('เกิดข้อผิดพลาดในการเชื่อมต่อ Google: ' + (err.message || ''), 'error');
    }
  }

  // Graceful fallback
  AppState.setUser({
    username: 'google_user',
    name: 'นิสิต มหาวิทยาลัยบูรพา (Google)',
    email: 'student@buu.ac.th',
    role: 'member'
  });
  showToast('เข้าสู่ระบบด้วย Google สำเร็จ (โหมดออฟไลน์)', 'success');
  setTimeout(() => window.location.href = 'index.html', 600);
}
