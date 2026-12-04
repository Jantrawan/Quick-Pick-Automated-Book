let bookContentEditor = null;

const BOOK_CONTENT_PREFIX = 'QP_RICH_V1:';

// ==================== INITIALIZE EDITOR ====================

function initBookContentEditor(content = '') {
  bookContentEditor = new Quill('#bf_content_editor', {
    theme: 'snow',
    placeholder: 'พิมพ์เนื้อเรื่องตัวอย่าง หรือคำโปรยที่นี่...',

    formats: [
      'align',
      'indent'
    ],

    modules: {
      toolbar: [
        [{ align: [] }],
        [{ indent: '-1' }, { indent: '+1' }],
        ['clean']
      ],

      history: {
        delay: 1000,
        maxStack: 100,
        userOnly: true
      },

      keyboard: {
        bindings: {
          customTab: {
            key: 'Tab',
            shiftKey: false,

            handler: function (range) {
              this.quill.insertText(
                range.index,
                '\u3000\u3000',
                'user'
              );

              this.quill.setSelection(
                range.index + 2,
                0,
                'silent'
              );

              return false;
            }
          },

          customShiftTab: {
            key: 'Tab',
            shiftKey: true,

            handler: function (range) {
              const start = Math.max(0, range.index - 2);

              const previousText = this.quill.getText(
                start,
                range.index - start
              );

              if (previousText === '\u3000\u3000') {
                this.quill.deleteText(start, 2, 'user');
              } else {
                this.quill.format('indent', '-1', 'user');
              }

              return false;
            }
          }
        }
      }
    }
  });

  loadBookEditorContent(content);
}

// ==================== LOAD CONTENT ====================

function loadBookEditorContent(content) {
  const raw = String(content ?? '');

  if (raw.startsWith(BOOK_CONTENT_PREFIX)) {
    try {
      const delta = JSON.parse(
        raw.slice(BOOK_CONTENT_PREFIX.length)
      );

      bookContentEditor.setContents(delta, 'silent');
      bookContentEditor.history.clear();

      return;
    } catch (error) {
      console.error('Invalid book content:', error);
    }
  }

  // รองรับหนังสือเก่าที่เป็นข้อความธรรมดา
  bookContentEditor.setText(raw, 'silent');
  bookContentEditor.history.clear();
}

// ==================== SAVE CONTENT ====================

function getBookEditorContent() {
  if (!bookContentEditor) return '';

  return BOOK_CONTENT_PREFIX +
    JSON.stringify(bookContentEditor.getContents());
}