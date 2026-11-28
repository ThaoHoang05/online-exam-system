import { ChiiBear } from "@/components/mascot/ChiikawaMascots";
import styles from "./page-loading.module.css";

export function PageLoading({ label = "Đang tải dữ liệu..." }: { label?: string }) {
  return (
    <div className={styles.page} role="status" aria-live="polite">
      <div className={styles.mascotBounce}>
        <ChiiBear size={80} mood="happy" />
      </div>
      <div className={styles.dots} aria-hidden="true">
        <span className={styles.dot} />
        <span className={styles.dot} />
        <span className={styles.dot} />
      </div>
      <p className={styles.text}>{label}</p>
    </div>
  );
}
