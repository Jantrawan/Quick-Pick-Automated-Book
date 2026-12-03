/**
 * Quick-Pick Automated Book
 * Google Sheets API & Firebase Authorization
 */

// ==================== API CONFIGURATION ====================
const APPS_SCRIPT_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbzlOcqnlHn2OgI_9QnCL7suabn_5-srzQEFd1mbCPsxsEauGb3DMVusRbqtLL3eNiU/exec';

// ==================== BOOK API ====================
const BookAPI = {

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

  // Fetch Published Books
  async fetchFromServer() {
    const url = new URL(APPS_SCRIPT_ENDPOINT);
    url.searchParams.set('_t', String(Date.now()));
    const response = await fetch(url.href, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow'
    });
    const result = await this.parseResponse(response);
    return this.normalizeBooks(result.data);
  },

  // Get Public Books
  async getAllBooks(options = {}) {
    if (options.admin === true) {
      return await this.getAdminBooks();
    }
    return await this.fetchFromServer();
  },

  // Get All Books for Admin
  async getAdminBooks() {
    const result = await this.postAction({
      action: 'list'
    });
    return this.normalizeBooks(result.data);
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

  // Refresh Books
  async refreshBooks() {
    return await this.fetchFromServer();
  },

  // Remove Legacy Cache
  clearCache() {
    try {
      localStorage.removeItem('quickpick_books_cache');
      localStorage.removeItem('quickpick_books_cache_time');
      sessionStorage.removeItem('quick_pick_admin_books_cache');
    } catch (error) {
      console.warn('ไม่สามารถล้าง Cache:', error);
    }
  }
};