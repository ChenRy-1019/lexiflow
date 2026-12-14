import { useMemo } from "react";

import type { BookWithStats } from "../lib/api";
import { weekDayLabels } from "../lib/week";
import type { DashboardStats, Entry } from "../lib/types";

interface StatsPageProps {
  stats: DashboardStats;
  books: BookWithStats[];
  /** Start a session over an explicit pool, used by the repair list. */
  onStartWords?: (entryIds: string[]) => void;
  /** Recently marked known words, so the mark can be taken back. */
  knownWords?: Entry[];
  onForgetKnown?: (entryId: string) => void | Promise<void>;
}

/**
 * Format a mastery ratio.
 *
 * One mastered word out of four thousand is 0.02%, which rounds to 0 and reads
 * as no progress at all. Below one percent the figure keeps a decimal so the
 * row does not claim nothing has happened.
 */
function formatPercent(ratio: number): string {
  const percent = ratio * 100;
  if (percent === 0) return "0%";
  if (percent < 1) return `${percent.toFixed(2)}%`;
  if (percent < 10) return `${percent.toFixed(1)}%`;
  return `${Math.round(percent)}%`;
}

/** A labelled figure with an optional unit and a note underneath. */
function Figure({
  label,
  value,
  unit,
  note,
  accent,
}: {
  label: string;
  value: string | number;
  unit?: string;
  note?: string;
  accent?: boolean;
}) {
  return (
    <div className={`figure ${accent ? "figure--accent" : ""}`}>
      <span className="figure__label">{label}</span>
      <span className="figure__value">
        {value}
        {unit && <span className="figure__unit">{unit}</span>}
      </span>
      {note && <span className="figure__note">{note}</span>}
    </div>
  );
}

/**
 * The statistics page.
 *
 * It answers four questions in order: how much has been learnt, how consistent
 * the habit is, how well the recent answers went, and which wordbook needs
 * attention. Every card carries a figure plus a small explanation, so a card is
 * never a number floating in white space.
 */
export default function StatsPage({
  stats,
  books,
  onStartWords,
  knownWords = [],
  onForgetKnown,
}: StatsPageProps) {
  const week = stats.weekly.length === 7 ? stats.weekly : [0, 0, 0, 0, 0, 0, 0];
  const weekMax = Math.max(1, ...week);
  const weekTotal = week.reduce((sum, value) => sum + value, 0);
  const weekDays = useMemo(() => weekDayLabels(), []);

  // The forecast answers the question a learner actually asks: how much work is
  // waiting this week. An empty array means an older backend, not zero work.
  const forecast = stats.forecast ?? [];
  const forecastTotal = forecast.reduce((sum, value) => sum + value, 0);
  const forecastMax = Math.max(1, ...forecast);
  const leeches = stats.leeches ?? [];

  /**
   * The activity grid, with the blank cells that align it to weekdays.
   *
   * The backend returns one value per study day, oldest first. Padding by the
   * weekday of the first day is what makes each row a weekday instead of an
   * arbitrary stripe.
   */
  const heat = stats.heatmap ?? [];
  const heatPad = useMemo(() => {
    if (heat.length === 0) return 0;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (heat.length - 1));
    return start.getDay();
  }, [heat.length]);
  /**
   * How many blank cells the grid needs at the end.
   *
   * Without them the last column is short, and with the first column also
   * short the grid reads as two ragged edges. Filling both ends keeps every
   * row the same height, which is what makes the block look deliberate.
   */
  const heatTail = useMemo(() => {
    if (heat.length === 0) return 0;
    const filled = heatPad + heat.length;
    return (7 - (filled % 7)) % 7;
  }, [heatPad, heat.length]);
  const heatMax = Math.max(1, ...heat);
  const heatTotal = heat.reduce((sum, value) => sum + value, 0);
  /** Five steps from "nothing" to "busiest day", which is what a grid needs. */
  const heatLevel = (count: number): number => {
    if (count <= 0) return 0;
    return Math.min(4, 1 + Math.floor((count / heatMax) * 3.999));
  };

  const hours = Math.floor(stats.studySeconds / 3600);
  const minutes = Math.floor((stats.studySeconds % 3600) / 60);
  const remaining = Math.max(0, stats.started - stats.mastered);

  /** Average words per study day, over the days that have any activity. */
  const activeDays = week.filter((value) => value > 0).length;
  const dailyAverage = activeDays > 0 ? Math.round(weekTotal / activeDays) : 0;

  /** The busiest day of the week, named rather than numbered. */
  const busiest = useMemo(() => {
    let index = 0;
    week.forEach((value, at) => {
      if (value > week[index]) index = at;
    });
    return week[index] > 0 ? weekDays[index].label : null;
  }, [week, weekDays]);

  /** Books with progress, worst first: those are the ones to work on. */
  const booksInProgress = useMemo(
    () =>
      [...books]
        .filter((book) => book.started > 0)
        .sort((a, b) => {
          const left = a.total ? a.mastered / a.total : 0;
          const right = b.total ? b.mastered / b.total : 0;
          return left - right;
        }),
    [books],
  );

  const accuracy = stats.weekAccuracy ?? 0;
  const reviews = stats.weekReviews ?? 0;

  return (
    <div className="stats">
      {/* --- the four headline figures ------------------------------- */}
      <section className="stats__headline">
        <Figure
          label="已学习"
          value={stats.started.toLocaleString()}
          unit="词"
          note={`其中 ${stats.mastered} 词已掌握，${remaining} 词还在巩固`}
        />
        <Figure
          label="本周新词"
          value={weekTotal}
          unit="词"
          note={
            busiest
              ? `最多的一天是周${busiest}，平均每天 ${dailyAverage} 词`
              : "这七天还没有学习记录"
          }
        />
        <Figure
          label="本周正确率"
          value={reviews > 0 ? accuracy : "—"}
          unit={reviews > 0 ? "%" : undefined}
          note={reviews > 0 ? `共 ${reviews} 次作答` : "还没有作答记录"}
          accent={reviews > 0 && accuracy >= 80}
        />
        <Figure
          label="连续学习"
          value={stats.streak}
          unit="天"
          note={`最长记录 ${stats.bestStreak ?? stats.streak} 天`}
        />
      </section>

      {/* --- weekly chart and time investment ------------------------ */}
      <section className="stats__split">
        <div className="card">
          <div className="card__body">
            <div className="stats__card-head">
              <div>
                <h2 className="section-title">近七天</h2>
                <p className="section-subtitle">每天首次学习的新词数</p>
              </div>
              <span className="stats__badge">
                {weekTotal > 0 ? `共 ${weekTotal} 词` : "暂无记录"}
              </span>
            </div>

            <div className="bars bars--roomy">
              {week.map((value, index) => (
                <div className="bar" key={`${weekDays[index].label}-${index}`}>
                  <span className="bar__value">{value || ""}</span>
                  <div className="bar__track">
                    <div
                      className={`bar__fill ${weekDays[index].isToday ? "" : "bar__fill--muted"}`}
                      style={{ height: `${(value / weekMax) * 100}%` }}
                    />
                  </div>
                  <span
                    className={`bar__label ${weekDays[index].isToday ? "bar__label--today" : ""}`}
                  >
                    {weekDays[index].label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card__body">
            <div className="stats__card-head">
              <div>
                <h2 className="section-title">学习投入</h2>
                <p className="section-subtitle">累计在练习上花的时间</p>
              </div>
            </div>

            <div className="stats__time">
              <span className="stats__time-value">
                {hours}
                <span className="stats__time-unit">时</span>
                {minutes}
                <span className="stats__time-unit">分</span>
              </span>
              <span className="stats__time-note">
                {stats.streak > 0
                  ? `已连续 ${stats.streak} 天，最长 ${stats.bestStreak ?? stats.streak} 天`
                  : "今天开始第一轮吧"}
              </span>
            </div>

            <div className="stats__time-split">
              <figure className="stats__time-part">
                <span className="stats__time-part-value">{activeDays}</span>
                <span className="stats__time-part-label">这七天有学习</span>
              </figure>
              <figure className="stats__time-part">
                <span className="stats__time-part-value">{dailyAverage}</span>
                <span className="stats__time-part-label">每天平均新词</span>
              </figure>
              <figure className="stats__time-part">
                <span className="stats__time-part-value">{reviews}</span>
                <span className="stats__time-part-label">本周作答次数</span>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* --- activity grid ------------------------------------------ */}
      <section className="card">
        <div className="card__body">
          <div className="stats__card-head">
            <div>
              <h2 className="section-title">学习热力图</h2>
              <p className="section-subtitle">最近 26 周每天复习了多少次</p>
            </div>
            <span className="stats__badge">共 {heatTotal} 次</span>
          </div>

          {heat.length === 0 ? (
            <p className="stats__empty">还没有足够的学习记录。</p>
          ) : (
            <div className="heatmap-wrap">
              <div className="heatmap">
                {Array.from({ length: heatPad }, (_, index) => (
                  <span className="heatmap__cell heatmap__cell--blank" key={`pad-${index}`} />
                ))}
                {heat.map((count, index) => (
                  <span
                    key={`heat-${index}`}
                    className={`heatmap__cell heatmap__cell--l${heatLevel(count)}`}
                    title={
                      count > 0
                        ? `${heat.length - index} 天前：${count} 次`
                        : `${heat.length - index} 天前：没有学习`
                    }
                  />
                ))}
                {Array.from({ length: heatTail }, (_, index) => (
                  <span
                    className="heatmap__cell heatmap__cell--blank"
                    key={`tail-${index}`}
                  />
                ))}
              </div>
              <div className="heatmap__legend">
                <span>少</span>
                <span className="heatmap__cell heatmap__cell--l0" />
                <span className="heatmap__cell heatmap__cell--l1" />
                <span className="heatmap__cell heatmap__cell--l2" />
                <span className="heatmap__cell heatmap__cell--l3" />
                <span className="heatmap__cell heatmap__cell--l4" />
                <span>多</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* --- what is coming, and what will not stick ------------------ */}
      <section className="stats__split">
        <div className="card">
          <div className="card__body">
            <div className="stats__card-head">
              <div>
                <h2 className="section-title">未来七天复习量</h2>
                <p className="section-subtitle">到期卡片按天分布，逾期都算在今天</p>
              </div>
              <span className="stats__badge">
                {forecast.length === 0 ? "暂无数据" : `共 ${forecastTotal} 张`}
              </span>
            </div>

            <div className="bars bars--roomy">
              {forecast.map((value, index) => (
                <div className="bar" key={`forecast-${index}`}>
                  <span className="bar__value">{value || ""}</span>
                  <div className="bar__track">
                    <div
                      className={`bar__fill ${index === 0 ? "" : "bar__fill--muted"}`}
                      style={{ height: `${(value / forecastMax) * 100}%` }}
                    />
                  </div>
                  <span
                    className={`bar__label ${index === 0 ? "bar__label--today" : ""}`}
                  >
                    {index === 0 ? "今天" : `+${index}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card__body">
            <div className="stats__card-head">
              <div>
                <h2 className="section-title">记不住的词</h2>
                <p className="section-subtitle">忘记 8 次以上。再刷一遍没用，要改卡片</p>
              </div>
              <span className="stats__badge">{leeches.length}</span>
            </div>

            {leeches.length === 0 ? (
              <p className="stats__empty">还没有反复忘记的词。</p>
            ) : (
              <>
                <ul className="leeches">
                  {leeches.map((word) => (
                    <li className="leech" key={word.entryId}>
                      <span className="leech__word">{word.word}</span>
                      <span className="leech__meaning">{word.meaning}</span>
                      <span className="leech__count">忘 {word.lapses} 次</span>
                    </li>
                  ))}
                </ul>
                {onStartWords && (
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => onStartWords(leeches.map((word) => word.entryId))}
                  >
                    集中复习这 {leeches.length} 个词
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* --- known words, and how to take the mark back -------------- */}
      <section className="card">
        <div className="card__body">
          <div className="stats__card-head">
            <div>
              <h2 className="section-title">已认识的词</h2>
              <p className="section-subtitle">
                标记后不再出现在新词队列，取消会重新排队
              </p>
            </div>
            <span className="stats__badge">{stats.known ?? 0}</span>
          </div>

          {knownWords.length === 0 ? (
            <p className="stats__empty">
              还没有标记过的词。学习时遇到已经会了的词，点「已认识」即可。
            </p>
          ) : (
            <ul className="leeches">
              {knownWords.map((entry) => (
                <li className="leech" key={entry.id}>
                  <span className="leech__word">{entry.word}</span>
                  <span className="leech__meaning">{entry.meaning}</span>
                  {onForgetKnown && (
                    <button
                      type="button"
                      className="button button--small button--ghost"
                      onClick={() => void onForgetKnown(entry.id)}
                    >
                      取消
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* --- per-book progress -------------------------------------- */}
      <section className="card">
        <div className="card__body">
          <div className="stats__card-head">
            <div>
              <h2 className="section-title">各词书掌握度</h2>
              <p className="section-subtitle">
                只显示已经开始学习的词书，掌握度低在前
              </p>
            </div>
            <span className="stats__badge">{booksInProgress.length} 本在学</span>
          </div>

          {booksInProgress.length === 0 ? (
            <div className="empty">
              <div className="empty__title">还没有学习记录</div>
              <p style={{ margin: 0 }}>完成一轮练习后，这里会出现进度。</p>
            </div>
          ) : (
            <div className="bookbars">
              {booksInProgress.map((book) => {
                const ratio = book.total ? book.mastered / book.total : 0;
                return (
                  <div className="bookbar" key={book.id}>
                    <div className="bookbar__head">
                      <span className="bookbar__name">{book.name}</span>
                      <span className="bookbar__count">
                        {book.mastered.toLocaleString()} / {book.total.toLocaleString()}
                      </span>
                    </div>
                    <div className="bookbar__track">
                      {/*
                        A book with a tiny ratio would otherwise render as a
                        dot. The minimum is a share of the track, so even one
                        mastered word of four thousand shows as a mark and the
                        bar reads as "some progress" rather than empty.
                      */}
                      <div
                        className={`bookbar__fill ${ratio >= 0.5 ? "bookbar__fill--solid" : ""} ${
                          ratio === 0 ? "bookbar__fill--none" : ""
                        }`}
                        style={{ width: ratio === 0 ? "0" : `${Math.max(ratio * 100, 2.5)}%` }}
                      />
                    </div>
                    <span className="bookbar__pct">{formatPercent(ratio)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
