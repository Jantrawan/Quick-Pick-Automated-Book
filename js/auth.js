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
      .replace(/[@#$%^&*()+=\[\]{};':"\\|,<>\/?]/g, '');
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
  if (!username || username.includes('@') || username.toLowerCase() === 'admin' || pass.length < 6) {
    showToast('กรุณาตรวจสอบชื่อผู้ใช้และรหัสผ่าน', 'error');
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