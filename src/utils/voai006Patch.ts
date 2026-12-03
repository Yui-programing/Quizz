import type { OptionKey, QuizOption, QuizQuestion } from '../types/quiz';

export interface FigureCropSpec {
  questionId: number;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Hai câu có hình ảnh minh họa trong đề VOAI 2025 - Mã đề 006
 * (tọa độ chuẩn hóa 0..1 theo kích thước trang PDF, không chứa vùng tô vàng đáp án).
 */
export const VOAI_006_FIGURE_CROPS: FigureCropSpec[] = [
  { questionId: 26, page: 5, x: 0.28, y: 0.475, w: 0.44, h: 0.235 },
  { questionId: 58, page: 10, x: 0.17, y: 0.248, w: 0.68, h: 0.195 },
];

export function isVoai006Pdf(rawText: string): boolean {
  return (
    /Olympic\s+Trí\s+tuệ\s+nhân\s+tạo\s+2025/i.test(rawText) &&
    /Mã\s+đề\s*:?\s*006/i.test(rawText)
  );
}

function replaceOptions(
  current: QuizOption[],
  updates: Partial<Record<OptionKey, string>>
): QuizOption[] {
  return current.map((opt) =>
    updates[opt.key] !== undefined ? { ...opt, text: updates[opt.key]! } : opt
  );
}

/**
 * Khôi phục các đoạn mã / bảng bị nhúng dạng ảnh và các ký tự toán học Cambria Math
 * bị lỗi bảng CMap Unicode trong file PDF "VOAI 2025 - Mã đề 006".
 */
export function applyVoai006Patch(questions: QuizQuestion[]): QuizQuestion[] {
  return questions.map((q) => {
    switch (q.id) {
      case 6:
        return {
          ...q,
          stem: [
            'Giả sử bạn đang xây dựng một mô hình phân loại cảm xúc văn bản (positive/negative) bằng cách sử dụng biểu diễn Bag-of-Words (BoW) và PyTorch (phiên bản ≥ 1.6). Dưới đây là đoạn mã tiền xử lý đã được thực hiện:',
            '```',
            'from sklearn.feature_extraction.text import CountVectorizer',
            'from sklearn.model_selection import train_test_split',
            'import torch',
            'import torch.nn as nn',
            'import torch.optim as optim',
            '',
            'texts = ["I love this movie", "I hate this product",',
            '         "Amazing quality", "Terrible service"]',
            'labels = [1, 0, 1, 0]',
            '',
            'vectorizer = CountVectorizer()',
            'X = vectorizer.fit_transform(texts).toarray()',
            'y = torch.tensor(labels)',
            '',
            'X_train, X_test, y_train, y_test = train_test_split(X, y,',
            '    test_size=0.25)',
            '',
            'X_train = torch.tensor(X_train, dtype=torch.float32)',
            '```',
            'Phương án nào sau đây là phần mã đúng để huấn luyện mô hình phân loại nhị phân đơn giản với biểu diễn BoW, một tầng tuyến tính và hàm loss phù hợp.',
          ].join('\n'),
          options: replaceOptions(q.options, {
            A: [
              '```',
              'model = nn.Linear(X_train.shape[1], 1)',
              'loss_fn = nn.BCEWithLogitsLoss()',
              'optimizer = optim.Adam(model.parameters(), lr=0.01)',
              '',
              'for epoch in range(100):',
              '    outputs = model(X_train).squeeze()',
              '    loss = loss_fn(outputs, y_train.float())',
              '    loss.backward()',
              '    optimizer.step()',
              '    optimizer.zero_grad()',
              '```',
            ].join('\n'),
            B: [
              '```',
              'model = nn.Sequential(',
              '    nn.Linear(X_train.shape[1], 10),',
              '    nn.ReLU(),',
              '    nn.Linear(10, 2)',
              ')',
              'loss_fn = nn.NLLLoss()',
              'optimizer = optim.Adam(model.parameters(), lr=0.01)',
              '',
              'for epoch in range(100):',
              '    outputs = model(X_train)',
              '    loss = loss_fn(outputs, y_train)',
              '    loss.backward()',
              '    optimizer.step()',
              '    optimizer.zero_grad()',
              '```',
            ].join('\n'),
            C: [
              '```',
              'model = nn.Linear(X_train.shape[1], 2)',
              'loss_fn = nn.CrossEntropyLoss()',
              'optimizer = optim.Adam(model.parameters(), lr=0.01)',
              '',
              'for epoch in range(100):',
              '    outputs = model(X_train)',
              '    loss = loss_fn(outputs, y_train)',
              '    loss.backward()',
              '    optimizer.step()',
              '    optimizer.zero_grad()',
              '```',
            ].join('\n'),
            D: [
              '```',
              'model = nn.Linear(X_train.shape[1], 1)',
              'loss_fn = nn.MSELoss()',
              'optimizer = optim.Adam(model.parameters(), lr=0.01)',
              '',
              'for epoch in range(100):',
              '    outputs = model(X_train)',
              '    loss = loss_fn(outputs, y_train)',
              '    loss.backward()',
              '    optimizer.step()',
              '    optimizer.zero_grad()',
              '```',
            ].join('\n'),
          }),
        };

      case 10: {
        let stem = q.stem;
        stem = stem.replace(
          'tập P. Chỉ số IoU được tính theo công thức sau:',
          'tập P. Chỉ số IoU được tính theo công thức sau:\n```\nIoU = (Diện tích vùng giao của 2 hộp) / (Diện tích vùng hợp của hai hộp)\n```'
        );
        stem = stem.replace(
          'các hộp đã sắp thứ tự theo độ tin cậy (confidence score) như sau:',
          [
            'các hộp đã sắp thứ tự theo độ tin cậy (confidence score) như sau:',
            '```',
            'ID  | Toạ độ (x₁, y₁, x₂, y₂) (pixel) | Độ tin cậy',
            'B₁  | (0, 0, 100, 100)                | 0.95',
            'B₂  | (10, 10, 90, 90)                | 0.90',
            'B₃  | (105, 105, 200, 200)            | 0.85',
            '```',
          ].join('\n')
        );
        return {
          ...q,
          stem,
          options: replaceOptions(q.options, {
            A: 'B₁ và B₂',
            B: 'Chỉ B₁',
            C: 'B₁ và B₃',
            D: 'B₂ và B₃',
          }),
        };
      }

      case 24:
        return {
          ...q,
          stem: 'Giả sử rằng bạn sử dụng phương pháp 1-láng giềng gần nhất (1-NN) để dự đoán nhãn lớp cho dữ liệu x, dựa trên tập huấn luyện D và thước đo khoảng cách d. 1-NN sẽ đưa ra dự đoán nào cho x?',
          options: replaceOptions(q.options, {
            A: 'y* trong đó (a*, y*) = arg min_{(a, y) ∈ D} d(x, y)',
            B: 'y* trong đó (a*, y*) = arg min_{(a, y) ∈ D} d(x, a)',
            C: 'a* trong đó (a*, y*) = arg min_{(a, y) ∈ D} d(x, a)',
            D: 'y* trong đó (a*, y*) = min_{(a, y) ∈ D} d(x, a)',
          }),
        };

      case 25:
        return {
          ...q,
          stem: [
            'Xét tập huấn luyện gồm 8 mẫu dưới đây. Mỗi mẫu được mô tả bằng 3 đặc trưng số (F1, F2, F3) và thuộc về một trong ba lớp.',
            '```',
            'ID | F1 | F2 | F3 | Lớp',
            'S1 |  2 |  2 |  0 | Đỏ',
            'S2 |  1 |  3 |  1 | Đỏ',
            'S3 |  0 |  2 |  2 | Đỏ',
            'S4 |  8 |  7 |  7 | Xanh dương',
            'S5 |  9 |  6 |  6 | Xanh dương',
            'S6 |  7 |  7 |  8 | Xanh dương',
            'S7 |  5 |  2 |  5 | Xanh lá',
            'S8 |  6 |  1 |  4 | Xanh lá',
            '```',
            'Sử dụng thuật toán K-láng giềng gần nhất (k-NN) với khoảng cách Euclid và k = 3, lớp nào sẽ được dự đoán cho điểm truy vấn Q = (6, 2, 6)?',
          ].join('\n'),
        };

      case 27:
        return {
          ...q,
          stem: [
            'Cho đoạn mã dưới đây, kích thước của output_tensor là bao nhiêu?',
            '```',
            'import tensorflow as tf',
            '',
            'input_tensor = tf.constant(tf.random.normal(shape=(1, 32, 32, 3)), dtype=tf.float32)',
            '',
            'conv_layer = tf.keras.layers.Conv2D(filters=32, kernel_size=(5, 5),',
            "    strides=(2, 2), padding='same')",
            '',
            'output_tensor = conv_layer(input_tensor)',
            '',
            'print(output_tensor.shape)',
            '```',
          ].join('\n'),
        };

      case 32:
        return {
          ...q,
          stem: [
            'Cho bản đồ đặc trưng sau. Giá trị ở vị trí (0,0) của bản đồ đặc trưng đầu ra sau khi áp dụng lớp gộp trung bình (Average Pooling) với kích thước cửa sổ 3 × 3 và bước nhảy 2 là:',
            '```',
            '[[10,  20,  30,  40],',
            ' [50,  60,  70,  80],',
            ' [90, 100, 110, 120],',
            ' [130, 140, 150, 160]]',
            '```',
          ].join('\n'),
        };

      case 33:
        return {
          ...q,
          stem: [
            q.stem,
            '```',
            'import torch, torchvision.models as models',
            '',
            "model = models.resnet50(weights='DEFAULT')",
            '',
            'for p in model.parameters():',
            '    p.requires_grad_(False)',
            '',
            'model.fc = torch.nn.Identity()',
            '',
            'x = torch.randn(1, 3, 224, 224)',
            '...  # <-- fill here',
            'print(features.shape)',
            '```',
          ].join('\n'),
        };

      case 35:
        return {
          ...q,
          stem: 'Một bộ lọc hình vuông, mỗi cạnh của nó dài k ô vuông. Bộ lọc này được dùng để quét qua một bức ảnh ban đầu có chiều ngang m ô vuông và chiều dọc n ô vuông (m, n > k). Mỗi lần quét, bộ lọc sẽ dịch chuyển đi 2 ô vuông theo cả chiều ngang lẫn chiều dọc. Quá trình quét này không thêm bất kỳ lớp đệm nào vào xung quanh ảnh gốc. Hỏi sau khi quét xong, bức ảnh kết quả (bản đồ đặc trưng đầu ra) sẽ có kích thước bao nhiêu ô vuông chiều ngang và bao nhiêu ô vuông chiều dọc?',
          options: replaceOptions(q.options, {
            A: '(m/2, n/2)',
            B: '(⌊(m − k)/2⌋ + 1, ⌊(n − k)/2⌋ + 1)',
            C: '(m/2 + k, n/2 + k)',
            D: '((m − k + 1)/2, (n − k + 1)/2)',
          }),
        };

      case 37:
        return {
          ...q,
          stem: [
            'Dựa trên tập dữ liệu trong Bảng 1 dưới đây để xây dựng cây quyết định, hãy tính xấp xỉ entropy H(Passed). Cây quyết định này dự đoán liệu sinh viên có qua môn hay không (T là có, F là không), dựa trên điểm CGPA (H: cao, M: trung bình, L: thấp) và việc có ôn tập hay không (T hoặc F).',
            '```',
            'CGPA | Ôn tập | Qua môn',
            'H    | F      | T',
            'H    | T      | T',
            'M    | F      | F',
            'M    | T      | T',
            'L    | F      | F',
            'L    | T      | T',
            '```',
          ].join('\n'),
        };

      case 42:
        return {
          ...q,
          stem: 'Cho trước tập dữ liệu không có nhãn gồm N điểm dữ liệu: {x₁, x₂, ..., x_N}. Chúng ta chạy K-means với 50 lần khởi tạo ngẫu nhiên tâm cụm khác nhau (luôn với cùng số lượng tâm cụm K) và thu được 50 bộ tâm cụm khác nhau. Đâu là cách được gợi ý cho việc chọn 1 kết quả từ 50 kết quả trên để sử dụng?',
          options: replaceOptions(q.options, {
            A: 'Chọn kết quả mà (1/N) ∑_{i=1..N} ||x_i − m_{k_i}||₂² đạt giá trị nhỏ nhất trong 50 lần, với m_{k_i} là tâm cụm mà x_i được gán vào.',
            D: 'Chỉ có cách duy nhất để chọn là yêu cầu dữ liệu phải có nhãn y_i',
          }),
        };

      case 43:
        return {
          ...q,
          stem: q.stem.replace(
            'bao gồm hai lớp tích chập 3 × 3:',
            'bao gồm hai lớp tích chập 3 × 3:\n```\nConv₁: 512 ◄──(3×3, 512, s=1)── 512,    Conv₂: 512 ◄──(3×3, 512, s=1)── 512\n```'
          ),
        };

      case 48:
        return {
          ...q,
          stem: 'Gradient của hàm số 2x² − 3y² + 4y − 10 tại điểm (0, 0) là gì?',
        };

      case 68:
        return {
          ...q,
          stem: 'Xét một Random Forest gồm K cây với nhiệm vụ hồi quy. Mỗi cây quyết định i có thể biểu diễn một hàm T_i(x) của đầu vào x. Random Forest này biểu diễn hàm nào sau đây?',
          options: replaceOptions(q.options, {
            A: 'y(x) = ∑_{i=1..K} T_i(x)',
            B: 'y(x) = max_{i ∈ {1,...,K}} T_i(x)',
            C: 'y(x) = ∏_{i=1..K} T_i(x)',
            D: 'y(x) = (1/K) ∑_{i=1..K} T_i(x)',
          }),
        };

      case 72:
        return {
          ...q,
          options: replaceOptions(q.options, {
            C: 'L₁ Loss',
          }),
        };

      case 73:
        return {
          ...q,
          stem: [
            'Mạng nơ-ron ResNet sử dụng một kỹ thuật quan trọng gọi là kết nối tắt (skip connection) để giải quyết hiện tượng biến mất đạo hàm (Vanishing Gradient) trong quá trình huấn luyện. Dựa trên đoạn mã của khối identity_block dưới đây, hãy liệt kê các thành phần chính của khối theo đúng thứ tự xuất hiện và chỉ ra dòng mã thực hiện phép kết nối tắt.',
            '```',
            ' 1 def identity_block(X, f, filters, stage, block):',
            ' 2',
            " 3     conv_name_base = 'res' + str(stage) + block + '_branch'",
            " 4     bn_name_base = 'bn' + str(stage) + block + '_branch'",
            ' 5',
            ' 6     F1, F2, F3 = filters',
            ' 7',
            ' 8     X_shortcut = X',
            ' 9',
            '10     X = Conv2D(filters = F1, kernel_size = (1, 1), strides = (1,1),',
            "       padding = 'valid', name = conv_name_base + '2a', kernel_initializer = glorot_uniform(seed=0))(X)",
            "11     X = BatchNormalization(axis = 3, name = bn_name_base + '2a')(X)",
            "12     X = Activation('relu')(X)",
            '13',
            '14     X = Conv2D(filters = F2, kernel_size = (f, f), strides = (1, 1),',
            "       padding = 'same', name = conv_name_base + '2b', kernel_initializer = glorot_uniform(seed=0))(X)",
            "15     X = BatchNormalization(axis = 3, name = bn_name_base + '2b')(X)",
            "16     X = Activation('relu')(X)",
            '17',
            '18     X = Conv2D(filters = F3, kernel_size = (1, 1), strides = (1, 1),',
            "       padding = 'valid', name = conv_name_base + '2c', kernel_initializer = glorot_uniform(seed=0))(X)",
            "19     X = BatchNormalization(axis = 3, name = bn_name_base + '2c')(X)",
            '20',
            '21     X = Add()([X_shortcut, X])',
            "22     X = Activation('relu')(X)",
            '23',
            '24     return X',
            '```',
          ].join('\n'),
        };

      case 75:
        return {
          ...q,
          stem: q.stem.replace(
            'Thao tác 𝑠𝑜𝑚𝑒_𝑐𝑜𝑛𝑐𝑎𝑡𝑒𝑛𝑎𝑡𝑖𝑜𝑛_𝑜𝑝𝑒𝑟𝑎𝑡𝑖𝑜𝑛',
            [
              '```',
              '1 # encoder_output.shape = (batch, H, W, C1) in TF/Keras or (batch, C1, H, W) in PyTorch',
              '2 # decoder_input.shape  = (batch, H, W, C2) in TF/Keras or (batch, C2, H, W) in PyTorch',
              '3',
              '4 merged_features = some_concatenation_operation([decoder_input,',
              '5     encoder_output], axis=...)',
              '```',
              'Thao tác some_concatenation_operation',
            ].join('\n')
          ),
        };

      case 80:
        return {
          ...q,
          stem: [
            'Hàm chi phí sử dụng MSE (mean squared error) từ dữ liệu sau là bao nhiêu?',
            '```',
            'Giá trị kỳ vọng | 15 | 17 | 10 | 26 | 14 | 12 | 11 | 13',
            'Giá trị thực tế | 12 | 19 | 15 | 24 | 13 | 14 |  8 | 11',
            '```',
          ].join('\n'),
        };

      case 83:
        return {
          ...q,
          stem: [
            'Bạn đang phát triển một hệ thống phân tích ảnh vệ tinh để xác định các loại cây trồng khác nhau trong một khu vực nông nghiệp rộng lớn. Sau khi tiền xử lý và trích xuất đặc trưng từ ảnh đa phổ, bạn áp dụng một mô hình phân cụm (clustering) dựa trên thuật toán K-means để phân đoạn các vùng có khả năng chứa cùng một loại cây trồng.',
            'Giả sử sau khi chạy thuật toán K-means với K=3, bạn thu được ba cụm C₁, C₂, C₃ đại diện cho ba loại cây trồng tiềm năng. Để đánh giá chất lượng phân cụm, bạn quyết định sử dụng một biến thể của Silhouette Coefficient.',
            'Silhouette Coefficient cho một điểm dữ liệu i được định nghĩa là: s(i) = (b(i) − a(i)) / max(a(i), b(i)), trong đó a(i) là khoảng cách trung bình từ điểm i đến tất cả các điểm khác trong cùng cụm. b(i) là khoảng cách trung bình từ điểm i đến tất cả các điểm trong cụm lân cận gần nhất (khác với cụm của i).',
            'Trong trường hợp đang xét, mỗi pixel trong ảnh sau khi trích xuất đặc trưng có thể được coi là một điểm dữ liệu trong không gian đặc trưng nhiều chiều. Giả sử bạn chọn ngẫu nhiên một pixel p thuộc cụm C₁. Sau khi tính toán, bạn có các giá trị sau:',
            '- Khoảng cách trung bình từ pixel p đến tất cả các pixel khác trong cụm C₁ là a(p) = 0.35.',
            '- Khoảng cách trung bình từ pixel p đến tất cả các pixel trong cụm C₂ là d(p, C₂) = 0.60.',
            '- Khoảng cách trung bình từ pixel p đến tất cả các pixel trong cụm C₃ là d(p, C₃) = 0.45.',
            'Biết rằng b(p) là khoảng cách trung bình nhỏ nhất từ pixel p đến các điểm trong một cụm khác với cụm chứa p. Hãy tính Silhouette Coefficient s(p) cho pixel p.',
          ].join('\n'),
        };

      case 94:
        return {
          ...q,
          stem: [
            'Giả sử các từ được biểu diễn bởi các vector 4 chiều như sau:',
            '```',
            'w1 = [0.8, 0.6, 0.0, 0.2]',
            'w2 = [0.9, 0.5, 0.1, 0.3]',
            'w3 = [1.0, 0.1, 0.0, 0.0]',
            'w4 = [0.0, 0.1, 0.9, 0.3]',
            '```',
            'Hãy tính độ tương đồng cosine giữa w1 và các từ còn lại (w2, w3, w4), sau đó chọn từ gần nhất với w1.',
            'Công thức tính cosine similarity giữa hai vector A và B là:',
            'cosine-similarity(A, B) = (A · B) / (|A| × |B|)',
            'Với: A · B là tích vô hướng giữa hai vector, |A| là độ dài của vector A, tính bằng căn bậc hai tổng bình phương các thành phần',
          ].join('\n'),
        };

      case 100:
        return {
          ...q,
          stem: [
            'Cho các tham số của mô hình SVM (support vector machine) đã huấn luyện và bảng dữ liệu dưới đây, dự đoán cho chỉ số 0 là gì? Vector trọng số: w = [2, −3], Độ lệch: b = 1',
            '```',
            'Chỉ số | X1 | X2',
            '0      |  1 |  2',
            '1      | -1 | -1',
            '2      | -1 |  2',
            '3      |  4 |  5',
            '```',
          ].join('\n'),
        };

      default:
        return q;
    }
  });
}
