const chatEl = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send-btn");
const clearBtn = document.getElementById("clear-btn");

const history = [
  {
    role: "system",
    content:
      "Sen Nexora AI adında yardımsever bir yapay zeka asistanısın. Türkçe konuş ve kısa, net cevaplar ver.",
  },
];

function addMessage(role, text) {
  const msg = document.createElement("div");
  msg.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "👤" : "✦";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;

  msg.appendChild(avatar);
  msg.appendChild(bubble);
  chatEl.appendChild(msg);
  chatEl.scrollTop = chatEl.scrollHeight;
  return bubble;
}

async function sendMessage(text) {
  addMessage("user", text);
  history.push({ role: "user", content: text });

  sendBtn.disabled = true;
  const bubble = addMessage("ai", "Yazıyor...");
  bubble.classList.add("typing");

  try {
    const res = await fetch("https://api.llm7.io/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-3.1-flash-lite", messages: history }),
    });
    if (!res.ok) throw new Error("Sunucu hatası: " + res.status);
    const data = await res.json();
    const reply = data.choices?.[0]?.message?.content ?? "(boş cevap)";

    bubble.classList.remove("typing");
    bubble.textContent = reply;
    history.push({ role: "assistant", content: reply });
  } catch (err) {
    bubble.classList.remove("typing");
    bubble.textContent =
      "Üzgünüm, bir hata oluştu. Lütfen tekrar dene. (" + (err?.message || err) + ")";
  } finally {
    sendBtn.disabled = false;
    chatEl.scrollTop = chatEl.scrollHeight;
    input.focus();
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || sendBtn.disabled) return;
  input.value = "";
  input.style.height = "auto";
  sendMessage(text);
});

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
});

clearBtn.addEventListener("click", () => {
  history.length = 1;
  chatEl.innerHTML = "";
  addMessage("ai", "Sohbet temizlendi. Yeni bir soru sorabilirsin! 😊");
});
