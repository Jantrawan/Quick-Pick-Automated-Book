
/**
 * Quick-Pick Automated Book - API Service
 * Google Apps Script API Integration
 * Supports GET, CREATE, UPDATE, DELETE, CACHE and OFFLINE FALLBACK
 */

// ========================================
// CONFIGURATION
// ========================================

// ใช้ Web App URL จาก Deploy > Manage deployments
// ไม่ใช้ URL script.googleusercontent.com/macros/echo
const APPS_SCRIPT_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbzlOcqnlHn2OgI_9QnCL7suabn_5-srzQEFd1mbCPsxsEauGb3DMVusRbqtLL3eNiU/exec';

// ต้องตรงกับ SECRET_TOKEN ใน Google Apps Script
const API_TOKEN = '020420jwf555';

const LOCAL_STORAGE_KEY = 'quickpick_books_cache';
const CACHE_TIME_KEY = 'quickpick_books_cache_time';
const CACHE_DURATION = 5 * 60 * 1000;

// ========================================
// API HELPERS
// ========================================

const BookAPI = {

  /**
   * Normalize book data
   */
  normalizeBooks(data) {
    if (!Array.isArray(data)) {
      throw new Error('รูปแบบข้อมูลหนังสือไม่ถูกต้อง');
    }

    return data.map(book => {
      const item = { ...book };

      item.book_id = String(item.book_id || item.id || '');

      if (item.read_time !== '' &&
          item.read_time !== null &&
          item.read_time !== undefined) {
        const parsed = parseInt(item.read_time, 10);
        item.read_time = Number.isNaN(parsed) ? item.read_time : parsed;
      }

      if (!item.status) {
        item.status = 'active';
      }

      return item;
    });
  },

  /**
   * Parse JSON safely
   */
  async parseResponse(response) {
    const text = await response.text();

    if (!response.ok) {
      throw new Error(
        `HTTP Error ${response.status}: ${text.substring(0, 200)}`
      );
    }

    let result;

    try {
      result = JSON.parse(text);
    } catch (error) {
      throw new Error(
        'ไม่สามารถแปลงข้อมูลจาก Apps Script เป็น JSON ได้: ' +
        text.substring(0, 200)
      );
    }

    if (!result || typeof result !== 'object') {
      throw new Error('รูปแบบ API Response ไม่ถูกต้อง');
    }

    return result;
  },

  /**
   * Send POST request
   */
  async postAction(payload) {
    const response = await fetch(APPS_SCRIPT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        token: API_TOKEN,
        ...payload
      }),
      redirect: 'follow'
    });

    const result = await this.parseResponse(response);

    if (result.status !== 'success') {
      throw new Error(
        result.message || 'Apps Script ไม่สามารถดำเนินการได้'
      );
    }

    return result;
  },

  /**
   * Save cache
   */
  saveCache(books) {
    try {
      localStorage.setItem(
        LOCAL_STORAGE_KEY,
        JSON.stringify(books)
      );

      localStorage.setItem(
        CACHE_TIME_KEY,
        String(Date.now())
      );
    } catch (error) {
      console.warn('Cannot save book cache:', error);
    }
  },

  /**
   * Read cache
   */
  getCache() {
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);

      if (!cached) return null;

      const books = JSON.parse(cached);

      if (!Array.isArray(books)) return null;

      return books;
    } catch (error) {
      console.warn('Cache read error:', error);
      return null;
    }
  },

  /**
   * Check cache expiration
   */
  isCacheFresh() {
    try {
      const time = Number(
        localStorage.getItem(CACHE_TIME_KEY)
      );

      return time > 0 &&
        Date.now() - time < CACHE_DURATION;
    } catch (error) {
      return false;
    }
  },

  /**
   * Fetch fresh data from Apps Script
   */
  async fetchFromServer() {
    const url = APPS_SCRIPT_ENDPOINT +
      (APPS_SCRIPT_ENDPOINT.includes('?') ? '&' : '?') +
      '_t=' + Date.now();

    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow'
    });

    const result = await this.parseResponse(response);

    if (result.status !== 'success') {
      throw new Error(
        result.message || 'ไม่สามารถโหลดข้อมูลจาก Google Sheets ได้'
      );
    }

    const books = this.normalizeBooks(result.data);

    // Empty array is valid data too
    this.saveCache(books);

    return books;
  },

  // ========================================
  // GET ALL BOOKS
  // ========================================

  /**
   * Load all books
   *
   * 1. Fresh cache when allowed
   * 2. Apps Script live API
   * 3. Existing localStorage cache
   * 4. window.INITIAL_BOOKS
   * 5. books_initial.json
   */

  async getAllBooks(options = {}) {
    const forceRefresh = options.forceRefresh === true;

    // Strategy 1: Fresh cache
    if (!forceRefresh && this.isCacheFresh()) {
      const cached = this.getCache();

      if (cached !== null) {
        return this.normalizeBooks(cached);
      }
    }

    // Strategy 2: Live Apps Script API
    try {
      return await this.fetchFromServer();
    } catch (error) {
      console.warn('Apps Script GET failed:', error);
    }

    // Strategy 3: Existing cache
    const cached = this.getCache();

    if (cached !== null) {
      return this.normalizeBooks(cached);
    }

    // Strategy 4: Embedded data
    if (
      typeof window !== 'undefined' &&
      Array.isArray(window.INITIAL_BOOKS)
    ) {
      const books = this.normalizeBooks(window.INITIAL_BOOKS);
      this.saveCache(books);
      return books;
    }

    // Strategy 5: Local JSON
    try {
      const response = await fetch('books_initial.json', {
        cache: 'no-store'
      });

      if (response.ok) {
        const data = await response.json();

        if (Array.isArray(data.data)) {
          const books = this.normalizeBooks(data.data);
          this.saveCache(books);
          return books;
        }
      }
    } catch (error) {
      console.warn('Local JSON fallback failed:', error);
    }

    return [];
  },

  // ========================================
  // CREATE BOOK
  // ========================================

  async createBook(bookData) {
    const bookId = bookData.book_id ||
      bookData.id ||
      ('BK_' + Date.now());

    // Apps Script expects fields at the top level
    const payload = {
      ...bookData,
      action: 'create',
      book_id: bookId
    };

    try {
      const result = await this.postAction(payload);

      // Use ID returned by Apps Script
      const savedId = result.book_id || bookId;

      // Refresh server data after successful creation
      try {
        await this.fetchFromServer();
      } catch (refreshError) {
        console.warn('Refresh after create failed:', refreshError);

        const cached = this.getCache() || [];
        const newBook = {
          ...bookData,
          book_id: savedId,
          status: bookData.status || 'active'
        };

        if (!cached.some(b => b.book_id === savedId)) {
          cached.unshift(newBook);
        }

        this.saveCache(cached);
      }

      return {
        ...result,
        book_id: savedId
      };

    } catch (error) {
      console.error('Create book failed:', error);

      return {
        status: 'error',
        message: error.message || 'เพิ่มหนังสือไม่สำเร็จ'
      };
    }
  },

  // ========================================
  // UPDATE BOOK
  // ========================================

  async updateBook(bookId, bookData) {
    if (!bookId) {
      return {
        status: 'error',
        message: 'ไม่พบรหัสหนังสือ'
      };
    }

    const payload = {
      ...bookData,
      action: 'update',
      id: bookId
    };

    try {
      const result = await this.postAction(payload);

      // Refresh after successful update
      try {
        await this.fetchFromServer();
      } catch (refreshError) {
        console.warn('Refresh after update failed:', refreshError);

        const cached = this.getCache();

        if (cached !== null) {
          const updated = cached.map(book => {
            if (String(book.book_id) === String(bookId)) {
              return {
                ...book,
                ...bookData,
                book_id: book.book_id
              };
            }

            return book;
          });

          this.saveCache(updated);
        }
      }

      return result;

    } catch (error) {
      console.error('Update book failed:', error);

      return {
        status: 'error',
        message: error.message || 'แก้ไขหนังสือไม่สำเร็จ'
      };
    }
  },

  // ========================================
  // DELETE BOOK
  // ========================================

  async deleteBook(bookId) {
    if (!bookId) {
      return {
        status: 'error',
        message: 'ไม่พบรหัสหนังสือ'
      };
    }

    try {
      const result = await this.postAction({
        action: 'delete',
        id: bookId
      });

      // Refresh after successful deletion
      try {
        await this.fetchFromServer();
      } catch (refreshError) {
        console.warn('Refresh after delete failed:', refreshError);

        const cached = this.getCache();

        if (cached !== null) {
          const updated = cached.filter(
            book => String(book.book_id) !== String(bookId)
          );

          this.saveCache(updated);
        }
      }

      return result;

    } catch (error) {
      console.error('Delete book failed:', error);

      return {
        status: 'error',
        message: error.message || 'ลบหนังสือไม่สำเร็จ'
      };
    }
  },

  // ========================================
  // TOGGLE STATUS
  // ========================================

  async toggleBookStatus(bookId, currentStatus) {
    const newStatus =
      (currentStatus === 'active' || currentStatus === true)
        ? 'inactive'
        : 'active';

    return await this.updateBook(bookId, {
      status: newStatus
    });
  },

  // ========================================
  // MANUAL CACHE CONTROL
  // ========================================

  async refreshBooks() {
    return await this.getAllBooks({
      forceRefresh: true
    });
  },

  clearCache() {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    localStorage.removeItem(CACHE_TIME_KEY);
  }
};
