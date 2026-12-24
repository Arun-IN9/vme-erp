/**
 * Stands in for supabase.channel(): our server says which table changed (GET /api/db/events) and the
 * screen's handler for that table runs. Most handlers only reload. The labour bill screens patch their list
 * from the changed row, so for those the server sends "table:CHANGE:id" and the row is read here, under this
 * user's own access rules.
 */
import { authorizedFetch, SERVER_URL } from "@/lib/express-auth";

type Change = "INSERT" | "UPDATE" | "DELETE" | "*";
type Handler = (payload: {
  schema: "public";
  table: string;
  eventType: Change;
  new: object;
  old: object;
}) => void;
interface Channel {
  on(type: string, filter: { table?: string }, handler: Handler): Channel;
  subscribe(callback?: (status: string) => void): Channel;
  unsubscribe(): Promise<"ok">;
}

const listening = new Map<Channel, { table: string; handler: Handler }[]>();
let running: AbortController | null = null;

const waiting = new Map<string, ReturnType<typeof setTimeout>>();

/** Several changes close together reload once. */
function deliver(message: string) {
  clearTimeout(waiting.get(message));
  waiting.set(
    message,
    setTimeout(() => void notify(message), 300),
  );
}

async function notify(message: string) {
  waiting.delete(message);
  const [table, eventType = "*", id] = message.split(":") as [string, Change?, string?];
  const handlers = [...listening.values()].flat().filter((h) => h.table === table);
  if (!handlers.length) return;
  let row: object = {};
  let old: object = {};
  if (eventType === "DELETE") old = { id };
  else if (id) {
    const res = await authorizedFetch(
      `${SERVER_URL}/api/db/rest/v1/${table}?select=*&id=eq.${encodeURIComponent(id)}`,
    );
    const rows = res.ok ? ((await res.json()) as object[]) : [];
    if (!rows[0]) return; // gone, or not visible to this user
    row = rows[0];
  }
  for (const h of handlers) h.handler({ schema: "public", table, eventType, new: row, old });
}

async function read(signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      const res = await authorizedFetch(`${SERVER_URL}/api/db/events`, { signal });
      if (res.status === 401) return stop();
      const reader = res.ok ? res.body!.pipeThrough(new TextDecoderStream()).getReader() : null;
      let buffer = "";
      for (;;) {
        const chunk = await reader?.read();
        if (!chunk || chunk.done) break;
        const lines = (buffer + chunk.value).split("\n");
        buffer = lines.pop()!;
        for (const line of lines) if (line.startsWith("data: ")) deliver(line.slice(6));
      }
    } catch {
      // network trouble: try again below
    }
    if (!signal.aborted) await new Promise((r) => setTimeout(r, 5000));
  }
}

function stop() {
  running?.abort();
  running = null;
}

export function channel(): Channel {
  const handlers: { table: string; handler: Handler }[] = [];
  const self: Channel = {
    on(type, filter, handler) {
      if (type === "postgres_changes" && filter.table)
        handlers.push({ table: filter.table, handler });
      return self;
    },
    subscribe(callback) {
      listening.set(self, handlers);
      if (!running && typeof window !== "undefined") {
        running = new AbortController();
        void read(running.signal);
      }
      callback?.("SUBSCRIBED");
      return self;
    },
    async unsubscribe() {
      listening.delete(self);
      if (!listening.size) stop();
      return "ok";
    },
  };
  return self;
}

export async function removeChannel(c: unknown) {
  return (c as Channel).unsubscribe();
}
