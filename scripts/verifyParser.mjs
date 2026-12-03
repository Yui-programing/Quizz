import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const PDF_PATH = path.resolve('public/de-006.pdf');

async function main() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const { extractPageLines, parseQuizFromPages } = await vite.ssrLoadModule(
      '/src/utils/pdfParser.ts'
    );
    const { serializeQuizState, deserializeQuizState } = await vite.ssrLoadModule(
      '/src/utils/quizStorage.ts'
    );

    const bytes = new Uint8Array(await fs.readFile(PDF_PATH));
    const pdfDoc = await pdfjsLib.getDocument({
      data: bytes,
      verbosity: 0,
    }).promise;

    const pageTexts = [];
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      pageTexts.push(extractPageLines(textContent.items));
    }
    await pdfDoc.destroy();

    const questions = parseQuizFromPages(pageTexts);

    assert.equal(questions.length, 100, `Expected 100 questions, got ${questions.length}`);

    for (let i = 0; i < 100; i++) {
      const q = questions[i];
      assert.equal(q.id, i + 1, `Expected question id ${i + 1}, got ${q.id}`);
      assert.ok(
        q.stem.trim().length > 10,
        `Question ${q.id} stem is too short: "${q.stem}"`
      );
      assert.equal(
        q.options.map((o) => o.key).join(','),
        'A,B,C,D',
        `Question ${q.id} missing A,B,C,D options: ${JSON.stringify(q.options)}`
      );
      for (const opt of q.options) {
        assert.ok(
          opt.text.trim().length > 0,
          `Question ${q.id} option ${opt.key} is empty`
        );
      }
      assert.match(q.correctAnswer, /^[A-D]$/, `Question ${q.id} invalid answer`);
    }

    const byId = new Map(questions.map((q) => [q.id, q]));

    // Spot-check đáp án theo trang 17
    const expectedAnswers = {
      1: 'A',
      2: 'B',
      6: 'A',
      10: 'C',
      24: 'B',
      42: 'A',
      67: 'B',
      68: 'D',
      73: 'D',
      82: 'D',
      96: 'D',
      100: 'D',
    };
    for (const [idStr, ans] of Object.entries(expectedAnswers)) {
      const id = Number(idStr);
      assert.equal(
        byId.get(id)?.correctAnswer,
        ans,
        `Question ${id} expected answer ${ans}, got ${byId.get(id)?.correctAnswer}`
      );
    }

    // Kiểm tra các câu cần đọc kỹ
    const starredIds = [6, 13, 14, 42, 64, 67, 82, 96, 100];
    for (const id of starredIds) {
      const exp = byId.get(id)?.explanation ?? '';
      assert.ok(exp.length > 20, `Question ${id} missing explanation`);
    }

    const exp100 = byId.get(100)?.explanation ?? '';
    assert.ok(
      !exp100.includes('VOAI 2025') && !exp100.includes('Đối chiếu kỹ thuật'),
      `Question 100 explanation leaked footer: "${exp100}"`
    );

    // Kiểm tra các câu đã vá nội dung code/math
    assert.ok(byId.get(6)?.stem.includes('CountVectorizer'));
    assert.ok(byId.get(6)?.options[0].text.includes('BCEWithLogitsLoss'));
    assert.ok(byId.get(73)?.stem.includes('21     X = Add()([X_shortcut, X])'));

    // Kiểm tra round-trip lưu & khôi phục tiến trình (bao gồm tách/gắn lại imageUrl)
    const sampleAll = questions.map((q) =>
      q.id === 26 ? { ...q, imageUrl: 'data:image/jpeg;base64,SAMPLE26' } : q
    );
    const samplePart = sampleAll.slice(0, 33);
    const rawSaved = serializeQuizState({
      version: 1,
      fileName: 'Mã đề 006 (VOAI 2025)',
      allQuestions: sampleAll,
      activePartIndex: 0,
      partSessions: {
        0: {
          questions: samplePart,
          currentIndex: 12,
          answers: { 1: 'A', 26: 'C' },
          completed: false,
        },
      },
      retrySession: null,
    });
    const parsedRawJson = JSON.parse(rawSaved);
    assert.equal(
      parsedRawJson.partSessions[0].questions.find((q) => q.id === 26)?.imageUrl,
      undefined,
      'Expected duplicate imageUrl to be stripped from serialized session'
    );
    const restored = deserializeQuizState(rawSaved);
    assert.ok(restored, 'Expected deserialized state to be non-null');
    assert.equal(restored.activePartIndex, 0);
    assert.equal(restored.partSessions[0].currentIndex, 12);
    assert.equal(restored.partSessions[0].answers[26], 'C');
    assert.equal(
      restored.partSessions[0].questions.find((q) => q.id === 26)?.imageUrl,
      'data:image/jpeg;base64,SAMPLE26',
      'Expected imageUrl to be rehydrated onto session questions'
    );

    console.log(
      `PASS: Parsed ${questions.length} questions, 100/100 A-D options, ${starredIds.length} starred notes, and persistence round-trip verified.`
    );
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
