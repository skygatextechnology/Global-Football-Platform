import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(
  new URL("../SGX FOOTBALL AI/assets/js/fan-rooms.js", import.meta.url),
  "utf8"
);

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.value = "";
    this.textContent = "";
    this.classList = { toggle() {} };
  }

  addEventListener(event, callback) {
    this.listeners[event] = callback;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = children;
    this.textContent = "";
  }
}

test("fan rooms use Supabase and open a saved favorite without an SGX backend URL", async () => {
  const elements = new Map();
  const actions = [];
  const favorite = { name: "<b>My Club</b>", slug: "my-club", country: "England" };
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement() {
      return new Element();
    }
  };
  const client = {
    functions: {
      async invoke(_name, { body }) {
        actions.push(body.action);
        if (body.action === "list_rooms") return { data: { rooms: [] }, error: null };
        if (body.action === "ensure_room") {
          return {
            data: {
              room: {
                slug: body.room_slug,
                club_name: body.club_name,
                league: body.league
              }
            },
            error: null
          };
        }
        if (body.action === "list_messages") {
          return {
            data: {
              messages: [{
                sender_name: "<script>bad()</script>",
                message: "<img src=x onerror=bad()>",
                created_at: "now"
              }]
            },
            error: null
          };
        }
        throw new Error(`Unexpected action: ${body.action}`);
      }
    }
  };
  const window = {
    localStorage: { getItem: () => JSON.stringify([favorite]) },
    SGXSupabase: { getClient: () => client },
    SGX_CONFIG: {
      apiUrl() {
        throw new Error("Fan rooms must not require SGX_BACKEND_URL.");
      }
    }
  };

  runInNewContext(source, {
    window,
    document,
    console,
    setInterval: () => 1,
    clearInterval() {}
  });
  await window.SGXFanRooms.loadRooms();

  assert.deepEqual(actions, ["list_rooms", "ensure_room", "list_messages"]);
  assert.equal(document.getElementById("fan-favorite-team").value, favorite.slug);
  assert.equal(document.getElementById("fan-room-subtitle").textContent, "<b>My Club</b> Fan Room (England)");

  const roomButton = document.getElementById("fan-room-list").children[0];
  assert.equal(roomButton.children[0].textContent, favorite.name);
  assert.equal(roomButton.children[1].textContent, "Your favorite");

  const message = document.getElementById("fan-messages").children[0];
  assert.equal(message.children[0].textContent, "<script>bad()</script>");
  assert.equal(message.children[1].textContent, "<img src=x onerror=bad()>");
});

test("fan room failures show the Supabase error instead of a missing backend URL", async () => {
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
  const window = {
    localStorage: { getItem: () => "[]" },
    SGXSupabase: {
      getClient: () => ({
        functions: {
          async invoke() {
            return { data: null, error: new Error("Supabase function is unavailable.") };
          }
        }
      })
    }
  };

  runInNewContext(source, {
    window,
    document,
    console,
    setInterval: () => 1,
    clearInterval() {}
  });
  await window.SGXFanRooms.loadRooms();

  assert.match(document.getElementById("fan-room-list").textContent, /Supabase function is unavailable/);
  assert.doesNotMatch(document.getElementById("fan-room-list").textContent, /SGX_BACKEND_URL/);
});
