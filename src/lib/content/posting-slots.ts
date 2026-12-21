import type { ContentClient, ContentKind } from "./types";

type Slot = { kind: ContentKind; time: string };
type Times = Pick<ContentClient, "reel_time" | "story_time" | "second_reel_time">;

export function dailySlots(client: Times): Slot[] {
  const slots: Slot[] = [{ kind: "reel", time: client.reel_time }];
  if (client.second_reel_time) slots.push({ kind: "reel", time: client.second_reel_time });
  else slots.push({ kind: "story", time: client.story_time });
  return slots.sort((a, b) => a.time.localeCompare(b.time));
}

function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// A custom posting time occupies only the nearest remaining slot of its kind.
export function remainingSlots(slots: Slot[], booked: Slot[]) {
  const free = slots.slice();
  for (const entry of booked) {
    let best = -1;
    let distance = Infinity;
    for (let index = 0; index < free.length; index++) {
      const slot = free[index];
      if (slot.kind !== entry.kind) continue;
      const diff = Math.abs(minutes(slot.time) - minutes(entry.time));
      if (diff < distance) {
        best = index;
        distance = diff;
      }
    }
    if (best >= 0) free.splice(best, 1);
  }
  return free;
}
