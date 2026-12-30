import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// Node không chạy thẳng file .ts, nên biên dịch trong bộ nhớ
const source = readFileSync(new URL("../src/features/teacher/questionDocParser.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { parseQuestionPastedText } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const one = (body) => {
  const drafts = parseQuestionPastedText(`Câu 1: Hỏi?\n${body}`, "EASY");
  assert.equal(drafts.length, 1);
  return drafts[0];
};
const accepts = (body, options, correct) => {
  const q = one(body);
  assert.deepEqual([q.options, q.correctIndices, q.issues], [options, correct, []]);
};
const rejects = (body, reason) => assert.match(one(body).issues.join(" "), reason);

test("nhận các cách viết thường gặp", () => {
  accepts("A. x\n*B. y", ["x", "y"], [1]);
  accepts("A.x\nB.y\nĐáp án: B", ["x", "y"], [1]);
  accepts("A. x\nB. y\nĐáp án đúng: B", ["x", "y"], [1]);
  accepts("A. x\nB. y\nĐáp án đúng là A, B", ["x", "y"], [0, 1]);
  accepts("A. x\nB. y\nC. z\nĐáp án: AC", ["x", "y", "z"], [0, 2]);
  accepts("A. 16 bit   B. 32 bit   C. 64 bit\nĐáp án: B", ["16 bit", "32 bit", "64 bit"], [1]);
});

test("đề chia hai cột đọc theo hàng A C / B D", () => {
  accepts("A. 1   C. 3\nB. 2   D. 4\nĐáp án: B", ["1", "2", "3", "4"], [1]);
});

test("chữ cái nằm trong nội dung không bị tách", () => {
  accepts("A. Ngôn ngữ C. Đây\nB. y\nC. z\nĐáp án: B", ["Ngôn ngữ C. Đây", "y", "z"], [1]);
});

test("đoán không chắc thì báo lỗi, không lưu sai", () => {
  rejects("A. x\nB. y\nĐáp án: A, E", /Đáp án E không có/);
  rejects("A. 1\nB. 2\nC. 3\nD. 4\nE. 5\nF. 6\nG. 7\nĐáp án: B", /Tối đa 6/);
  rejects("A. x\nC. y\nĐáp án: A", /lần lượt/);
  rejects("A. 1 C. 3\nB. 2 D. 4\nĐáp án: A", /mỗi lựa chọn một dòng/);
});
