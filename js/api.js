/**
 * Quick-Pick Automated Book
 * Google Sheets API & Firebase Authorization (Optimized with Caching)
 */

// ==================== API CONFIGURATION ====================
const APPS_SCRIPT_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbzlOcqnlHn2OgI_9QnCL7suabn_5-srzQEFd1mbCPsxsEauGb3DMVusRbqtLL3eNiU/exec';

const CACHE_CONFIG = {
  PUBLIC_KEY: 'quickpick_books_cache',
  PUBLIC_TIME_KEY: 'quickpick_books_cache_time',
  ADMIN_KEY: 'quick_pick_admin_books_cache',
  ADMIN_TIME_KEY: 'quick_pick_admin_books_cache_time',
  PUBLIC_TTL_MS: 5 * 60 * 1000, // 5 นาที (ข้อมูลหน้าเว็บทั่วไป)
  // ไม่เก็บ cache ข้อมูลแอดมินใน storage
};

// ==================== BOOK API ====================
const BookAPI = {
  _inflightPublicFetch: null,
  _inflightAdminFetch: null,
  _cacheGeneration: 0,
  _adminEpoch: 0,
  _adminUid: null,

  // Normalize Book Data
  normalizeBooks(data) {
    if (!Array.isArray(data)) {
      throw new Error('รูปแบบข้อมูลหนังสือไม่ถูกต้อง');
    }
    return data.map(book => ({
      ...book,
      book_id: String(book.book_id ?? book.id ?? ''),
      read_time: Number(book.read_time) || 1,
      status: String(book.status ?? '').trim().toLowerCase(),
      is_hidden_gem: ['true', '1', 'yes'].includes(
        String(book.is_hidden_gem).toLowerCase()
      )
    }));
  },

  // Parse API Response
  async parseResponse(response) {
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`เชื่อมต่อ API ไม่สำเร็จ (${response.status})`);
    }
    let result;
    try {
      result = JSON.parse(text);
    } catch {
      throw new Error('ข้อมูลจาก Google Apps Script ไม่ใช่ JSON');
    }
    if (!result || result.status !== 'success') {
      throw new Error(result?.message || 'API ทำงานไม่สำเร็จ');
    }
    return result;
  },

  // Timeout covers both response headers and body.
  async request(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      return await this.parseResponse(response);
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('การเชื่อมต่อ API หมดเวลา กรุณาลองใหม่');
      throw error;
    } finally { clearTimeout(timer); }
  },

  // Get Firebase Authenticated User
  async getAuthUser() {
    if (typeof firebaseAuth === 'undefined' || !firebaseAuth) {
      throw new Error('Firebase ยังไม่พร้อมใช้งาน');
    }
    if (firebaseAuth.currentUser) {
      return firebaseAuth.currentUser;
    }
    return new Promise((resolve, reject) => {
      let unsubscribe = null;
      unsubscribe = firebaseAuth.onAuthStateChanged(user => {
        if (unsubscribe) unsubscribe();
        if (user) {
          resolve(user);
        } else {
          reject(new Error('กรุณาเข้าสู่ระบบผู้ดูแล'));
        }
      }, reject);
    });
  },

  // Send Authorized POST Request
  async postAction(payload) {
    const user = await this.getAuthUser();
    const profile = await firebaseDb.collection('users').doc(user.uid).get({source: 'server'});
    if (!profile.exists || profile.data().role !== 'admin' || profile.data().isBlocked === true) throw new Error('เฉพาะแอดมินเท่านั้น');
    const idToken = await user.getIdToken();
    if (user.isAnonymous || firebaseAuth.currentUser?.uid !== user.uid) throw new Error('กรุณาเข้าสู่ระบบผู้ดูแล');
    return await this.request(APPS_SCRIPT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        ...payload,
        idToken
      }),
      redirect: 'follow',
      cache: 'no-store'
    });
  },

  // อ่าน Cache จาก Storage
  _readCache(storage, dataKey, timeKey) {
    try {
      const raw = storage.getItem(dataKey);
      const time = Number(storage.getItem(timeKey) || 0);
      if (!raw) return null;
      return {
        data: JSON.parse(raw),
        age: Date.now() - time
      };
    } catch {
      return null;
    }
  },

  // บันทึก Cache ลง Storage
  _writeCache(storage, dataKey, timeKey, data) {
    try {
      storage.setItem(dataKey, JSON.stringify(data));
      storage.setItem(timeKey, String(Date.now()));
    } catch (error) {
      console.warn('ไม่สามารถบันทึก Cache:', error);
    }
  },

  // Fetch Published Books (กันยิงซ้อนด้วย _inflightPublicFetch)
  async fetchFromServer() {
    if (this._inflightPublicFetch) {
      return this._inflightPublicFetch;
    }

    const generation = this._cacheGeneration;
    const pending = (async () => {
      try {
        const url = new URL(APPS_SCRIPT_ENDPOINT);
        url.searchParams.set('_t', String(Date.now()));
        const result = await this.request(url.href, {
          method: 'GET',
          cache: 'no-store',
          redirect: 'follow'
        });
        const normalized = this.normalizeBooks(result.data).filter(book => book.status === 'active');
        if (generation !== this._cacheGeneration) return this.fetchFromServer();

        // เก็บลง localStorage ไว้ใช้รอบหน้า
        this._writeCache(
          localStorage,
          CACHE_CONFIG.PUBLIC_KEY,
          CACHE_CONFIG.PUBLIC_TIME_KEY,
          normalized
        );
        return normalized;
      } finally {
        if (this._inflightPublicFetch === pending) this._inflightPublicFetch = null;
      }
    })();
    this._inflightPublicFetch = pending;
    return pending;
  },

  // Get Public Books (cache fresh for 5 minutes; await refresh when expired)
  async getAllBooks(options = {}) {
    if (options.admin === true) {
      return await this.getAdminBooks(options);
    }

    if (options.forceRefresh !== true) {
      const cached = this._readCache(
        localStorage,
        CACHE_CONFIG.PUBLIC_KEY,
        CACHE_CONFIG.PUBLIC_TIME_KEY
      );

      if (cached && Array.isArray(cached.data) && cached.age >= 0 && cached.age <= CACHE_CONFIG.PUBLIC_TTL_MS) {
        return this.normalizeBooks(cached.data).filter(book => book.status === 'active');
      }
    }

    return await this.fetchFromServer();
  },

  // Admin: always validate with server; no persisted privileged cache.
  async getAdminBooks(options = {}) {
    const user = await this.getAuthUser();
    if (user.isAnonymous) throw new Error('กรุณาเข้าสู่ระบบผู้ดูแล');
    if (this._adminUid !== user.uid) {
      this.clearAdminCache();
      this._adminUid = user.uid;
    }
    if (this._inflightAdminFetch && !options.forceRefresh) return this._inflightAdminFetch;
    if (options.forceRefresh) this._adminEpoch++;
    const epoch = this._adminEpoch;
    const pending = (async () => {
      try {
        const result = await this.postAction({ action: 'list' });
        if (firebaseAuth.currentUser?.uid !== user.uid || epoch !== this._adminEpoch) throw new Error('บัญชีหรือข้อมูลเปลี่ยนแปลง กรุณาโหลดใหม่');
        return this.normalizeBooks(result.data);
      } finally {
        if (this._inflightAdminFetch === pending) this._inflightAdminFetch = null;
      }
    })();
    this._inflightAdminFetch = pending;
    return pending;
  },

  clearAdminCache() {
    this._adminEpoch++;
    this._adminUid = null;
    this._inflightAdminFetch = null;
    try {
      sessionStorage.removeItem(CACHE_CONFIG.ADMIN_KEY);
      sessionStorage.removeItem(CACHE_CONFIG.ADMIN_TIME_KEY);
    } catch { /* storage unavailable */ }
  },

  // Create Book
  async createBook(bookData) {
    try {
      const result = await this.postAction({
        action: 'create',
        data: bookData
      });
      this.clearCache();
      return result;
    } catch (error) {
      console.error('Create book failed:', error);
      return {
        status: 'error',
        message: error.message
      };
    }
  },

  // Update Book
  async updateBook(bookId, bookData) {
    try {
      if (!bookId) {
        throw new Error('ไม่พบรหัสหนังสือ');
      }
      const result = await this.postAction({
        action: 'update',
        id: bookId,
        data: bookData
      });
      this.clearCache();
      return result;
    } catch (error) {
      console.error('Update book failed:', error);
      return {
        status: 'error',
        message: error.message
      };
    }
  },

  // Delete Book
  async deleteBook(bookId) {
    try {
      if (!bookId) {
        throw new Error('ไม่พบรหัสหนังสือ');
      }
      const result = await this.postAction({
        action: 'delete',
        id: bookId
      });
      this.clearCache();
      return result;
    } catch (error) {
      console.error('Delete book failed:', error);
      return {
        status: 'error',
        message: error.message
      };
    }
  },

  // Toggle Book Status
  async toggleBookStatus(bookId, currentStatus) {
    const newStatus = currentStatus === 'active' ||
      currentStatus === true ? 'inactive' : 'active';
    return await this.updateBook(bookId, {
      status: newStatus
    });
  },

  // Refresh Books (บังคับดึงใหม่จาก Server)
  async refreshBooks() {
    this.clearCache();
    return await this.fetchFromServer();
  },

  // Clear All Cache
  clearCache() {
    this._cacheGeneration++;
    this._inflightPublicFetch = null;
    this.clearAdminCache();
    try {
      localStorage.removeItem(CACHE_CONFIG.PUBLIC_KEY);
      localStorage.removeItem(CACHE_CONFIG.PUBLIC_TIME_KEY);
      sessionStorage.removeItem(CACHE_CONFIG.ADMIN_KEY);
      sessionStorage.removeItem(CACHE_CONFIG.ADMIN_TIME_KEY);
    } catch (error) {
      console.warn('ไม่สามารถล้าง Cache:', error);
    }
  }
};
// Discard old privileged cache and in-flight results on account change.
BookAPI.clearAdminCache();
if (typeof firebaseAuth !== 'undefined' && firebaseAuth) {
  firebaseAuth.onAuthStateChanged(user => {
    if (BookAPI._adminUid !== (user?.uid || null)) BookAPI.clearAdminCache();
  });
}
window.addEventListener('storage', event => {
  if (event.key === CACHE_CONFIG.PUBLIC_KEY && event.newValue === null) {
    BookAPI._cacheGeneration++;
    BookAPI._inflightPublicFetch = null;
  }
});
