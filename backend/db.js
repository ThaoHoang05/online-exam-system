'use strict';
/** Chạy fn(tx) trong một transaction: COMMIT khi xong, ROLLBACK khi fn ném lỗi. */
async function inTransaction(pool, fn) {
  const tx = await pool.connect();
  let broken;
  try {
    await tx.query('BEGIN');
    const result = await fn(tx);
    await tx.query('COMMIT');
    return result;
  } catch (e) {
    await tx.query('ROLLBACK').catch((err) => { broken = err; });
    throw e;
  } finally {
    tx.release(broken);
  }
}

module.exports = { inTransaction };
