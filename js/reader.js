/**
 * Quick-Pick Automated Book - Reader Page Logic
 * Strictly designed according to ระบบอ่านหนังสือ.pdf
 */

let currentBook = null;
let allActiveBooks = [];
let currentFilterTime = null;
let currentBookRating = 5;

document.addEventListener('DOMContentLoaded', async () => {
  initReaderControls();
  initBookRatingComponent();
  await loadReaderBook();
});

/**
 * Initialize 5-Star Book Rating Component below Comment box (Requirement 2)
 */
function initBookRatingComponent() {
  const starsContainer = document.getElementById('bookRatingStars');
  if (!starsContainer) return;

  const starElements = starsContainer.querySelectorAll('.star-rating-btn');
  const btnRate = document.getElementById('btnRateBook');

  function updateStarDisplay(score) {
    starElements.forEach(s => {
      const val = parseInt(s.dataset.star, 10);
      s.classList.toggle('active', val <= score);
    });
  }

  starElements.forEach(s => {
    s.addEventListener('mouseover', () => {
      const val = parseInt(s.dataset.star, 10);
      updateStarDisplay(val);
    });

    s.addEventListener('click', () => {
      currentBookRating = parseInt(s.dataset.star, 10);
      updateStarDisplay(currentBookRating);
      if (btnRate) {
        btnRate.innerHTML = `<i class="fi fi-rr-star"></i> บันทึกคะแนน ${currentBookRating} ดาว`;
      }
    });
  });

  starsContainer.addEventListener('mouseleave', () => {
    updateStarDisplay(currentBookRating);
  });
}

async function handleRateCurrentBook() {
  if (!currentBook) return;

  const bookId = currentBook.book_id || currentBook.id || null;
  const bookTitle = currentBook.title || 'นวนิยาย';
  const btnRate = document.getElementById('btnRateBook');
  if (btnRate) btnRate.disabled = true;

  try {
    await AppState.addRating(currentBookRating, `ให้คะแนนหนังสือนวนิยาย: ${bookTitle}`, {
      type: 'book',
      bookId,
      bookTitle
    });

    const statusEl = document.getElementById('bookRatingStatusText');
    if (statusEl) {
      statusEl.innerHTML = `<span style="color: #10b981; font-weight: 600;"><i class="fi fi-sr-check"></i> บันทึกคะแนน ${currentBookRating} ดาว ให้แก่เรื่องนี้เรียบร้อยแล้ว</span>`;
    }

    showToast(`ขอบคุณสำหรับการให้คะแนน ${currentBookRating} ดาว แก่เรื่อง "${bookTitle}"`, 'success');
  } catch (err) {
    console.error('Save book rating error:', err);
    showToast('บันทึกคะแนนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
  } finally {
    if (btnRate) btnRate.disabled = false;
  }
}

/**
 * Initialize paper background mode and font size selectors
 */
function initReaderControls() {
  const paperBtns = document.querySelectorAll('.paper-pill-btn');
  const fontBtns = document.querySelectorAll('.font-btn');
  const articleBox = document.getElementById('readerArticleBox');

  // Load saved preferences
  const savedPaper = localStorage.getItem('quickpick_reader_paper') || 'eyecare';
  const savedFont = localStorage.getItem('quickpick_reader_font') || 'medium';

  applyPaperMode(savedPaper);
  applyFontSize(savedFont);

  paperBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.paper;
      applyPaperMode(mode);
      localStorage.setItem('quickpick_reader_paper', mode);
    });
  });

  fontBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const size = btn.dataset.font;
      applyFontSize(size);
      localStorage.setItem('quickpick_reader_font', size);
    });
  });

  function applyPaperMode(mode) {
    if (!articleBox) return;
    articleBox.classList.remove('paper-eyecare', 'paper-white', 'paper-dark');
    articleBox.classList.add(`paper-${mode}`);
    paperBtns.forEach(b => b.classList.toggle('active', b.dataset.paper === mode));
  }

  function applyFontSize(size) {
    if (!articleBox) return;
    articleBox.classList.remove('font-small', 'font-medium', 'font-large');
    articleBox.classList.add(`font-${size}`);
    fontBtns.forEach(b => b.classList.toggle('active', b.dataset.font === size));
  }
}

/**
 * Load book based on query params (?id=... or ?time=...)
 */
async function loadReaderBook() {
  const params = new URLSearchParams(window.location.search);
  const targetId = params.get('id');
  const targetTime = params.get('time');

  if (targetTime) {
    currentFilterTime = parseInt(targetTime, 10);
  }

  try {
    const books = await BookAPI.getAllBooks();
    allActiveBooks = books.filter(b => b.status === 'active' || b.status === true || !b.status);

    if (allActiveBooks.length === 0) {
      allActiveBooks = books; // Fallback to all if status filtering leaves none
    }

    if (targetId) {
      currentBook = books.find(b => (b.book_id || b.id) === targetId);
    }

    if (!currentBook) {
      // Pick random book by time or generic random
      currentBook = pickRandomBook(currentFilterTime);
    }

    if (currentBook) {
      renderBookDetails(currentBook);
      AppState.addToHistory(currentBook, 'read');
    } else {
      document.getElementById('readerContentWrapper').innerHTML = `
        <div style="text-align: center; padding: 60px 20px;">
          <h2>ไม่พบข้อมูลหนังสือ</h2>
          <p style="color: var(--color-text-sub); margin: 14px 0 24px;">ไม่พบรายการหนังสือที่คุณต้องการ หรือหนังสืออาจถูกปิดการแสดงผล</p>
          <a href="index.html" class="btn-yellow">กลับสู่หน้าหลัก</a>
        </div>
      `;
    }
  } catch (err) {
    console.error('Error loading reader book:', err);
    showToast('เกิดข้อผิดพลาดในการโหลดข้อมูลหนังสือ', 'error');
  }
}

/**
 * Pick a random book from pool, optionally filtering by read_time
 */
function pickRandomBook(timeFilter = null) {
  let pool = allActiveBooks;
  if (timeFilter) {
    const filtered = allActiveBooks.filter(b => parseInt(b.read_time, 10) === timeFilter);
    if (filtered.length > 0) pool = filtered;
  }

  // Avoid picking the exact same book if pool has more than 1
  if (pool.length > 1 && currentBook) {
    pool = pool.filter(b => (b.book_id || b.id) !== (currentBook.book_id || currentBook.id));
  }

  const randomIndex = Math.floor(Math.random() * pool.length);
  return pool[randomIndex] || null;
}

/**
 * Render the book content and purple card
 */
function renderBookDetails(book) {
  // 1. Excerpt Area
  const titleMetaEl = document.getElementById('readerTitleMeta');
  const headingEl = document.getElementById('readerHeading');
  const textEl = document.getElementById('readerText');

  if (titleMetaEl) {
    titleMetaEl.textContent = `เรื่อง : ${book.title || ''} / ${book.author || ''}`;
  }
  if (headingEl) {
    headingEl.textContent = book.excerpt_type || 'คำโปรย';
  }
  if (textEl) {
    textEl.textContent = book.content || 'ไม่มีเนื้อหาตัวอย่าง';
  }

  // 2. Purple Card Info
  const coverEl = document.getElementById('bookCoverImg');
  const coverWrapEl = document.getElementById('bookCoverWrapper');
  const cardTitleEl = document.getElementById('cardBookTitle');
  const cardAuthorEl = document.getElementById('cardBookAuthor');
  const cardPubEl = document.getElementById('cardBookPublisher');
  const cardCallNoEl = document.getElementById('cardBookCallNumber');
  const btnOpac = document.getElementById('btnOpac');
  const btnFav = document.getElementById('btnFav');

  if (cardTitleEl) cardTitleEl.textContent = book.title || '-';
  if (cardAuthorEl) cardAuthorEl.textContent = book.author || '-';
  if (cardPubEl) cardPubEl.textContent = book.publisher ? `${book.publisher} ${book.pub_year || ''}` : '-';
  if (cardCallNoEl) cardCallNoEl.textContent = book.call_number || '-';

  if (coverWrapEl) {
    if (book.cover_url) {
      coverWrapEl.innerHTML = `<img src="${book.cover_url}" alt="${book.title}" class="book-card-cover-img" onerror="this.onerror=null; this.parentElement.innerHTML='<div class=\\'book-card-cover-placeholder\\'><i class=\\'fi fi-rr-book-alt\\' style=\\'font-size: 2.2rem;\\'></i><div style=\\'font-size:0.8rem; font-weight:600;\\'>${book.title}</div></div>';">`;
    } else {
      coverWrapEl.innerHTML = `
        <div class="book-card-cover-placeholder">
          <i class="fi fi-rr-book-alt" style="font-size: 2.2rem;"></i>
          <div style="font-size: 0.8rem; font-weight: 600;">${book.title}</div>
        </div>
      `;
    }
  }

  // OPAC Link
  if (btnOpac) {
    btnOpac.onclick = () => {
      AppState.recordOpacClick(book.title || 'นวนิยาย');
      const opacUrl = book.opac_url || 'https://webopac.lib.buu.ac.th/';
      window.open(opacUrl, '_blank', 'noopener,noreferrer');
    };
  }

  // Favorite Button
  updateFavoriteButtonState(book.book_id || book.id);
  if (btnFav) {
    btnFav.onclick = () => {
      const bookId = currentBook.book_id || currentBook.id;
      const res = AppState.toggleFavorite(bookId);
      if (!res.success) {
        showToast(res.message, 'error');
      } else {
        updateFavoriteButtonState(bookId);
        showToast(res.isFavorite ? 'บันทึกเป็นรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว', 'success');
      }
    };
  }

  // 3. Render Comments
  renderCommentsList(book.book_id || book.id);
}

function updateFavoriteButtonState(bookId) {
  const btnFav = document.getElementById('btnFav');
  if (!btnFav) return;
  const isFav = AppState.isFavorite(bookId);
  btnFav.classList.toggle('favorited', isFav);
  btnFav.innerHTML = isFav 
    ? '<i class="fi fi-sr-heart"></i>' 
    : '<i class="fi fi-rr-heart"></i>';
}

/**
 * Handle "สุ่มใหม่" button
 */
function handleRandomNext() {
  if (currentBook) {
    AppState.addToHistory(currentBook, 'skipped');
  }

  const nextBook = pickRandomBook(currentFilterTime);
  if (nextBook) {
    currentBook = nextBook;
    renderBookDetails(currentBook);
    AppState.addToHistory(currentBook, 'read');

    // Smooth scroll to top of article
    window.scrollTo({ top: 80, behavior: 'smooth' });
    showToast(`สุ่มเรื่องใหม่: ${nextBook.title}`, 'info');
  } else {
    showToast('ไม่มีหนังสือเรื่องอื่นในหมวดหมู่นี้', 'info');
  }
}

/**
 * Handle "ให้คะแนนบริการของเรา" button
 */
function openRatingModal() {
  const root = document.getElementById('commonModalRoot');
  root.innerHTML = `
    <div class="modal-backdrop show">
      <div class="modal-card" style="text-align: center;">
        <button class="modal-close-btn" onclick="closeCommonModal()"><i class="fi fi-rr-cross"></i></button>
        <div style="font-size: 3rem; color: var(--color-yellow); margin-bottom: 8px;">★</div>
        <h2 style="margin-bottom: 8px;">ให้คะแนนบริการของเรา</h2>
        <p style="color: var(--color-text-sub); font-size: 0.95rem; margin-bottom: 24px;">
          ความพึงพอใจในการใช้งานระบบแนะนำหนังสือ Quick-Pick Automated Book
        </p>
        <div id="starRatingGroup" style="display: flex; justify-content: center; gap: 10px; font-size: 2.2rem; color: #d1c8d6; cursor: pointer; margin-bottom: 24px;">
          <span class="star-item" data-val="1">★</span>
          <span class="star-item" data-val="2">★</span>
          <span class="star-item" data-val="3">★</span>
          <span class="star-item" data-val="4">★</span>
          <span class="star-item" data-val="5">★</span>
        </div>
        <div class="form-group" style="margin-bottom: 24px; text-align: left;">
          <label class="form-label"><i class="fi fi-rr-edit" style="color: var(--color-purple);"></i> ข้อเสนอแนะเพิ่มเติมสำหรับการให้บริการ (ความคิดเห็น / คำแนะนำ)</label>
          <textarea class="form-textarea" id="ratingFeedbackText" style="min-height: 140px;" placeholder="เขียนความประทับใจ ข้อเสนอแนะ หรือนวนิยายที่อยากให้มีเพิ่มเติม เพื่อพัฒนาการบริการห้องสมุด..."></textarea>
        </div>
        <button class="btn-yellow" style="width: 100%;" onclick="submitRating()">ส่งคะแนนความพึงพอใจ</button>
      </div>
    </div>
  `;

  let selectedScore = 5;
  const stars = root.querySelectorAll('.star-item');
  updateStars(5);

  stars.forEach(s => {
    s.addEventListener('mouseover', () => updateStars(parseInt(s.dataset.val, 10)));
    s.addEventListener('click', () => {
      selectedScore = parseInt(s.dataset.val, 10);
      updateStars(selectedScore);
    });
  });

  root.querySelector('#starRatingGroup').addEventListener('mouseleave', () => updateStars(selectedScore));

  function updateStars(score) {
    stars.forEach(s => {
      const val = parseInt(s.dataset.val, 10);
      s.style.color = (val <= score) ? 'var(--color-yellow)' : '#d1c8d6';
    });
  }

  window.submitRating = async function() {
    const feedbackEl = document.getElementById('ratingFeedbackText');
    const feedbackText = feedbackEl ? feedbackEl.value : '';
    try {
      await AppState.addRating(selectedScore, feedbackText, { type: 'service' });
      closeCommonModal();
      showToast('ขอบพระคุณสำหรับคะแนนความพึงพอใจของคุณ!', 'success');
    } catch (err) {
      console.error('Save service rating error:', err);
      showToast('ส่งคะแนนความพึงพอใจไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
    }
  };
}

/**
 * Comments section logic
 */
function renderCommentsList(bookId) {
  const container = document.getElementById('commentsContainer');
  if (!container) return;

  const comments = AppState.getComments(bookId);

  if (comments.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; color: var(--color-text-sub); padding: 24px 0;">
        ยังไม่มีความคิดเห็น เป็นคนแรกที่เริ่มพูดคุยเกี่ยวกับหนังสือเล่มนี้!
      </div>
    `;
    return;
  }

  container.innerHTML = comments.map(c => {
    const isLiked = AppState.isCommentLiked(c.id);
    return `
    <div class="comment-row" id="comment_${c.id}">
      <div class="comment-avatar">
        <i class="fi fi-rr-user"></i>
      </div>
      <div class="comment-body">
        <div class="comment-author-name">${c.author}</div>
        <div class="comment-bubble">
          <div>${c.text}</div>
          <div class="comment-bubble-footer">
            <button class="comment-action-link ${isLiked ? 'liked' : ''}" onclick="handleLikeComment('${bookId}', '${c.id}')" title="${isLiked ? 'คลิกเพื่อยกเลิกถูกใจ' : 'คลิกเพื่อถูกใจ'}">
              <i class="fi ${isLiked ? 'fi-sr-heart' : 'fi-rr-heart'}"></i> ${isLiked ? 'ถูกใจแล้ว' : 'ถูกใจ'} ${c.likes || 0}
            </button>
            <button class="comment-action-link" onclick="toggleReplyBox('${bookId}', '${c.id}')">
              <i class="fi fi-rr-reply"></i> ตอบกลับ
            </button>
          </div>
        </div>

        <!-- Nested Replies -->
        ${(c.replies && c.replies.length > 0) ? c.replies.map(r => `
          <div class="comment-reply-row">
            <div class="reply-body">
              <div class="reply-author-name">${r.author}</div>
              <div class="reply-bubble">
                <div>${r.text}</div>
                <div class="reply-bubble-footer">
                  <span style="font-size: 0.75rem; opacity: 0.8;">${r.timestamp || ''}</span>
                  <button class="comment-action-link" onclick="toggleReplyBox('${bookId}', '${c.id}')">
                    ตอบกลับ
                  </button>
                </div>
              </div>
            </div>
            <div class="comment-avatar" style="width: 38px; height: 38px; min-width: 38px; font-size: 1.1rem;">
              <i class="fi fi-rr-user"></i>
            </div>
          </div>
        `).join('') : ''}

        <!-- Inline Reply Input Box (Hidden by default) -->
        <div id="replyBox_${c.id}" style="display: none; margin-top: 10px; padding-left: 20px;">
          <div style="display: flex; gap: 8px;">
            <input type="text" id="replyInput_${c.id}" class="form-input" placeholder="เขียนคำตอบกลับ..." style="border-radius: var(--radius-full); padding: 8px 16px;">
            <button class="btn-yellow" style="padding: 6px 16px; font-size: 0.85rem;" onclick="submitReply('${bookId}', '${c.id}')">ส่ง</button>
          </div>
        </div>
      </div>
    </div>
  `;
  }).join('');
}

function handleAddComment() {
  const input = document.getElementById('commentTextInput');
  if (!input) return;

  const text = input.value.trim();
  if (!text) {
    showToast('กรุณากรอกความคิดเห็นก่อนกดส่ง', 'error');
    return;
  }

  if (!currentBook) return;

  const bookId = currentBook.book_id || currentBook.id;
  AppState.addComment(bookId, text);
  input.value = '';
  renderCommentsList(bookId);
  showToast('เพิ่มความคิดเห็นเรียบร้อยแล้ว', 'success');
}

function handleLikeComment(bookId, commentId) {
  const res = AppState.toggleCommentLike(bookId, commentId);
  renderCommentsList(bookId);
  if (res.liked) {
    showToast('ถูกใจความคิดเห็นแล้ว', 'success');
  } else {
    showToast('ยกเลิกการถูกใจแล้ว', 'info');
  }
}

function toggleReplyBox(bookId, commentId) {
  const box = document.getElementById(`replyBox_${commentId}`);
  if (box) {
    box.style.display = (box.style.display === 'none') ? 'block' : 'none';
    if (box.style.display === 'block') {
      const input = document.getElementById(`replyInput_${commentId}`);
      if (input) input.focus();
    }
  }
}

function submitReply(bookId, commentId) {
  const input = document.getElementById(`replyInput_${commentId}`);
  if (!input) return;

  const text = input.value.trim();
  if (!text) {
    showToast('กรุณากรอกข้อความตอบกลับ', 'error');
    return;
  }

  AppState.addReply(bookId, commentId, text);
  renderCommentsList(bookId);
  showToast('ส่งคำตอบกลับเรียบร้อยแล้ว', 'success');
}
