import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { OptionKey, QuizOption, QuizQuestion } from '../types/quiz';
import {
  applyVoai006Patch,
  isVoai006Pdf,
  VOAI_006_FIGURE_CROPS,
} from './voai006Patch';

// Cấu hình worker cho pdfjs-dist bằng ?url import của Vite để chạy ổn định trên Vercel (không bị lỗi CORS/404 worker).
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const OPTION_ORDER: Record<OptionKey, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
};

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

/**
 * Gom các TextItem từ PDF.js thành từng dòng theo tọa độ Y (trục dọc)
 * và sắp xếp từ trái sang phải theo tọa độ X để bảo toàn bố cục 1 cột / 2 cột.
 */
export function extractPageLines(items: unknown[]): string {
  const positioned: PositionedTextItem[] = [];
  for (const raw of items) {
    if (
      raw &&
      typeof raw === 'object' &&
      'str' in raw &&
      'transform' in raw &&
      typeof (raw as { str: unknown }).str === 'string'
    ) {
      const item = raw as { str: string; transform: number[]; width?: number };
      if (!item.str) continue;
      positioned.push({
        str: item.str,
        x: item.transform[4] ?? 0,
        y: item.transform[5] ?? 0,
        width: item.width ?? 0,
      });
    }
  }

  // Sắp xếp từ trên xuống dưới (Y giảm dần trong hệ tọa độ PDF)
  positioned.sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: PositionedTextItem[][] = [];
  const Y_TOLERANCE = 3;

  for (const item of positioned) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= Y_TOLERANCE) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEnd = row[0].x;
      for (let i = 0; i < row.length; i++) {
        const cur = row[i];
        const gap = cur.x - prevEnd;
        if (i > 0 && gap > 2) {
          line += gap > 20 ? '   ' : ' ';
        }
        line += cur.str;
        prevEnd = cur.x + cur.width;
      }
      return line.trimEnd();
    })
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

/**
 * BƯỚC 1: Làm sạch văn bản (Text Cleaning)
 * Loại bỏ các dòng header/footer lặp lại ở mỗi trang như "Mã đề 006", "Trang 1/16", "---HẾT---".
 */
export function cleanExamText(rawText: string): string {
  return rawText
    // Chuẩn hóa xuống dòng Windows CRLF -> LF
    .replace(/\r\n?/g, '\n')
    // Loại bỏ dòng header/footer chứa "Mã đề 006" hoặc "Mã Đề: 006." (có thể kèm "Trang X/Y")
    .replace(/^\s*Mã\s+đề\s*:?\s*\d+(?:\s+Trang\s+\d+\s*\/\s*\d+)?\.?\s*$/gimu, '')
    // Loại bỏ chuỗi phân trang "Trang 1/16", "Trang 16/16" ở bất kỳ vị trí nào trên dòng
    .replace(/\bTrang\s+\d+\s*\/\s*\d+\b/giu, '')
    // Loại bỏ dấu kết thúc đề thi như "---HẾT---", "----HẾT---"
    .replace(/[-–—]{2,}\s*HẾT\s*[-–—]{2,}/giu, '')
    // Thu gọn các dòng trống liên tiếp (tối đa 1 dòng trống)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * BƯỚC 2A: Tìm ranh giới phân tách giữa "Nội dung đề thi" và "Trang bảng đáp án" ở cuối file.
 * Chỉ khớp các dòng tiêu đề đứng độc lập (như "Đáp án để ôn tập", "BẢNG ĐÁP ÁN", "Đáp án")
 * và lấy kết quả khớp CUỐI CÙNG để không bị nhầm với chữ "đáp án nào đúng" trong đề bài.
 */
function splitExamAndAnswerSections(pageTexts: string[]): {
  examText: string;
  answerSectionText: string;
} {
  const joined = pageTexts.join('\n');
  const headingRegex =
    /^\s*(?:BẢNG\s+ĐÁP\s+ÁN|Đáp\s+án(?:\s+để\s+ôn\s+tập|\s+tham\s+khảo|\s+chính\s+thức)?)\s*$/gimu;

  let lastMatchIndex = -1;
  let m: RegExpExecArray | null;
  while ((m = headingRegex.exec(joined)) !== null) {
    lastMatchIndex = m.index;
  }

  if (lastMatchIndex !== -1) {
    return {
      examText: joined.slice(0, lastMatchIndex),
      answerSectionText: joined.slice(lastMatchIndex),
    };
  }

  // Fallback nếu tiêu đề trang cuối khác chuẩn: lấy trang cuối làm bảng đáp án
  if (pageTexts.length > 1) {
    return {
      examText: pageTexts.slice(0, -1).join('\n'),
      answerSectionText: pageTexts[pageTexts.length - 1],
    };
  }

  return { examText: joined, answerSectionText: '' };
}

/**
 * BƯỚC 2B: Tách phần đề bài và 4 lựa chọn A, B, C, D trong một khối câu hỏi.
 * Hỗ trợ cả bố cục 1 cột và 2 cột trên cùng 1 dòng (ví dụ "A. ...   B. ..." hoặc "A. ...   C. ...").
 */
function parseQuestionBlock(blockText: string): {
  stem: string;
  options: QuizOption[];
} {
  // Regex tách mốc đáp án A. B. C. D. (PHÂN BIỆT HOA/THƯỜNG: không dùng cờ 'i' để tránh khớp nhầm "d.1-NN")
  const optionMarkerRegex = /\b([A-D])\.[ \t]*/g;
  const rawMatches = [...blockText.matchAll(optionMarkerRegex)];

  if (rawMatches.length === 0) {
    return { stem: blockText.trim(), options: [] };
  }

  // Nếu trong phần đề có ký tự khớp nhầm, ưu tiên bộ 4 mốc cuối cùng bắt đầu từ A.
  let markers = rawMatches;
  if (rawMatches.length > 4) {
    for (let i = rawMatches.length - 4; i >= 0; i--) {
      if (rawMatches[i][1] === 'A') {
        const candidate = rawMatches.slice(i);
        const keys = new Set(candidate.map((x) => x[1]));
        if (keys.size === 4) {
          markers = candidate;
          break;
        }
      }
    }
  }

  const firstIndex = markers[0].index ?? 0;
  const stem = blockText.slice(0, firstIndex).trim();

  const optionMap = new Map<OptionKey, string>();
  for (let i = 0; i < markers.length; i++) {
    const cur = markers[i];
    const key = cur[1] as OptionKey;
    const start = (cur.index ?? 0) + cur[0].length;
    const end =
      i + 1 < markers.length
        ? (markers[i + 1].index ?? blockText.length)
        : blockText.length;

    const text =
      start <= end
        ? blockText
            .slice(start, end)
            .replace(/\s*\n\s*/g, ' ')
            .replace(/[ \t]{2,}/g, ' ')
            .trim()
        : '';

    if (!optionMap.has(key)) {
      optionMap.set(key, text);
    }
  }

  // Sắp xếp lại đúng thứ tự chuẩn A -> B -> C -> D (xử lý trường hợp PDF xếp A, C cùng dòng trên và B, D cùng dòng dưới)
  const options: QuizOption[] = Array.from(optionMap.entries())
    .map(([key, text]) => ({ key, text }))
    .sort((a, b) => OPTION_ORDER[a.key] - OPTION_ORDER[b.key]);

  return { stem, options };
}

/**
 * BƯỚC 3: Tách bảng đáp án (ví dụ: "01 A", "06 A*", "100 D*")
 * và trích xuất mục ghi chú "Các câu cần đọc kỹ" ở cuối trang đáp án.
 */
function parseAnswerSection(rawAnswerSection: string): {
  answers: Map<number, OptionKey>;
  explanations: Map<number, string>;
} {
  const answers = new Map<number, OptionKey>();
  const explanations = new Map<number, string>();

  if (!rawAnswerSection.trim()) {
    return { answers, explanations };
  }

  // Tách thành 2 phần: bảng đáp án ở trên và mục "Các câu cần đọc kỹ" ở dưới
  const notesHeadingMatch = /Các\s+câu\s+cần\s+đọc\s+kỹ/iu.exec(
    rawAnswerSection
  );
  const answerTableRaw = notesHeadingMatch
    ? rawAnswerSection.slice(0, notesHeadingMatch.index)
    : rawAnswerSection;
  const notesRaw = notesHeadingMatch
    ? rawAnswerSection.slice(
        notesHeadingMatch.index + notesHeadingMatch[0].length
      )
    : '';

  // Làm sạch dòng tiêu đề chứa "Mã đề 006" trước khi quét số câu để tránh bắt nhầm số đề
  const cleanedTable = answerTableRaw
    .replace(/Mã\s+đề\s*:?\s*\d+/giu, ' ')
    .replace(/Olympic\s+Trí\s+tuệ\s+nhân\s+tạo\s+\d+/giu, ' ');

  // Regex quét cặp (Số thứ tự câu, Chữ cái đáp án):
  // - \b0*(\d{1,3}) : bắt số câu 1..3 chữ số và bỏ số 0 ở đầu (01 -> 1, 06 -> 6, 100 -> 100)
  // - \s*[|\s]\s*   : dấu phân cách là khoảng trắng hoặc ký tự '|'
  // - ([A-D])\*?    : đáp án A/B/C/D, tùy chọn dấu '*' đi kèm (A*, D*)
  // - (?![a-zA-ZÀ-ỹ0-9_]) : ranh giới phải tránh khớp chữ cái đầu từ tiếng Việt (ví dụ "Dấu")
  const answerPairRegex = /\b0*(\d{1,3})\s*[|\s]\s*([A-D])\*?(?![a-zA-ZÀ-ỹ0-9_])/g;
  let ansMatch: RegExpExecArray | null;
  while ((ansMatch = answerPairRegex.exec(cleanedTable)) !== null) {
    const qNum = Number.parseInt(ansMatch[1], 10);
    const letter = ansMatch[2] as OptionKey;
    if (qNum >= 1 && qNum <= 999) {
      answers.set(qNum, letter);
    }
  }

  if (notesRaw.trim()) {
    // Cắt bỏ các dòng chân trang (footer) ở cuối trang đáp án để không dính vào giải thích câu cuối
    const cleanedNotes = notesRaw
      .replace(
        /(?:^|\n)\s*(?:Đây là đáp án tham khảo|Đối chiếu kỹ thuật|VOAI\s+\d{4}\s*\/)[\s\S]*$/iu,
        ''
      )
      .trim();

    // Tách từng mục giải thích: "Câu 6 (A*). <nội dung giải thích>"
    const noteItemRegex =
      /(?:^|\n)\s*Câu\s+(\d+)\s*(?:\([A-D]\*?\))?[\.:]\s*([\s\S]*?)(?=(?:\n\s*Câu\s+\d+\b)|$)/g;
    let noteMatch: RegExpExecArray | null;
    while ((noteMatch = noteItemRegex.exec(cleanedNotes)) !== null) {
      const qNum = Number.parseInt(noteMatch[1], 10);
      const explanation = noteMatch[2]
        .replace(/\s*\n\s*/g, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
      if (explanation) {
        explanations.set(qNum, explanation);
      }
    }
  }

  return { answers, explanations };
}

/**
 * Hàm phân tích thuần văn bản (độc lập DOM/Browser để dễ kiểm thử cả trên Node lẫn Browser).
 */
export function parseQuizFromPages(pageTexts: string[]): QuizQuestion[] {
  const fullRawText = pageTexts.join('\n');
  const { examText, answerSectionText } = splitExamAndAnswerSections(pageTexts);

  // Áp dụng Bước 1: làm sạch văn bản phần đề thi
  const cleanedExam = cleanExamText(examText);

  // Áp dụng Bước 2: nhận diện điểm bắt đầu mỗi câu hỏi bằng Regex /Câu\s+(\d+)[\.:]\s*/g (neo đầu dòng)
  const questionHeaderRegex = /(?:^|\n)\s*Câu\s+(\d+)[\.:]\s*/g;
  const headers = [...cleanedExam.matchAll(questionHeaderRegex)];

  // Áp dụng Bước 3: trích xuất bảng đáp án và ghi chú giải thích
  const { answers, explanations } = parseAnswerSection(answerSectionText);

  const questions: QuizQuestion[] = [];
  for (let i = 0; i < headers.length; i++) {
    const cur = headers[i];
    const id = Number.parseInt(cur[1], 10);
    const bodyStart = (cur.index ?? 0) + cur[0].length;
    const bodyEnd =
      i + 1 < headers.length
        ? (headers[i + 1].index ?? cleanedExam.length)
        : cleanedExam.length;

    const blockText = cleanedExam.slice(bodyStart, bodyEnd).trim();
    const { stem, options } = parseQuestionBlock(blockText);
    const correctAnswer = answers.get(id) ?? 'A';
    const explanation = explanations.get(id);

    questions.push({
      id,
      stem,
      options,
      correctAnswer,
      ...(explanation ? { explanation } : {}),
    });
  }

  return isVoai006Pdf(fullRawText) ? applyVoai006Patch(questions) : questions;
}

/**
 * Cắt vùng hình minh họa từ trang PDF (chỉ dùng trong trình duyệt với <canvas>)
 * cho các câu hỏi có biểu đồ/ảnh đặc trưng không thể biểu diễn bằng văn bản.
 */
async function renderCroppedFigureDataUrl(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  crop: { x: number; y: number; w: number; h: number }
): Promise<string | undefined> {
  if (typeof document === 'undefined' || pageNumber > pdfDoc.numPages) {
    return undefined;
  }

  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 2 });

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.floor(viewport.width);
  fullCanvas.height = Math.floor(viewport.height);
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) return undefined;

  await page.render({ canvasContext: fullCtx, viewport }).promise;

  const sx = Math.floor(crop.x * fullCanvas.width);
  const sy = Math.floor(crop.y * fullCanvas.height);
  const sw = Math.floor(crop.w * fullCanvas.width);
  const sh = Math.floor(crop.h * fullCanvas.height);

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) return undefined;

  cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return cropCanvas.toDataURL('image/jpeg', 0.85);
}

/**
 * Đọc toàn bộ file PDF ở phía client-side bằng pdfjs-dist và trả về danh sách câu hỏi hoàn chỉnh.
 */
export async function parseQuizPdf(
  source: ArrayBuffer | Uint8Array
): Promise<QuizQuestion[]> {
  const bytes =
    source instanceof Uint8Array ? source : new Uint8Array(source);
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const textContent = await page.getTextContent();
    pageTexts.push(extractPageLines(textContent.items));
  }

  let questions = parseQuizFromPages(pageTexts);

  // Nếu là đề VOAI 2025 Mã đề 006 và đang chạy trên trình duyệt, trích xuất ảnh cho Câu 26 & Câu 58
  if (typeof document !== 'undefined' && isVoai006Pdf(pageTexts.join('\n'))) {
    const figureEntries = await Promise.all(
      VOAI_006_FIGURE_CROPS.map(async (spec) => {
        const url = await renderCroppedFigureDataUrl(pdfDoc, spec.page, spec);
        return [spec.questionId, url] as const;
      })
    );
    const figureMap = new Map(figureEntries);
    questions = questions.map((q) => {
      const imageUrl = figureMap.get(q.id);
      return imageUrl ? { ...q, imageUrl } : q;
    });
  }

  await pdfDoc.destroy();
  return questions;
}
