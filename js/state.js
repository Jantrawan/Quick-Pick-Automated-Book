/**
- Quick-Pick Automated Book - State Management
- Handles user authentication, favorites, reading history, comments, and Firebase statistics.
 */

const AppState = {
  // Current user keys
  USER_STORAGE_KEY: 'quickpick_current_user',
  FAVORITES_STORAGE_KEY: 'quickpick_favorites',
  HISTORY_STORAGE_KEY: 'quickpick_history',
  COMMENTS_STORAGE_KEY: 'quickpick_comments',
  LIKED_COMMENTS_STORAGE_KEY: 'quickpick_liked_comments',
  STATS_STORAGE_KEY: 'quickpick_stats',

  getScopedKey(baseKey) {
    const user = this.getUser();
    const scope = user ? (user.uid || user.id || user.username || user.email) : 'guest';
    return `${baseKey}_${scope}`;
  },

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
      const raw = localStorage.getItem(this.USER_STORAGE_KEY);
      if (!raw) return null;

      const user = JSON.parse(raw);

      if (user.isBlocked === true) {
        this.logout();
        return null;
      }

      return user;
    } catch {
      return null;
    }
  },

  setUser(userData) {
  if (!userData || userData.isBlocked === true) {
    this.logout();
    return;
  }

  const { password, ...safeUser } = userData;

    localStorage.setItem(
      this.USER_STORAGE_KEY,
      JSON.stringify(safeUser)
    );
  },

  logout() {
    localStorage.removeItem(this.USER_STORAGE_KEY);
  },

  isAdmin() {
    const user = this.getUser();
    return !!(user && user.role === 'admin');
  },

  isMainAdmin() {
    const user = this.getUser();
    return !!(user && user.role === 'admin' && user.isMainAdmin === true);
  },

  isMember() {
    const user = this.getUser();
    return user !== null;
  },

  // ========================================
  // Favorites & Reading History - Cloud Sync
  // ========================================

  _libraryUid: null,
  _libraryReady: null,
  _favoritesCache: [],
  _historyCache: [],
  _libraryListeners: [],
  _libraryVersion: 0,
  _libraryError: null,

  readLocalList(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  },

  libraryDocumentId(bookId) {
    const id = String(bookId ?? '').trim();
    if (!id) throw new Error('INVALID_BOOK_ID');
    return 'book_' + encodeURIComponent(id);
  },

  libraryCollection(uid, name) {
    return firebaseDb.collection('users').doc(uid).collection(name);
  },

  notifyLibraryChanged(type = 'all') {
    window.dispatchEvent(new CustomEvent('quickpick:library-changed', {
      detail: { type }
    }));
  },

  stopLibrarySync() {
    this._libraryListeners.forEach(unsubscribe => unsubscribe());
    this._libraryListeners = [];
    this._favoritesCache = [];
    this._historyCache = [];
    this._libraryUid = null;
    this._libraryError = null;
  },

  async getLibraryAuthUser() {
    return new Promise((resolve, reject) => {
      const unsubscribe = firebaseAuth.onAuthStateChanged(user => {
        unsubscribe();
        resolve(user && !user.isAnonymous ? user : null);
      }, reject);
    });
  },

  // จัดรูปแบบข้อมูลประวัติ
  createHistoryRecord(book, status = 'read', timestamp = null) {
    const bookId = String(book.book_id ?? book.id ?? '').trim();
    if (!bookId) throw new Error('INVALID_BOOK_ID');

    const parsedTime = Date.parse(timestamp || '');
    return {
      book_id: bookId,
      title: String(book.title ?? '').slice(0, 500),
      author: String(book.author ?? '').slice(0, 300),
      cover_url: String(book.cover_url ?? '').slice(0, 2000),
      call_number: String(book.call_number ?? '').slice(0, 200),
      genre: String(book.genre ?? '').slice(0, 200),
      timestamp: Number.isFinite(parsedTime)
        ? new Date(parsedTime).toISOString()
        : new Date().toISOString(),
      status: status === 'skipped' ? 'skipped' : 'read'
    };
  },

  // ย้ายข้อมูลเดิมของบัญชีขึ้น Firebase ครั้งแรก
  async migrateLibraryData(uid) {
    const marker = this.libraryCollection(uid, 'library_meta')
      .doc('migration_v1');

    const migrated = await marker.get({ source: 'server' });
    if (migrated.exists) return;

    const favorites = [...new Set(
      this.readLocalList(`${this.FAVORITES_STORAGE_KEY}_${uid}`)
        .map(id => String(id ?? '').trim())
        .filter(Boolean)
    )];

    const history = this.readLocalList(
      `${this.HISTORY_STORAGE_KEY}_${uid}`
    ).filter(item => item && (item.book_id || item.id));

    if (favorites.length + history.length > 400) {
      throw new Error('MIGRATION_LIMIT_EXCEEDED');
    }

    const favoriteRecords = favorites.map(id => ({
      ref: this.libraryCollection(uid, 'favorites')
        .doc(this.libraryDocumentId(id)),
      data: {
        book_id: id,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      }
    }));

    const uniqueHistory = new Map();
    history.forEach(item => {
      const record = this.createHistoryRecord(
        item, item.status, item.timestamp
      );
      const previous = uniqueHistory.get(record.book_id);
      if (!previous || record.timestamp > previous.timestamp) {
        uniqueHistory.set(record.book_id, record);
      }
    });

    const historyRecords = [...uniqueHistory.values()].map(record => ({
      ref: this.libraryCollection(uid, 'history')
        .doc(this.libraryDocumentId(record.book_id)),
      data: record
    }));

    const records = [...favoriteRecords, ...historyRecords];

    await firebaseDb.runTransaction(async transaction => {
      const markerSnapshot = await transaction.get(marker);
      if (markerSnapshot.exists) return;

      const snapshots = await Promise.all(
        records.map(record => transaction.get(record.ref))
      );

      if (firebaseAuth.currentUser?.uid !== uid) {
        throw new Error('SESSION_CHANGED');
      }

      records.forEach((record, index) => {
        if (!snapshots[index].exists) {
          transaction.set(record.ref, record.data);
        }
      });

      transaction.set(marker, {
        completed: true,
        completedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });

    // เก็บข้อมูล LocalStorage เดิมไว้เป็นข้อมูลสำรอง
    // ไม่ใช้เป็นแหล่งข้อมูลหลักอีกต่อไป
  },

  // เริ่มโหลดและติดตามข้อมูลแบบ Real-time
  async startLibrarySync(user) {
    const version = ++this._libraryVersion;
    this.stopLibrarySync();
    this.notifyLibraryChanged();

    if (!user || user.isAnonymous) return;

    const uid = user.uid;
    const pending = await firebaseDb.collection('account_deletions').doc(uid).get({ source: 'server' });
    if (pending.exists) return;
    const verified = await this.requireFirebaseUser();

    if (verified.uid !== uid ||
        version !== this._libraryVersion) return;

    await this.migrateLibraryData(uid);

    if (version !== this._libraryVersion ||
        firebaseAuth.currentUser?.uid !== uid) return;

    this._libraryUid = uid;

    const favoritesRef = this.libraryCollection(uid, 'favorites');
    const historyRef = this.libraryCollection(uid, 'history');

    const listen = (ref, type, apply) => new Promise((resolve, reject) => {
      let initialized = false;

      const unsubscribe = ref.onSnapshot(
        { includeMetadataChanges: true },
        snapshot => {
          if (version !== this._libraryVersion ||
              firebaseAuth.currentUser?.uid !== uid) {
            resolve();
            return;
          }

          // รอข้อมูลจากเซิร์ฟเวอร์สำหรับการโหลดครั้งแรก
          if (!initialized && snapshot.metadata.fromCache) return;

          apply(snapshot);
          this.notifyLibraryChanged(type);

          if (!initialized) {
            initialized = true;
            resolve();
          }
        },
        error => {
          if (version !== this._libraryVersion) {
            resolve();
            return;
          }

          this._libraryError = error;
          console.error('Library sync:', error);
          this.stopLibrarySync();
          this._libraryError = error;
          this.notifyLibraryChanged();
          reject(error);
        }
      );

      this._libraryListeners.push(unsubscribe);
    });

    await Promise.all([
      listen(favoritesRef, 'favorites', snapshot => {
        this._favoritesCache = snapshot.docs
          .map(doc => doc.data().book_id)
          .filter(id => id != null)
          .map(String);
      }),

      listen(
        historyRef.orderBy('timestamp', 'desc').limit(100),
        'history',
        snapshot => {
          this._historyCache = snapshot.docs.map(doc => doc.data());
        }
      )
    ]);
  },

  // รอให้ Firebase และข้อมูลบัญชีพร้อม
  async waitForLibrarySync() {
    const user = await this.getLibraryAuthUser();
    if (!user) return null;

    if (this._libraryReady) {
      await this._libraryReady;
    }

    if (this._libraryUid !== user.uid ||
        this._libraryError) {
      throw new Error('LIBRARY_SYNC_UNAVAILABLE');
    }

    return user;
  },

  // ========================================
  // Favorites
  // ========================================

  getFavorites() {
    const user = firebaseAuth.currentUser;

    if (!user || user.isAnonymous ||
        this._libraryUid !== user.uid) return [];

    return [...this._favoritesCache];
  },

  isFavorite(bookId) {
    return this.getFavorites().includes(String(bookId));
  },

  async toggleFavorite(bookId) {
    try {
      const user = await this.requireFirebaseUser();
      await this.waitForLibrarySync();

      const id = String(bookId);
      const ref = this.libraryCollection(user.uid, 'favorites')
        .doc(this.libraryDocumentId(id));

      const isFavorite = await firebaseDb.runTransaction(
        async transaction => {
          const snapshot = await transaction.get(ref);

          if (firebaseAuth.currentUser?.uid !== user.uid) {
            throw new Error('SESSION_CHANGED');
          }

          if (snapshot.exists) {
            transaction.delete(ref);
            return false;
          }

          transaction.set(ref, {
            book_id: id,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });

          return true;
        }
      );

      if (this._libraryUid === user.uid) {
        this._favoritesCache = this._favoritesCache.filter(
          item => item !== id
        );
        if (isFavorite) this._favoritesCache.push(id);
        this.notifyLibraryChanged('favorites');
      }

      return { success: true, isFavorite };

    } catch (error) {
      console.error('Toggle favorite:', error);

      const messages = {
        AUTH_REQUIRED: 'กรุณาเข้าสู่ระบบก่อนกดถูกใจหนังสือ',
        ACCOUNT_BLOCKED: 'บัญชีของคุณถูกระงับการใช้งาน',
        SESSION_CHANGED: 'บัญชีมีการเปลี่ยนแปลง กรุณาลองใหม่'
      };

      return {
        success: false,
        message: messages[error.message]
          || 'ไม่สามารถบันทึกรายการโปรดได้ กรุณาลองใหม่'
      };
    }
  },

  async removeFavorite(bookId) {
    const user = await this.requireFirebaseUser();
    await this.waitForLibrarySync();

    const id = String(bookId);
    await this.libraryCollection(user.uid, 'favorites')
      .doc(this.libraryDocumentId(id)).delete();

    if (this._libraryUid === user.uid) {
      this._favoritesCache = this._favoritesCache.filter(
        item => item !== id
      );
      this.notifyLibraryChanged('favorites');
    }
  },

  async clearFavorites() {
    await this.clearLibraryCollection('favorites');
  },

  // ========================================
  // Reading History
  // ========================================

  getHistory() {
    const user = firebaseAuth.currentUser;

    if (!user || user.isAnonymous) {
      return this.readLocalList(
        `${this.HISTORY_STORAGE_KEY}_guest`
      );
    }

    if (this._libraryUid !== user.uid) return [];

    return [...this._historyCache];
  },

  async addToHistory(book, status = 'read') {
    try {
      const record = this.createHistoryRecord(book, status);
      const user = await this.getLibraryAuthUser();

      // Guest ใช้ข้อมูลเฉพาะเครื่องเหมือนเดิม
      if (!user) {
        const key = `${this.HISTORY_STORAGE_KEY}_guest`;
        let history = this.readLocalList(key);

        history = history.filter(item =>
          String(item.book_id ?? item.id) !== record.book_id
        );

        history.unshift(record);
        localStorage.setItem(key, JSON.stringify(history.slice(0, 100)));
        this.notifyLibraryChanged('history');
        return true;
      }

      const verified = await this.requireFirebaseUser();
      await this.waitForLibrarySync();

      if (verified.uid !== user.uid ||
          firebaseAuth.currentUser?.uid !== user.uid) {
        throw new Error('SESSION_CHANGED');
      }

      await this.libraryCollection(user.uid, 'history')
        .doc(this.libraryDocumentId(record.book_id))
        .set(record);

      return true;

    } catch (error) {
      console.error('Save reading history:', error);

      if (typeof showToast === 'function') {
        showToast('ไม่สามารถบันทึกประวัติการอ่านได้', 'error');
      }

      return false;
    }
  },

  async removeHistory(bookId) {
    const user = await this.getLibraryAuthUser();
    const id = String(bookId);

    if (!user) {
      const key = `${this.HISTORY_STORAGE_KEY}_guest`;
      const history = this.readLocalList(key).filter(item =>
        String(item.book_id ?? item.id) !== id
      );

      localStorage.setItem(key, JSON.stringify(history));
      this.notifyLibraryChanged('history');
      return;
    }

    const verified = await this.requireFirebaseUser();
    await this.waitForLibrarySync();

    if (verified.uid !== user.uid) throw new Error('SESSION_CHANGED');

    await this.libraryCollection(user.uid, 'history')
      .doc(this.libraryDocumentId(id)).delete();
  },

  async clearHistory() {
    const user = await this.getLibraryAuthUser();

    if (!user) {
      localStorage.removeItem(`${this.HISTORY_STORAGE_KEY}_guest`);
      this.notifyLibraryChanged('history');
      return;
    }

    await this.clearLibraryCollection('history');
  },

  // ล้างข้อมูลออนไลน์ครั้งละไม่เกิน 400 Documents
  async clearLibraryCollection(name) {
    if (!['favorites', 'history'].includes(name)) {
      throw new Error('INVALID_COLLECTION');
    }

    const user = await this.requireFirebaseUser();
    await this.waitForLibrarySync();

    const ref = this.libraryCollection(user.uid, name);
    const snapshot = await ref.get({ source: 'server' });

    for (let i = 0; i < snapshot.docs.length; i += 400) {
      if (firebaseAuth.currentUser?.uid !== user.uid) {
        throw new Error('SESSION_CHANGED');
      }

      const batch = firebaseDb.batch();

      snapshot.docs.slice(i, i + 400).forEach(doc => {
        batch.delete(doc.ref);
      });

      await batch.commit();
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
    const d = new Date(dateObj.getTime() + 7 * 3600000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  },

  getHourSlot(dateObj = new Date()) {
    const h = new Date(dateObj.getTime() + 7 * 3600000).getUTCHours();
    if (h < 10) return '08:00';
    if (h < 12) return '10:00';
    if (h < 14) return '12:00';
    if (h < 16) return '14:00';
    if (h < 18) return '16:00';
    if (h < 20) return '18:00';
    return '20:00';
  },

  async trackingIdentity() {
  const member = await new Promise((resolve, reject) => {
    const unsubscribe = firebaseAuth.onAuthStateChanged(
      user => {
        unsubscribe();
        resolve(user);
      },
      reject
    );
  });

  if (member && !member.isAnonymous) {
    const snapshot = await firebaseDb
      .collection('users')
      .doc(member.uid)
      .get({ source: 'server' });

    if (!snapshot.exists) return null;

    const profile = snapshot.data();

    if (
      profile.isBlocked === true
      || !['member', 'admin'].includes(profile.role)
    ) {
      return null;
    }

    if (firebaseAuth.currentUser?.uid !== member.uid) {
      return null;
    }

    return {
      db: firebaseDb,
      uid: member.uid,
      type: profile.role === 'admin' ? 'admin' : 'member',
      profile
    };
  }

  if (!this._guestPromise) {
    this._guestPromise = (async () => {
      const app = firebase.apps.find(
        app => app.name === 'quickpickTracking'
      ) || firebase.initializeApp(
        firebaseConfig,
        'quickpickTracking'
      );

      const auth = app.auth();

      const current = await new Promise((resolve, reject) => {
        const unsubscribe = auth.onAuthStateChanged(
          user => {
            unsubscribe();
            resolve(user);
          },
          reject
        );
      });

      const user = current
        || (await auth.signInAnonymously()).user;

      return {
        db: app.firestore(),
        uid: user.uid,
        type: 'guest',
        profile: {}
      };
    })().catch(err => {
      this._guestPromise = null;
      throw err;
    });
  }

  return this._guestPromise;
},

  async writeTracking(kind, identity, data) {
    const { db, uid } = identity;
    const guard = db.collection(kind + '_guards').doc(uid);
    const log = db.collection(kind).doc();
    const cooldown = kind === 'visit_logs' ? 1800000 : 10000;
    const stamp = firebase.firestore.FieldValue.serverTimestamp();
    return db.runTransaction(async tx => {
      const old = await tx.get(guard);
      if (old.exists && Date.now() - old.data().lastAt.toMillis() < cooldown) return false;
      tx.set(guard, { lastAt: stamp, logId: log.id });
      tx.set(log, { ...data, accountKey: uid, createdAt: stamp, trackingVersion: 2 });
      return true;
    });
  },

  _visitBusy: false,
  _lastGuestTrackingUid: null,

  touchSession() {
    if (!this.isHomePage() || this._visitBusy) return;
    const user = firebaseAuth.currentUser;
    const uid = user && !user.isAnonymous ? user.uid : this._lastGuestTrackingUid;
    const last = uid ? Number(localStorage.getItem(`quickpick_session_activity_v2_${uid}`) || 0) : 0;
    if (!last || Date.now() - last >= 1800000) this.recordVisit();
  },

  async recordVisit() {
    if (!this.isHomePage() || this._visitBusy) return;
    this._visitBusy = true;
    try {
      const identity = await this.trackingIdentity();
      if (!identity) return;
      if (identity.type === 'guest') this._lastGuestTrackingUid = identity.uid;
      const key = `quickpick_session_activity_v2_${identity.uid}`;
      // ให้ Firestore guard ตัดสินเมื่อเปิดหน้าใหม่ เพื่อรองรับการรีเซ็ตสถิติ
      const params = new URLSearchParams(location.search);
      const qr = params.get('source') === 'qr' || params.has('qr') || params.has('loc');
      const p = identity.profile;
      const written = await this.writeTracking('visit_logs', identity, {
        accountType: identity.type,
        uid: identity.type === 'guest' ? null : identity.uid,
        username: identity.type === 'guest' ? 'guest' : (p.username ?? 'guest'),
        displayName: identity.type === 'guest' ? 'ผู้เยี่ยมชมทั่วไป (Guest)' : (p.name ?? p.username ?? 'สมาชิก'),
        source: qr ? 'QR Code' : 'เปิดหน้าหลัก (index.html)'
      });
      if (written) localStorage.setItem(key, String(Date.now()));
    } catch (err) {
      console.error('Visit tracking:', err);
    } finally {
      this._visitBusy = false;
    }
  },

  async recordOpacClick(bookTitle = '') {
    try {
      const identity = await this.trackingIdentity();
      if (!identity || identity.type === 'admin') return;
      await this.writeTracking('opac_clicks', identity, {
        bookTitle: String(bookTitle || 'นวนิยาย').slice(0, 500),
        uid: identity.type === 'member' ? identity.uid : null,
        displayName: identity.type === 'guest' ? 'ผู้เยี่ยมชมทั่วไป (Guest)' : (identity.profile.name ?? identity.profile.username ?? 'สมาชิก')
      });
    } catch (err) { console.error('OPAC tracking:', err); }
  },

  async addRating(score, feedbackText = '') {
    const user = await this.requireFirebaseUser();
    const profile = await firebaseDb.collection('users').doc(user.uid).get();
    if (!profile.exists || profile.data().role !== 'member') throw new Error('AUTH_REQUIRED');
    const text = String(feedbackText).trim();
    if (text.length > 500) throw new Error('FEEDBACK_TOO_LONG');
    if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error('INVALID_SCORE');
    const monthKey = this.getMonthKey();
    const ref = firebaseDb.collection('feedbacks').doc(user.uid + '_' + monthKey);
    return firebaseDb.runTransaction(async tx => {
      if ((await tx.get(ref)).exists) throw new Error('ALREADY_RATED');
      const payload = { score, text, type: 'service', uid: user.uid, monthKey,
        author: profile.data().name || profile.data().username || 'สมาชิก',
        createdAt: firebase.firestore.FieldValue.serverTimestamp() };
      tx.set(ref, payload);
      return payload;
    });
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
    const allVisits = visitsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const visits = allVisits.filter(v => v.accountType !== 'admin');
    const adminVisits = allVisits.filter(v => v.accountType === 'admin');

    const opacClicks = opacSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // นับเฉพาะความพึงพอใจบริการ (แยกคะแนนรีวิวหนังสือออก)
    const feedbacks = feedbacksSnap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(f => f.type !== 'book');

    const totalScore = feedbacks.reduce((sum, f) => sum + (Number(f.score) || 0), 0);
    const avgRating = feedbacks.length > 0 ? (totalScore / feedbacks.length) : 0;

    return {
      visits,
      adminVisits,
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
    if (
      typeof firebaseAuth === 'undefined'
      || !firebaseAuth
      || typeof firebaseDb === 'undefined'
      || !firebaseDb
    ) {
      throw new Error('FIREBASE_UNAVAILABLE');
    }

    const user = await new Promise((resolve, reject) => {
      const unsubscribe = firebaseAuth.onAuthStateChanged(
        current => {
          unsubscribe();
          resolve(current);
        },
        reject
      );
    });

    if (!user || user.isAnonymous) {
      throw new Error('AUTH_REQUIRED');
    }

    const snapshot = await firebaseDb
      .collection('users')
      .doc(user.uid)
      .get({ source: 'server' });

    if (!snapshot.exists) {
      this.logout();
      throw new Error('PROFILE_NOT_FOUND');
    }

    const pending = await firebaseDb.collection('account_deletions').doc(user.uid).get({ source: 'server' });
    if (pending.exists) throw new Error('ACCOUNT_DELETION_PENDING');

    if (snapshot.data().isBlocked === true) {
      this.logout();

      if (typeof forceBlockedLogout === 'function') {
        await forceBlockedLogout(user.uid);
      } else {
        await firebaseAuth.signOut();
      }

      throw new Error('ACCOUNT_BLOCKED');
    }

    if (firebaseAuth.currentUser?.uid !== user.uid) {
      throw new Error('AUTH_REQUIRED');
    }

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
      const uid = data.anonymous === true ? 'anonymous:' + doc.id : (data.userId || data.uid);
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
    const userId = data.anonymous === true ? 'anonymous:' + doc.id : (data.userId || data.uid);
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

// ========================================
// Initialize Personal Library Synchronization
// ========================================

if (
  typeof firebaseAuth !== 'undefined' &&
  firebaseAuth &&
  typeof firebaseDb !== 'undefined' &&
  firebaseDb
) {
  firebaseAuth.onAuthStateChanged(user => {
    AppState._libraryReady = AppState.startLibrarySync(user);

    AppState._libraryReady.catch(error => {
      console.error('Initialize library sync:', error);

      if (firebaseAuth.currentUser?.uid === user?.uid) {
        AppState._libraryError = error;
        AppState.notifyLibraryChanged();
      }
    });
  });
}