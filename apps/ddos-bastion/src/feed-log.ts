/** Incremental feed list: appends only lines newer than the last rendered `seq` and trims the oldest beyond `limit`. */

export interface FeedLine {
  seq: number;
  text: string;
  kind: string;
}

export interface FeedLog {
  /** Sync the list with `feed` (ascending `seq`). No new line means no DOM work at all. */
  sync(feed: readonly FeedLine[]): void;
  /** Forget the cursor and empty the list, e.g. before a retry restarts `seq` at 1. */
  reset(): void;
}

export function createFeedLog(list: HTMLElement, limit: number, item: (line: FeedLine) => HTMLElement): FeedLog {
  let lastSeq = 0;

  function reset(): void {
    lastSeq = 0;
    list.replaceChildren();
  }

  function sync(feed: readonly FeedLine[]): void {
    const last = feed[feed.length - 1]?.seq ?? 0;
    if (last === lastSeq) return;
    // The source restarted without reset(): rebuild from scratch.
    if (last < lastSeq) reset();
    let added = 0;
    for (const line of feed) {
      if (line.seq <= lastSeq) continue;
      list.append(item(line));
      added += 1;
    }
    lastSeq = last;
    while (list.children.length > limit) {
      const first = list.firstElementChild;
      if (!first) break;
      list.removeChild(first);
    }
    if (added > 0) list.scrollTop = list.scrollHeight; // One read + write per batch.
  }

  return { sync, reset };
}
