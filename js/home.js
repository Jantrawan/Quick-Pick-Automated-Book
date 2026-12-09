
/* Quick-Pick Automated Book - Home Page Logic */

// ==================== GLOBAL STATE ====================
let allBooks = [];
let activeCategory = 'all';
let searchQuery = '';
let currentPage = 1;
let homeBooksLoading = true;
let homeBooksError = false;
let searchTimer = null;

const BOOKS_PER_PAGE = 21;
const SEARCH_DELAY = 300;
const DEFAULT_COVER = 'assets/logo.png';
const POPULAR_BOOKS_LIMIT = 3;
const RECOMMENDED_BOOKS_LIMIT = 6;

// ==================== CATEGORY ICONS ====================
const HOME_GENRE_ICONS = {
  'all': 'apps',
  'สืบสวนสอบสวน': 'search-alt',
  'อบอุ่นหัวใจ': 'smile',
  'แฟนตาซี': 'magic-wand',
  'สะท้อนสังคม': 'users-alt',
  'อิงประวัติศาสตร์': 'scroll'
};

// ==================== UTILITY FUNCTIONS ====================
function escapeHomeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function getSafeCoverUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return DEFAULT_COVER;
  try {
    const url = new URL(raw, document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol)) return DEFAULT_COVER;
    if (url.username || url.password) return DEFAULT_COVER;
    if (url.protocol === 'http:' && url.origin !== window.location.origin) return DEFAULT_COVER;
    return url.href;
  } catch {
    return DEFAULT_COVER;
  }
}

function normalizeGenre(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF\s]/g, '')
    .replace(/ประวัติศาตร์|ประวัติศาสต์|ประวัติศาสตร(?!์)|ประวัติสาสตร์/g, 'ประวัติศาสตร์');
}

function normalizeHomeSearch(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase();
}

function getGenreIcon(genre) {
  const normalized = normalizeGenre(genre);
  const key = Object.keys(HOME_GENRE_ICONS).find(k =>
    k !== 'all' && normalized.includes(k)
  );
  return HOME_GENRE_ICONS[key] || 'book-alt';
}

function createHomeElement(tag, className = '', text = null) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== null) element.textContent = String(text);
  return element;
}

function createHomeIcon(className) {
  const icon = createHomeElement('i', className);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function isActiveHomeBook(book) {
  return book &&
    typeof book === 'object' &&
    String(book.status ?? '').trim().toLowerCase() === 'active';
}

function isRecommendedHomeBook(book) {
  return ['true', '1', 'yes'].includes(
    String(book.is_hidden_gem ?? '').trim().toLowerCase()
  );
}

// ==================== INITIALIZE HOME ====================
document.addEventListener('DOMContentLoaded', () => {
  initSearchAndFilter();
  loadBooks();
});

// ==================== LOADING STATE ====================
function showHomeLoading() {
  const grid = document.getElementById('booksGrid');
  const count = document.getElementById('booksCount');
  const pagination = document.getElementById('booksPagination');
  if (!grid) return;
  showFeaturedLoading(grid, 'กำลังเชื่อมต่อฐานข้อมูล Google Sheets...');
  if (count) count.textContent = 'กำลังโหลดรายการหนังสือ...';
  if (pagination) {
    pagination.hidden = true;
    pagination.replaceChildren();
  }
  document.getElementById('recommendedControls')?.remove();
  showFeaturedLoading(
    document.getElementById('popularBooksGrid'),
    'กำลังโหลดนิยายยอดนิยม...'
  );
  showFeaturedLoading(
    document.getElementById('recommendedBooksGrid'),
    'กำลังโหลดนิยายแนะนำ...'
  );
}

function showFeaturedLoading(grid, text) {
  if (!grid) return;
  grid.setAttribute('aria-busy', 'true');
  const message = createHomeElement('div', 'books-message');
  message.setAttribute('role', 'status');
  const spinner = createHomeElement('span', 'books-loading-spinner');
  spinner.setAttribute('aria-hidden', 'true');
  message.append(spinner, document.createTextNode(text));
  grid.replaceChildren(message);
}

function showFeaturedMessage(grid, message) {
  if (!grid) return;
  const element = createHomeElement('div', 'books-message', message);
  element.setAttribute('role', 'status');
  grid.replaceChildren(element);
  grid.setAttribute('aria-busy', 'false');
}

// ==================== ERROR STATE ====================
function showHomeError() {
  const grid = document.getElementById('booksGrid');
  const count = document.getElementById('booksCount');
  const pagination = document.getElementById('booksPagination');
  if (!grid) return;
  const message = createHomeElement('div', 'books-message');
  message.setAttribute('role', 'alert');
  const icon = createHomeIcon('fi fi-rr-exclamation');
  const heading = createHomeElement('h3', '', 'เกิดข้อผิดพลาดในการโหลดรายการหนังสือ');
  const description = createHomeElement('p', '', 'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง');
  const retryButton = createHomeElement('button', 'btn-yellow', 'ลองใหม่อีกครั้ง');
  retryButton.type = 'button';
  retryButton.addEventListener('click', loadBooks);
  message.append(icon, heading, description, retryButton);
  grid.replaceChildren(message);
  if (count) count.textContent = 'ไม่สามารถโหลดรายการหนังสือได้';
  if (pagination) {
    pagination.hidden = true;
    pagination.replaceChildren();
  }
}

// ==================== LOAD BOOKS FROM API ====================
async function loadBooks() {
  const grid = document.getElementById('booksGrid');
  if (!grid) return;
  homeBooksLoading = true;
  homeBooksError = false;
  showHomeLoading();
  try {
    if (typeof BookAPI === 'undefined' || typeof BookAPI.getAllBooks !== 'function') {
      throw new Error('BookAPI is not available');
    }
    const result = await BookAPI.getAllBooks();
    if (result?.status === 'error') {
      throw new Error(result.message || 'Book API error');
    }
    const books = Array.isArray(result)
      ? result
      : (result?.data ?? result?.books);
    if (!Array.isArray(books)) throw new Error('Invalid book data');
    allBooks = books.filter(isActiveHomeBook);
    currentPage = 1;
    homeBooksLoading = false;
    renderBooks();
    renderRecommendedBooks();
    loadMonthlyPopularBooks();
  } catch (error) {
    console.error('Error fetching books:', error);
    allBooks = [];
    homeBooksError = true;
    showHomeError();
    showFeaturedMessage(
      document.getElementById('popularBooksGrid'),
      'ไม่สามารถโหลดข้อมูลหนังสือได้'
    );
    showFeaturedMessage(
      document.getElementById('recommendedBooksGrid'),
      'ไม่สามารถโหลดข้อมูลหนังสือได้'
    );
  } finally {
    homeBooksLoading = false;
    grid.setAttribute('aria-busy', 'false');
  }
}

// ==================== FILTER BOOKS ====================
function getFilteredHomeBooks() {
  let filtered = allBooks.filter(isActiveHomeBook);
  if (activeCategory !== 'all') {
    const category = normalizeGenre(activeCategory);
    filtered = filtered.filter(book =>
      normalizeGenre(book.genre).includes(category)
    );
  }
  const query = normalizeHomeSearch(searchQuery);
  if (query) {
    filtered = filtered.filter(book =>
      [
        book.title,
        book.author,
        book.translator,
        book.publisher,
        book.genre,
        book.call_number,
        book.ISBN,
        book.isbn
      ].some(value => normalizeHomeSearch(value).includes(query))
    );
  }
  return filtered;
}

function showHomeEmpty(grid) {
  const message = createHomeElement('div', 'books-message');
  message.setAttribute('role', 'status');
  message.append(
    createHomeIcon('fi fi-rr-book-alt'),
    createHomeElement('h3', '', 'ไม่พบนวนิยายที่ตรงกับเงื่อนไข'),
    createHomeElement('p', '', 'ลองค้นหาด้วยคำอื่น หรือเลือกหมวดหมู่อื่นดูสิ')
  );
  grid.replaceChildren(message);
}

// ==================== RENDER BOOK CATALOG ====================
function renderBooks() {
  const grid = document.getElementById('booksGrid');
  const count = document.getElementById('booksCount');
  if (!grid || homeBooksLoading || homeBooksError) return;
  grid.setAttribute('aria-busy', 'true');
  try {
    const filtered = getFilteredHomeBooks();
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / BOOKS_PER_PAGE));
    currentPage = Math.max(1, Math.min(currentPage, totalPages));
    const start = (currentPage - 1) * BOOKS_PER_PAGE;
    const pageBooks = filtered.slice(start, start + BOOKS_PER_PAGE);
    if (count) {
      count.setAttribute('aria-live', 'polite');
      count.setAttribute('aria-atomic', 'true');
      count.textContent = total
        ? `แสดง ${start + 1}–${start + pageBooks.length} จาก ${total} เรื่อง | หน้า ${currentPage} / ${totalPages}`
        : 'พบหนังสือ 0 เรื่อง';
    }
    if (!total) {
      showHomeEmpty(grid);
    } else {
      const fragment = document.createDocumentFragment();
      pageBooks.forEach(book => fragment.append(renderBookCard(book)));
      grid.replaceChildren(fragment);
    }
    renderPagination(totalPages);
  } catch (error) {
    console.error('Error rendering books:', error);
    homeBooksError = true;
    showHomeError();
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

// ==================== RECOMMENDED CAROUSEL ====================
function renderRecommendedBooks() {
  const grid = document.getElementById('recommendedBooksGrid');
  if (!grid) return;
  document.getElementById('recommendedControls')?.remove();
  const books = allBooks
    .filter(isActiveHomeBook)
    .filter(isRecommendedHomeBook)
    .slice(0, RECOMMENDED_BOOKS_LIMIT);
  if (!books.length) {
    showFeaturedMessage(grid, 'ยังไม่มีนิยายแนะนำในขณะนี้');
    return;
  }
  let page = 0;
  const controls = createHomeElement('div', 'recommended-controls');
  controls.id = 'recommendedControls';
  const prev = createHomeElement('button', '', '‹');
  const next = createHomeElement('button', '', '›');
  const label = createHomeElement('span', 'recommended-page-label');
  label.setAttribute('aria-live', 'polite');
  prev.type = next.type = 'button';
  prev.setAttribute('aria-label', 'นิยายแนะนำก่อนหน้า');
  next.setAttribute('aria-label', 'นิยายแนะนำถัดไป');
  controls.append(prev, label, next);
  grid.after(controls);

  function draw() {
    const start = page * 3;
    grid.replaceChildren(...books.slice(start, start + 3).map(book => {
      const card = renderBookCard(book);
      card.classList.add('recommended-book-card');
      return card;
    }));
    label.textContent = `${start + 1}–${Math.min(start + 3, books.length)} / ${books.length}`;
    prev.disabled = page === 0;
    next.disabled = start + 3 >= books.length;
    grid.setAttribute('aria-busy', 'false');
  }

  prev.onclick = () => {
    if (page > 0) {
      page--;
      draw();
    }
  };
  next.onclick = () => {
    if ((page + 1) * 3 < books.length) {
      page++;
      draw();
    }
  };
  let touchX = null;
  grid.ontouchstart = event => {
    touchX = event.touches[0].clientX;
  };
  grid.ontouchend = event => {
    if (touchX === null) return;
    const delta = event.changedTouches[0].clientX - touchX;
    touchX = null;
    if (delta < -50) next.click();
    if (delta > 50) prev.click();
  };
  grid.ontouchcancel = () => {
    touchX = null;
  };
  draw();
}

// ==================== MONTHLY POPULAR BOOKS ====================
async function loadMonthlyPopularBooks() {
  const grid = document.getElementById('popularBooksGrid');
  const monthLabel = document.getElementById('popularMonthLabel');
  if (!grid) return;
  showFeaturedLoading(grid, 'กำลังโหลดนิยายยอดนิยม...');
  const currentMonth = new Intl.DateTimeFormat('th-TH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Bangkok'
  }).format(new Date());
  if (monthLabel) {
    monthLabel.textContent = `อันดับนิยายจากคะแนนรีวิว ประจำเดือน${currentMonth}`;
  }
  try {
    if (typeof AppState === 'undefined' ||
        typeof AppState.getMonthlyBookRatings !== 'function') {
      throw new Error('Monthly book ratings service is not available');
    }
    const ratings = await AppState.getMonthlyBookRatings();
    if (!Array.isArray(ratings)) throw new Error('Invalid monthly rating data');
    const bookMap = new Map();
    allBooks.filter(isActiveHomeBook).forEach(book => {
      const id = String(book.book_id ?? book.id ?? '').trim();
      if (id) bookMap.set(id, book);
    });
    const popularBooks = ratings.map(rating => ({
      ...rating,
      bookId: String(rating.bookId ?? '').trim(),
      average: Number(rating.average),
      count: Number(rating.count)
    })).filter(rating =>
      bookMap.has(rating.bookId) &&
      Number.isFinite(rating.average) &&
      rating.average >= 1 &&
      rating.average <= 5 &&
      Number.isInteger(rating.count) &&
      rating.count > 0
    ).sort((a, b) =>
      b.average - a.average ||
      b.count - a.count ||
      a.bookId.localeCompare(b.bookId)
    ).slice(0, POPULAR_BOOKS_LIMIT);

    if (!popularBooks.length) {
      showFeaturedMessage(grid, 'ยังไม่มีคะแนนรีวิวในเดือนนี้ มาร่วมให้คะแนนนิยายกันเถอะ!');
      return;
    }

    const fragment = document.createDocumentFragment();
    popularBooks.forEach((rating, index) => {
      const book = bookMap.get(rating.bookId);
      const card = renderBookCard(book);
      card.classList.add('popular-book-card');

      // ป้ายเวลาอ่านและริบบิ้นยอดนิยม
      const cover = card.querySelector('.book-item-cover');
      cover.querySelector('.badge-category')?.remove();
      cover.querySelector('.badge-time')?.classList.add('popular-time-badge');
      const ribbon = createHomeElement('div', 'popular-ribbon');
      ribbon.append(
        createHomeElement('span', '', 'ยอดนิยม'),
        createHomeElement('strong', '', `#${index + 1}`)
      );
      cover.append(ribbon);

      // คะแนนรีวิวแบบหัวใจ
      const ratingBox = createHomeElement('div', 'popular-rating-summary');
      const hearts = createHomeElement('div', 'popular-rating-hearts');
      hearts.setAttribute('role', 'img');
      hearts.setAttribute('aria-label', `คะแนน ${rating.average.toFixed(1)} จาก 5`);
      for (let i = 0; i < 5; i++) {
        const heart = createHomeElement('span', 'popular-heart', '♥');
        const fill = createHomeElement('span', 'popular-heart-filled', '♥');
        fill.style.width = `${Math.max(0, Math.min(1, rating.average - i)) * 100}%`;
        heart.setAttribute('aria-hidden', 'true');
        heart.append(fill);
        hearts.append(heart);
      }
      const reviewCount = createHomeElement(
        'span',
        'popular-rating-count',
        `${rating.count.toLocaleString('th-TH')} รีวิว · ${rating.average.toFixed(1)}/5`
      );
      ratingBox.append(hearts, reviewCount);

      // แทรกคะแนนก่อนปุ่มอ่านตัวอย่าง
      const content = card.querySelector('.book-item-content');
      content.insertBefore(ratingBox, content.querySelector('.book-item-actions'));
      card.querySelector('.book-item-fav-btn')?.remove();
      fragment.appendChild(card);
    });
    grid.replaceChildren(fragment);
  } catch (error) {
    console.error('Error loading monthly popular books:', error);
    showFeaturedMessage(grid, 'ไม่สามารถโหลดอันดับนิยายยอดนิยมได้ในขณะนี้');
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

// ==================== RENDER BOOK CARD ====================
function renderBookCard(book) {
  const bookId = String(book.book_id ?? book.id ?? '').trim();
  const bookTitle = String(book.title || 'ไม่ระบุชื่อหนังสือ');
  const bookAuthor = String(book.author || 'ไม่ระบุผู้แต่ง');
  const genre = normalizeGenre(book.genre) || 'นวนิยาย';
  const readTime = String(book.read_time || '1');
  const callNumber = String(book.call_number || '-');
  const isFav = typeof AppState !== 'undefined' &&
    typeof AppState.isFavorite === 'function' &&
    !!AppState.isFavorite(bookId);
  const readerUrl = `reader.html?id=${encodeURIComponent(bookId)}`;
  let resolvedCover = book.cover_url || DEFAULT_COVER;
  if (typeof resolveBookCoverUrl === 'function') {
    try {
      resolvedCover = resolveBookCoverUrl(book.cover_url);
    } catch (error) {
      console.warn('Error resolving book cover:', error);
      resolvedCover = DEFAULT_COVER;
    }
  }
  const coverSrc = getSafeCoverUrl(resolvedCover);
  const card = createHomeElement('div', 'book-item-card');

  // ภาพปกหนังสือ
  const cover = createHomeElement(
    bookId ? 'a' : 'div',
    'book-item-cover book-cover-link'
  );
  if (bookId) cover.href = readerUrl;
  cover.title = `อ่านตัวอย่าง ${bookTitle}`;
  cover.setAttribute('aria-label', `อ่านตัวอย่าง ${bookTitle}`);
  const image = document.createElement('img');
  image.alt = bookTitle;
  image.loading = 'lazy';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('error', () => {
    image.src = DEFAULT_COVER;
  }, { once: true });
  image.src = coverSrc;

  // ป้ายหมวดหมู่และเวลาอ่าน
  const categoryBadge = createHomeElement('span', 'book-item-badge badge-category');
  categoryBadge.title = genre;
  categoryBadge.append(
    createHomeIcon(`fi fi-rr-${getGenreIcon(genre)}`),
    createHomeElement('span', '', genre)
  );
  const timeBadge = createHomeElement('span', 'book-item-badge badge-time');
  timeBadge.append(
    createHomeIcon('fi fi-rr-clock'),
    document.createTextNode(` ${readTime} นาที`)
  );
  cover.append(image, categoryBadge, timeBadge);

  // รายละเอียดหนังสือ
  const content = createHomeElement('div', 'book-item-content');
  const information = document.createElement('div');
  const title = createHomeElement('h4', 'book-item-title', bookTitle);
  title.title = bookTitle;
  const author = createHomeElement('div', 'book-item-author');
  author.append(
    createHomeIcon('fi fi-rr-feather'),
    createHomeElement('span', '', bookAuthor)
  );
  const callNumberElement = createHomeElement('div', 'book-item-call-number');
  callNumberElement.style.fontSize = '.8rem';
  callNumberElement.style.color = 'var(--color-secondary)';
  callNumberElement.style.marginTop = '4px';
  callNumberElement.append(
    createHomeIcon('fi fi-rr-barcode'),
    document.createTextNode(` ${callNumber}`)
  );
  information.append(title, author, callNumberElement);

  // ปุ่มอ่านตัวอย่าง
  const actions = createHomeElement('div', 'book-item-actions');
  const readButton = createHomeElement(
    bookId ? 'a' : 'span',
    'book-item-read-btn',
    'อ่านตัวอย่าง'
  );
  if (bookId) {
    readButton.href = readerUrl;
    readButton.setAttribute('aria-label', `อ่านตัวอย่าง ${bookTitle}`);
  } else {
    readButton.setAttribute('aria-disabled', 'true');
  }

  // ปุ่มรายการโปรด
  const favoriteButton = createHomeElement(
    'button',
    `book-item-fav-btn${isFav ? ' favorited' : ''}`
  );
  favoriteButton.type = 'button';
  favoriteButton.dataset.bookId = bookId;
  favoriteButton.disabled = !bookId;
  updateHomeFavoriteButton(favoriteButton, isFav, bookTitle);
  favoriteButton.addEventListener('click', event => {
    handleToggleHomeFav(event, bookId, bookTitle);
  });
  actions.append(readButton, favoriteButton);
  content.append(information, actions);
  card.append(cover, content);
  return card;
}

// ==================== PAGINATION ====================
function renderPagination(totalPages) {
  const nav = document.getElementById('booksPagination');
  if (!nav) return;
  nav.replaceChildren();
  nav.hidden = totalPages <= 1;
  nav.setAttribute('aria-label', 'เปลี่ยนหน้ารายการหนังสือ');
  if (nav.hidden) return;
  const fragment = document.createDocumentFragment();

  function addButton(label, page, disabled = false, selected = false) {
    const button = createHomeElement('button', '', label);
    button.type = 'button';
    button.disabled = disabled;
    button.dataset.page = String(page);
    if (selected) button.setAttribute('aria-current', 'page');
    if (/^\d+$/.test(label)) {
      button.setAttribute('aria-label', `หน้าที่ ${page}`);
    }
    button.addEventListener('click', () => {
      if (page < 1 || page > totalPages || page === currentPage) return;
      currentPage = page;
      renderBooks();
      nav.querySelector('[aria-current="page"]')?.focus({
        preventScroll: true
      });
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.getElementById('bookCatalog')?.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start'
      });
    });
    fragment.append(button);
  }

  addButton('‹ ก่อนหน้า', currentPage - 1, currentPage === 1);
  const pages = [...new Set([
    1,
    totalPages,
    ...Array.from({ length: 5 }, (_, i) => currentPage + i - 2)
      .filter(page => page >= 1 && page <= totalPages)
  ])].sort((a, b) => a - b);
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) {
      const dots = createHomeElement('span', '', '…');
      dots.setAttribute('aria-hidden', 'true');
      fragment.append(dots);
    }
    addButton(String(page), page, false, page === currentPage);
  });
  addButton('ถัดไป ›', currentPage + 1, currentPage === totalPages);
  nav.append(fragment);
}

// ==================== FAVORITE SYSTEM ====================
function updateHomeFavoriteButton(button, isFavorite, bookTitle = '') {
  if (!button) return;
  button.classList.toggle('favorited', !!isFavorite);
  button.setAttribute('aria-pressed', String(!!isFavorite));
  button.setAttribute('aria-label', isFavorite
    ? `นำ ${bookTitle} ออกจากรายการโปรด`
    : `เพิ่ม ${bookTitle} ในรายการโปรด`
  );
  button.title = isFavorite ? 'นำออกจากรายการโปรด' : 'เพิ่มในรายการโปรด';
  button.replaceChildren(createHomeIcon(
    isFavorite ? 'fi fi-sr-heart' : 'fi fi-rr-heart'
  ));
}

function syncHomeFavoriteButtons(bookId, isFavorite, bookTitle = '') {
  document.querySelectorAll('.book-item-fav-btn').forEach(button => {
    if (button.dataset.bookId === String(bookId)) {
      updateHomeFavoriteButton(button, isFavorite, bookTitle);
    }
  });
}

async function handleToggleHomeFav(event, bookId, bookTitle = '') {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (!bookId || !button || button.disabled) return;
  const relatedButtons = Array.from(
    document.querySelectorAll('.book-item-fav-btn')
  ).filter(item => item.dataset.bookId === String(bookId));
  relatedButtons.forEach(item => {
    item.disabled = true;
    item.setAttribute('aria-busy', 'true');
  });
  try {
    if (typeof AppState === 'undefined' ||
        typeof AppState.toggleFavorite !== 'function') {
      throw new Error('Favorite service is not available');
    }
    const uid = firebaseAuth.currentUser?.uid;
    const result = await AppState.toggleFavorite(bookId);
    if (firebaseAuth.currentUser?.uid !== uid) return;
    if (!result?.success) {
      if (typeof showToast === 'function') {
        showToast(result?.message || 'ไม่สามารถจัดการรายการโปรดได้', 'error');
      }
      return;
    }
    const isFavorite = typeof result.isFavorite === 'boolean'
      ? result.isFavorite
      : !!AppState.isFavorite(bookId);
    syncHomeFavoriteButtons(bookId, isFavorite, bookTitle);
    if (typeof showToast === 'function') {
      showToast(
        isFavorite ? 'เพิ่มในรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว',
        'success'
      );
    }
  } catch (error) {
    console.error('Error toggling favorite:', error);
    if (typeof showToast === 'function') {
      showToast('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง', 'error');
    }
  } finally {
    relatedButtons.forEach(item => {
      item.disabled = false;
      item.setAttribute('aria-busy', 'false');
    });
  }
}

// ==================== SEARCH AND CATEGORY ====================
function initSearchAndFilter() {
  document.querySelectorAll(
    '.category-chip[data-category="recommended"]'
  ).forEach(chip => chip.remove());
  const chips = document.querySelectorAll('.category-chip');
  const searchInput = document.getElementById('bookSearchInput');
  const selectedChip = document.querySelector('.category-chip.active');
  activeCategory = selectedChip?.dataset.category || 'all';
  searchQuery = searchInput?.value.trim() || '';
  if (!selectedChip) {
    document.querySelector('.category-chip[data-category="all"]')?.classList.add('active');
  }
  chips.forEach(chip => {
    chip.setAttribute('aria-pressed', String(chip.classList.contains('active')));
    chip.addEventListener('click', () => {
      clearTimeout(searchTimer);
      searchQuery = searchInput?.value.trim() || '';
      chips.forEach(item => {
        item.classList.remove('active');
        item.setAttribute('aria-pressed', 'false');
      });
      chip.classList.add('active');
      chip.setAttribute('aria-pressed', 'true');
      activeCategory = chip.dataset.category || 'all';
      currentPage = 1;
      renderBooks();
    });
  });
  if (!searchInput) return;
  let isComposing = false;

  function applySearch() {
    clearTimeout(searchTimer);
    searchQuery = searchInput.value.trim();
    currentPage = 1;
    renderBooks();
  }

  searchInput.addEventListener('compositionstart', () => {
    isComposing = true;
    clearTimeout(searchTimer);
  });
  searchInput.addEventListener('compositionend', () => {
    isComposing = false;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, SEARCH_DELAY);
  });
  searchInput.addEventListener('input', event => {
    if (isComposing || event.isComposing) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, SEARCH_DELAY);
  });
  searchInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !isComposing && !event.isComposing) {
      event.preventDefault();
      applySearch();
    }
  });
}

// ==================== QR CODE MODAL ====================
function openQrCodeModal() {
  const root = document.getElementById('commonModalRoot');
  if (!root) return;
  const currentUrl = new URL(window.location.href);
  currentUrl.hash = '';
  currentUrl.search = '';
  const shareUrl = currentUrl.href;
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(shareUrl)}`;
  const previousFocus = document.activeElement;
  const backdrop = createHomeElement('div', 'modal-backdrop show');
  const modal = createHomeElement('div', 'modal-card');
  modal.style.textAlign = 'center';
  modal.style.maxWidth = '420px';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'homeQrModalTitle');

  function closeQrModal() {
    if (typeof closeCommonModal === 'function') {
      closeCommonModal();
    } else {
      root.replaceChildren();
    }
    previousFocus?.focus();
  }

  const closeButton = createHomeElement('button', 'modal-close-btn');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'ปิด');
  closeButton.append(createHomeIcon('fi fi-rr-cross'));
  closeButton.addEventListener('click', closeQrModal);
  const heading = createHomeElement('h2');
  heading.id = 'homeQrModalTitle';
  heading.style.marginBottom = '8px';
  heading.append(
    createHomeIcon('fi fi-rr-qrcode'),
    document.createTextNode(' สแกน QR Code')
  );
  const description = createHomeElement(
    'p', '',
    'สแกนด้วยสมาร์ตโฟนของคุณ เพื่อเริ่มต้นเลือกระยะเวลาและอ่านนวนิยาย'
  );
  description.style.marginBottom = '20px';
  const qrContainer = createHomeElement('div');
  Object.assign(qrContainer.style, {
    background: '#fff',
    padding: '18px',
    borderRadius: '16px',
    display: 'inline-block',
    marginBottom: '18px'
  });
  const qrImage = document.createElement('img');
  qrImage.alt = 'QR Code Quick-Pick';
  qrImage.referrerPolicy = 'no-referrer';
  Object.assign(qrImage.style, {
    width: '200px',
    height: '200px',
    display: 'block'
  });
  qrImage.addEventListener('error', () => {
    const errorMessage = createHomeElement('p', '', 'ไม่สามารถสร้าง QR Code ได้');
    errorMessage.style.color = '#333';
    qrContainer.replaceChildren(errorMessage);
  }, { once: true });
  qrImage.src = qrImgUrl;
  qrContainer.append(qrImage);
  const urlText = createHomeElement('p', '', shareUrl);
  urlText.style.wordBreak = 'break-all';
  urlText.style.marginBottom = '20px';
  const doneButton = createHomeElement('button', 'btn-yellow', 'เสร็จสิ้น');
  doneButton.type = 'button';
  doneButton.style.width = '100%';
  doneButton.addEventListener('click', closeQrModal);
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) closeQrModal();
  });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeQrModal();
    }
    if (event.key === 'Tab') {
      if (event.shiftKey && document.activeElement === closeButton) {
        event.preventDefault();
        doneButton.focus();
      } else if (!event.shiftKey && document.activeElement === doneButton) {
        event.preventDefault();
        closeButton.focus();
      }
    }
  });
  modal.append(closeButton, heading, description, qrContainer, urlText, doneButton);
  backdrop.append(modal);
  root.replaceChildren(backdrop);
  closeButton.focus();
}

// Real-time Favorite Synchronization
function refreshHomeFavoriteButtons() {
  document.querySelectorAll('.book-item-fav-btn[data-book-id]').forEach(button => {
    const bookId = button.dataset.bookId;
    if (!bookId) return;
    const book = allBooks.find(item => String(item.book_id ?? item.id ?? '').trim() === bookId);
    updateHomeFavoriteButton(button, AppState.isFavorite(bookId), book?.title || '');
  });
}
window.addEventListener('quickpick:library-changed', event => {
  if (['favorites', 'all'].includes(event.detail?.type)) refreshHomeFavoriteButtons();
});
