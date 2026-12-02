/**
 * Quick-Pick Automated Book - Home Page Logic
 * Categories, Search, Book Showcase, and QR Code Modal.
 */

let allBooks = [];
let activeCategory = 'all';
let searchQuery = '';

document.addEventListener('DOMContentLoaded', async () => {
  await loadBooks();
  initSearchAndFilter();
});

/**
 * Load books and render
 */
async function loadBooks() {
  const grid = document.getElementById('booksGrid');
  if (!grid) return;

  grid.innerHTML = `
    <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--color-text-sub);">
      <i class="fi fi-rr-spinner" style="font-size: 2rem; display: inline-block; animation: spin 1s infinite linear;"></i>
      <div style="margin-top: 10px;">กำลังเชื่อมต่อฐานข้อมูล Google Sheets...</div>
    </div>
  `;

  try {
    allBooks = await BookAPI.getAllBooks();
    renderBooks();
  } catch (err) {
    console.error('Error fetching books:', err);
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: #ef4444;">
        <i class="fi fi-rr-cross-circle" style="font-size: 2.2rem;"></i>
        <div style="margin-top: 10px;">เกิดข้อผิดพลาดในการโหลดรายการหนังสือ</div>
      </div>
    `;
  }
}

/**
 * Filter & render book cards
 */
function renderBooks() {
  const grid = document.getElementById('booksGrid');
  if (!grid) return;

  let filtered = allBooks.filter(b => b.status === 'active' || b.status === true || !b.status);

  // Category filter
  if (activeCategory === 'recommended') {
    filtered = filtered.filter(b => b.is_hidden_gem === true || b.is_hidden_gem === 'true' || b.is_hidden_gem === 'TRUE');
  } else if (activeCategory !== 'all') {
    filtered = filtered.filter(b => (b.genre || '').includes(activeCategory));
  }

  // Search query filter
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(b => 
      (b.title || '').toLowerCase().includes(q) ||
      (b.author || '').toLowerCase().includes(q) ||
      (b.call_number || '').toLowerCase().includes(q)
    );
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; color: var(--color-text-sub);">
        <i class="fi fi-rr-book-alt" style="font-size: 2.5rem; opacity: 0.5;"></i>
        <h3 style="margin-top: 12px; font-weight: 500;">ไม่พบนวนิยายที่ตรงกับเงื่อนไข</h3>
        <p style="font-size: 0.9rem; margin-top: 6px;">ลองค้นหาด้วยคำอื่น หรือเลือกหมวดหมู่อื่นดูสิ</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map(book => {
    const bookId = book.book_id || book.id;
    const isFav = AppState.isFavorite(bookId);
    const coverSrc = typeof resolveBookCoverUrl === 'function'
      ? resolveBookCoverUrl(book.cover_url)
      : (book.cover_url || 'assets/logo.png');

    return `
      <div class="book-item-card">
        <div class="book-item-cover">
          <img src="${coverSrc}" alt="${book.title}" referrerpolicy="no-referrer" loading="lazy" onerror="this.onerror=null; this.src='assets/logo.png';">
          <span class="book-item-badge"><i class="fi fi-rr-bookmark"></i> ${book.genre || 'นวนิยาย'}</span>
          <span class="book-item-badge badge-time"><i class="fi fi-rr-clock"></i> ${book.read_time || '1'} นาที</span>
        </div>
        <div class="book-item-content">
          <div>
            <h4 class="book-item-title" title="${book.title}">${book.title}</h4>
            <div class="book-item-author">
              <i class="fi fi-rr-feather"></i> <span>${book.author || 'ไม่ระบุผู้แต่ง'}</span>
            </div>
            <div style="font-size: 0.8rem; color: var(--color-secondary); margin-top: 4px;">
              <i class="fi fi-rr-barcode"></i> ${book.call_number || '-'}
            </div>
          </div>
          <div class="book-item-actions">
            <a href="reader.html?id=${bookId}" class="book-item-read-btn">
              อ่านตัวอย่าง
            </a>
            <button class="book-item-fav-btn ${isFav ? 'favorited' : ''}" onclick="handleToggleHomeFav(event, '${bookId}')" title="กดถูกใจ">
              <i class="fi ${isFav ? 'fi-sr-heart' : 'fi-rr-heart'}"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function handleToggleHomeFav(e, bookId) {
  e.preventDefault();
  e.stopPropagation();

  const res = AppState.toggleFavorite(bookId);
  if (!res.success) {
    showToast(res.message, 'error');
  } else {
    showToast(res.isFavorite ? 'เพิ่มในรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว', 'success');
    renderBooks();
  }
}

/**
 * Category Chips & Search Logic
 */
function initSearchAndFilter() {
  const chips = document.querySelectorAll('.category-chip');
  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      chips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      activeCategory = chip.dataset.category;
      renderBooks();
    });
  });

  const searchInput = document.getElementById('bookSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim();
      renderBooks();
    });
  }
}

/**
 * QR Code Simulation Modal (For kiosk or scanning at library desk)
 */
function openQrCodeModal() {
  const currentUrl = window.location.href.split('#')[0];
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(currentUrl)}`;

  const root = document.getElementById('commonModalRoot');
  root.innerHTML = `
    <div class="modal-backdrop show">
      <div class="modal-card" style="text-align: center; max-width: 420px;">
        <button class="modal-close-btn" onclick="closeCommonModal()"><i class="fi fi-rr-cross"></i></button>
        <h2 style="margin-bottom: 8px;"><i class="fi fi-rr-qrcode" style="color: var(--color-purple);"></i> สแกน QR Code</h2>
        <p style="color: var(--color-text-sub); font-size: 0.9rem; margin-bottom: 20px;">
          สแกนด้วยสมาร์ตโฟนของคุณ เพื่อเริ่มต้นเลือกระยะเวลาและอ่านนวนิยาย
        </p>
        <div style="background: #ffffff; padding: 18px; border-radius: 16px; display: inline-block; box-shadow: var(--shadow-sm); border: 2px solid var(--color-border); margin-bottom: 18px;">
          <img src="${qrImgUrl}" alt="QR Code Quick-Pick" style="width: 200px; height: 200px; display: block;">
        </div>
        <div style="font-size: 0.85rem; color: var(--color-text-sub); word-break: break-all; margin-bottom: 20px;">
          ${currentUrl}
        </div>
        <button class="btn-yellow" style="width: 100%;" onclick="closeCommonModal()">เสร็จสิ้น</button>
      </div>
    </div>
  `;
}