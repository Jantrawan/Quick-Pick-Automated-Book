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

    const visits = visitsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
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

  // ====================================================================
  // Firebase Comments (ความคิดเห็น, ตอบกลับ, ถูกใจ)
  // ====================================================================

  async getCommentsFromFirebase(bookId) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb || !bookId) return [];
    const snap = await firebaseDb
      .collection('comments')
      .where('bookId', '==', String(bookId))
      .get();

    const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    list.sort((a, b) => {
      const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAtIso || 0).getTime();
      const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAtIso || 0).getTime();
      return tb - ta;
    });
    return list;
  },

  async addCommentToFirebase(bookId, text) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) throw new Error('FIRESTORE_UNAVAILABLE');
    const fbUser = typeof firebaseAuth !== 'undefined' && firebaseAuth ? firebaseAuth.currentUser : null;
    if (!fbUser) throw new Error('AUTH_REQUIRED');

    const localUser = this.getUser();
    const authorName = (localUser && (localUser.name || localUser.username)) || fbUser.displayName || 'สมาชิก';

    const payload = {
      bookId: String(bookId),
      userId: fbUser.uid,
      author: authorName,
      avatar: (localUser && localUser.avatar) || fbUser.photoURL || null,
      text: text.trim(),
      likes: 0,
      likedBy: [],
      replies: [],
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdAtIso: new Date().toISOString()
    };

    const docRef = await firebaseDb.collection('comments').add(payload);
    return { id: docRef.id, ...payload };
  },

  async addReplyToFirebase(commentId, text) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) throw new Error('FIRESTORE_UNAVAILABLE');
    const fbUser = typeof firebaseAuth !== 'undefined' && firebaseAuth ? firebaseAuth.currentUser : null;
    if (!fbUser) throw new Error('AUTH_REQUIRED');

    const localUser = this.getUser();
    const authorName = (localUser && (localUser.name || localUser.username)) || fbUser.displayName || 'สมาชิก';

    const reply = {
      id: 'r_' + Date.now(),
      userId: fbUser.uid,
      author: authorName,
      text: text.trim(),
      createdAtIso: new Date().toISOString()
    };

    await firebaseDb.collection('comments').doc(commentId).update({
      replies: firebase.firestore.FieldValue.arrayUnion(reply)
    });
    return reply;
  },

  async toggleCommentLikeFirebase(commentId) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) throw new Error('FIRESTORE_UNAVAILABLE');
    const fbUser = typeof firebaseAuth !== 'undefined' && firebaseAuth ? firebaseAuth.currentUser : null;
    if (!fbUser) throw new Error('AUTH_REQUIRED');

    const ref = firebaseDb.collection('comments').doc(commentId);
    const snap = await ref.get();
    if (!snap.exists) return { liked: false, likes: 0 };

    const data = snap.data();
    const likedBy = Array.isArray(data.likedBy) ? data.likedBy : [];
    const alreadyLiked = likedBy.includes(fbUser.uid);

    if (alreadyLiked) {
      const nextCount = Math.max(0, likedBy.length - 1);
      await ref.update({
        likedBy: firebase.firestore.FieldValue.arrayRemove(fbUser.uid),
        likes: nextCount
      });
      return { liked: false, likes: nextCount };
    } else {
      const nextCount = likedBy.length + 1;
      await ref.update({
        likedBy: firebase.firestore.FieldValue.arrayUnion(fbUser.uid),
        likes: nextCount
      });
      return { liked: true, likes: nextCount };
    }
  },

  // ====================================================================
  // Firebase Book Ratings (คะแนนรีวิวหนังสือแต่ละเล่ม - แยกจาก feedbacks)
  // ====================================================================

  async addBookRatingToFirebase(bookId, bookTitle, score) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) throw new Error('FIRESTORE_UNAVAILABLE');
    const numericScore = Math.min(5, Math.max(1, parseInt(score, 10) || 5));
    const now = new Date();
    const user = this.getUser();

    await firebaseDb.collection('book_ratings').add({
      bookId: String(bookId),
      bookTitle: bookTitle || 'นวนิยาย',
      score: numericScore,
      uid: user ? user.uid : null,
      username: user ? (user.username || null) : null,
      author: user ? (user.name || user.username) : 'ผู้ใช้ทั่วไป',
      monthKey: this.getMonthKey(now),
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdAtIso: now.toISOString()
    });
  },

  async getBookRatingSummary(bookId) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb || !bookId) {
      return { average: 0, count: 0 };
    }
    const snap = await firebaseDb
      .collection('book_ratings')
      .where('bookId', '==', String(bookId))
      .get();

    if (snap.empty) return { average: 0, count: 0 };

    let total = 0;
    snap.docs.forEach(doc => {
      total += Number(doc.data().score) || 0;
    });
    return {
      average: total / snap.size,
      count: snap.size
    };
  }
};