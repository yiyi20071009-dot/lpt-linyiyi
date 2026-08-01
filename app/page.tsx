"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Message = {
  id: string;
  content: string;
  created_at: string;
};

// 便签底色轮换（浅色）
const NOTE_COLORS = ["note-yellow", "note-green", "note-blue", "note-gold"];
// 水平错落偏移（保持轴对齐、不旋转，仅用位移营造贴墙感）
const SHIFTS = [-14, 10, -8, 16, -12, 6, -4, 12];

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "刚刚";
  const diff = Math.max(0, Date.now() - then);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "刚刚";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo} 个月前`;
  return `${Math.floor(mo / 12)} 年前`;
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // 把一条新便签加进列表（按 id 去重，避免「自己提交 + Realtime 回声」重复）
  const addMessage = useCallback((m: Message) => {
    setMessages((prev) => {
      if (prev.some((x) => x.id === m.id)) return prev;
      return [m, ...prev];
    });
    setJustAddedId(m.id);
  }, []);

  // 初始加载：按时间倒序拉取全部留言
  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, content, created_at")
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) {
        setError("读取留言失败，请稍后再试");
      } else {
        setMessages(data ?? []);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Realtime 订阅：任意 INSERT 即时贴上来（自己提交的回声 + 他人提交都会触发）
  useEffect(() => {
    const channel = supabase
      .channel("messages-wall")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          addMessage(payload.new as Message);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [addMessage]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = content.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    setError(null);
    const { data, error } = await supabase
      .from("messages")
      .insert({ content: text })
      .select("id, content, created_at")
      .single();
    setSubmitting(false);
    if (error) {
      setError("贴上墙失败，请稍后再试");
      return;
    }
    if (data) {
      addMessage(data as Message);
      setContent("");
    }
  }

  const canSubmit = content.trim().length > 0 && !submitting;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 md:py-12">
      {/* 标题 */}
      <header className="mb-8">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[26px] leading-[1.5] md:text-[34px]">
          <span className="font-pixel-en text-accent">LPT</span>
          <span className="font-pixel text-ink">匿名留言墙</span>
        </h1>
        <p className="mt-3 text-[14px] leading-[1.5] text-ink-soft font-sans">
          不用真名，随便写——对新学期的期待、想对自己说的话、想对战友说的话
        </p>
      </header>

      {/* 输入区：待填写的空白便签 */}
      <form onSubmit={handleSubmit} className="mb-10">
        <div className="pix-card note-yellow p-4">
          <label htmlFor="msg" className="mb-2 block font-pixel text-[14px] text-ink">
            写一张便签
          </label>
          <textarea
            id="msg"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="写点什么吧…（匿名）"
            rows={3}
            className="w-full resize-none border-2 border-ink bg-transparent p-3 text-[16px] leading-[1.5] text-ink font-sans placeholder:text-ink-soft focus:border-accent focus:outline-none"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="font-sans text-[12px] text-ink-soft">
              {submitting ? "正在贴…" : content.trim() ? "匿名发布" : "空空如也"}
            </span>
            <button type="submit" disabled={!canSubmit} className="pix-btn px-4 py-2 text-[14px]">
              贴上墙
            </button>
          </div>
        </div>
        {error && (
          <p className="mt-3 font-pixel text-[12px] text-accent">！{error}</p>
        )}
      </form>

      {/* 墙上的留言 */}
      <section>
        <h2 className="mb-4 font-pixel text-[16px] text-ink">墙上的留言</h2>
        {loading ? (
          <p className="font-sans text-[14px] text-ink-soft">加载中…</p>
        ) : messages.length === 0 ? (
          <div className="pix-card note-blue p-4">
            <p className="font-sans text-[16px] text-ink">还没有留言，来当第一个吧！</p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {messages.map((m, i) => {
              const isNew = i === 0;
              const colorClass = NOTE_COLORS[i % NOTE_COLORS.length];
              const shift = SHIFTS[i % SHIFTS.length];
              const tilt = isNew
                ? "pix-shadow-strong"
                : i % 2 === 0
                  ? "pix-tilt-a"
                  : "pix-tilt-b";
              return (
                <div
                  key={m.id}
                  className="relative"
                  style={{ marginLeft: `${shift}px`, zIndex: messages.length - i }}
                >
                  <article
                    className={`pix-card ${colorClass} ${tilt} note-hover ${
                      m.id === justAddedId ? "pix-pop" : ""
                    } p-4`}
                  >
                    {isNew && <span className="pix-tape" aria-hidden="true" />}
                    <p className="whitespace-pre-wrap break-words font-sans text-[16px] leading-[1.5] text-ink">
                      {m.content}
                    </p>
                    <div className="mt-3 flex justify-end">
                      <span className="pix-badge px-2 py-1 text-[12px] text-ink-soft">
                        {relativeTime(m.created_at)}
                      </span>
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
