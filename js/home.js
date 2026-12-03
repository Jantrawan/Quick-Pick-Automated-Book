/**
 * Quick-Pick Automated Book
 * Home Page Logic
 * Category Filtering, Search, Pagination and Security
 */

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

// ==================== CATEGORY ICONS ====================
const HOME_GENRE_ICONS = {
  'all': 'apps',
  'recommended': 'star',
  'สืบสวนสอบสวน': 'search-alt',
  'อบอุ่นหัวใจ': 'smile',
  'แฟนตาซี': 'magic-wand',
  'สะท้อนสังคม': 'users-alt',
  'อิงประวัติศาสตร์': 'scroll'
};

// ==================== ESCAPE HTML ====================
function escapeHomeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

// ==================== VALIDATE IMAGE URL ====================
function getSafeCoverUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return DEFAULT_COVER;
  try {
    const url = new URL(raw, document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol)) {
      return DEFAULT_COVER;
    }
    if (url.username || url.password) {
      return DEFAULT_COVER;
    }
    if (url.protocol === 'http:' &&
        url.origin !== window.location.origin) {
      return DEFAULT_COVER;
    }
    return url.href;
  } catch {
    return DEFAULT_COVER;
  }
}

// ==================== NORMALIZE GENRE ====================
function normalizeGenre(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF\s]/g, '')
    .replace(
      /ประวัติศาตร์|ประวัติศาสต์|ประวัติศาสตร(?!์)|ประวัติสาสตร์/g,
      'ประวัติศาสตร์'
    );
}

// ==================== NORMALIZE SEARCH ====================
function normalizeHomeSearch(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase();
}

// ==================== GET CATEGORY ICON ====================
function getGenreIcon(genre) {
  const normalized = normalizeGenre(genre);
  const key = Object.keys(HOME_GENRE_ICONS).find(k =>
    k !== 'all' &&
    k !== 'recommended' &&
    normalized.includes(k)
  );
  return HOME_GENRE_ICONS[key] || 'book-alt';
}

// ==================== CREATE DOM ELEMENT ====================
function createHomeElement(tag, className = '', text = null) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== null) element.textContent = String(text);
  return element;
}

// ==================== CREATE ICON ====================
function createHomeIcon(className) {
  const icon = createHomeElement('i', className);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

// ==================== CHECK BOOK STATUS ====================
function isActiveHomeBook(book) {
  return book &&
    typeof book === 'object' &&
    String(book.status ?? '').trim().toLowerCase() === 'active';
}

// ==================== CHECK RECOMMENDED BOOK ====================
function isRecommendedHomeBook(book) {
  return ['true', '1', 'yes'].includes(
    String(book.is_hidden_gem ?? '').trim().toLowerCase()
  );
}

// ==================== INITIALIZE HOME PAGE ====================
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
  grid.setAttribute('aria-busy', 'true');
  const message = createHomeElement('div', 'books-message');
  message.setAttribute('role', 'status');
  const spinner = createHomeElement('span', 'books-loading-spinner');
  spinner.setAttribute('aria-hidden', 'true');
  message.append(
    spinner,
    document.createTextNode('กำลังเชื่อมต่อฐานข้อมูล Google Sheets...')
  );
  grid.replaceChildren(message);
  if (count) count.textContent = 'กำลังโหลดรายการหนังสือ...';
  if (pagination) {
    pagination.hidden = true;
    pagination.replaceChildren();
  }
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
  const heading = createHomeElement(
    'h3',
    '',
    'เกิดข้อผิดพลาดในการโหลดรายการหนังสือ'
  );
  const description = createHomeElement(
    'p',
    '',
    'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง'
  );
  const retryButton = createHomeElement(
    'button',
    'btn-yellow',
    'ลองใหม่อีกครั้ง'
  );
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
    if (typeof BookAPI === 'undefined' ||
        typeof BookAPI.getAllBooks !== 'function') {
      throw new Error('BookAPI is not available');
    }
    const result = await BookAPI.getAllBooks();
    if (result?.status === 'error') {
      throw new Error(result.message || 'Book API error');
    }
    const books = Array.isArray(result)
      ? result
      : (result?.data ?? result?.books);
    if (!Array.isArray(books)) {
      throw new Error('Invalid book data');
    }
    allBooks = books.filter(isActiveHomeBook);
    currentPage = 1;
    homeBooksLoading = false;
    renderBooks();
  } catch (error) {
    console.error('Error fetching books:', error);
    allBooks = [];
    homeBooksError = true;
    showHomeError();
  } finally {
    homeBooksLoading = false;
    grid.setAttribute('aria-busy', 'false');
  }
}

// ==================== FILTER BOOKS ====================
function getFilteredHomeBooks() {
  let filtered = allBooks.filter(isActiveHomeBook);
  if (activeCategory === 'recommended') {
    filtered = filtered.filter(isRecommendedHomeBook);
  } else if (activeCategory !== 'all') {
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
      ].some(value =>
        normalizeHomeSearch(value).includes(query)
      )
    );
  }
  return filtered;
}

// ==================== EMPTY STATE ====================
function showHomeEmpty(grid) {
  const message = createHomeElement('div', 'books-message');
  message.setAttribute('role', 'status');
  const icon = createHomeIcon('fi fi-rr-book-alt');
  const heading = createHomeElement(
    'h3',
    '',
    'ไม่พบนวนิยายที่ตรงกับเงื่อนไข'
  );
  const description = createHomeElement(
    'p',
    '',
    'ลองค้นหาด้วยคำอื่น หรือเลือกหมวดหมู่อื่นดูสิ'
  );
  message.append(icon, heading, description);
  grid.replaceChildren(message);
}

// ==================== FILTER AND RENDER BOOKS ====================
function renderBooks() {
  const grid = document.getElementById('booksGrid');
  const count = document.getElementById('booksCount');
  if (!grid || homeBooksLoading || homeBooksError) return;
  grid.setAttribute('aria-busy', 'true');
  try {
    const filtered = getFilteredHomeBooks();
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
      pageBooks.forEach(book => {
        fragment.append(renderBookCard(book));
      });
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

  // Book Cover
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

  // Category Badge
  const categoryBadge = createHomeElement(
    'span',
    'book-item-badge badge-category'
  );
  categoryBadge.title = genre;
  categoryBadge.append(
    createHomeIcon(`fi fi-rr-${getGenreIcon(genre)}`),
    createHomeElement('span', '', genre)
  );

  // Reading Time Badge
  const timeBadge = createHomeElement(
    'span',
    'book-item-badge badge-time'
  );
  timeBadge.append(
    createHomeIcon('fi fi-rr-clock'),
    document.createTextNode(` ${readTime} นาที`)
  );
  cover.append(image, categoryBadge, timeBadge);

  // Book Information
  const content = createHomeElement('div', 'book-item-content');
  const information = document.createElement('div');
  const title = createHomeElement(
    'h4',
    'book-item-title',
    bookTitle
  );
  title.title = bookTitle;
  const author = createHomeElement('div', 'book-item-author');
  author.append(
    createHomeIcon('fi fi-rr-feather'),
    createHomeElement('span', '', bookAuthor)
  );
  const callNumberElement = createHomeElement(
    'div',
    'book-item-call-number'
  );
  callNumberElement.style.fontSize = '.8rem';
  callNumberElement.style.color = 'var(--color-secondary)';
  callNumberElement.style.marginTop = '4px';
  callNumberElement.append(
    createHomeIcon('fi fi-rr-barcode'),
    document.createTextNode(` ${callNumber}`)
  );
  information.append(title, author, callNumberElement);

  // Book Actions
  const actions = createHomeElement('div', 'book-item-actions');
  const readButton = createHomeElement(
    bookId ? 'a' : 'span',
    'book-item-read-btn',
    'อ่านตัวอย่าง'
  );
  if (bookId) {
    readButton.href = readerUrl;
    readButton.setAttribute(
      'aria-label',
      `อ่านตัวอย่าง ${bookTitle}`
    );
  } else {
    readButton.setAttribute('aria-disabled', 'true');
  }

  // Favorite Button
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

// ==================== PAGINATION BUTTONS ====================
function renderPagination(totalPages) {
  const nav = document.getElementById('booksPagination');
  if (!nav) return;
  nav.replaceChildren();
  nav.hidden = totalPages <= 1;
  nav.setAttribute('aria-label', 'เปลี่ยนหน้ารายการหนังสือ');
  if (nav.hidden) return;
  const fragment = document.createDocumentFragment();

  // Create Pagination Button
  function addButton(label, page, disabled = false, selected = false) {
    const button = createHomeElement('button', '', label);
    button.type = 'button';
    button.disabled = disabled;
    button.dataset.page = String(page);
    if (selected) {
      button.setAttribute('aria-current', 'page');
    }
    if (/^\d+$/.test(label)) {
      button.setAttribute('aria-label', `หน้าที่ ${page}`);
    }
    button.addEventListener('click', () => {
      if (page < 1 || page > totalPages || page === currentPage) {
        return;
      }
      currentPage = page;
      renderBooks();
      const currentButton = nav.querySelector('[aria-current="page"]');
      currentButton?.focus({ preventScroll: true });
      const reduceMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;
      document.getElementById('bookCatalog')?.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start'
      });
    });
    fragment.append(button);
  }

  // Previous Button
  addButton(
    '‹ ก่อนหน้า',
    currentPage - 1,
    currentPage === 1
  );

  // Page Numbers
  const pages = [...new Set([
    1,
    totalPages,
    ...Array.from(
      { length: 5 },
      (_, i) => currentPage + i - 2
    ).filter(page => page >= 1 && page <= totalPages)
  ])].sort((a, b) => a - b);
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) {
      const dots = createHomeElement('span', '', '…');
      dots.setAttribute('aria-hidden', 'true');
      fragment.append(dots);
    }
    addButton(
      String(page),
      page,
      false,
      page === currentPage
    );
  });

  // Next Button
  addButton(
    'ถัดไป ›',
    currentPage + 1,
    currentPage === totalPages
  );
  nav.append(fragment);
}

// ==================== UPDATE FAVORITE BUTTON ====================
function updateHomeFavoriteButton(button, isFavorite, bookTitle = '') {
  if (!button) return;
  button.classList.toggle('favorited', !!isFavorite);
  button.setAttribute('aria-pressed', String(!!isFavorite));
  button.setAttribute(
    'aria-label',
    isFavorite
      ? `นำ ${bookTitle} ออกจากรายการโปรด`
      : `เพิ่ม ${bookTitle} ในรายการโปรด`
  );
  button.title = isFavorite
    ? 'นำออกจากรายการโปรด'
    : 'เพิ่มในรายการโปรด';
  button.replaceChildren(
    createHomeIcon(
      isFavorite ? 'fi fi-sr-heart' : 'fi fi-rr-heart'
    )
  );
}

// ==================== FAVORITE BOOKS ====================
async function handleToggleHomeFav(event, bookId, bookTitle = '') {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (!bookId || !button || button.disabled) return;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    if (typeof AppState === 'undefined' ||
        typeof AppState.toggleFavorite !== 'function') {
      throw new Error('Favorite service is not available');
    }
    const result = await AppState.toggleFavorite(bookId);
    if (!result?.success) {
      showToast(
        result?.message || 'ไม่สามารถจัดการรายการโปรดได้',
        'error'
      );
      return;
    }
    const isFavorite = typeof result.isFavorite === 'boolean'
      ? result.isFavorite
      : !!AppState.isFavorite(bookId);
    updateHomeFavoriteButton(button, isFavorite, bookTitle);
    showToast(
      isFavorite
        ? 'เพิ่มในรายการโปรดแล้ว'
        : 'นำออกจากรายการโปรดแล้ว',
      'success'
    );
  } catch (error) {
    console.error('Error toggling favorite:', error);
    if (typeof showToast === 'function') {
      showToast('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง', 'error');
    }
  } finally {
    button.disabled = false;
    button.setAttribute('aria-busy', 'false');
  }
}

// ==================== CATEGORY FILTER ====================
function initSearchAndFilter() {
  const chips = document.querySelectorAll('.category-chip');
  const searchInput = document.getElementById('bookSearchInput');
  const selectedChip = document.querySelector('.category-chip.active');
  activeCategory = selectedChip?.dataset.category || 'all';
  searchQuery = searchInput?.value.trim() || '';
  chips.forEach(chip => {
    chip.setAttribute(
      'aria-pressed',
      String(chip.classList.contains('active'))
    );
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

  // Search Input with Debounce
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

  // Close Modal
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

  // Modal Heading
  const heading = createHomeElement('h2');
  heading.id = 'homeQrModalTitle';
  heading.style.marginBottom = '8px';
  heading.append(
    createHomeIcon('fi fi-rr-qrcode'),
    document.createTextNode(' สแกน QR Code')
  );
  const description = createHomeElement(
    'p',
    '',
    'สแกนด้วยสมาร์ตโฟนของคุณ เพื่อเริ่มต้นเลือกระยะเวลาและอ่านนวนิยาย'
  );
  description.style.marginBottom = '20px';

  // QR Code Image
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
    const errorMessage = createHomeElement(
      'p',
      '',
      'ไม่สามารถสร้าง QR Code ได้'
    );
    errorMessage.style.color = '#333';
    qrContainer.replaceChildren(errorMessage);
  }, { once: true });
  qrImage.src = qrImgUrl;
  qrContainer.append(qrImage);

  // Website URL
  const urlText = createHomeElement('p', '', shareUrl);
  urlText.style.wordBreak = 'break-all';
  urlText.style.marginBottom = '20px';

  // Done Button
  const doneButton = createHomeElement(
    'button',
    'btn-yellow',
    'เสร็จสิ้น'
  );
  doneButton.type = 'button';
  doneButton.style.width = '100%';
  doneButton.addEventListener('click', closeQrModal);

  // Modal Accessibility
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
      } else if (!event.shiftKey &&
                 document.activeElement === doneButton) {
        event.preventDefault();
        closeButton.focus();
      }
    }
  });
  modal.append(
    closeButton,
    heading,
    description,
    qrContainer,
    urlText,
    doneButton
  );
  backdrop.append(modal);
  root.replaceChildren(backdrop);
  closeButton.focus();
}