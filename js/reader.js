/**
 * Quick-Pick Automated Book - Reader Page Logic
 * Connected to Firebase Firestore for Comments, Book Average Rating & Service Feedback.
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

async function loadBookAverageRating(bookId) {
  const summaryEl = document.getElementById('bookAvgRatingSummary');
  if (!summaryEl || !bookId) return;

  try {
    const { average, count } = await AppState.getBookRatingSummary(bookId);
    if (count > 0) {
      summaryEl.innerHTML = `<span style="color: #eab308;">★</span> คะแนนเฉลี่ย <strong>${average.toFixed(1)} / 5.0</strong> (จาก ${count.toLocaleString()} ผู้ให้คะแนน)`;
    } else {
      summaryEl.textContent = 'ยังไม่มีคะแนนประเมิน เป็นคนแรกที่ให้ดาวหนังสือเล่มนี้!';
    }
  } catch (err) {
    console.error('Load book average rating error:', err);
    summaryEl.textContent = 'ไม่สามารถโหลดคะแนนเฉลี่ยได้';
  }
}

async function handleRateCurrentBook() {
  if (!currentBook) return;

  const bookId = currentBook.book_id || currentBook.id;
  const bookTitle = currentBook.title || 'นวนิยาย';
  const btnRate = document.getElementById('btnRateBook');
  if (btnRate) btnRate.disabled = true;

  try {
    await AppState.addBookRatingToFirebase(bookId, bookTitle, currentBookRating);

    const statusEl = document.getElementById('bookRatingStatusText');
    if (statusEl) {
      statusEl.innerHTML = `<span style="color: #10b981; font-weight: 600;"><i class="fi fi-sr-check"></i> บันทึกคะแนน ${currentBookRating} ดาว ให้แก่เรื่องนี้เรียบร้อยแล้ว</span>`;
    }

    await loadBookAverageRating(bookId);
    showToast(`ขอบคุณสำหรับการให้คะแนน ${currentBookRating} ดาว แก่เรื่อง "${bookTitle}"`, 'success');
  } catch (err) {
    console.error('Save book rating error:', err);
    showToast('บันทึกคะแนนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
  } finally {
    if (btnRate) btnRate.disabled = false;
  }
}

function initReaderControls() {
  const paperBtns = document.querySelectorAll('.paper-pill-btn');
  const fontBtns = document.querySelectorAll('.font-btn');
  const articleBox = document.getElementById('readerArticleBox');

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
      allActiveBooks = books;
    }

    if (targetId) {
      currentBook = books.find(b => String(b.book_id ?? b.id) === targetId);
    }

    if (!currentBook) {
      currentBook = pickRandomBook(currentFilterTime);
    }

    if (currentBook) {
      renderBookDetails(currentBook);
      await AppState.addToHistory(currentBook, 'read');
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

function pickRandomBook(timeFilter = null) {
  let pool = allActiveBooks;
  if (timeFilter) {
    const filtered = allActiveBooks.filter(b => parseInt(b.read_time, 10) === timeFilter);
    if (filtered.length > 0) pool = filtered;
  }

  if (pool.length > 1 && currentBook) {
    pool = pool.filter(b => (b.book_id || b.id) !== (currentBook.book_id || currentBook.id));
  }

  const randomIndex = Math.floor(Math.random() * pool.length);
  return pool[randomIndex] || null;
}

function renderBookDetails(book) {
  const titleMetaEl = document.getElementById('readerTitleMeta');
  const headingEl = document.getElementById('readerHeading');
  const textEl = document.getElementById('readerText');

  if (titleMetaEl) titleMetaEl.textContent = `เรื่อง : ${book.title || ''} / ${book.author || ''}`;
  if (headingEl) headingEl.textContent = book.excerpt_type || 'คำโปรย';
  if (textEl) {
    renderFormattedBookContent(
      textEl,
      book.content || 'ไม่มีเนื้อหาตัวอย่าง'
    );
  }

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
    const coverSrc = typeof resolveBookCoverUrl === 'function'
      ? resolveBookCoverUrl(book.cover_url)
      : (book.cover_url || 'assets/logo.png');

    if (book.cover_url && coverSrc !== 'assets/logo.png') {
      coverWrapEl.innerHTML = `<img src="${coverSrc}" alt="${escapeCommentHtml(book.title)}" referrerpolicy="no-referrer" class="book-card-cover-img" onerror="this.onerror=null; this.parentElement.innerHTML='<div class=\\'book-card-cover-placeholder\\'><i class=\\'fi fi-rr-book-alt\\' style=\\'font-size: 2.2rem;\\'></i><div style=\\'font-size:0.8rem; font-weight:600;\\'>${escapeCommentHtml(book.title)}</div></div>';">`;
    } else {
      coverWrapEl.innerHTML = `
        <div class="book-card-cover-placeholder">
          <i class="fi fi-rr-book-alt" style="font-size: 2.2rem;"></i>
          <div style="font-size: 0.8rem; font-weight: 600;">${escapeCommentHtml(book.title)}</div>
        </div>
      `;
    }
  }

  if (btnOpac) {
    btnOpac.onclick = () => {
      AppState.recordOpacClick(book.title || 'นวนิยาย');
      const opacUrl = book.opac_url || 'https://webopac.lib.buu.ac.th/';
      window.open(opacUrl, '_blank', 'noopener,noreferrer');
    };
  }

  const bookId = book.book_id || book.id;
  updateFavoriteButtonState(bookId);
  if (btnFav) {
    btnFav.onclick = async () => {
      if (!currentBook || btnFav.disabled) return;
      const id = String(currentBook.book_id ?? currentBook.id);
      const uid = firebaseAuth.currentUser?.uid;
      btnFav.disabled = true;
      try {
        const res = await AppState.toggleFavorite(id);
        if (!res.success) {
          showToast(res.message, 'error');
          return;
        }
        if (firebaseAuth.currentUser?.uid !== uid) return;
        if (String(currentBook?.book_id ?? currentBook?.id) === id) {
          updateFavoriteButtonState(id);
        }
        showToast(res.isFavorite ? 'บันทึกเป็นรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว', 'success');
      } catch (error) {
        console.error('Favorite error:', error);
        showToast('ไม่สามารถบันทึกรายการโปรดได้', 'error');
      } finally {
        btnFav.disabled = false;
      }
    };
  }

  loadBookAverageRating(bookId);
  renderCommentsList(bookId);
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

let randomNextBusy = false;
async function handleRandomNext() {
  if (randomNextBusy) return;
  const nextBook = pickRandomBook(currentFilterTime);
  if (!nextBook || (currentBook && String(nextBook.book_id ?? nextBook.id) === String(currentBook.book_id ?? currentBook.id))) {
    showToast('ไม่มีหนังสือเรื่องอื่นในหมวดหมู่นี้', 'info');
    return;
  }
  randomNextBusy = true;
  const uid = firebaseAuth.currentUser?.uid;
  try {
    if (currentBook) await AppState.addToHistory(currentBook, 'skipped');
    if (firebaseAuth.currentUser?.uid !== uid) return;
    currentBook = nextBook;
    renderBookDetails(currentBook);
    window.scrollTo({ top: 80, behavior: 'smooth' });
    showToast(`สุ่มเรื่องใหม่: ${nextBook.title}`, 'info');
    await AppState.addToHistory(currentBook, 'read');
  } catch (error) {
    console.error('Random book error:', error);
    showToast('ไม่สามารถสุ่มหนังสือได้ กรุณาลองใหม่', 'error');
  } finally {
    randomNextBusy = false;
  }
}

function openRatingModal() {
  if (!firebaseAuth.currentUser) { showToast('กรุณาเข้าสู่ระบบก่อนประเมินบริการ', 'error'); return; }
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
          <textarea class="form-textarea" id="ratingFeedbackText" maxlength="500" style="min-height: 140px;" placeholder="เขียนความประทับใจ ข้อเสนอแนะ หรือนวนิยายที่อยากให้มีเพิ่มเติม เพื่อพัฒนาการบริการห้องสมุด..."></textarea>
          <div id="ratingFeedbackCount" style="text-align:right;">0/500</div>
        </div>
        <button class="btn-yellow" id="submitServiceRating" style="width: 100%;" onclick="submitRating()">ส่งคะแนนความพึงพอใจ</button>
      </div>
    </div>
  `;

  const field = root.querySelector('#ratingFeedbackText');
  field.addEventListener('input', () => { root.querySelector('#ratingFeedbackCount').textContent = field.value.length + '/500'; });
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
    const btn = root.querySelector('#submitServiceRating');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await AppState.addRating(selectedScore, feedbackText);
      closeCommonModal();
      showToast('ขอบพระคุณสำหรับคะแนนความพึงพอใจของคุณ!', 'success');
    } catch (err) {
      console.error('Save service rating error:', err);
      showToast(err.message === 'ALREADY_RATED' ? 'คุณประเมินบริการเดือนนี้แล้ว' : err.message === 'AUTH_REQUIRED' ? 'กรุณาเข้าสู่ระบบด้วยบัญชีสมาชิก' : err.message === 'FEEDBACK_TOO_LONG' ? 'ข้อเสนอแนะต้องไม่เกิน 500 ตัวอักษร' : 'ส่งคะแนนไม่สำเร็จ กรุณาตรวจสอบเวลาและลองใหม่', 'error');
    } finally { btn.disabled = false; }
  };
}


// ป้องกัน HTML Injection
function escapeCommentHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  }[char]));
}

// แสดงวันและเวลาของความคิดเห็น
function formatCommentTime(item) {
  const date = item.createdAt?.toDate?.()
    || new Date(item.createdAtIso || '');
  if (isNaN(date.getTime())) return '';
  return date.toLocaleString('th-TH', {
    day: 'numeric', month: 'short', year: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });
}

// รูปโปรไฟล์ความคิดเห็น
function renderCommentAvatar(item) {
  const avatar = String(item.avatar || '');
  const valid = /^https?:\/\//i.test(avatar)
    || /^data:image\/(png|jpeg|webp|gif);base64,/i.test(avatar);
  return `<div class="comment-avatar">
    ${valid
      ? `<img src="${escapeCommentHtml(avatar)}" alt="รูปโปรไฟล์" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><i class="fi fi-rr-user" hidden></i>`
      : '<i class="fi fi-rr-user"></i>'}
  </div>`;
}

// เมนูจัดการความคิดเห็น
function renderCommentActions(item, uid, legacy = false) {
  if (!uid || legacy) return '';
  if (item.userId === uid) {
    return `<button type="button" class="comment-action-link comment-delete-btn"
      data-action="delete" data-id="${escapeCommentHtml(item.id)}">
      <i class="fi fi-rr-trash"></i> ลบ
    </button>`;
  }
  return `<details class="comment-more-menu">
    <summary title="จัดการความคิดเห็น" aria-label="เมนูความคิดเห็น">⋯</summary>
    <div class="comment-menu-dropdown">
      <button type="button" data-action="report" data-id="${escapeCommentHtml(item.id)}">
        <i class="fi fi-rr-flag"></i> รายงานความคิดเห็น
      </button>
      <button type="button" data-action="spoiler" data-id="${escapeCommentHtml(item.id)}">
        <i class="fi fi-rr-eye-crossed"></i> ติดเครื่องหมายสปอยล์
      </button>
    </div>
  </details>`;
}

// แสดงข้อความและซ่อนสปอยล์
function renderCommentText(item, spoilers) {
  const text = escapeCommentHtml(item.text);
  if (item.isSpoiler || spoilers.includes(item.id)) {
    return `<details class="comment-spoiler">
      <summary><i class="fi fi-rr-eye-crossed"></i>
        ความคิดเห็นนี้อาจมีสปอยล์ — กดเพื่ออ่าน
      </summary>
      <div class="comment-text-content">${text}</div>
    </details>`;
  }
  return `<div class="comment-text-content">${text}</div>`;
}

// โหลดความคิดเห็นทั้งหมด
let commentRenderVersion = 0;
async function renderCommentsList(bookId) {
  const container = document.getElementById('commentsContainer');
  if (!container) return;
  const version = ++commentRenderVersion;
  container.innerHTML = '<div class="comment-empty">กำลังโหลดความคิดเห็น...</div>';
  try {
    const comments = await AppState.getCommentsFromFirebase(bookId);
    const uid = firebaseAuth.currentUser?.uid;
    const spoilers = await AppState.getPersonalSpoilers().catch(() => []);
    if (version !== commentRenderVersion) return;
    if (!comments.length) {
      container.innerHTML = '<div class="comment-empty">ยังไม่มีความคิดเห็น เป็นคนแรกที่เริ่มพูดคุยเกี่ยวกับหนังสือเล่มนี้!</div>';
      return;
    }
    container.innerHTML = comments.map(item => {
      const likedBy = Array.isArray(item.likedBy) ? item.likedBy : [];
      const liked = likedBy.includes(uid);
      const id = escapeCommentHtml(item.id);
      return `<div class="comment-row" id="comment_${id}">
        ${renderCommentAvatar(item)}
        <div class="comment-body">
          <div class="comment-author-name">
            ${escapeCommentHtml(item.author || 'สมาชิก')}
            <span class="comment-time">${formatCommentTime(item)}</span>
          </div>
          <div class="comment-bubble">
            ${renderCommentText(item, spoilers)}
            <div class="comment-bubble-footer">
              <button type="button" class="comment-action-link ${liked ? 'liked' : ''}"
                data-action="like" data-id="${id}">
                <i class="fi ${liked ? 'fi-sr-heart' : 'fi-rr-heart'}"></i>
                ${liked ? 'ถูกใจแล้ว' : 'ถูกใจ'} ${likedBy.length}
              </button>
              <button type="button" class="comment-action-link"
                data-action="reply" data-id="${id}">
                <i class="fi fi-rr-reply"></i> ตอบกลับ
              </button>
              ${renderCommentActions(item, uid)}
            </div>
          </div>
          ${(item.replies || []).map(reply => `
            <div class="comment-reply-row">
              <div class="reply-body">
                <div class="reply-author-name">
                  ${escapeCommentHtml(reply.author || 'สมาชิก')}
                  <span class="comment-time">${formatCommentTime(reply)}</span>
                </div>
                <div class="reply-bubble">
                  ${renderCommentText(reply, spoilers)}
                  <div class="reply-bubble-footer">
                    <button type="button" class="comment-action-link"
                      data-action="reply" data-id="${id}">ตอบกลับ</button>
                    ${renderCommentActions(reply, uid, !reply.parentId)}
                  </div>
                </div>
              </div>
              ${renderCommentAvatar(reply)}
            </div>`).join('')}
          <div id="replyBox_${id}" class="comment-reply-form" hidden>
            <textarea id="replyInput_${id}" class="form-input"
              rows="1" maxlength="3000"
              placeholder="เขียนคำตอบกลับ..."></textarea>
            <button type="button" class="btn-yellow"
              data-action="submit-reply" data-id="${id}">ส่ง</button>
          </div>
        </div>
      </div>`;
    }).join('');
    container.onclick = async event => {
      const button = event.target.closest('button[data-action]');
      if (!button || button.disabled) return;
      const id = button.dataset.id;
      const action = button.dataset.action;
      button.disabled = true;
      try {
        if (action === 'like') await handleLikeComment(bookId, id);
        if (action === 'reply') toggleReplyBox(bookId, id);
        if (action === 'submit-reply') await submitReply(bookId, id);
        if (action === 'delete') await handleDeleteComment(bookId, id);
        if (action === 'report') await handleReportComment(bookId, id, 'report');
        if (action === 'spoiler') await handleReportComment(bookId, id, 'spoiler');
      } finally {
        button.disabled = false;
      }
    };
  } catch (error) {
    console.error('Load comments:', error);
    if (version === commentRenderVersion) {
      container.innerHTML = '<div class="comment-empty">โหลดความคิดเห็นไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ</div>';
    }
  }
}

// แจ้งเตือนข้อผิดพลาด
function showCommentError(error) {
  console.error(error);
  const messages = {
    AUTH_REQUIRED: 'กรุณาเข้าสู่ระบบก่อนใช้งาน',
    PERMISSION_DENIED: 'คุณไม่มีสิทธิ์ดำเนินการ',
    INVALID_COMMENT: 'กรุณากรอกข้อความไม่เกิน 3,000 ตัวอักษร',
    COMMENT_NOT_FOUND: 'ไม่พบความคิดเห็นนี้'
  };
  showToast(messages[error.message]
    || 'ดำเนินการไม่สำเร็จ: ' + (error.code || error.message), 'error');
}


// ส่งความคิดเห็น
let commentSubmitting = false;
async function handleAddComment() {
  const input = document.getElementById('commentTextInput');
  const button = document.querySelector('.btn-submit-comment');
  if (!input || !currentBook || commentSubmitting) return;
  const text = input.value.trim();
  if (!text) {
    return showToast('กรุณากรอกความคิดเห็น', 'error');
  }
  if (text.length > 3000) {
    return showToast('กรุณากรอกข้อความไม่เกิน 3,000 ตัวอักษร', 'error');
  }
  const bookId = currentBook.book_id || currentBook.id;
  const originalButton = button?.innerHTML;
  commentSubmitting = true;
  input.disabled = true;
  if (button) {
    button.disabled = true;
    button.textContent = 'กำลังส่ง...';
  }
  try {
    await AppState.addCommentToFirebase(bookId, text);
    input.value = '';
    showToast('บันทึกความคิดเห็นเรียบร้อยแล้ว', 'success');
    if (String(currentBook?.book_id || currentBook?.id) === String(bookId)) {
      await renderCommentsList(bookId);
    }
  } catch (error) {
    showCommentError(error);
  } finally {
    commentSubmitting = false;
    input.disabled = false;
    if (button) {
      button.disabled = false;
      button.innerHTML = originalButton;
    }
  }
}


// กดถูกใจความคิดเห็น
async function handleLikeComment(bookId, commentId) {
  try {
    const result = await AppState.toggleCommentLikeFirebase(commentId);
    await renderCommentsList(bookId);
    showToast(result.liked ? 'ถูกใจความคิดเห็นแล้ว' : 'ยกเลิกถูกใจแล้ว', 'success');
  } catch (error) {
    showCommentError(error);
  }
}

// เปิดกล่องตอบกลับ
function toggleReplyBox(bookId, commentId) {
  if (!firebaseAuth.currentUser) {
    return showToast('กรุณาเข้าสู่ระบบก่อนตอบกลับ', 'error');
  }
  const box = document.getElementById(`replyBox_${commentId}`);
  if (!box) return;
  box.hidden = !box.hidden;
  if (!box.hidden) document.getElementById(`replyInput_${commentId}`)?.focus();
}


// ส่งคำตอบกลับ
const replySubmitting = new Set();
async function submitReply(bookId, commentId) {
  const input = document.getElementById(`replyInput_${commentId}`);
  const box = document.getElementById(`replyBox_${commentId}`);
  const button = box?.querySelector('button[data-action="submit-reply"]');
  const key = `${bookId}:${commentId}`;
  if (!input || replySubmitting.has(key)) return;
  const text = input.value.trim();
  if (!text) {
    return showToast('กรุณากรอกข้อความตอบกลับ', 'error');
  }
  if (text.length > 3000) {
    return showToast('กรุณากรอกข้อความไม่เกิน 3,000 ตัวอักษร', 'error');
  }
  const originalButton = button?.innerHTML;
  replySubmitting.add(key);
  input.disabled = true;
  if (button) {
    button.disabled = true;
    button.textContent = 'กำลังส่ง...';
  }
  try {
    await AppState.addReplyToFirebase(commentId, text);
    input.value = '';
    if (String(currentBook?.book_id || currentBook?.id) === String(bookId)) {
      await renderCommentsList(bookId);
    }
    showToast('ส่งคำตอบกลับเรียบร้อยแล้ว', 'success');
  } catch (error) {
    showCommentError(error);
  } finally {
    replySubmitting.delete(key);
    input.disabled = false;
    if (button) {
      button.disabled = false;
      button.innerHTML = originalButton;
    }
  }
}


// ลบความคิดเห็นของตัวเอง
async function handleDeleteComment(bookId, commentId) {
  if (!confirm('คุณต้องการลบความคิดเห็นนี้หรือไม่?')) return;
  try {
    await AppState.deleteCommentFromFirebase(commentId);
    await renderCommentsList(bookId);
    showToast('ลบความคิดเห็นเรียบร้อยแล้ว', 'success');
  } catch (error) {
    showCommentError(error);
  }
}

// รายงานความคิดเห็นและสปอยล์
async function handleReportComment(bookId, commentId, type) {
  try {
    await AppState.requireFirebaseUser();
    let reason = '';
    if (type === 'report') {
      reason = prompt('กรุณาระบุเหตุผลในการรายงานความคิดเห็น');
      if (reason === null) return;
      if (!reason.trim()) return showToast('กรุณาระบุเหตุผล', 'error');
    } else {
      if (!confirm('ต้องการติดเครื่องหมายสปอยล์ให้ความคิดเห็นนี้หรือไม่?')) return;
      reason = 'ความคิดเห็นมีเนื้อหาสปอยล์';
    }
    await AppState.reportCommentToFirebase(commentId, type, reason);
    await renderCommentsList(bookId);
    showToast(type === 'spoiler'
      ? 'ซ่อนสปอยล์และส่งให้แอดมินตรวจสอบแล้ว'
      : 'ส่งรายงานให้แอดมินเรียบร้อยแล้ว', 'success');
  } catch (error) {
    showCommentError(error);
  }
}

// โหลดความคิดเห็นใหม่เมื่อสถานะบัญชีเปลี่ยน
document.addEventListener('DOMContentLoaded', () => {
  firebaseAuth.onAuthStateChanged(() => {
    if (currentBook) {
      renderCommentsList(currentBook.book_id || currentBook.id);
    }
  });
});

// ปิดเมนูจุดสามจุดเมื่อคลิกด้านนอก
document.addEventListener('click', event => {
  document.querySelectorAll('.comment-more-menu[open]').forEach(menu => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});


// Keyboard Controls for Comments
document.addEventListener('keydown', event => {
  const input = event.target;
  if (!(input instanceof HTMLElement)) return;
  if (event.key !== 'Enter' || event.shiftKey) return;
  if (event.isComposing || event.keyCode === 229) return;
  const isComment = input.id === 'commentTextInput';
  const isReply = input.id.startsWith('replyInput_');
  if (!isComment && !isReply) return;
  event.preventDefault();
  if (event.repeat || input.disabled) return;
  if (!input.value.trim()) return;
  if (isComment) {
    handleAddComment();
    return;
  }
  const replyForm = input.closest('.comment-reply-form');
  const submitButton = replyForm?.querySelector(
    'button[data-action="submit-reply"]'
  );
  if (submitButton && !submitButton.disabled) {
    submitButton.click();
  }
});

// ==================== RENDER FORMATTED CONTENT ====================

function renderFormattedBookContent(element, content) {
  const prefix = 'QP_RICH_V1:';
  const raw = String(content ?? '');

  element.replaceChildren();

  // รองรับหนังสือเดิม
  if (!raw.startsWith(prefix)) {
    element.textContent = raw;
    return;
  }

  try {
    const delta = JSON.parse(raw.slice(prefix.length));

    if (!Array.isArray(delta.ops)) {
      throw new Error('Invalid content format');
    }

    let paragraph = document.createElement('div');
    paragraph.className = 'reader-paragraph';

    const allowedAlignments = [
      'left',
      'center',
      'right',
      'justify'
    ];

    delta.ops.forEach(op => {
      if (typeof op.insert !== 'string') return;

      const parts = op.insert.split('\n');

      parts.forEach((part, index) => {
        paragraph.appendChild(
          document.createTextNode(part)
        );

        if (index < parts.length - 1) {
          const alignment = op.attributes?.align;
          const indent = Number(
            op.attributes?.indent || 0
          );

          paragraph.style.textAlign =
            allowedAlignments.includes(alignment)
              ? alignment
              : 'left';

          paragraph.style.paddingLeft =
            `${Math.min(8, Math.max(0, indent || 0)) * 2}em`;

          if (!paragraph.textContent) {
            paragraph.appendChild(
              document.createElement('br')
            );
          }

          element.appendChild(paragraph);

          paragraph = document.createElement('div');
          paragraph.className = 'reader-paragraph';
        }
      });
    });

    if (paragraph.textContent) {
      element.appendChild(paragraph);
    }

  } catch (error) {
    console.error('Render content error:', error);
    element.textContent = 'ไม่สามารถแสดงเนื้อหาตัวอย่างได้';
  }
}
// Real-time Favorite Synchronization
window.addEventListener('quickpick:library-changed', event => {
  if (currentBook && ['favorites', 'all'].includes(event.detail?.type)) {
    updateFavoriteButtonState(currentBook.book_id ?? currentBook.id);
  }
});
