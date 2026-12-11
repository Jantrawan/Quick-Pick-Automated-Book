/** Quick-Pick: self-service account deletion; Firebase compat SDK, Spark plan. */
(() => {
  'use strict';
  const label = 'ผู้ใช้ที่ลบบัญชีแล้ว';
  const byId = id => document.getElementById(id);
  const server = { source: 'server' };
  const field = () => firebase.firestore.FieldValue;
  let busy = false;
  let boundUid = null;
  const marker = uid => firebaseDb.collection('account_deletions').doc(uid);
  const userRef = uid => firebaseDb.collection('users').doc(uid);
  const freshUser = () => new Promise((resolve, reject) => {
    const off = firebaseAuth.onAuthStateChanged(user => { off(); resolve(user); }, reject);
  });
  function assertSession(uid) {
    if (firebaseAuth.currentUser?.uid !== uid) throw new Error('SESSION_CHANGED');
  }
  function status(text) { byId('selfDeleteStatus').textContent = text; }
  function randomId() { return firebaseDb.collection('book_ratings').doc().id; }
  async function reauthenticate(user) {
    const provider = byId('selfDeleteProvider').value;
    if (provider === 'password') {
      const password = byId('selfDeletePassword').value;
      if (!password) throw new Error('กรุณากรอกรหัสผ่านปัจจุบัน');
      await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, password));
    } else if (provider === 'google.com') {
      const google = new firebase.auth.GoogleAuthProvider();
      google.setCustomParameters({ prompt: 'select_account' });
      await user.reauthenticateWithPopup(google);
    } else throw new Error('ไม่รองรับวิธียืนยันตัวตนของบัญชีนี้');
    assertSession(user.uid);
    await user.getIdToken(true);
  }
  async function drain(query, uid, action) {
    // จำกัดขนาด query และอ่านจาก server เสมอ; แต่ละรายการ retry ได้
    for (;;) {
      assertSession(uid);
      const snap = await query.limit(50).get(server);
      if (snap.empty) return;
      for (const doc of snap.docs) { assertSession(uid); await action(doc); }
    }
  }
  async function moveRecord(doc, uid, collectionName, transform) {
    const target = firebaseDb.collection(collectionName).doc('anon_' + randomId());
    await firebaseDb.runTransaction(async tx => {
      assertSession(uid);
      const current = await tx.get(doc.ref);
      if (!current.exists) return;
      const d = current.data();
      const owner = collectionName === 'book_ratings' ? d.userId : collectionName === 'feedbacks' ? d.uid : d.reporterId;
      if (owner !== uid) throw new Error('INVALID_OWNER');
      if (collectionName === 'book_ratings' && doc.id !== `${uid}_${d.bookId}`) {
        throw new Error('พบคะแนนรูปแบบเก่า กรุณาติดต่อผู้ดูแลเพื่อย้ายคะแนนโดยไม่ให้นับซ้ำ');
      }
      const next = transform({ ...d });
      tx.update(marker(uid), { moveCollection: collectionName, moveSource: doc.id, moveTarget: target.id });
      tx.set(target, next);
      tx.delete(doc.ref);
    });
  }
  function clearLocal(uid) {
    AppState._libraryVersion++;
    AppState.stopLibrarySync();
    const keys = [AppState.FAVORITES_STORAGE_KEY, AppState.HISTORY_STORAGE_KEY, AppState.COMMENTS_STORAGE_KEY, AppState.LIKED_COMMENTS_STORAGE_KEY];
    keys.forEach(key => localStorage.removeItem(`${key}_${uid}`));
    localStorage.removeItem(`quickpick_session_activity_v2_${uid}`);
    AppState.logout();
  }
  async function cleanup(uid) {
    const db = firebaseDb;
    const own = (name, fieldName) => db.collection(name).where(fieldName, '==', uid);
    const del = doc => doc.ref.delete();
    status('กำลังนำชื่อและรูปออกจากความคิดเห็น...');
    await drain(own('comments', 'userId'), uid, doc => doc.ref.update({ userId: null, author: label, avatar: null }));
    await drain(db.collection('comments').where('likedBy', 'array-contains', uid), uid, doc => db.runTransaction(async tx => {
      const snap = await tx.get(doc.ref);
      if (!snap.exists) return;
      const old = snap.data().likedBy || [];
      if (!old.includes(uid)) return;
      const next = old.filter(x => x !== uid);
      tx.update(doc.ref, { likedBy: next, likes: next.length });
    }));
    status('กำลังเก็บคะแนนหนังสือเดิมแบบไม่ระบุตัวตน...');
    await drain(own('book_ratings', 'userId'), uid, doc => moveRecord(doc, uid, 'book_ratings', d => {
      delete d.uid; d.userId = null; d.anonymous = true; return d;
    }));
    status('กำลังนำข้อมูลบัญชีออกจากรีวิวบริการและรายงานความคิดเห็น...');
    await drain(own('feedbacks', 'uid'), uid, doc => moveRecord(doc, uid, 'feedbacks', d => ({ ...d, uid: null, author: label, anonymous: true })));
    await drain(own('comment_reports', 'reporterId'), uid, doc => moveRecord(doc, uid, 'comment_reports', d => ({ ...d, reporterId: null, anonymous: true })));
    const m = (await marker(uid).get(server)).data();
    status('กำลังนำข้อมูลส่วนบุคคลออกจากสถิติการเข้าชม...');
    for (const name of ['visit_logs', 'opac_clicks']) {
      await drain(own(name, 'uid'), uid, doc => {
        const patch = { uid: null, accountKey: m.anonKey, displayName: label, email: field().delete() };
        if (name === 'visit_logs' || 'username' in doc.data()) patch.username = '';
        return doc.ref.update(patch);
      });
      await db.collection(name + '_guards').doc(uid).delete();
    }
    status('กำลังลบรายการโปรด ประวัติการอ่าน และข้อมูลส่วนตัว...');
    await drain(userRef(uid).collection('favorites'), uid, del);
    await drain(userRef(uid).collection('history'), uid, del);
    await drain(own('view_history', 'userId'), uid, del);
    await userRef(uid).collection('library_meta').doc('migration_v1').delete();
    clearLocal(uid);
    // Keep a private minimal tombstone so interrupted Auth deletion can resume.
    await db.runTransaction(async tx => {
      assertSession(uid);
      const [profile, progress] = await Promise.all([tx.get(userRef(uid)), tx.get(marker(uid))]);
      if (progress.data()?.phase === 'ready') return;
      if (!profile.exists || profile.data().role !== 'member' || profile.data().isMainAdmin === true) throw new Error('INVALID_MEMBER');
      const p = profile.data();
      const name = p.usernameLower;
      if (typeof name !== 'string' || !name || name.includes('/')) throw new Error('พบข้อมูล Username รูปแบบเก่า กรุณาติดต่อผู้ดูแล');
      const username = db.collection('usernames').doc(name);
      const nameDoc = await tx.get(username);
      if (nameDoc.exists && nameDoc.data().uid === uid) tx.delete(username);
      tx.set(marker(uid), { mode: 'self_v1', phase: 'ready', startedAt: progress.data().startedAt });
      tx.delete(userRef(uid));
    });
  }
  function errorText(err) {
    const code = err?.code || '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'รหัสผ่านไม่ถูกต้อง';
    if (code === 'auth/user-mismatch') return 'กรุณาเลือกบัญชี Google เดิม';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'ยกเลิกการยืนยันตัวตน';
    if (code === 'auth/requires-recent-login') return 'กรุณายืนยันตัวตนอีกครั้งแล้วกดดำเนินการต่อ';
    if (code === 'permission-denied') return 'ไม่มีสิทธิ์ดำเนินการ หรือระบบกำลังสำรอง/รีเซ็ตข้อมูล กรุณาตรวจสอบ Rules และลองใหม่';
    if (code === 'resource-exhausted') return 'โควตา Firebase เต็ม กรุณากลับมาดำเนินการต่อเมื่อโควตาพร้อมใช้งาน';
    return err?.message || code || 'เกิดข้อผิดพลาด';
  }
  function showPending() {
    byId('profileExistingContent').hidden = true;
    byId('selfDeletePanel').hidden = false;
    byId('selfDeleteOpen').hidden = true;
    byId('selfDeleteConfirm').hidden = false;
    byId('selfDeleteCancel').hidden = true;
    byId('selfDeleteSubmit').textContent = 'ดำเนินการลบบัญชีต่อ';
    window.selfDeletionInProgress = true;
    AppState.stopLibrarySync();
    AppState.logout();
    if (typeof renderNavbar === 'function') renderNavbar();
  }
  async function submit() {
    if (busy) return;
    const user = firebaseAuth.currentUser;
    if (!user || user.uid !== boundUid || user.isAnonymous) return status('กรุณาเข้าสู่ระบบใหม่');
    if (byId('selfDeletePhrase').value.trim() !== 'ลบบัญชี') return status('กรุณาพิมพ์ ลบบัญชี เพื่อยืนยัน');
    busy = true;
    const button = byId('selfDeleteSubmit'); button.disabled = true;
    try {
      await reauthenticate(user);
      let progress = await marker(user.uid).get(server);
      if (!progress.exists) {
        const p = await userRef(user.uid).get(server);
        if (!p.exists || p.data().role !== 'member' || p.data().isMainAdmin === true || p.data().isBlocked === true) throw new Error('บัญชีนี้ไม่สามารถใช้ฟังก์ชันลบบัญชีได้');
        await firebaseDb.runTransaction(async tx => {
          const old = await tx.get(marker(user.uid));
          if (!old.exists) tx.set(marker(user.uid), { mode: 'self_v1', phase: 'cleaning', startedAt: field().serverTimestamp(), anonKey: 'deleted_' + randomId() });
        });
        progress = await marker(user.uid).get(server);
      }
      showPending();
      if (progress.data().phase === 'cleaning') await cleanup(user.uid);
      // Reauth may have expired while cleaning. Retrying will resume at ready.
      status('กำลังลบบัญชี Firebase Authentication...');
      assertSession(user.uid);
      await user.delete();
      clearLocal(user.uid);
      alert('ลบบัญชีเรียบร้อยแล้ว');
      window.location.replace('index.html');
    } catch (err) {
      console.error('Self deletion:', err);
      try { if ((await marker(user.uid).get(server)).exists) showPending(); } catch (_) { /* keep original error */ }
      status(errorText(err) + ' — หากเริ่มลบแล้ว ให้กลับมาดำเนินการต่อ');
    } finally {
      byId('selfDeletePassword').value = '';
      busy = false; button.disabled = false;
    }
  }
  window.initSelfDeletePanel = async function () {
    const user = await freshUser();
    if (!user || user.isAnonymous) return false;
    boundUid = user.uid;
    const progress = await marker(user.uid).get(server);
    const p = await userRef(user.uid).get(server);
    const pending = progress.exists && progress.data().mode === 'self_v1';
    const member = p.exists && p.data().role === 'member' && p.data().isMainAdmin !== true && p.data().isBlocked !== true;
    if (!pending && !member) return false;
    const select = byId('selfDeleteProvider');
    const providers = new Set(user.providerData.map(x => x.providerId));
    for (const [id, name] of [['password', 'รหัสผ่าน'], ['google.com', 'บัญชี Google']]) {
      if (providers.has(id)) select.add(new Option(name, id));
    }
    const togglePassword = () => { byId('selfDeletePasswordRow').hidden = select.value !== 'password'; };
    select.addEventListener('change', togglePassword); togglePassword();
    byId('selfDeletePanel').hidden = false;
    byId('selfDeleteOpen').onclick = () => { byId('selfDeleteConfirm').hidden = false; byId('selfDeleteOpen').hidden = true; };
    byId('selfDeleteCancel').onclick = () => { byId('selfDeleteConfirm').hidden = true; byId('selfDeleteOpen').hidden = false; byId('selfDeletePassword').value = ''; byId('selfDeletePhrase').value = ''; status(''); };
    byId('selfDeleteSubmit').onclick = submit;
    if (pending) { showPending(); status('พบรายการลบบัญชีที่ยังไม่เสร็จ กรุณายืนยันตัวตนและดำเนินการต่อ'); }
    return pending;
  };
})();
