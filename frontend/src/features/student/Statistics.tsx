"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { HeaderArt } from "@/components/layout/HeaderArt";
import { attemptUrl,history,topics,useAttempts } from "./study";
import s from "./study.module.css";

type HistoryRow = ReturnType<typeof history>[number];

const PAGE_SIZE = 5;
const formatTime = (stamp: number) =>
  new Date(stamp).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

function HistorySection({
  id,
  title,
  tone,
  rows,
  page,
  onPageChange,
  emptyText,
}: {
  id: string;
  title: string;
  tone: "practice" | "exam";
  rows: HistoryRow[];
  page: number;
  onPageChange: (next: number) => void;
  emptyText: string;
}) {
  const router = useRouter();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <section className={s.panel} aria-labelledby={id}>
      <div className={s.historyHeader}>
        <h2 id={id}>{title}</h2>
        <span className={s.typeTag} data-mode={tone}>
          {rows.length} lượt
        </span>
      </div>
      {rows.length === 0 ? (
        <p className={s.emptyHistory}>{emptyText}</p>
      ) : (
        <>
          <div className={s.tableWrap}>
            <table className={s.historyTable} aria-labelledby={id}>
              <thead>
                <tr>
                  {["Chủ đề", "Ngày làm", "Bắt đầu", "Kết thúc", "Kết quả"].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const href = attemptUrl(r) + "/result?from=statistics";
                  return (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      role="link"
                      aria-label={`Xem lại ${r.topic}`}
                      title="Nhấn để xem lại bài làm"
                      onClick={() => router.push(href)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          router.push(href);
                        }
                      }}
                    >
                      <th scope="row">{r.topic}</th>
                      <td>{new Date(r.started ?? r.date).toLocaleDateString("vi-VN")}</td>
                      <td>{r.started ? formatTime(r.started) : <span title="Chưa ghi nhận giờ bắt đầu">—</span>}</td>
                      <td title={new Date(r.date).toLocaleString("vi-VN")}>{formatTime(r.date)}</td>
                      <td>
                        <strong>
                          {r.correct}/{r.total}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav className={s.pagination} aria-label={`Phân trang ${title.toLowerCase()}`}>
              <button type="button" disabled={current === 1} onClick={() => onPageChange(current - 1)}>
                ← Trước
              </button>
              <span aria-live="polite">
                Trang {current} / {pages}
              </span>
              <button type="button" disabled={current === pages} onClick={() => onPageChange(current + 1)}>
                Sau →
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

export function Statistics(){
  const all=useAttempts()??[];
  const [mode,setMode]=useState("all");
  const allHistory=history(all);
  const rows=allHistory.filter(r=>mode==="all"||r.mode===mode);
  const practiceRows=allHistory.filter(r=>r.mode==="practice");
  const examRows=allHistory.filter(r=>r.mode==="exam");
  const [practicePage,setPracticePage]=useState(1);
  const [examPage,setExamPage]=useState(1);
  const trigger=useRef<HTMLButtonElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const filters=[{id:"all",label:"Tất cả lượt làm"},{id:"exam",label:"Bài thi"},{id:"practice",label:"Luyện tập"}];
  const total=rows.reduce((v,r)=>v+r.total,0);
  const correct=rows.reduce((v,r)=>v+r.correct,0);
  const trend=rows.slice(0,8).reverse().map((r,i,arr)=>[arr.length===1?150:20+260*i/(arr.length-1),100-80*r.correct/r.total]);
  const ratios=topics.map(t=>{const group=rows.filter(r=>r.topic===t);return group.reduce((v,r)=>v+r.correct,0)/(group.reduce((v,r)=>v+r.total,0)||1)});
  function radar(values:number[]){return values.map((v,i)=>{const angle=i*2*Math.PI/3-Math.PI/2;return [150+80*v*Math.cos(angle),96+80*v*Math.sin(angle)].join(",")}).join(" ");}
  return <main className={s.page} data-tone="green"><div className={s.heading}><div className={s.actions}><span className={s.mark}><HeaderArt name="chart"/></span><h1>Thống kê cá nhân</h1></div><div className={s.statsFilter}>
      <button type="button" ref={trigger} popoverTarget="attempt-filter" className={s.filterTrigger} aria-label={"Lọc lịch sử: "+filters.find(f=>f.id===mode)?.label}>{filters.find(f=>f.id===mode)?.label}<span aria-hidden="true">▾</span></button>
      <div popover="auto" id="attempt-filter" ref={menu} className={s.filterMenu} onKeyDown={e=>{
        if(e.key!=="ArrowDown" && e.key!=="ArrowUp") return;
        e.preventDefault();
        const buttons=Array.from(e.currentTarget.querySelectorAll("button"));
        const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length].focus();
      }}>
        {filters.map(f=><button key={f.id} type="button" aria-pressed={mode===f.id} onClick={()=>{
          setMode(f.id); setPracticePage(1); setExamPage(1); menu.current?.hidePopover(); trigger.current?.focus();
        }}>{f.label}<span aria-hidden="true">{mode===f.id?"✓":""}</span></button>)}
      </div></div></div>
    <div className={s.stack}><section className={s.hero}><div className={s.row}><div><p>Tỷ lệ trả lời đúng</p><strong className={s.number}>{total?Math.round(correct/total*100):0}%</strong></div><div><h2>{correct}/{total}</h2><p>qua {rows.length} lượt đã hoàn thành</p></div></div></section>
    <div className={s.grid}><section className={s.panel}><h2>Tiến bộ theo lượt</h2><p className={s.muted}>Tỷ lệ đúng · từ cũ đến mới</p><svg className={s.chart} viewBox="0 0 300 125" role="img" aria-label="Tỷ lệ đúng theo thời gian. Số liệu chi tiết ở lịch sử bên dưới."><path d="M20 20H280 M20 60H280 M20 100H280" stroke="#d9dfd9"/><polyline points={trend.map(p=>p.join(",")).join(" ")} stroke="#367959" strokeWidth="3" fill="none"/>{trend.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4" fill="#26684e"><title>{`${Math.round((100 - y) / 0.8)}%`}</title></circle>)}</svg></section>
    <section className={s.panel}><h2>Năng lực theo chủ đề</h2><svg className={s.chart} viewBox="0 0 300 175" role="img" aria-label="Biểu đồ radar tỷ lệ đúng theo chủ đề">{[1,.5].map(n=><polygon key={n} points={radar([n,n,n])} stroke="#b5c7bd" fill="none"/>)}<polygon points={radar(ratios)} stroke="#367959" strokeWidth="2" fill="#81ba9c77"/>{["Mạng","CSDL","OOP"].map((v,i)=><text key={v} x={[150,253,47][i]} y={[13,150,150][i]} textAnchor="middle" fontSize="12">{v} · {rows.some(r=>r.topic===topics[i])?Math.round(ratios[i]*100)+"%":"—"}</text>)}</svg></section></div>
    {(mode==="all" || mode==="practice") && (
      <HistorySection
        id="practice-history-heading"
        title="Lịch sử luyện tập"
        tone="practice"
        rows={practiceRows}
        page={practicePage}
        onPageChange={setPracticePage}
        emptyText="Chưa có lượt luyện tập nào."
      />
    )}
    {(mode==="all" || mode==="exam") && (
      <HistorySection
        id="exam-history-heading"
        title="Lịch sử bài thi"
        tone="exam"
        rows={examRows}
        page={examPage}
        onPageChange={setExamPage}
        emptyText="Chưa có bài thi nào."
      />
    )}
    </div></main>;
}