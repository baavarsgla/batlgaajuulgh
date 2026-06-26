"use client";

import type { CSSProperties } from "react";
import type { HistoryRecord } from "./types";
import { CheckIcon, XIcon } from "./ui-icons";

interface HistoryPanelProps {
  records: HistoryRecord[];
  loading: boolean;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

const statusIconStyle: CSSProperties = {
  width: 18,
  height: 18,
  flex: "0 0 18px",
};

const statusSvgStyle: CSSProperties = {
  width: 9,
  height: 9,
};

export function HistoryPanel({ records, loading }: HistoryPanelProps) {
  return (
    <section className="history-card glass-panel">
      <div className="card-heading history-heading">
        <h2 className="section-kicker history-title">Түүх</h2>
        <span className="record-count">{records.length} бичлэг</span>
      </div>

      {loading ? (
        <div className="table-empty">Түүхийг ачаалж байна...</div>
      ) : records.length === 0 ? (
        <div className="table-empty">Баталгаажуулалтын түүх одоогоор хоосон.</div>
      ) : (
        <div className="history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Утас</th>
                <th>Үүссэн</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => {
                const isVerified = record.status === "VERIFIED";

                return (
                  <tr key={record.id}>
                    <td>
                      <span className="history-phone-cell">
                        <span
                          className={`history-status-icon ${
                            isVerified ? "success" : "failed"
                          }`}
                          aria-label={isVerified ? "Амжилттай" : "Амжилтгүй"}
                          title={isVerified ? "Амжилттай" : "Амжилтгүй"}
                          style={statusIconStyle}
                        >
                          {isVerified ? (
                            <CheckIcon style={statusSvgStyle} strokeWidth={2} />
                          ) : (
                            <XIcon style={statusSvgStyle} strokeWidth={2} />
                          )}
                        </span>
                        <span>
                          <strong>{record.phone}</strong>
                          <small>{record.sessionId.slice(0, 12)}…</small>
                        </span>
                      </span>
                    </td>
                    <td>{formatDate(record.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
