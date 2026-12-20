"""v0.17: the play-by-play. Everything the resident does, step by step, with its reasons.

Each turn is one group: how it feels when it wakes for the turn, what it thinks of how the last thing went,
what it's thinking now, why it picked this over everything else, what it hopes will happen, every AI call,
search, page, purchase, credit and walk along the way, and how it turned out. Things that happen between
turns (pets, visitors, chats, events) are kept too. Shown live on the dashboard's Today tab and the app's Live tab.
Only the owner sees it: it includes private thoughts.
"""
import json
import time

KEEP = 6000          # entries kept; older ones are trimmed
TASK_LABELS = {
    "decide": "choosing what to do", "summarize": "taking notes", "reflect": "reflecting", "plan": "planning the day",
    "dream": "dreaming", "chat": "talking", "journal": "writing", "layout": "planning the town", "exam": "an exam",
    "probe": "a check-up", "personality": "thinking about who it is", "digest": "writing the weekly digest",
}


def _short(obj, n=700):
    if obj is None:
        return ""
    if not isinstance(obj, str):
        try:
            obj = json.dumps(obj, ensure_ascii=False)
        except (TypeError, ValueError):
            obj = str(obj)
    return obj if len(obj) <= n else obj[:n - 1] + "…"


class LiveMixin:
    _live_turn = None

    def live(self, kind, text, detail=None):
        """Adds one line to the play-by-play. Never lets a logging problem stop the resident."""
        try:
            self.db.x("INSERT INTO live(ts, turn, kind, text, detail) VALUES(?,?,?,?,?)",
                      (time.time(), self._live_turn, kind, str(text)[:600], _short(detail, 2000)))
            n = self.db.get("live_count", 0) + 1
            self.db.set("live_count", n)
            if n % 200 == 0:
                self.db.x("DELETE FROM live WHERE id <= (SELECT MAX(id) FROM live) - ?", (KEEP,))
        except Exception:
            pass

    def live_turn_start(self, where):
        n = int(self.db.get("live_turns", 0)) + 1
        self.db.set("live_turns", n)
        self._live_turn = n
        place = self.building_name(where)
        needs = self.db.get("needs", {}) or {}
        pressing = sorted(needs.items(), key=lambda kv: -kv[1])[:3]
        feel = ", ".join(f"{k} {int(v)}" for k, v in pressing)
        mood = self.mood_word() if self.db.get("name") else None
        self.live("start", f"Turn {n} starts at the {place}." + (f" Mood: {mood}." if mood else ""),
                  f"Most pressing needs (higher = needs it more): {feel}" if feel else None)
        return n

    def live_turn_end(self):
        self._live_turn = None

    def building_name(self, bid):
        from .buildings import BUILDINGS
        return BUILDINGS.get(bid, {}).get("name", bid or "colony")

    def live_feed(self, after=0, limit=300, before=None):
        if before:
            rows = self.db.q("SELECT * FROM live WHERE id < ? ORDER BY id DESC LIMIT ?", (int(before), limit))
        else:
            rows = self.db.q("SELECT * FROM live WHERE id > ? ORDER BY id DESC LIMIT ?", (int(after or 0), limit))
        return {"entries": rows, "busy": bool(self.busy), "turn": self._live_turn,
                "latest": (self.db.q("SELECT COALESCE(MAX(id),0) AS m FROM live")[0]["m"])}

    def live_latest(self):
        return self.db.q("SELECT COALESCE(MAX(id),0) AS m FROM live")[0]["m"]

    # ---- hooks other parts call ----
    def live_ai(self, task, seconds, ok, out):
        if task == "decide":
            return       # the decision is shown in full by the turn itself
        label = TASK_LABELS.get(task, task.replace("_", " "))
        self.live("ai", f"Thought it over ({label}, {seconds:.1f}s)" + ("" if ok else ": the model didn't answer"),
                  out if ok else None)

    def live_memory(self, kind, content, building, importance):
        if kind in ("reflection", "plan", "dream", "insight") or (kind == "observation" and importance >= 7 and self._live_turn is None):
            self.live("memory", f"{kind.capitalize()}: {content}"[:600])

    def last_action_text(self):
        last = self.db.get("last_act") or {}
        if not last.get("action"):
            return "none yet (this is your first turn)"
        out = f"{last['action'].replace('_', ' ')} at the {self.building_name(last.get('building'))}"
        if last.get("result"):
            out += f". It went: {last['result'][:400]}"
        return out
