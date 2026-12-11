/**
 * Quick-Pick Automated Book - Admin Dashboard Logic
 * Synced with Google Sheets via Google Apps Script API.
 */

// FIX: no hard-coded admin password.
let adminBooks = [];
let activeAdminTab = 'books'; // 'books', 'stats', 'comments'

document.addEventListener('DOMContentLoaded', async () => {
  checkAdminAuth();
});

/**
 * Verify Admin authentication
 */
// FIX: verify Firebase identity and protected Firestore role.
function checkAdminAuth() {
  if (!firebaseAuth || !firebaseDb) { showToast('Firebase ยังไม่พร้อม', 'error'); return; }
  firebaseAuth.onAuthStateChanged(async user => {
    if (!user) { AppState.setUser(null); showAdminLoginPrompt(); return; }
    try {
      const snap = await firebaseDb.collection('users').doc(user.uid).get();
      if (!snap.exists || snap.data().role !== 'admin') { showAdminLoginPrompt(); return; }
      const p = snap.data();
      if (p.isBlocked === true) { showAdminLoginPrompt(); return; }
      AppState.setUser({ uid: user.uid, username: p.username, name: p.name,
        email: user.email, avatar: user.photoURL, role: 'admin', isMainAdmin: p.isMainAdmin === true });
      renderNavbar();
      await initAdminDashboard();
    } catch (err) { console.error(err); showToast('ตรวจสอบสิทธิ์ไม่สำเร็จ', 'error'); }
  });
}
function showAdminLoginPrompt() {
  window.location.replace('admin-login.html');
}
/**
 * Initialize Dashboard layout and tabs
 */
async function initAdminDashboard() {
  const container = document.getElementById('adminAppRoot');
  if (!container) return;

  container.innerHTML = `
    <div class="admin-wrapper">
      <div class="admin-header">
        <div class="admin-title-group">
          <h1><i class="fi fi-rr-settings" style="color: var(--color-purple);"></i> ระบบจัดการหลังบ้าน (Admin)</h1>
          <p>จัดการข้อมูลหนังสือเชื่อม Google Sheets, ความคิดเห็น และสถิติการใช้งาน</p>
        </div>
        <div class="admin-top-actions">
          <a href="profile.html" class="btn-outline"><i class="fi fi-rr-user"></i> แก้ไขโปรไฟล์</a>
          <a href="index.html" class="btn-yellow"><i class="fi fi-rr-eye"></i> ดูหน้าเว็บจริง</a>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="admin-tabs">
        <button class="admin-tab-btn active" id="tabBtnBooks" onclick="switchAdminTab('books')">
          <i class="fi fi-rr-book-alt"></i> จัดการรายการหนังสือ
        </button>
        <button class="admin-tab-btn" id="tabBtnStats" onclick="switchAdminTab('stats')">
          <i class="fi fi-rr-chart-histogram"></i> สถิติการใช้งาน
        </button>
        <button class="admin-tab-btn" id="tabBtnComments" onclick="switchAdminTab('comments')">
          <i class="fi fi-rr-comment-alt"></i> จัดการความคิดเห็น
        </button>
      </div>

      <!-- Tab Content Area -->
      <div id="adminTabContent"></div>
    </div>
  `;

  await loadAdminBooks();
  renderCurrentTab();
}

function switchAdminTab(tab) {
  activeAdminTab = tab;
  document.getElementById('tabBtnBooks').classList.toggle('active', tab === 'books');
  document.getElementById('tabBtnStats').classList.toggle('active', tab === 'stats');
  document.getElementById('tabBtnComments').classList.toggle('active', tab === 'comments');
  renderCurrentTab();
}

function renderCurrentTab() {
  if (activeAdminTab === 'books') renderBooksTab();
  else if (activeAdminTab === 'stats') renderStatsTab();
  else if (activeAdminTab === 'comments') renderCommentsTab();
}

/**
 * Tab 1: Book Management
 */
async function loadAdminBooks() {
  try {
    adminBooks = await BookAPI.getAdminBooks();
  } catch (e) {
    console.error('Error loading admin books:', e);
  }
}

function renderBooksTab() {
  const content = document.getElementById('adminTabContent');
  if (!content) return;

  content.innerHTML = `
    <div class="admin-table-container">
      <div class="table-toolbar">
        <div style="font-size: 1.15rem; font-weight: 600;">
          รายการหนังสือทั้งหมด (${adminBooks.length} เล่ม)
        </div>
        <div style="display: flex; gap: 12px; align-items: center;">
          <input type="text" id="adminBookSearch" placeholder="ค้นหาชื่อเรื่อง, ผู้แต่ง..." class="form-input" style="max-width: 240px; padding: 8px 14px; font-size: 0.88rem;" oninput="filterAdminBooks(this.value)">
          <button class="btn-yellow" onclick="openAddBookModal()">
            <i class="fi fi-rr-plus"></i> เพิ่มหนังสือใหม่
          </button>
        </div>
      </div>
      <div class="data-table-wrapper">
        <table class="admin-data-table">
          <thead>
            <tr>
              <th>หนังสือ</th>
              <th>หมวดหมู่</th>
              <th>เวลาอ่าน</th>
              <th>เลขเรียกหนังสือ</th>
              <th>สถานะแสดงผล</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody id="adminBooksTbody">
            ${renderBookRows(adminBooks)}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderBookRows(books) {
  if (books.length === 0) {
    return `<tr><td colspan="6" style="text-align: center; padding: 40px; color: var(--color-text-sub);">ไม่พบข้อมูลหนังสือ</td></tr>`;
  }

  return books.map(book => {
    const bookId = book.book_id || book.id;
    const isActive = (book.status === 'active' || book.status === true || !book.status);
    const coverSrc = typeof resolveBookCoverUrl === 'function'
      ? resolveBookCoverUrl(book.cover_url)
      : (book.cover_url || 'assets/logo.png');

    return `
      <tr id="book_row_${bookId}">
        <td>
          <div class="book-cell-info">
            <img src="${coverSrc}" referrerpolicy="no-referrer" class="book-cell-cover" onerror="this.onerror=null; this.src='assets/logo.png';">
            <div>
              <div style="font-weight: 600;">${book.title}</div>
              <div style="font-size: 0.82rem; color: var(--color-text-sub);">${book.author || '-'}</div>
            </div>
          </div>
        </td>
        <td>${book.genre || '-'}</td>
        <td>${book.read_time || '1'} นาที</td>
        <td><code style="background: rgba(0,0,0,0.06); padding: 2px 6px; border-radius: 4px;">${book.call_number || '-'}</code></td>
        <td>
          <span class="status-badge ${isActive ? 'active' : 'inactive'}">
            ${isActive ? 'เปิดแสดงผล' : 'ปิดการแสดงผล'}
          </span>
        </td>
        <td>
          <div class="table-actions-cell">
            <button class="action-btn action-btn-toggle" onclick="toggleBookStatusAction('${bookId}', '${book.status}')" title="สลับสถานะ">
              <i class="fi fi-rr-refresh"></i>
            </button>
            <button class="action-btn action-btn-edit" onclick="openEditBookModal('${bookId}')" title="แก้ไข">
              <i class="fi fi-rr-edit"></i>
            </button>
            <button class="action-btn action-btn-delete" onclick="confirmDeleteBook('${bookId}', '${book.title.replace(/'/g, "\\'")}')" title="ลบ">
              <i class="fi fi-rr-trash"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function filterAdminBooks(query) {
  const q = query.toLowerCase();
  const filtered = adminBooks.filter(b => 
    (b.title || '').toLowerCase().includes(q) ||
    (b.author || '').toLowerCase().includes(q) ||
    (b.call_number || '').toLowerCase().includes(q)
  );
  const tbody = document.getElementById('adminBooksTbody');
  if (tbody) tbody.innerHTML = renderBookRows(filtered);
}

/**
 * Toggle Status action
 */
async function toggleBookStatusAction(bookId, currentStatus) {
  showToast('กำลังปรับสถานะใน Google Sheets...', 'info');
  const res = await BookAPI.toggleBookStatus(bookId, currentStatus);
  showToast(res.message || 'ปรับสถานะสำเร็จ', 'success');
  await loadAdminBooks();
  renderBooksTab();
}

/**
 * Delete Book action
 */
function confirmDeleteBook(bookId, bookTitle) {
  if (confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบ "${bookTitle}" ออกจากฐานข้อมูล Google Sheets?`)) {
    showToast('กำลังลบข้อมูลจาก Google Sheets...', 'info');
    BookAPI.deleteBook(bookId).then(res => {
      showToast(res.message || 'ลบข้อมูลสำเร็จ', 'success');
      loadAdminBooks().then(renderBooksTab);
    });
  }
}

/**
 * Add / Edit Modal
 */
function openAddBookModal() {
  showBookFormModal(null);
}

function openEditBookModal(bookId) {
  const book = adminBooks.find(b => (b.book_id || b.id) === bookId);
  if (!book) return;
  showBookFormModal(book);
}

function showBookFormModal(book) {
  const isEdit = book !== null;
  const root = document.getElementById('commonModalRoot');

  root.innerHTML = `
    <div class="modal-backdrop show">
      <div class="modal-card" style="max-width: 720px; max-height: 90vh; overflow-y: auto;">
        <button class="modal-close-btn" onclick="closeCommonModal()"><i class="fi fi-rr-cross"></i></button>
        <h2 style="margin-bottom: 6px;">
          <i class="fi ${isEdit ? 'fi-rr-edit' : 'fi-rr-add'}" style="color: var(--color-purple);"></i>
          ${isEdit ? 'แก้ไขรายการหนังสือ' : 'เพิ่มหนังสือใหม่'}
        </h2>
        <p style="color: var(--color-text-sub); font-size: 0.88rem; margin-bottom: 20px;">
          เชื่อมต่อและอัปเดตไปยัง Google Sheet โดยตรง
        </p>

        <form id="bookForm" onsubmit="submitBookForm(event, ${isEdit ? `'${book.book_id || book.id}'` : 'null'})">
          <div class="form-grid">
            <div class="form-group full-width">
              <label class="form-label">ชื่อหนังสือ (Title) *</label>
              <input type="text" class="form-input" id="bf_title" value="${book ? book.title : ''}" required>
            </div>
            <div class="form-group">
              <label class="form-label">ผู้แต่ง (Author) *</label>
              <input type="text" class="form-input" id="bf_author" value="${book ? book.author : ''}" required>
            </div>
            <div class="form-group">
              <label class="form-label">ผู้แปล (Translator)</label>
              <input type="text" class="form-input" id="bf_translator" value="${book ? book.translator || '-' : '-'}">
            </div>
            <div class="form-group">
              <label class="form-label">สำนักพิมพ์ (Publisher)</label>
              <input type="text" class="form-input" id="bf_publisher" value="${book ? book.publisher || '' : ''}">
            </div>
            <div class="form-group">
              <label class="form-label">ปีที่พิมพ์ (Pub Year)</label>
              <input type="text" class="form-input" id="bf_pub_year" value="${book ? book.pub_year || '' : '2569'}">
            </div>
            <div class="form-group">
              <label class="form-label">หมวดหมู่ (Genre) *</label>
              <select class="form-select" id="bf_genre" required>
                <option value="สืบสวนสอบสวน" ${book && book.genre === 'สืบสวนสอบสวน' ? 'selected' : ''}>สืบสวนสอบสวน</option>
                <option value="อบอุ่นหัวใจ" ${book && book.genre === 'อบอุ่นหัวใจ' ? 'selected' : ''}>อบอุ่นหัวใจ</option>
                <option value="แฟนตาซี" ${book && book.genre === 'แฟนตาซี' ? 'selected' : ''}>แฟนตาซี</option>
                <option value="สะท้อนสังคม" ${book && book.genre === 'สะท้อนสังคม' ? 'selected' : ''}>สะท้อนสังคม</option>
                <option value="อิงประวัติศาสตร์" ${book && book.genre === 'อิงประวัติศาสตร์' ? 'selected' : ''}>อิงประวัติศาสตร์</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">ระยะเวลาในการอ่าน (Read Time) *</label>
              <select class="form-select" id="bf_read_time" required>
                <option value="1" ${book && String(book.read_time) === '1' ? 'selected' : ''}>1 นาที</option>
                <option value="3" ${book && String(book.read_time) === '3' ? 'selected' : ''}>3 นาที</option>
                <option value="5" ${book && String(book.read_time) === '5' ? 'selected' : ''}>5 นาที</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">เลขเรียกหนังสือ (Call Number) *</label>
              <input type="text" class="form-input" id="bf_call_number" value="${book ? book.call_number || '' : ''}" required>
            </div>
            <div class="form-group">
              <label class="form-label">ISBN</label>
              <input type="text" class="form-input" id="bf_isbn" value="${book ? book.ISBN || '' : ''}">
            </div>
            <div class="form-group full-width">
              <label class="form-label">ลิงก์ภาพหน้าปก (Cover URL)</label>
              <input type="url" class="form-input" id="bf_cover_url" value="${book ? book.cover_url || '' : ''}">
            </div>
            <div class="form-group full-width">
              <label class="form-label">ลิงก์หน้า OPAC (Web OPAC URL)</label>
              <input type="url" class="form-input" id="bf_opac_url" value="${book ? book.opac_url || '' : 'https://webopac.lib.buu.ac.th/'}">
            </div>
            <div class="form-group full-width">
              <label class="form-label">เนื้อเรื่องตัวอย่าง / คำโปรย (Content) *</label>
              <textarea class="form-textarea" id="bf_content" rows="4" required>${book ? book.content || '' : ''}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">นิยายแนะนำ (Hidden Gem)</label>
              <select class="form-select" id="bf_is_hidden_gem">
                <option value="true" ${book && (book.is_hidden_gem === true || book.is_hidden_gem === 'true') ? 'selected' : ''}>ใช่ (แนะนำ)</option>
                <option value="false" ${book && (book.is_hidden_gem === false || book.is_hidden_gem === 'false') ? 'selected' : ''}>ไม่ใช่</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">สถานะการแสดงผล</label>
              <select class="form-select" id="bf_status">
                <option value="active" ${!book || book.status === 'active' || book.status === true ? 'selected' : ''}>เปิดแสดงผล (Active)</option>
                <option value="inactive" ${book && (book.status === 'inactive' || book.status === false) ? 'selected' : ''}>ปิดการแสดงผล (Inactive)</option>
              </select>
            </div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn-outline" onclick="closeCommonModal()">ยกเลิก</button>
            <button type="submit" class="btn-yellow">
              ${isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มหนังสือ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

async function submitBookForm(e, existingId) {
  e.preventDefault();

  const formData = {
    title: document.getElementById('bf_title').value.trim(),
    author: document.getElementById('bf_author').value.trim(),
    translator: document.getElementById('bf_translator').value.trim(),
    publisher: document.getElementById('bf_publisher').value.trim(),
    pub_year: document.getElementById('bf_pub_year').value.trim(),
    genre: document.getElementById('bf_genre').value,
    read_time: parseInt(document.getElementById('bf_read_time').value, 10),
    call_number: document.getElementById('bf_call_number').value.trim(),
    ISBN: document.getElementById('bf_isbn').value.trim(),
    cover_url: document.getElementById('bf_cover_url').value.trim(),
    opac_url: document.getElementById('bf_opac_url').value.trim(),
    content: document.getElementById('bf_content').value.trim(),
    is_hidden_gem: document.getElementById('bf_is_hidden_gem').value === 'true',
    status: document.getElementById('bf_status').value
  };

  closeCommonModal();

  if (existingId) {
    showToast('กำลังแก้ไขข้อมูลใน Google Sheets...', 'info');
    const res = await BookAPI.updateBook(existingId, formData);
    showToast(res.message || 'แก้ไขข้อมูลสำเร็จ', 'success');
  } else {
    showToast('กำลังเพิ่มข้อมูลลงใน Google Sheets...', 'info');
    const res = await BookAPI.createBook(formData);
    showToast(res.message || 'เพิ่มหนังสือใหม่สำเร็จ', 'success');
  }

  await loadAdminBooks();
  renderBooksTab();
}

/**
 * Tab 2: Usage Statistics
 */
function renderStatsTab() {
  const content = document.getElementById('adminTabContent');
  if (!content) return;

  const stats = AppState.getStats();
  const ratings = stats.ratings || [5, 4, 5];
  const avgRating = (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1);

  content.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 24px;">
      <!-- Stat Cards -->
      <div class="stats-cards-grid">
        <div class="stat-card">
          <div class="stat-icon"><i class="fi fi-rr-eye"></i></div>
          <div class="stat-info">
            <div class="stat-value">${stats.visits || 0}</div>
            <div class="stat-label">ยอดเข้าชมเว็บไซต์ทั้งหมด</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon" style="color: #0284c7; background: #e0f2fe;"><i class="fi fi-rr-cursor-finger"></i></div>
          <div class="stat-info">
            <div class="stat-value">${stats.opacClicks || 0}</div>
            <div class="stat-label">ยอดคลิกไปยังหน้า OPAC</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon" style="color: #eab308; background: #fef9c3;"><i class="fi fi-rr-star"></i></div>
          <div class="stat-info">
            <div class="stat-value">${avgRating} / 5.0</div>
            <div class="stat-label">คะแนนความพึงพอใจ (${ratings.length} รีวิว)</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon" style="color: #10b981; background: #d1fae5;"><i class="fi fi-rr-book-alt"></i></div>
          <div class="stat-info">
            <div class="stat-value">${adminBooks.length}</div>
            <div class="stat-label">จำนวนหนังสือในคลัง</div>
          </div>
        </div>
      </div>

      <!-- Peak Visit Times Chart -->
      <div class="chart-box">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <h3 style="font-size: 1.15rem;"><i class="fi fi-rr-clock" style="color: var(--color-purple);"></i> ช่วงเวลาที่ผู้ใช้เข้าชม (Peak Times)</h3>
          <span style="font-size: 0.85rem; color: var(--color-text-sub);">จำแนกตามช่วงเวลาในวันเปิดบริการ</span>
        </div>
        <div class="chart-bars-container">
          ${renderHourlyBars(stats.hourlyVisits || {})}
        </div>
      </div>
    </div>
  `;
}

function renderHourlyBars(hourlyData) {
  const slots = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
  const maxVal = Math.max(...slots.map(s => hourlyData[s] || 1), 10);

  return slots.map(slot => {
    const count = hourlyData[slot] || 0;
    const heightPercent = Math.max(Math.round((count / maxVal) * 100), 8);

    return `
      <div class="chart-bar-col">
        <span class="chart-bar-val">${count}</span>
        <div class="chart-bar-fill" style="height: ${heightPercent}%;"></div>
        <span class="chart-bar-label">${slot}</span>
      </div>
    `;
  }).join('');
}

/**
 * Tab 3: Comments Moderation
 */
function renderCommentsTab() {
  const content = document.getElementById('adminTabContent');
  if (!content) return;

  const raw = localStorage.getItem(AppState.COMMENTS_STORAGE_KEY);
  const allComments = raw ? JSON.parse(raw) : AppState.getDefaultComments();

  let commentEntries = [];
  Object.keys(allComments).forEach(bookId => {
    const list = allComments[bookId] || [];
    const book = adminBooks.find(b => (b.book_id || b.id) === bookId);
    list.forEach(c => {
      commentEntries.push({
        bookId,
        bookTitle: book ? book.title : bookId,
        ...c
      });
    });
  });

  content.innerHTML = `
    <div class="admin-table-container">
      <div class="table-toolbar">
        <div style="font-size: 1.15rem; font-weight: 600;">
          จัดการความคิดเห็นของผู้ใช้ (${commentEntries.length} ข้อความ)
        </div>
      </div>
      <div class="data-table-wrapper">
        <table class="admin-data-table">
          <thead>
            <tr>
              <th>หนังสือ</th>
              <th>ผู้แสดงความคิดเห็น</th>
              <th>ข้อความ</th>
              <th>ยอดถูกใจ</th>
              <th>การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${commentEntries.length === 0 ? `<tr><td colspan="5" style="text-align: center; padding: 30px;">ไม่มีความคิดเห็นในขณะนี้</td></tr>` :
              commentEntries.map(c => `
                <tr>
                  <td style="font-weight: 600;">${c.bookTitle}</td>
                  <td>${c.author}</td>
                  <td style="max-width: 320px;">${c.text}</td>
                  <td>${c.likes || 0}</td>
                  <td>
                    <button class="action-btn action-btn-delete" onclick="deleteCommentAction('${c.bookId}', '${c.id}')">
                      <i class="fi fi-rr-trash"></i> ลบความคิดเห็น
                    </button>
                  </td>
                </tr>
              `).join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function deleteCommentAction(bookId, commentId) {
  if (confirm('คุณต้องการลบความคิดเห็นนี้ใช่หรือไม่?')) {
    const raw = localStorage.getItem(AppState.COMMENTS_STORAGE_KEY);
    if (!raw) return;
    const all = JSON.parse(raw);
    if (all[bookId]) {
      all[bookId] = all[bookId].filter(c => c.id !== commentId);
      localStorage.setItem(AppState.COMMENTS_STORAGE_KEY, JSON.stringify(all));
      showToast('ลบความคิดเห็นเรียบร้อยแล้ว', 'success');
      renderCommentsTab();
    }
  }
}