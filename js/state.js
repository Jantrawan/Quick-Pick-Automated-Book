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
  getStats() {
    try {
      const s = localStorage.getItem(this.STATS_STORAGE_KEY);
      if (s) {
        const parsed = JSON.parse(s);
        // Ensure structure integrity
        if (!parsed.hourlyVisits) parsed.hourlyVisits = {};
        if (!parsed.ratings) parsed.ratings = [];
        if (!parsed.ratingFeedbacks) parsed.ratingFeedbacks = [];
        return parsed;
      }
    } catch {}

    const defaultStats = {
      visits: 1,
      opacClicks: 0,
      ratings: [],
      ratingFeedbacks: [],
      hourlyVisits: {
        '08:00': 0,
        '10:00': 0,
        '12:00': 0,
        '14:00': 0,
        '16:00': 0,
        '18:00': 0,
        '20:00': 0
      },
      visitLogs: []
    };
    localStorage.setItem(this.STATS_STORAGE_KEY, JSON.stringify(defaultStats));
    return defaultStats;
  },

  recordVisit() {
    const stats = this.getStats();
    stats.visits = (stats.visits || 0) + 1;

    // Record real hour slot
    const currentHour = new Date().getHours();
    let slot = '12:00';
    if (currentHour < 10) slot = '08:00';
    else if (currentHour < 12) slot = '10:00';
    else if (currentHour < 14) slot = '12:00';
    else if (currentHour < 16) slot = '14:00';
    else if (currentHour < 18) slot = '16:00';
    else if (currentHour < 20) slot = '18:00';
    else slot = '20:00';

    if (!stats.hourlyVisits) stats.hourlyVisits = {};
    stats.hourlyVisits[slot] = (stats.hourlyVisits[slot] || 0) + 1;

    // Record timestamp log
    if (!stats.visitLogs) stats.visitLogs = [];
    stats.visitLogs.unshift({
      time: new Date().toISOString(),
      page: window.location.pathname.split('/').pop() || 'index.html'
    });
    if (stats.visitLogs.length > 50) stats.visitLogs.pop();

    localStorage.setItem(this.STATS_STORAGE_KEY, JSON.stringify(stats));
  },

  recordOpacClick(bookTitle = '') {
    const stats = this.getStats();
    stats.opacClicks = (stats.opacClicks || 0) + 1;
    if (!stats.opacClickLogs) stats.opacClickLogs = [];
    stats.opacClickLogs.unshift({
      title: bookTitle,
      time: new Date().toISOString()
    });
    if (stats.opacClickLogs.length > 50) stats.opacClickLogs.pop();
    localStorage.setItem(this.STATS_STORAGE_KEY, JSON.stringify(stats));
  },

  addRating(score, feedbackText = '') {
    const stats = this.getStats();
    if (!stats.ratings) stats.ratings = [];
    stats.ratings.push(score);

    if (feedbackText && feedbackText.trim()) {
      if (!stats.ratingFeedbacks) stats.ratingFeedbacks = [];
      const user = this.getUser();
      stats.ratingFeedbacks.unshift({
        id: 'fb_' + Date.now(),
        score: score,
        text: feedbackText.trim(),
        author: user ? (user.name || user.username) : 'ผู้ใช้ทั่วไป',
        time: new Date().toISOString()
      });
    }

    localStorage.setItem(this.STATS_STORAGE_KEY, JSON.stringify(stats));
  }
};

