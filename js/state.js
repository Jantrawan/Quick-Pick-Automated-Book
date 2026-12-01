/**
 * Quick-Pick Automated Book - State Management
 * Handles user authentication, favorites, reading history, comments, and statistics.
 */

const AppState = {
  // Current user keys
  USER_STORAGE_KEY: 'quickpick_current_user',
  FAVORITES_STORAGE_KEY: 'quickpick_favorites',
  HISTORY_STORAGE_KEY: 'quickpick_history',
  COMMENTS_STORAGE_KEY: 'quickpick_comments',
  LIKED_COMMENTS_STORAGE_KEY: 'quickpick_liked_comments',
  STATS_STORAGE_KEY: 'quickpick_stats',

  /**
   * Check if user has liked a specific comment
   */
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

  /**
   * Toggle comment like (1 click = like, repeat click = unlike)
   */
  toggleCommentLike(bookId, commentId) {
    const raw = localStorage.getItem(this.COMMENTS_STORAGE_KEY);
    const allComments = raw ? JSON.parse(raw) : this.getDefaultComments();

    if (!allComments[bookId]) return { liked: false, likes: 0 };
    const comment = allComments[bookId].find(c => c.id === commentId);
    if (!comment) return { liked: false, likes: 0 };

    let likedList = this.getLikedComments();
    const isAlreadyLiked = likedList.includes(commentId);
    let finalLikedState = false;

    if (isAlreadyLiked) {
      // Unlike
      likedList = likedList.filter(id => id !== commentId);
      comment.likes = Math.max(0, (comment.likes || 1) - 1);
      finalLikedState = false;
    } else {
      // Like
      likedList.push(commentId);
      comment.likes = (comment.likes || 0) + 1;
      finalLikedState = true;
    }

    localStorage.setItem(this.LIKED_COMMENTS_STORAGE_KEY, JSON.stringify(likedList));
    localStorage.setItem(this.COMMENTS_STORAGE_KEY, JSON.stringify(allComments));
    return { liked: finalLikedState, likes: comment.likes };
  },

  /**
   * Get current logged-in user or null if guest
   */
  getUser() {
    try {
      const u = localStorage.getItem(this.USER_STORAGE_KEY);
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  },

  /**
   * Set logged-in user
   */
  setUser(userData) {
    if (!userData) { this.logout(); return; }
    const { password, ...safeUser } = userData;
    localStorage.setItem(this.USER_STORAGE_KEY, JSON.stringify(safeUser));
  },
  /**
   * Log out user
   */
  logout() {
    localStorage.removeItem(this.USER_STORAGE_KEY);
  },

  /**
   * Check if user is Admin
   */
  isAdmin() {
    const user = this.getUser();
    return !!(user && user.role === 'admin'); // FIX
  },

  /**
   * Check if user is Member
   */
  isMember() {
    const user = this.getUser();
    return user !== null;
  },

  /**
   * Get user favorites
   */
  getFavorites() {
    try {
      const favs = localStorage.getItem(this.FAVORITES_STORAGE_KEY);
      return favs ? JSON.parse(favs) : [];
    } catch {
      return [];
    }
  },

  /**
   * Toggle favorite
   */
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

  /**
   * Add to reading history
   */
  addToHistory(book, status = 'read') {
    try {
      let history = this.getHistory();
      // Remove previous entry of the same book to avoid duplicate clutter
      history = history.filter(h => (h.book_id || h.id) !== (book.book_id || book.id));
      history.unshift({
        book_id: book.book_id || book.id,
        title: book.title,
        author: book.author,
        cover_url: book.cover_url,
        call_number: book.call_number,
        genre: book.genre,
        timestamp: new Date().toISOString(),
        status: status // 'read' or 'skipped'
      });
      // Keep up to 100 history items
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

  /**
   * Comments for books (Pre-populated with comments from ระบบอ่านหนังสือ.pdf)
   */
  getComments(bookId) {
    try {
      const raw = localStorage.getItem(this.COMMENTS_STORAGE_KEY);
      const allComments = raw ? JSON.parse(raw) : this.getDefaultComments();
      return allComments[bookId] || (bookId === 'bk001' ? allComments['bk001'] : []);
    } catch {
      return [];
    }
  },

  getDefaultComments() {
    // Default comments matching PDF screenshot
    const defaultData = {
      'bk001': [
        {
          id: 'c1',
          author: 'นายสวัสดี วันจันทร์',
          text: 'สนุกมากครับ แต่จบง่ายไปหน่อย ภาษาสวย บรรยายไม่เวิ่นเว้อดีครับ ใครชอบอ่านสืบสวนย่อยง่ายแนะนำครับ',
          likes: 10,
          timestamp: '2 วันที่แล้ว',
          replies: [
            {
              id: 'c1_r1',
              author: 'นางสาวสมร วันอังคาร',
              text: 'เห็นด้วยค่ะ ตอนต้นปูมาดี แต่จบไวไปหน่อย',
              timestamp: '1 วันที่แล้ว'
            }
          ]
        }
      ]
    };
    localStorage.setItem(this.COMMENTS_STORAGE_KEY, JSON.stringify(defaultData));
    return defaultData;
  },

  addComment(bookId, text, authorName = null) {
    const raw = localStorage.getItem(this.COMMENTS_STORAGE_KEY);
    const allComments = raw ? JSON.parse(raw) : this.getDefaultComments();

    if (!allComments[bookId]) {
      allComments[bookId] = [];
    }

    const user = this.getUser();
    const finalAuthor = authorName || (user ? user.name : 'บุคคลทั่วไป');

    const newComment = {
      id: 'c_' + Date.now(),
      author: finalAuthor,
      text: text.trim(),
      likes: 0,
      timestamp: 'เมื่อสักครู่',
      replies: []
    };

    allComments[bookId].unshift(newComment);
    localStorage.setItem(this.COMMENTS_STORAGE_KEY, JSON.stringify(allComments));
    return newComment;
  },

  addReply(bookId, commentId, text, authorName = null) {
    const raw = localStorage.getItem(this.COMMENTS_STORAGE_KEY);
    const allComments = raw ? JSON.parse(raw) : this.getDefaultComments();

    if (!allComments[bookId]) return null;

    const comment = allComments[bookId].find(c => c.id === commentId);
    if (!comment) return null;

    const user = this.getUser();
    const finalAuthor = authorName || (user ? user.name : 'บุคคลทั่วไป');

    const reply = {
      id: 'r_' + Date.now(),
      author: finalAuthor,
      text: text.trim(),
      timestamp: 'เมื่อสักครู่'
    };

    if (!comment.replies) comment.replies = [];
    comment.replies.push(reply);

    localStorage.setItem(this.COMMENTS_STORAGE_KEY, JSON.stringify(allComments));
    return reply;
  },

  likeComment(bookId, commentId) {
    const raw = localStorage.getItem(this.COMMENTS_STORAGE_KEY);
    const allComments = raw ? JSON.parse(raw) : this.getDefaultComments();

    if (!allComments[bookId]) return 0;
    const comment = allComments[bookId].find(c => c.id === commentId);
    if (!comment) return 0;

    comment.likes = (comment.likes || 0) + 1;
    localStorage.setItem(this.COMMENTS_STORAGE_KEY, JSON.stringify(allComments));
    return comment.likes;
  },

  /**
   * Usage Statistics Tracking (Based on real user interactions)
   * - Real website visits & timestamps
   * - Real hourly visit time distribution
   * - Real OPAC click count
   * - Real user satisfaction ratings & feedback reviews
   */
  /**
   * ตรวจสอบว่าเป็นหน้าหลัก (index.html หรือ root URL จากการสแกน QR) หรือไม่
   */
  isHomePage() {
    const path = window.location.pathname || '';
    const page = path.split('/').pop().toLowerCase();
    return page === '' || page === 'index.html';
  },

  /**
   * สร้างรหัสอ้างอิงเฉพาะเครื่องสำหรับผู้เยี่ยมชมที่ไม่ได้ล็อกอิน (Guest)
   */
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

  /**
   * บันทึกการเข้าชมหน้าหลักลง Firebase Firestore (นับเฉพาะ index.html / QR Scan)
   */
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
          // ดึงข้อมูลโปรไฟล์ล่าสุดจาก Firestore หาก localStorage ยังไม่อัปเดต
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

  /**
   * บันทึกการคลิกไปยังหน้า Web OPAC ลง Firebase Firestore
   */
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
   * บันทึกคะแนนความพึงพอใจและข้อเสนอแนะจริงลง Firebase Firestore
   */
  async addRating(score, feedbackText = '', meta = {}) {
    if (typeof firebaseDb === 'undefined' || !firebaseDb) {
      throw new Error('FIRESTORE_UNAVAILABLE');
    }

    const now = new Date();
    const user = this.getUser();
    const numericScore = Math.min(5, Math.max(1, parseInt(score, 10) || 5));

    const payload = {
      score: numericScore,
      text: (feedbackText || '').trim(),
      type: meta.type || 'service', // 'service' | 'book'
      bookId: meta.bookId || null,
      bookTitle: meta.bookTitle || null,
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

  /**
   * ดึงข้อมูลสถิติภาพรวมจาก Firebase Firestore (ใช้ร่วมกันใน admin.html และ admin-stats.html)
   */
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
    const feedbacks = feedbacksSnap.docs.map(d => ({ id: d.id, ...d.data() }));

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
  }
};