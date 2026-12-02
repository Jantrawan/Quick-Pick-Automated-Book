
/**
 * Quick-Pick Automated Book
 * Home Page Logic
 * Category Filtering, Search and Pagination
 */

let allBooks = [];
let activeCategory = 'all';
let searchQuery = '';
let currentPage = 1;
let homeBooksLoading = true;

// จำนวนหนังสือที่แสดงต่อหน้า
const BOOKS_PER_PAGE = 21;


/* ==================================================
   CATEGORY ICONS
   ================================================== */

const HOME_GENRE_ICONS = {
  'all': 'apps',
  'recommended': 'star',
  'สืบสวนสอบสวน': 'search-alt',
  'อบอุ่นหัวใจ': 'smile',
  'แฟนตาซี': 'magic-wand',
  'สะท้อนสังคม': 'users-alt',
  'อิงประวัติศาสตร์': 'scroll'
};


/* ==================================================
   ESCAPE HTML
   ================================================== */

function escapeHomeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}


/* ==================================================
   NORMALIZE GENRE
   แก้ไขชื่อหมวดหมู่ที่สะกดไม่ตรงกัน
   ================================================== */

function normalizeGenre(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF\s]/g, '')
    .replace(
      /ประวัติศาตร์|ประวัติศาสต์|ประวัติศาสตร(?!์)|ประวัติสาสตร์/g,
      'ประวัติศาสตร์'
    );
}


/* ==================================================
   GET CATEGORY ICON
   ================================================== */

function getGenreIcon(genre) {

  const key = Object.keys(HOME_GENRE_ICONS).find(k =>
    k !== 'all' &&
    k !== 'recommended' &&
    normalizeGenre(genre).includes(k)
  );

  return HOME_GENRE_ICONS[key] || 'book-alt';
}


/* ==================================================
   INITIALIZE HOME PAGE
   ================================================== */

document.addEventListener('DOMContentLoaded', () => {

  initSearchAndFilter();

  loadBooks();

});


/* ==================================================
   LOAD BOOKS FROM API
   ================================================== */

async function loadBooks() {

  const grid = document.getElementById('booksGrid');

  if (!grid) return;

  homeBooksLoading = true;

  grid.setAttribute('aria-busy', 'true');

  grid.innerHTML = `
    <div class="books-message" role="status">

      <span
        class="books-loading-spinner"
        aria-hidden="true">
      </span>

      กำลังเชื่อมต่อฐานข้อมูล Google Sheets...

    </div>
  `;

  try {

    const result = await BookAPI.getAllBooks();

    allBooks = Array.isArray(result)
      ? result
      : (result?.data ?? result?.books);

    if (!Array.isArray(allBooks)) {
      throw new Error('Invalid book data');
    }

    homeBooksLoading = false;

    renderBooks();

  } catch (err) {

    console.error('Error fetching books:', err);

    grid.innerHTML = `
      <div class="books-message" role="alert">
        เกิดข้อผิดพลาดในการโหลดรายการหนังสือ
      </div>
    `;

    document.getElementById('booksPagination').hidden = true;

  } finally {

    homeBooksLoading = false;

    grid.setAttribute('aria-busy', 'false');

  }
}


/* ==================================================
   FILTER AND RENDER BOOKS
   ================================================== */

function renderBooks() {

  const grid = document.getElementById('booksGrid');

  if (!grid || homeBooksLoading) return;


  /* ------------------------------------------------
     แสดงเฉพาะหนังสือที่เปิดใช้งาน
     ------------------------------------------------ */

  let filtered = allBooks.filter(b =>

    b.status === true ||
    !b.status ||
    String(b.status).trim().toLowerCase() === 'active'

  );


  /* ------------------------------------------------
     กรองตามหมวดหมู่
     ------------------------------------------------ */

  if (activeCategory === 'recommended') {

    filtered = filtered.filter(b =>
      String(b.is_hidden_gem)
        .trim()
        .toLowerCase() === 'true'
    );

  } else if (activeCategory !== 'all') {

    filtered = filtered.filter(b =>
      normalizeGenre(b.genre)
        .includes(normalizeGenre(activeCategory))
    );

  }


  /* ------------------------------------------------
     ค้นหาหนังสือ
     ------------------------------------------------ */

  const q = searchQuery.toLowerCase();

  if (q) {

    filtered = filtered.filter(b =>

      [
        b.title,
        b.author,
        b.call_number
      ].some(v =>
        String(v ?? '')
          .toLowerCase()
          .includes(q)
      )

    );

  }


  /* ------------------------------------------------
     PAGINATION
     จำกัดจำนวนหนังสือ 21 เรื่องต่อหน้า
     ------------------------------------------------ */

  const total = filtered.length;

  const totalPages = Math.max(
    1,
    Math.ceil(total / BOOKS_PER_PAGE)
  );

  currentPage = Math.max(
    1,
    Math.min(currentPage, totalPages)
  );

  const start = (currentPage - 1) * BOOKS_PER_PAGE;

  const pageBooks = filtered.slice(
    start,
    start + BOOKS_PER_PAGE
  );


  /* ------------------------------------------------
     แสดงจำนวนหนังสือ
     ------------------------------------------------ */

  document.getElementById('booksCount').textContent = total
    ? `แสดง ${start + 1}–${start + pageBooks.length} จาก ${total} เรื่อง | หน้า ${currentPage} / ${totalPages}`
    : 'พบหนังสือ 0 เรื่อง';


  /* ------------------------------------------------
     กรณีไม่พบหนังสือ
     ------------------------------------------------ */

  if (!total) {

    grid.innerHTML = `

      <div class="books-message">

        <i class="fi fi-rr-book-alt"></i>

        <h3>
          ไม่พบนวนิยายที่ตรงกับเงื่อนไข
        </h3>

        <p>
          ลองค้นหาด้วยคำอื่น หรือเลือกหมวดหมู่อื่นดูสิ
        </p>

      </div>

    `;

  } else {

    grid.innerHTML = pageBooks
      .map(renderBookCard)
      .join('');

  }


  /* ------------------------------------------------
     แสดงปุ่มเปลี่ยนหน้า
     ------------------------------------------------ */

  renderPagination(totalPages);

}


/* ==================================================
   RENDER BOOK CARD
   ================================================== */


/* ==================================================
   RENDER BOOK CARD
   คลิกภาพปกหนังสือเพื่อเข้าสู่หน้าอ่าน
   ================================================== */

function renderBookCard(book) {

  const bookId = book.book_id || book.id || '';

  const isFav = AppState.isFavorite(bookId);

  const coverSrc =
    typeof resolveBookCoverUrl === 'function'
      ? resolveBookCoverUrl(book.cover_url)
      : (book.cover_url || 'assets/logo.png');

  const genre = normalizeGenre(book.genre) || 'นวนิยาย';

  const esc = escapeHomeHTML;

  // ลิงก์สำหรับเข้าสู่หน้าอ่านหนังสือ
  const readerUrl = `reader.html?id=${encodeURIComponent(bookId)}`;

  return `

    <div class="book-item-card">

      <!-- Book Cover - Clickable -->

      <a
        href="${readerUrl}"
        class="book-item-cover book-cover-link"
        title="อ่านตัวอย่าง ${esc(book.title)}"
        aria-label="อ่านตัวอย่าง ${esc(book.title)}">

        <img
          src="${esc(coverSrc || 'assets/logo.png')}"
          alt="${esc(book.title)}"
          referrerpolicy="no-referrer"
          loading="lazy"
          onerror="this.onerror=null;this.src='assets/logo.png';"
        >

        <!-- Category Badge -->

        <span
          class="book-item-badge badge-category"
          title="${esc(genre)}">

          <i class="fi fi-rr-${getGenreIcon(genre)}"></i>

          <span>${esc(genre)}</span>

        </span>

        <!-- Reading Time Badge -->

        <span class="book-item-badge badge-time">

          <i class="fi fi-rr-clock"></i>

          ${esc(book.read_time || '1')} นาที

        </span>

      </a>


      <!-- Book Information -->

      <div class="book-item-content">

        <div>

          <h4
            class="book-item-title"
            title="${esc(book.title)}">

            ${esc(book.title)}

          </h4>

          <div class="book-item-author">

            <i class="fi fi-rr-feather"></i>

            <span>
              ${esc(book.author || 'ไม่ระบุผู้แต่ง')}
            </span>

          </div>

          <div style="
            font-size: .8rem;
            color: var(--color-secondary);
            margin-top: 4px;
          ">

            <i class="fi fi-rr-barcode"></i>

            ${esc(book.call_number || '-')}

          </div>

        </div>


        <!-- Book Actions -->

        <div class="book-item-actions">

          <a
            href="${readerUrl}"
            class="book-item-read-btn">

            อ่านตัวอย่าง

          </a>


          <!-- Favorite Button -->

          <button
            type="button"
            class="book-item-fav-btn ${isFav ? 'favorited' : ''}"
            data-book-id="${esc(bookId)}"
            onclick="handleToggleHomeFav(event, this.dataset.bookId)"
            aria-pressed="${!!isFav}"
            aria-label="รายการโปรด">

            <i class="fi ${isFav ? 'fi-sr-heart' : 'fi-rr-heart'}"></i>

          </button>

        </div>

      </div>

    </div>

  `;

}

/* ==================================================
   PAGINATION BUTTONS
   ================================================== */

function renderPagination(totalPages) {

  const nav = document.getElementById('booksPagination');

  nav.replaceChildren();

  // ซ่อนปุ่มเมื่อมีหนังสือไม่เกิน 21 เรื่อง
  nav.hidden = totalPages <= 1;

  if (nav.hidden) return;


  /* ------------------------------------------------
     สร้างปุ่มเปลี่ยนหน้า
     ------------------------------------------------ */

  function addButton(
    label,
    page,
    disabled = false,
    selected = false
  ) {

    const btn = document.createElement('button');

    btn.type = 'button';

    btn.textContent = label;

    btn.disabled = disabled;

    if (selected) {

      btn.setAttribute('aria-current', 'page');

    }

    btn.addEventListener('click', () => {

      currentPage = page;

      renderBooks();

      // เลื่อนกลับไปด้านบนของคลังนวนิยาย
      document.getElementById('bookCatalog')
        .scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });

    });

    nav.append(btn);

  }


  /* ------------------------------------------------
     ปุ่มก่อนหน้า
     ------------------------------------------------ */

  addButton(
    '‹ ก่อนหน้า',
    currentPage - 1,
    currentPage === 1
  );


  /* ------------------------------------------------
     หมายเลขหน้า
     ------------------------------------------------ */

  const pages = [

    ...new Set([

      1,

      totalPages,

      ...Array.from(
        { length: 5 },
        (_, i) => currentPage + i - 2
      ).filter(p => p >= 1 && p <= totalPages)

    ])

  ].sort((a, b) => a - b);


  pages.forEach((p, i) => {

    if (i && p - pages[i - 1] > 1) {

      const dots = document.createElement('span');

      dots.textContent = '…';

      nav.append(dots);

    }

    addButton(
      String(p),
      p,
      false,
      p === currentPage
    );

  });


  /* ------------------------------------------------
     ปุ่มถัดไป
     ------------------------------------------------ */

  addButton(
    'ถัดไป ›',
    currentPage + 1,
    currentPage === totalPages
  );

}


/* ==================================================
   FAVORITE BOOKS
   ================================================== */

function handleToggleHomeFav(e, bookId) {

  e.preventDefault();

  e.stopPropagation();

  const res = AppState.toggleFavorite(bookId);

  if (!res.success) {

    showToast(res.message, 'error');

  } else {

    showToast(
      res.isFavorite
        ? 'เพิ่มในรายการโปรดแล้ว'
        : 'นำออกจากรายการโปรดแล้ว',
      'success'
    );

    renderBooks();

  }

}


/* ==================================================
   CATEGORY FILTER AND SEARCH
   ================================================== */

function initSearchAndFilter() {

  const chips = document.querySelectorAll('.category-chip');

  chips.forEach(chip => {

    chip.setAttribute(
      'aria-pressed',
      String(chip.classList.contains('active'))
    );

    chip.addEventListener('click', () => {

      chips.forEach(c => {

        c.classList.remove('active');

        c.setAttribute('aria-pressed', 'false');

      });

      chip.classList.add('active');

      chip.setAttribute('aria-pressed', 'true');

      activeCategory = chip.dataset.category;

      // กลับไปหน้าแรกเมื่อเปลี่ยนหมวดหมู่
      currentPage = 1;

      renderBooks();

    });

  });


  /* ------------------------------------------------
     Search Input
     ------------------------------------------------ */

  document.getElementById('bookSearchInput')
    ?.addEventListener('input', e => {

      searchQuery = e.target.value.trim();

      // กลับไปหน้าแรกเมื่อค้นหาหนังสือ
      currentPage = 1;

      renderBooks();

    });

}


/* ==================================================
   QR CODE MODAL
   ================================================== */

function openQrCodeModal() {

  const currentUrl = window.location.href.split('#')[0];

  const qrImgUrl =
    `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(currentUrl)}`;

  const root = document.getElementById('commonModalRoot');

  if (!root) return;


  root.innerHTML = `

    <div class="modal-backdrop show">

      <div
        class="modal-card"
        style="text-align:center;max-width:420px">

        <button
          class="modal-close-btn"
          onclick="closeCommonModal()"
          aria-label="ปิด">

          <i class="fi fi-rr-cross"></i>

        </button>


        <h2 style="margin-bottom:8px">

          <i class="fi fi-rr-qrcode"></i>

          สแกน QR Code

        </h2>


        <p style="margin-bottom:20px">

          สแกนด้วยสมาร์ตโฟนของคุณ
          เพื่อเริ่มต้นเลือกระยะเวลาและอ่านนวนิยาย

        </p>


        <div style="
          background:#fff;
          padding:18px;
          border-radius:16px;
          display:inline-block;
          margin-bottom:18px
        ">

          <img
            src="${escapeHomeHTML(qrImgUrl)}"
            alt="QR Code Quick-Pick"
            style="
              width:200px;
              height:200px;
              display:block
            "
          >

        </div>


        <p style="
          word-break:break-all;
          margin-bottom:20px
        ">

          ${escapeHomeHTML(currentUrl)}

        </p>


        <button
          class="btn-yellow"
          style="width:100%"
          onclick="closeCommonModal()">

          เสร็จสิ้น

        </button>

      </div>

    </div>

  `;

}
