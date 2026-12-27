// Preserve first-seen order when a final arrives after the next partial.
export default class Transcript {
  entries = [];
  count = 0;
  offset = 0;

  update(text, partial, id) {
    let entry = this.entries.find((item) => item.partial && item.id === id);
    if (!entry) {
      entry = { id };
      this.entries.push(entry);
      if (this.entries.length > 12) this.entries.shift();
    }
    entry.text = text.trim().slice(-512);
    entry.partial = partial;
    entry.lines = undefined;
    if (!partial && entry.text) this.count++;
  }

  get pending() {
    return this.entries.some((item) => item.partial && item.text);
  }

  lines(measure, width) {
    const rows = [];
    for (const entry of this.entries) {
      if (!entry.lines) {
        const lines = [];
        let line = "";
        let length = 0;
        for (const ch of entry.text) {
          const size = ch === "\n" ? 0 : measure(ch);
          if (ch === "\n" || length + size > width) {
            lines.push(line);
            line = "";
            length = 0;
          }
          if (ch !== "\n") {
            line += ch;
            length += size;
          }
        }
        if (line) lines.push(line);
        entry.lines = lines;
      }
      for (const text of entry.lines)
        rows.push({ text, partial: entry.partial });
    }
    this.offset = Math.max(0, Math.min(this.offset, rows.length - 6));
    const end = rows.length - this.offset;
    return rows.slice(Math.max(0, end - 6), end);
  }
}
