/**
 * Quick-Pick Automated Book - State Management
 * Handles user authentication, favorites, reading history, comments, and Firebase statistics.
 */

const AppState = {
  // Current user keys
  USER_STORAGE_KEY: 'quickpick_current_user',
  FAVORITES_STORAGE_KEY: 'quickpick_favorites',
  HISTORY_STORAGE_KEY: 'quickpick_history',
  COMMENTS_STORAGE_KEY: 'quickpick_comments',
  LIKED_COMMENTS_STORAGE_KEY: 'quickpick_liked_comments',
  STATS_STORAGE_KEY: 'quickpick_stats',

  getLikedComments() {
    try {
      const liked = localStorage.getItem(this.LIKED_COMMENTS_STORAGE_KEY);
      return liked ? JSON.parse(liked) : [];
    } catch {
      return [];
    }
  },

  isCommentLiked(commentId) {
    const list = this.getLikedComments();
    return list.includes(commentId);
  },

  getUser() {
    try {
      const u = localStorage.getItem(this.USER_STORAGE_KEY);
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  },

  setUser(userData) {
    if (!userData) { this.logout(); return; }
    const { password, ...safeUser } = userData;
    localStorage.setItem(this.USER_STORAGE_KEY, JSON.stringify(safeUser));
  },

  logout() {
    localStorage.removeItem(this.USER_STORAGE_KEY);
  },

  isAdmin() {
    const user = this.getUser();
    return !!(user && user.role === 'admin');
  },

  isMember() {
    const user = this.getUser();
    return user !== null;
  },

  getFavorites() {
    try {
      const favs = localStorage.getItem(this.FAVORITES_STORAGE_KEY);
      return favs ? JSON.parse(favs) : [];
    } catch {
      return [];
    }
  },

  toggleFavorite(bookId) {
    if (!this.isMember()) {
      return { success: false, message: 'กรุณาเข้าสู่ระบบก่อนกดถูกใจหนังสือ' };
    }

    let favs = this.getFavorites();
    const idx = favs.indexOf(bookId);
    let isFav = false;

    if (idx !== -1) {
      favs.splice(idx, 1);
      isFav = false;
    } else {
      favs.push(bookId);
      isFav = true;
    }

    localStorage.setItem(this.FAVORITES_STORAGE_KEY, JSON.stringify(favs));
    return { success: true, isFavorite: isFav };
  },

  isFavorite(bookId) {
    const favs = this.getFavorites();
    return favs.includes(bookId);
  },

  addToHistory(book, status = 'read') {
    try {
      let history = this.getHistory();
      history = history.filter(h => (h.book_id || h.id) !== (book.book_id || book.id));
      history.unshift({
        book_id: book.book_id || book.id,
        title: book.title,
        author: book.author,
        cover_url: book.cover_url,
        call_number: book.call_number,
        genre: book.genre,
        timestamp: new Date().toISOString(),
        status: status
      });
      if (history.length > 100) history.pop();
      localStorage.setItem(this.HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch (e) {
      console.error('Error saving history', e);
    }
  },

  getHistory() {
    try {
      const h = localStorage.getItem(this.HISTORY_STORAGE_KEY);
      return h ? JSON.parse(h) : [];
    } catch {
      return [];
    }
  },

  // ====================================================================
  // Firebase Usage Statistics (นับเฉพาะหน้าหลัก / QR Scan)
  // ====================================================================

  isHomePage() {
    const path = window.location.pathname || '';
    const page = path.split('/').pop().toLowerCase();
    return page === '' || page === 'index.html';
  },

  getGuestId() {
    const key = 'quickpick_guest_id';
    let guestId = localStorage.getItem(key);
    if (!guestId) {
      guestId = 'guest_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(key, guestId);
    }
    return guestId;
  },

  getMonthKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  },

  getHourSlot(dateObj = new Date()) {
    const h = dateObj.getHours();
    if (h < 10) return '08:00';
    if (h < 12) return '10:00';
    if (h < 14) return '12:00';
    if (h < 16) return '14:00';
    if (h < 18) return '16:00';
    if (h < 20) return '18:00';
    return '20:00';
  },

  _visitRecorded: false,

  async recordVisit(fbUser = null) {
    if (!this.isHomePage() || this._visitRecorded) return;
    this._visitRecorded = true;

    if (typeof firebaseDb === 'undefined' || !firebaseDb) return;

    try {
      const now = new Date();
      const params = new URLSearchParams(window.location.search);
      const qrLoc = params.get('loc') || params.get('qr') || params.get('source');
      const sourceLabel = qrLoc ? `QR Code (${qrLoc})` : 'เปิดหน้าหลัก (index.html)';

      let accountKey = this.getGuestId();
      let accountType = 'guest';
      let uid = null;
      let username = 'guest';
      let displayName = 'ผู้เยี่ยมชมทั่วไป (Guest)';
      let email = '';

      const localUser = this.getUser();
      const activeUid = fbUser ? fbUser.uid : (localUser ? localUser.uid : null);

      if (activeUid) {
        uid = activeUid;
        accountKey = activeUid;

        if (localUser && localUser.uid === activeUid) {
          accountType = localUser.role === 'admin' ? 'admin' : 'member';
          username = localUser.username || 'member';
          displayName = localUser.name || localUser.username || 'สมาชิก';
          email = localUser.email || (fbUser ? fbUser.email || '' : '');
        } else {
          try {
            const snap = await firebaseDb.collection('users').doc(activeUid).get();
            const p = snap.exists ? snap.data() : {};
            accountType = p.role === 'admin' ? 'admin' : 'member';
            username = p.username || (fbUser && fbUser.email ? fbUser.email.split('@')[0] : 'member');
            displayName = p.name || (fbUser ? fbUser.displayName : '') || username;
            email = p.email || (fbUser ? fbUser.email || '' : '');
          } catch {
            accountType = 'member';
            displayName = (fbUser && (fbUser.displayName || fbUser.email)) || 'สมาชิก';
            email = (fbUser && fbUser.email) || '';
          }
        }
      }

      await firebaseDb.collection('visit_logs').add({
        accountKey,
        accountType,
        uid,
        username,
        displayName,
        email,
        source: sourceLabel,
        hourSlot: this.getHourSlot(now),
        monthKey: this.getMonthKey(now),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        createdAtIso: now.toISOString()
      });
    } catch (err) {
      console.error('Error recording visit to Firestore:', err);
    }
  },

  async recordOpacClick(bookTitle = '') {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) return;

    try {
      const now = new Date();
      const user = this.getUser();
      await firebaseDb.collection('opac_clicks').add({
        bookTitle: bookTitle || 'นวนิยาย',
        uid: user ? user.uid : null,
        displayName: user ? (user.name || user.username) : 'ผู้เยี่ยมชมทั่วไป (Guest)',
        monthKey: this.getMonthKey(now),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        createdAtIso: now.toISOString()
      });
    } catch (err) {
      console.error('Error recording OPAC click to Firestore:', err);
    }
  },

  /**
   * บันทึกข้อเสนอแนะและความพึงพอใจในการให้บริการระบบ (ไม่ปนกับคะแนนรีวิวหนังสือ)
   */
  async addRating(score, feedbackText = '') {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) {
      throw new Error('FIRESTORE_UNAVAILABLE');
    }

    const now = new Date();
    const user = this.getUser();
    const numericScore = Math.min(5, Math.max(1, parseInt(score, 10) || 5));

    const payload = {
      score: numericScore,
      text: (feedbackText || '').trim(),
      type: 'service',
      uid: user ? user.uid : null,
      username: user ? (user.username || null) : null,
      author: user ? (user.name || user.username) : 'ผู้ใช้ทั่วไป',
      monthKey: this.getMonthKey(now),
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdAtIso: now.toISOString()
    };

    await firebaseDb.collection('feedbacks').add(payload);
    return payload;
  },

  async fetchFirebaseStats() {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) {
      throw new Error('FIRESTORE_UNAVAILABLE');
    }

    const [visitsSnap, opacSnap, feedbacksSnap] = await Promise.all([
      firebaseDb.collection('visit_logs').get(),
      firebaseDb.collection('opac_clicks').get(),
      firebaseDb.collection('feedbacks').get()
    ]);

    // นับเฉพาะยอดเข้าชมของผู้ใช้ทั่วไปและสมาชิก (ไม่รวมแอดมิน)
    const visits = visitsSnap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(v => v.accountType !== 'admin');

    const opacClicks = opacSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // นับเฉพาะความพึงพอใจบริการ (แยกคะแนนรีวิวหนังสือออก)
    const feedbacks = feedbacksSnap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(f => f.type !== 'book');

    const totalScore = feedbacks.reduce((sum, f) => sum + (Number(f.score) || 0), 0);
    const avgRating = feedbacks.length > 0 ? (totalScore / feedbacks.length) : 0;

    return {
      visits,
      opacClicks,
      feedbacks,
      visitCount: visits.length,
      opacCount: opacClicks.length,
      ratingCount: feedbacks.length,
      avgRating
    };
  },

  // Firebase Authentication
  async requireFirebaseUser() {
    const user = await new Promise((resolve, reject) => {
      const unsubscribe = firebaseAuth.onAuthStateChanged(
        current => {
          unsubscribe();
          resolve(current);
        },
        reject
      );
    });
    if (!user) throw new Error('AUTH_REQUIRED');
    return user;
  },

  // ข้อมูลโปรไฟล์ผู้ใช้งาน
  async getCommentProfile(uid, fallback = {}) {
    if (!uid) return fallback;
    const snap = await firebaseDb.collection('users').doc(uid).get();
    const profile = snap.exists ? snap.data() : {};
    const authUser = firebaseAuth.currentUser?.uid === uid
      ? firebaseAuth.currentUser : null;
    return {
      author: profile.name || profile.displayName || profile.username
        || authUser?.displayName || fallback.author || 'สมาชิก',
      avatar: profile.avatar || profile.photoURL || profile.profileImage
        || authUser?.photoURL || fallback.avatar || null
    };
  },

  // Firebase Comments
  async getCommentsFromFirebase(bookId) {
    const snap = await firebaseDb.collection('comments')
      .where('bookId', '==', String(bookId)).get();
    const list = snap.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    const profiles = new Map();
    const getProfile = async item => {
      if (!item.userId) return item;
      if (!profiles.has(item.userId)) {
        profiles.set(item.userId, this.getCommentProfile(item.userId, item)
          .catch(() => null));
      }
      const profile = await profiles.get(item.userId);
      return { ...item, ...(profile || {}) };
    };
    const items = await Promise.all(list.map(async item => {
      const comment = await getProfile(item);
      comment.replies = await Promise.all(
        (Array.isArray(item.replies) ? item.replies : [])
          .map(getProfile)
      );
      return comment;
    }));
    const time = item => item.createdAt?.toMillis?.()
      || Date.parse(item.createdAtIso || '') || 0;
    items.sort((a, b) => time(b) - time(a));
    const roots = items.filter(item => !item.parentId);
    items.filter(item => item.parentId).forEach(reply => {
      const parent = roots.find(item => item.id === reply.parentId);
      if (parent) parent.replies.push(reply);
    });
    roots.forEach(item => {
      item.replies.sort((a, b) => time(a) - time(b));
    });
    return roots;
  },

  // เพิ่มความคิดเห็น
  async addCommentToFirebase(bookId, text, parentId = null) {
    const user = await this.requireFirebaseUser();
    const content = String(text || '').trim();
    if (!content || content.length > 3000) {
      throw new Error('INVALID_COMMENT');
    }
    const profile = await this.getCommentProfile(user.uid);
    const payload = {
      bookId: String(bookId),
      userId: user.uid,
      author: profile.author,
      avatar: profile.avatar,
      text: content,
      parentId,
      likes: 0,
      likedBy: [],
      replies: [],
      isSpoiler: false,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdAtIso: new Date().toISOString()
    };
    const ref = await firebaseDb.collection('comments').add(payload);
    return { ...payload, id: ref.id };
  },

  // ตอบกลับความคิดเห็น
  async addReplyToFirebase(commentId, text) {
    const snap = await firebaseDb.collection('comments').doc(commentId).get();
    if (!snap.exists) throw new Error('COMMENT_NOT_FOUND');
    const parent = snap.data();
    return this.addCommentToFirebase(
      parent.bookId,
      text,
      parent.parentId || commentId
    );
  },

  // ถูกใจและยกเลิกถูกใจ
  async toggleCommentLikeFirebase(commentId) {
    const user = await this.requireFirebaseUser();
    const ref = firebaseDb.collection('comments').doc(commentId);
    return firebaseDb.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      if (!snap.exists) throw new Error('COMMENT_NOT_FOUND');
      const data = snap.data();
      const likedBy = Array.isArray(data.likedBy) ? data.likedBy : [];
      const alreadyLiked = likedBy.includes(user.uid);
      const next = alreadyLiked
        ? likedBy.filter(uid => uid !== user.uid)
        : [...likedBy, user.uid];
      transaction.update(ref, {
        likedBy: next,
        likes: next.length
      });
      return { liked: !alreadyLiked, likes: next.length };
    });
  },

  // ลบความคิดเห็น
  async deleteCommentFromFirebase(commentId) {
    const user = await this.requireFirebaseUser();
    const ref = firebaseDb.collection('comments').doc(commentId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error('COMMENT_NOT_FOUND');
    if (snap.data().userId !== user.uid) {
      const profile = await firebaseDb.collection('users').doc(user.uid).get();
      if (profile.data()?.role !== 'admin') {
        throw new Error('PERMISSION_DENIED');
      }
    }
    await ref.delete();
  },

  // รายงานความคิดเห็นและแจ้งสปอยล์
  async reportCommentToFirebase(commentId, type, reason = '') {
    const user = await this.requireFirebaseUser();
    if (!['report', 'spoiler'].includes(type)) {
      throw new Error('INVALID_REPORT_TYPE');
    }
    const id = `${commentId}_${user.uid}_${type}`;
    const ref = firebaseDb.collection('comment_reports').doc(id);
    await ref.set({
      commentId: String(commentId),
      reporterId: user.uid,
      type,
      reason: String(reason).trim().slice(0, 1000),
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  },

  // ดึงรายการสปอยล์ที่ผู้ใช้เคยแจ้ง
  async getPersonalSpoilers() {
    const user = firebaseAuth.currentUser;
    if (!user) return [];
    const snap = await firebaseDb.collection('comment_reports')
      .where('reporterId', '==', user.uid).get();
    return snap.docs.map(doc => doc.data())
      .filter(item => item.type === 'spoiler' && item.status !== 'rejected')
      .map(item => item.commentId);
  },

  // ให้คะแนนหนังสือและเปลี่ยนคะแนน
  async addBookRatingToFirebase(bookId, bookTitle, score) {
    const user = await this.requireFirebaseUser();
    const numericScore = Number(score);
    if (!Number.isInteger(numericScore) || numericScore < 1 || numericScore > 5) {
      throw new Error('INVALID_SCORE');
    }
    const ref = firebaseDb.collection('book_ratings')
      .doc(`${user.uid}_${String(bookId)}`);
    await firebaseDb.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      if (snap.exists) {
        transaction.update(ref, {
          score: numericScore,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      } else {
        transaction.set(ref, {
          userId: user.uid,
          bookId: String(bookId),
          bookTitle: bookTitle || 'นวนิยาย',
          score: numericScore,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      }
    });
  },

  // ดึงคะแนนของผู้ใช้
  async getMyBookRating(bookId) {
    const user = firebaseAuth.currentUser;
    if (!user) return null;
    const snap = await firebaseDb.collection('book_ratings')
      .doc(`${user.uid}_${String(bookId)}`).get();
    return snap.exists ? snap.data().score : null;
  },

  // คำนวณคะแนนเฉลี่ยจากคะแนนล่าสุดของแต่ละบัญชี
  async getBookRatingSummary(bookId) {
    if (!bookId) return { average: 0, count: 0 };
    const snap = await firebaseDb.collection('book_ratings')
      .where('bookId', '==', String(bookId)).get();
    const ratings = new Map();
    snap.docs.forEach(doc => {
      const data = doc.data();
      const uid = data.userId || data.uid;
      const score = Number(data.score);
      if (!uid || !Number.isInteger(score) || score < 1 || score > 5) return;
      const time = data.updatedAt?.toMillis?.()
        || data.createdAt?.toMillis?.()
        || Date.parse(data.createdAtIso || '') || 0;
      const canonical = doc.id === `${uid}_${String(bookId)}`;
      const previous = ratings.get(uid);
      if (!previous || (canonical && !previous.canonical)
        || (canonical === previous.canonical && time > previous.time)) {
        ratings.set(uid, { score, time, canonical });
      }
    });
    const values = [...ratings.values()];
    const total = values.reduce((sum, item) => sum + item.score, 0);
    return {
      average: values.length ? total / values.length : 0,
      count: values.length
    };
  }
};

// ==================================================
// MONTHLY POPULAR BOOKS
// ==================================================

AppState.getMonthlyBookRatings = async function () {

  if (typeof firebaseDb === 'undefined' || !firebaseDb) {
    throw new Error('FIRESTORE_UNAVAILABLE');
  }

  // กำหนดเดือนปัจจุบันตามเวลาประเทศไทย
  const now = new Date();

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: 'numeric'
  }).formatToParts(now);

  const year = Number(
    parts.find(p => p.type === 'year').value
  );

  const month = Number(
    parts.find(p => p.type === 'month').value
  );

  // เวลาเริ่มต้นและสิ้นสุดเดือน (UTC+7)
  const startDate = new Date(
    Date.UTC(year, month - 1, 1) - 7 * 3600000
  );

  const endDate = new Date(
    Date.UTC(year, month, 1) - 7 * 3600000
  );

  const start = firebase.firestore.Timestamp
    .fromDate(startDate);

  const end = firebase.firestore.Timestamp
    .fromDate(endDate);

  const collection = firebaseDb.collection('book_ratings');

  // ดึงคะแนนที่สร้างหรือแก้ไขในเดือนปัจจุบัน
  const [createdSnap, updatedSnap] = await Promise.all([

    collection
      .where('createdAt', '>=', start)
      .where('createdAt', '<', end)
      .get(),

    collection
      .where('updatedAt', '>=', start)
      .where('updatedAt', '<', end)
      .get()

  ]);

  // ป้องกันเอกสารซ้ำจากทั้งสอง Query
  const documents = new Map();

  [...createdSnap.docs, ...updatedSnap.docs]
    .forEach(doc => documents.set(doc.id, doc));

  // ป้องกันการนับคะแนนซ้ำจากบัญชีเดียวกัน
  const uniqueRatings = new Map();

  documents.forEach(doc => {

    const data = doc.data();

    const bookId = String(data.bookId ?? '').trim();
    const userId = data.userId || data.uid;
    const score = Number(data.score);

    const ratingTime =
      data.updatedAt?.toMillis?.() ||
      data.createdAt?.toMillis?.() ||
      Date.parse(data.createdAtIso || '') ||
      0;

    if (
      !bookId ||
      !userId ||
      !Number.isInteger(score) ||
      score < 1 ||
      score > 5 ||
      ratingTime < startDate.getTime() ||
      ratingTime >= endDate.getTime()
    ) {
      return;
    }

    const key = JSON.stringify([userId, bookId]);

    const previous = uniqueRatings.get(key);

    if (!previous || ratingTime > previous.time) {

      uniqueRatings.set(key, {
        bookId,
        score,
        time: ratingTime
      });

    }

  });

  // รวมคะแนนของหนังสือแต่ละเรื่อง
  const summary = new Map();

  uniqueRatings.forEach(rating => {

    if (!summary.has(rating.bookId)) {

      summary.set(rating.bookId, {
        bookId: rating.bookId,
        totalScore: 0,
        count: 0
      });

    }

    const item = summary.get(rating.bookId);

    item.totalScore += rating.score;
    item.count += 1;

  });

  // คำนวณคะแนนเฉลี่ยและจัดอันดับ
  return [...summary.values()]
    .map(item => ({
      ...item,
      average: item.totalScore / item.count
    }))
    .sort((a, b) =>
      b.average - a.average ||
      b.count - a.count ||
      a.bookId.localeCompare(b.bookId)
    );

};