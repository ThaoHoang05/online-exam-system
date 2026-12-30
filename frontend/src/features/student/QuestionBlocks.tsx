import type { QuestionBlock } from "./data";
import styles from "./exam.module.css";

/** Nội dung câu hỏi: chữ, đoạn code, ảnh */
export function QuestionBlocks({ blocks }: { blocks: QuestionBlock[] }) {
  return blocks.map((b, i) => {
    if (b.type === "code") {
      return (
        <pre key={i} className={styles.codeBlock}>
          <code>{b.value}</code>
        </pre>
      );
    }
    if (b.type === "image") {
      return (
        <img key={i} src={b.url} alt={b.alt} width={b.width} height={b.height} style={{ maxWidth: "100%", height: "auto", borderRadius: 16 }} />
      );
    }
    return (
      <p key={i} className={styles.qText}>
        {b.value}
      </p>
    );
  });
}

/** Nội dung một phương án, nằm trong nút nên không dùng thẻ khối */
export function OptionText({ blocks }: { blocks: QuestionBlock[] }) {
  return blocks.map((b, i) =>
    b.type === "image" ? (
      <img key={i} src={b.url} alt={b.alt} style={{ maxWidth: "100%", height: "auto", borderRadius: 10 }} />
    ) : (
      <span key={i}>{b.value}</span>
    )
  );
}
