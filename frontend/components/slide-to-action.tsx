"use client";

import {
  type CSSProperties,
  KeyboardEvent,
  PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import styles from "./slide-to-action.module.css";

interface SlideToActionProps {
  actionLabel: string;
  ariaLabel: string;
  loading: boolean;
  loadingLabel: string;
  onComplete: () => void;
}

const COMPLETE_THRESHOLD = 0.9;

export function SlideToAction({
  actionLabel,
  ariaLabel,
  loading,
  loadingLabel,
  onComplete,
}: SlideToActionProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLButtonElement>(null);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startPositionRef = useRef(0);
  const completedRef = useRef(false);
  const positionRef = useRef(0);
  const [position, setPosition] = useState(0);
  const [maxPosition, setMaxPosition] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;

    const updateSize = () => {
      const thumbWidth = thumb.offsetWidth;
      const horizontalPadding = 6;
      setMaxPosition(
        Math.max(0, track.clientWidth - thumbWidth - horizontalPadding * 2),
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(track);
    observer.observe(thumb);
    return () => observer.disconnect();
  }, []);

  function finish(nextPosition: number) {
    const reachedEnd =
      maxPosition > 0 && nextPosition / maxPosition >= COMPLETE_THRESHOLD;

    if (reachedEnd) {
      positionRef.current = maxPosition;
      setPosition(maxPosition);
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
      return;
    }

    positionRef.current = 0;
    setPosition(0);
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (loading) return;
    draggingRef.current = true;
    startXRef.current = event.clientX;
    startPositionRef.current = position;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (!draggingRef.current || loading) return;
    const nextPosition = Math.min(
      maxPosition,
      Math.max(0, startPositionRef.current + event.clientX - startXRef.current),
    );
    positionRef.current = nextPosition;
    setPosition(nextPosition);
  }

  function handlePointerEnd(event: PointerEvent<HTMLButtonElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    finish(positionRef.current);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (loading) return;

    if (event.key === "ArrowRight") {
      event.preventDefault();
      const nextPosition = Math.min(maxPosition, position + maxPosition / 5);
      positionRef.current = nextPosition;
      setPosition(nextPosition);
      if (nextPosition >= maxPosition) finish(nextPosition);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const nextPosition = Math.max(0, position - maxPosition / 5);
      positionRef.current = nextPosition;
      setPosition(nextPosition);
    } else if (event.key === "End") {
      event.preventDefault();
      finish(maxPosition);
    } else if (event.key === "Home" || event.key === "Escape") {
      event.preventDefault();
      positionRef.current = 0;
      setPosition(0);
    }
  }

  const progress = maxPosition > 0 ? position / maxPosition : 0;

  return (
    <div
      ref={trackRef}
      className={`${styles.track} ${loading ? styles.loading : ""}`}
      style={{ "--progress": progress } as CSSProperties}
    >
      <span className={styles.fill} />
      <span className={styles.arrows} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <button
        ref={thumbRef}
        className={styles.thumb}
        type="button"
        aria-label={ariaLabel}
        disabled={loading}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
        style={{ transform: `translateX(${position}px)` }}
      >
        {loading ? loadingLabel : actionLabel}
      </button>
    </div>
  );
}
