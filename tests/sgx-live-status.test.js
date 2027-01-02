import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(
  new URL("../SGX FOOTBALL AI/assets/js/live-matches.js", import.meta.url),
  "utf8"
);

class Element {
  constructor() {
    this.children = [];
    this.className = "";
    this.title = "";
    this.textContent = "";
    this.classes = new Set(["dot-gold"]);
    this.classList = {
      add: name => this.classes.add(name),
      remove: (...names) => names.forEach(name => this.classes.delete(name))
    };
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = children;
  }
}

function createLiveWidget(fetchLiveMatches) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement() {
      return new Element();
    }
  };
  const window = { SGXFootballData: { fetchLiveMatches } };
  runInNewContext(source, { window, document, console, setInterval, clearInterval });
  return { window, document };
}

test("live sync indicator turns green after a successful data refresh", async () => {
  const { window, document } = createLiveWidget(async () => ({
    matches: [],
    last_sync: "2027-01-02T00:00:00Z"
  }));

  await window.SGXLive.refresh();

  assert.equal(document.getElementById("sync-status-dot").classes.has("dot-ok"), true);
  assert.equal(document.getElementById("sync-status-text").textContent, "Live Sync: connected (20s target)");
});

test("live sync indicator turns red and exposes the error when refresh fails", async () => {
  const { window, document } = createLiveWidget(async () => {
    throw new Error("SGX_BACKEND_URL is not configured.");
  });

  await window.SGXLive.refresh();

  assert.equal(document.getElementById("sync-status-dot").classes.has("dot-err"), true);
  assert.equal(document.getElementById("sync-status-text").textContent, "Live Sync: unavailable");
  assert.equal(document.getElementById("sync-status-text").title, "SGX_BACKEND_URL is not configured.");
});
