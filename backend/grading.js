'use strict';

/**
 * Chấm bài theo FR-34: một câu đúng khi chọn đúng và đủ mọi đáp án đúng; không có điểm từng phần; bỏ trống là sai.
 * paper: paper_questions; keys: grading_keys; chosen: Map(id câu -> mảng id lựa chọn). Điểm thang 10, làm tròn 2 chữ số.
 */
function gradePaper(paper, keys, chosen) {
  let answeredCount = 0;
  let correctCount = 0;
  let earned = 0;
  let total = 0;
  for (const { id, points } of paper) {
    total += points;
    const picked = chosen.get(id) ?? [];
    if (picked.length === 0) continue;
    answeredCount++;
    const correct = keys[id].optionIds;
    if (picked.length !== correct.length || !correct.every((x) => picked.includes(x))) continue;
    correctCount++;
    earned += points;
  }
  return { answeredCount, correctCount, totalCount: paper.length, score: Math.round((earned / total) * 1000) / 100 };
}

module.exports = { gradePaper };
