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
      currentBook = books.find(b => (b.book_id || b.id) === targetId);
    }

    if (!currentBook) {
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
  if (textEl) textEl.textContent = book.content || 'ไม่มีเนื้อหาตัวอย่าง';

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
    btnFav.onclick = () => {
      const id = currentBook.book_id || currentBook.id;
      const res = AppState.toggleFavorite(id);
      if (!res.success) {
        showToast(res.message, 'error');
      } else {
        updateFavoriteButtonState(id);
        showToast(res.isFavorite ? 'บันทึกเป็นรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว', 'success');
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

function handleRandomNext() {
  if (currentBook) {
    AppState.addToHistory(currentBook, 'skipped');
  }

  const nextBook = pickRandomBook(currentFilterTime);
  if (nextBook) {
    currentBook = nextBook;
    renderBookDetails(currentBook);
    AppState.addToHistory(currentBook, 'read');
    window.scrollTo({ top: 80, behavior: 'smooth' });
    showToast(`สุ่มเรื่องใหม่: ${nextBook.title}`, 'info');
  } else {
    showToast('ไม่มีหนังสือเรื่องอื่นในหมวดหมู่นี้', 'info');
  }
}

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
      await AppState.addRating(selectedScore, feedbackText);
      closeCommonModal();
      showToast('ขอบพระคุณสำหรับคะแนนความพึงพอใจของคุณ!', 'success');
    } catch (err) {
      console.error('Save service rating error:', err);
      showToast('ส่งคะแนนความพึงพอใจไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
    }
  };
}

function escapeCommentHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCommentTime(item) {
  let d = null;
  if (item && item.createdAt && typeof item.createdAt.toDate === 'function') {
    d = item.createdAt.toDate();
  } else if (item && item.createdAtIso) {
    d = new Date(item.createdAtIso);
  }
  if (!d || isNaN(d.getTime())) return '';
  return d.toLocaleDateString('th-TH', {
    day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit'
  });
}

async function renderCommentsList(bookId) {
  const container = document.getElementById('commentsContainer');
  if (!container) return;

  container.innerHTML = `
    <div style="text-align: center; color: var(--color-text-sub); padding: 20px 0;">
      กำลังโหลดความคิดเห็น...
    </div>
  `;

  try {
    const comments = await AppState.getCommentsFromFirebase(bookId);
    const currentUid = (typeof firebaseAuth !== 'undefined' && firebaseAuth && firebaseAuth.currentUser)
      ? firebaseAuth.currentUser.uid
      : (AppState.getUser()?.uid || null);

    if (comments.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; color: var(--color-text-sub); padding: 24px 0;">
          ยังไม่มีความคิดเห็น เป็นคนแรกที่เริ่มพูดคุยเกี่ยวกับหนังสือเล่มนี้!
        </div>
      `;
      return;
    }

    container.innerHTML = comments.map(c => {
      const likedBy = Array.isArray(c.likedBy) ? c.likedBy : [];
      const isLiked = currentUid ? likedBy.includes(currentUid) : false;
      const likesCount = typeof c.likes === 'number' ? c.likes : likedBy.length;
      const timeLabel = formatCommentTime(c);

      return `
      <div class="comment-row" id="comment_${c.id}">
        <div class="comment-avatar">
          ${c.avatar
            ? `<img src="${escapeCommentHtml(c.avatar)}" alt="${escapeCommentHtml(c.author)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
            : `<i class="fi fi-rr-user"></i>`}
        </div>
        <div class="comment-body">
          <div class="comment-author-name">
            ${escapeCommentHtml(c.author || 'สมาชิก')}
            ${timeLabel ? `<span style="font-size: 0.75rem; font-weight: 400; color: var(--color-text-sub); margin-left: 8px;">${timeLabel}</span>` : ''}
          </div>
          <div class="comment-bubble">
            <div>${escapeCommentHtml(c.text)}</div>
            <div class="comment-bubble-footer">
              <button class="comment-action-link ${isLiked ? 'liked' : ''}" onclick="handleLikeComment('${bookId}', '${c.id}')" title="${isLiked ? 'คลิกเพื่อยกเลิกถูกใจ' : 'คลิกเพื่อถูกใจ'}">
                <i class="fi ${isLiked ? 'fi-sr-heart' : 'fi-rr-heart'}"></i> ${isLiked ? 'ถูกใจแล้ว' : 'ถูกใจ'} ${likesCount}
              </button>
              <button class="comment-action-link" onclick="toggleReplyBox('${bookId}', '${c.id}')">
                <i class="fi fi-rr-reply"></i> ตอบกลับ
              </button>
            </div>
          </div>

          ${(Array.isArray(c.replies) && c.replies.length > 0) ? c.replies.map(r => `
            <div class="comment-reply-row">
              <div class="reply-body">
                <div class="reply-author-name">${escapeCommentHtml(r.author || 'สมาชิก')}</div>
                <div class="reply-bubble">
                  <div>${escapeCommentHtml(r.text)}</div>
                  <div class="reply-bubble-footer">
                    <span style="font-size: 0.75rem; opacity: 0.8;">${formatCommentTime(r)}</span>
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
  } catch (err) {
    console.error('Load comments error:', err);
    container.innerHTML = `
      <div style="text-align: center; color: #ef4444; padding: 20px 0;">
        โหลดความคิดเห็นไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ
      </div>
    `;
  }
}

async function handleAddComment() {
  const input = document.getElementById('commentTextInput');
  if (!input) return;

  const text = input.value.trim();
  if (!text) {
    showToast('กรุณากรอกความคิดเห็นก่อนกดส่ง', 'error');
    return;
  }
  if (!currentBook) return;

  const bookId = currentBook.book_id || currentBook.id;
  try {
    await AppState.addCommentToFirebase(bookId, text);
    input.value = '';
    await renderCommentsList(bookId);
    showToast('เพิ่มความคิดเห็นเรียบร้อยแล้ว', 'success');
  } catch (err) {
    if (err.message === 'AUTH_REQUIRED') {
      showToast('กรุณาเข้าสู่ระบบก่อนแสดงความคิดเห็น', 'error');
      return;
    }
    console.error('Add comment error:', err);
    showToast('ส่งความคิดเห็นไม่สำเร็จ: ' + (err.code || err.message), 'error');
  }
}

async function handleLikeComment(bookId, commentId) {
  try {
    const res = await AppState.toggleCommentLikeFirebase(commentId);
    await renderCommentsList(bookId);
    showToast(res.liked ? 'ถูกใจความคิดเห็นแล้ว' : 'ยกเลิกการถูกใจแล้ว', res.liked ? 'success' : 'info');
  } catch (err) {
    if (err.message === 'AUTH_REQUIRED') {
      showToast('กรุณาเข้าสู่ระบบก่อนกดถูกใจความคิดเห็น', 'error');
      return;
    }
    console.error('Like comment error:', err);
    showToast('ไม่สามารถกดถูกใจได้: ' + (err.code || err.message), 'error');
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

async function submitReply(bookId, commentId) {
  const input = document.getElementById(`replyInput_${commentId}`);
  if (!input) return;

  const text = input.value.trim();
  if (!text) {
    showToast('กรุณากรอกข้อความตอบกลับ', 'error');
    return;
  }

  try {
    await AppState.addReplyToFirebase(commentId, text);
    await renderCommentsList(bookId);
    showToast('ส่งคำตอบกลับเรียบร้อยแล้ว', 'success');
  } catch (err) {
    if (err.message === 'AUTH_REQUIRED') {
      showToast('กรุณาเข้าสู่ระบบก่อนตอบกลับความคิดเห็น', 'error');
      return;
    }
    console.error('Submit reply error:', err);
    showToast('ส่งคำตอบกลับไม่สำเร็จ: ' + (err.code || err.message), 'error');
  }
}