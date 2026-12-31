export class StatsFetcher {
  constructor({ endpoint, selectors }) {
    this.endpoint = endpoint;
    this.selectors = selectors;
  }

  async run() {
    if (this.pending) return;
    this.pending = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const error = document.querySelector('#stats-error');
    try {
      const response = await fetch(this.endpoint + '?limit=1', {
        cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) throw new Error('Stats unavailable');
      this.update(await response.json());
      const now = new Date();
      const time = document.querySelector('#stats-time');
      time.dateTime = now.toISOString();
      time.textContent = now.toLocaleString();
      error.hidden = true;
    } catch {
      // Keep the last successful totals, but never present a stale live value.
      this.setText(this.selectors.stream, '—');
      error.hidden = false;
    } finally {
      this.pending = false;
      clearTimeout(timer);
    }
  }

  update({ summary, stream }) {
    const { p2p, pipe, torrent } = summary;
    const valid = value => Number.isSafeInteger(value) && value >= 0;
    if (![p2p, pipe, torrent].every(row => valid(row?.count) && valid(row?.bytes))) {
      throw new Error('Invalid transfer totals');
    }
    const total = p2p.count + pipe.count + torrent.count;
    const totalBytes = (p2p.bytes || 0) + (pipe.bytes || 0) + (torrent.bytes || 0);

    this.setText(this.selectors.total, this.formatNumber(total));
    this.setText(this.selectors.p2p, this.formatNumber(p2p.count));
    this.setText(this.selectors.relay, this.formatNumber(pipe.count));
    this.setText(this.selectors.torrent, this.formatNumber(torrent.count));
    this.setText(this.selectors.bytes, this.formatBytes(totalBytes));
    this.setText(this.selectors.stream,
      valid(stream?.sessions) && stream.sessions > 0 && valid(stream.bytes)
        ? this.formatBytes(stream.bytes) : '—'
    );
  }

  setText(selector, value) {
    const el = document.querySelector(selector);
    if (el) {
      el.textContent = value;
    }
  }

  formatNumber(value) {
    return Number(value || 0).toLocaleString();
  }

  formatBytes(bytes = 0) {
    if (bytes >= 1e12) return (bytes / 1e12).toFixed(2) + ' TB';
    if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB';
    if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB';
    if (bytes >= 1e3) return (bytes / 1e3).toFixed(1) + ' KB';
    return `${bytes} B`;
  }
}
