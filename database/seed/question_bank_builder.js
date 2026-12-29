'use strict';
/**
 * Builds exactly 20 textbook-grounded questions per topic (101 topics => 2,020 total):
 *   - 10 EASY     (6 EXAM, 4 PRACTICE)
 *   -  6 MEDIUM   (4 EXAM, 2 PRACTICE)
 *   -  4 HARD     (2 EXAM, 2 PRACTICE)
 * Total per topic: 12 EXAM + 8 PRACTICE = 20.
 *
 * Supports:
 *   - 4 to 6 dynamic options (A-F)
 *   - SINGLE_CHOICE, MULTIPLE_CHOICE, NUMERIC
 *   - Rich content blocks (text + code/sql/http)
 *   - MSSV-parameterized templates (`param_spec`)
 */
const BANK_MODULES = [
  require('./banks/mmt'),
  require('./banks/csdl'),
  require('./banks/hdh'),
  require('./banks/ctdl'),
  require('./banks/ktmt'),
  require('./banks/cnpm'),
];

const ALL_BANKS = Object.assign({}, ...BANK_MODULES);

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickDistinct(pool, count, excludeSet, rand) {
  const candidates = pool.filter((item) => !excludeSet.has(item));
  return shuffle(candidates, rand).slice(0, count);
}

function makeOptions(correctList, wrongList, rand) {
  const combined = [
    ...correctList.map((text, idx) => ({ text, isCorrect: true, key: `c${idx}` })),
    ...wrongList.map((text, idx) => ({ text, isCorrect: false, key: `w${idx}` })),
  ];
  const shuffled = shuffle(combined, rand);
  const options = [];
  const answerIds = [];
  for (let i = 0; i < shuffled.length; i++) {
    const id = `o${i + 1}`;
    options.push({ id, content: [{ type: 'text', value: shuffled[i].text }] });
    if (shuffled[i].isCorrect) answerIds.push(id);
  }
  return { options, answerKey: { optionIds: answerIds } };
}

function buildQuestionsForTopics(subjectsData) {
  const result = [];

  for (const subj of subjectsData) {
    // Pool all concepts within this subject so distractors are realistic same-subject terms/facts.
    const subjectConcepts = [];
    for (const ch of subj.chapters) {
      for (const tp of ch.topics) {
        const entry = ALL_BANKS[tp.code];
        if (!entry) {
          throw new Error(`Missing curated bank entry for topic code: ${tp.code}`);
        }
        for (const pair of entry.concepts) {
          subjectConcepts.push({ topicCode: tp.code, term: pair[0], desc: pair[1] });
        }
      }
    }

    const allTerms = Array.from(new Set(subjectConcepts.map((c) => c.term)));
    const allDescs = Array.from(new Set(subjectConcepts.map((c) => c.desc)));

    for (const ch of subj.chapters) {
      for (const tp of ch.topics) {
        const rand = mulberry32(hashSeed(tp.code));
        const entry = ALL_BANKS[tp.code];
        const concepts = entry.concepts; // 8 textbook pairs per topic
        const otherDescs = allDescs.filter((d) => !concepts.some((c) => c[1] === d));
        const otherTerms = allTerms.filter((t) => !concepts.some((c) => c[0] === t));

        const topicRows = [];

        // ------------------------------------------------------------------
        // 10 EASY questions (first 6 -> EXAM, next 4 -> PRACTICE)
        // ------------------------------------------------------------------
        for (let i = 0; i < 10; i++) {
          const bank = i < 6 ? 'EXAM' : 'PRACTICE';
          const pair = concepts[i % concepts.length];
          const [term, desc] = pair;
          const optionCount = i % 3 === 0 ? 5 : 4; // Mix 4 and 5 options (A-E)

          if (i < 5) {
            // Term -> Definition
            const wrongs = pickDistinct(
              [...concepts.map((c) => c[1]), ...otherDescs],
              optionCount - 1,
              new Set([desc]),
              rand
            );
            const { options, answerKey } = makeOptions([desc], wrongs, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'EASY',
              questionType: 'SINGLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `[${subj.name}] Trong chủ đề "${tp.name}", phát biểu nào mô tả đúng khái niệm "${term}"?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `${term}: ${desc}.`,
              points: 1,
            });
          } else if (i < 8) {
            // Definition -> Term
            const wrongs = pickDistinct(
              [...concepts.map((c) => c[0]), ...otherTerms],
              optionCount - 1,
              new Set([term]),
              rand
            );
            const { options, answerKey } = makeOptions([term], wrongs, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'EASY',
              questionType: 'SINGLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `Khái niệm nào sau đây được định nghĩa là: "${desc}"?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `Định nghĩa trên tương ứng chính xác với "${term}".`,
              points: 1,
            });
          } else {
            // Negative check: which statement does NOT belong to this topic
            const foreign = pickDistinct(otherConceptsOrFallback(subjectConcepts, tp.code), 1, new Set(), rand)[0];
            const locals = pickDistinct(concepts.map((c) => c[0]), 3, new Set([foreign.term]), rand);
            const { options, answerKey } = makeOptions([foreign.term], locals, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'EASY',
              questionType: 'SINGLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `Nội dung nào sau đây KHÔNG phải là khái niệm trọng tâm trực tiếp thuộc chủ đề "${tp.name}"?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `"${foreign.term}" thuộc chủ đề khác trong môn ${subj.name}.`,
              points: 1,
            });
          }
        }

        // ------------------------------------------------------------------
        // 6 MEDIUM questions (first 4 -> EXAM, next 2 -> PRACTICE)
        // ------------------------------------------------------------------
        for (let i = 0; i < 6; i++) {
          const bank = i < 4 ? 'EXAM' : 'PRACTICE';

          if (i === 0 && entry.code && entry.codeQ && entry.codeAns) {
            const { options, answerKey } = makeOptions([entry.codeAns], entry.codeWrong.slice(0, 4), rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'MEDIUM',
              questionType: 'SINGLE_CHOICE',
              contentBlocks: [
                { type: 'code', lang: entry.code.lang, value: entry.code.value },
                { type: 'text', value: entry.codeQ },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `Đáp án đúng là ${entry.codeAns}.`,
              points: 1.5,
            });
            continue;
          }

          if (i === 2 || i === 4) {
            // MULTIPLE_CHOICE: select 2 accurate statements from 5-6 options (A-F)
            const picked = shuffle(concepts, rand).slice(0, 2);
            const correctTexts = picked.map((p) => `${p[0]}: ${p[1]}`);
            const optCount = i === 4 ? 6 : 5;
            const wrongPairs = pickDistinct(
              subjectConcepts.filter((c) => c.topicCode !== tp.code),
              optCount - 2,
              new Set(),
              rand
            );
            // Make distractors subtly swapped term/desc so students must actually read carefully.
            const wrongTexts = wrongPairs.map((wp, idx) => {
              const alt = concepts[(i + idx + 1) % concepts.length];
              return `${alt[0]}: ${wp.desc}`;
            });
            const { options, answerKey } = makeOptions(correctTexts, wrongTexts, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'MEDIUM',
              questionType: 'MULTIPLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `(Chọn 2 đáp án đúng) Trong chủ đề "${tp.name}", hai cặp khái niệm – mô tả nào sau đây là chính xác?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `Hai phát biểu đúng là "${picked[0][0]}" và "${picked[1][0]}".`,
              points: 1.5,
            });
            continue;
          }

          // Scenario-based SINGLE_CHOICE (4-5 options)
          const pair = concepts[(i * 2 + 1) % concepts.length];
          const optCount = i % 2 === 1 ? 5 : 4;
          const wrongs = pickDistinct(
            [...concepts.map((c) => c[0]), ...otherTerms],
            optCount - 1,
            new Set([pair[0]]),
            rand
          );
          const { options, answerKey } = makeOptions([pair[0]], wrongs, rand);
          topicRows.push({
            topicCode: tp.code,
            bank,
            difficulty: 'MEDIUM',
            questionType: 'SINGLE_CHOICE',
            contentBlocks: [
              {
                type: 'text',
                value: `Khi thiết kế hoặc phân tích hệ thống liên quan đến "${tp.name}", tình huống yêu cầu: "${pair[1]}". Khái niệm/cơ chế nào phù hợp nhất cần áp dụng?`,
              },
            ],
            options,
            answerKey,
            paramSpec: {},
            explanation: `Cơ chế phù hợp nhất là "${pair[0]}" (${pair[1]}).`,
            points: 1.5,
          });
        }

        // ------------------------------------------------------------------
        // 4 HARD questions (first 2 -> EXAM, next 2 -> PRACTICE)
        // ------------------------------------------------------------------
        for (let i = 0; i < 4; i++) {
          const bank = i < 2 ? 'EXAM' : 'PRACTICE';

          if (i === 0 && entry.numeric) {
            const numSpec = entry.numeric;
            const isParam = Boolean(numSpec.vars && numSpec.answer_expr);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'HARD',
              questionType: 'NUMERIC',
              contentBlocks: [{ type: 'text', value: numSpec.prompt }],
              options: [],
              answerKey: isParam
                ? { expr: numSpec.answer_expr, tolerance: numSpec.tolerance ?? 0 }
                : { value: numSpec.answer, tolerance: numSpec.tolerance ?? 0 },
              paramSpec: isParam
                ? {
                    mode: 'MSSV',
                    vars: numSpec.vars,
                    answer_expr: numSpec.answer_expr,
                    tolerance: numSpec.tolerance ?? 0,
                  }
                : {},
              explanation: isParam
                ? `Câu hỏi tham số hóa theo MSSV. Công thức nghiệm: ${numSpec.answer_expr}.`
                : `Đáp án số chính xác: ${numSpec.answer}.`,
              points: 2,
            });
            continue;
          }

          if (i === 1) {
            // 6-option (A-F) synthesis question combining 2 concepts from the topic
            const pairA = concepts[0];
            const pairB = concepts[3];
            const correctText = `Cả "${pairA[0]}" và "${pairB[0]}" đều đúng: ${pairA[1]}; đồng thời ${pairB[1].toLowerCase()}`;
            const alt1 = concepts[1];
            const alt2 = concepts[4];
            const wrongTexts = [
              `"${pairA[0]}" có nghĩa là ${pairB[1].toLowerCase()}`,
              `"${pairB[0]}" có nghĩa là ${pairA[1].toLowerCase()}`,
              `Chỉ "${pairA[0]}" đúng, còn "${alt1[0]}" có nghĩa là ${pairB[1].toLowerCase()}`,
              `Chỉ "${alt2[0]}" đúng, còn "${pairA[0]}" không liên quan đến chủ đề "${tp.name}"`,
              `Cả "${pairA[0]}" và "${pairB[0]}" đều ngược lại với định nghĩa chuẩn trong ${subj.name}`,
            ];
            const { options, answerKey } = makeOptions([correctText], wrongTexts, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'HARD',
              questionType: 'SINGLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `Đánh giá nhận định tổng hợp về "${pairA[0]}" và "${pairB[0]}" trong chủ đề "${tp.name}". Phương án nào hoàn toàn chính xác?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `Cần nắm chính xác cả hai khái niệm "${pairA[0]}" và "${pairB[0]}" để loại bỏ phương án tráo đổi.`,
              points: 2,
            });
            continue;
          }

          // MULTIPLE_CHOICE (pick 3 true statements from 6 options A-F) or deep 5-option check
          if (i === 2) {
            const shuffled = shuffle(concepts, rand);
            const goods = shuffled.slice(0, 3);
            const badSrc = shuffled.slice(3, 6);
            const correctTexts = goods.map((g) => `"${g[0]}" — ${g[1]}`);
            const wrongTexts = badSrc.map((b, idx) => `"${b[0]}" — ${goods[(idx + 1) % 3][1]}`);
            const { options, answerKey } = makeOptions(correctTexts, wrongTexts, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'HARD',
              questionType: 'MULTIPLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `(Chọn 3 đáp án đúng) Xét các phát biểu chuyên sâu thuộc "${tp.name}" (${subj.name}), những ghép cặp nào chính xác?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `3 cặp đúng: ${goods.map((g) => g[0]).join(', ')}.`,
              points: 2,
            });
          } else {
            const target = concepts[Math.floor(rand() * concepts.length)];
            const swapped = concepts.filter((c) => c[0] !== target[0]);
            const wrongs = shuffle(swapped, rand)
              .slice(0, 4)
              .map((s) => `${s[0]}: ${target[1]}`);
            const { options, answerKey } = makeOptions([`${target[0]}: ${target[1]}`], wrongs, rand);
            topicRows.push({
              topicCode: tp.code,
              bank,
              difficulty: 'HARD',
              questionType: 'SINGLE_CHOICE',
              contentBlocks: [
                {
                  type: 'text',
                  value: `Phát biểu phân biệt nào sau đây ghép đúng tên thuật ngữ với mô tả kỹ thuật trong "${tp.name}"?`,
                },
              ],
              options,
              answerKey,
              paramSpec: {},
              explanation: `Thuật ngữ đúng là "${target[0]}".`,
              points: 2,
            });
          }
        }

        // Strict sanity guard per topic
        if (topicRows.length !== 20) {
          throw new Error(`Expected 20 questions for ${tp.code}, got ${topicRows.length}`);
        }
        result.push(...topicRows);
      }
    }
  }

  return result;
}

function otherConceptsOrFallback(subjectConcepts, excludeTopicCode) {
  return subjectConcepts.filter((c) => c.topicCode !== excludeTopicCode);
}

module.exports = { buildQuestionsForTopics };
