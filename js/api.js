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
  ADMIN_TTL_MS: 2 * 60 * 1000   // 2 นาที (ข้อมูลหน้าแอดมิน)
};

// ==================== BOOK API ====================
const BookAPI = {
  _inflightPublicFetch: null,
  _inflightAdminFetch: null,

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
    const idToken = await user.getIdToken();
    const response = await fetch(APPS_SCRIPT_ENDPOINT, {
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
    return await this.parseResponse(response);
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

    this._inflightPublicFetch = (async () => {
      try {
        const url = new URL(APPS_SCRIPT_ENDPOINT);
        url.searchParams.set('_t', String(Date.now()));
        const response = await fetch(url.href, {
          method: 'GET',
          cache: 'no-store',
          redirect: 'follow'
        });
        const result = await this.parseResponse(response);
        const normalized = this.normalizeBooks(result.data);

        // เก็บลง localStorage ไว้ใช้รอบหน้า
        this._writeCache(
          localStorage,
          CACHE_CONFIG.PUBLIC_KEY,
          CACHE_CONFIG.PUBLIC_TIME_KEY,
          normalized
        );
        return normalized;
      } finally {
        this._inflightPublicFetch = null;
      }
    })();

    return this._inflightPublicFetch;
  },

  // Get Public Books (โหลดไวด้วย Stale-While-Revalidate)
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

      if (cached && Array.isArray(cached.data) && cached.data.length > 0) {
        // ถ้า Cache เก่ากว่า 5 นาที ให้แอบดึงใหม่เบื้องหลัง โดยคืนค่าเก่าไปแสดงทันที
        if (cached.age > CACHE_CONFIG.PUBLIC_TTL_MS) {
          this.fetchFromServer().catch(err =>
            console.warn('Background refresh failed:', err)
          );
        }
        return cached.data;
      }
    }

    return await this.fetchFromServer();
  },

  // Get All Books for Admin (มี Cache 2 นาทีใน sessionStorage)
  async getAdminBooks(options = {}) {
    if (options.forceRefresh !== true) {
      const cached = this._readCache(
        sessionStorage,
        CACHE_CONFIG.ADMIN_KEY,
        CACHE_CONFIG.ADMIN_TIME_KEY
      );
      if (cached && cached.age <= CACHE_CONFIG.ADMIN_TTL_MS) {
        return cached.data;
      }
    }

    if (this._inflightAdminFetch) {
      return this._inflightAdminFetch;
    }

    this._inflightAdminFetch = (async () => {
      try {
        const result = await this.postAction({ action: 'list' });
        const normalized = this.normalizeBooks(result.data);
        this._writeCache(
          sessionStorage,
          CACHE_CONFIG.ADMIN_KEY,
          CACHE_CONFIG.ADMIN_TIME_KEY,
          normalized
        );
        return normalized;
      } finally {
        this._inflightAdminFetch = null;
      }
    })();

    return this._inflightAdminFetch;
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