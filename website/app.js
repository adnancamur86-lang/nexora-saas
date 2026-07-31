const chatEl = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send-btn");
const clearBtn = document.getElementById("clear-btn");
const fileTreeEl = document.getElementById("file-tree");
const projectNameEl = document.getElementById("project-name");
const openFolderBtn = document.getElementById("open-folder-btn");
const addFilesBtn = document.getElementById("add-files-btn");
const editorEl = document.getElementById("editor");
const editorFilenameEl = document.getElementById("editor-filename");
const saveBtn = document.getElementById("save-btn");

const MAX_FILE_SIZE = 200 * 1024; // 200 KB
const MAX_CONTEXT_CHARS = 60 * 1024;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "__pycache__"]);
const TEXT_EXT = /\.(js|jsx|ts|tsx|json|html|htm|css|scss|md|txt|py|java|c|cpp|h|cs|php|rb|go|rs|sh|yml|yaml|xml|sql|env|cfg|ini|toml|vue|svelte|lua|kt|swift|bat|ps1|csv)$/i;

/** @type {Map<string, {content: string, handle: FileSystemFileHandle|null, dirty: boolean}>} */
const files = new Map();
let activePath = null;

const SYSTEM_PROMPT = `Sen Nexora AI adında, Cursor benzeri bir kod asistanısın. Türkçe konuş.
Kullanıcının proje dosyalarına erişimin var; dosya içerikleri sana mesajla birlikte gönderilir.
Bir dosyayı DEĞİŞTİRMEK veya YENİ dosya OLUŞTURMAK istediğinde cevabında şu bloğu kullan (dosyanın TAMAMINI yaz):

\`\`\`dosya:yol/dosya.uzanti
<dosyanın yeni tam içeriği>
\`\`\`

Bu blokları yazarsan sistem dosyaları otomatik günceller. Değişiklik gerekmiyorsa normal cevap ver. Kısa ve net ol.`;

const history = [{ role: "system", content: SYSTEM_PROMPT }];

/* ---------- File management ---------- */

function isTextFile(name) {
  return TEXT_EXT.test(name) || !name.includes(".");
}

async function openFolder() {
  if (!window.showDirectoryPicker) {
    alert("Tarayıcın klasör açmayı desteklemiyor. Chrome veya Edge kullan ya da 'Dosya Ekle' ile tek tek ekle.");
    return;
  }
  try {
    const dirHandle = await window.showDirectoryPicker();
    files.clear();
    activePath = null;
    projectNameEl.textContent = dirHandle.name;
    await readDirectory(dirHandle, "");
    renderTree();
    addNote(`📁 "${dirHandle.name}" klasörü yüklendi (${files.size} dosya). Artık yapay zeka bu dosyalara erişebilir.`);
  } catch (err) {
    if (err?.name !== "AbortError") alert("Klasör açılamadı: " + (err?.message || err));
  }
}

async function readDirectory(dirHandle, prefix) {
  for await (const entry of dirHandle.values()) {
    if (entry.kind === "directory") {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
      await readDirectory(entry, prefix + entry.name + "/");
    } else if (entry.kind === "file" && isTextFile(entry.name)) {
      try {
        const file = await entry.getFile();
        if (file.size > MAX_FILE_SIZE) continue;
        const content = await file.text();
        files.set(prefix + entry.name, { content, handle: entry, dirty: false });
      } catch {
        /* skip unreadable files */
      }
    }
  }
}

async function addFiles() {
  try {
    let picked = [];
    if (window.showOpenFilePicker) {
      const handles = await window.showOpenFilePicker({ multiple: true });
      for (const handle of handles) {
        const file = await handle.getFile();
        picked.push({ name: file.name, text: await file.text(), handle });
      }
    } else {
      picked = await pickFilesFallback();
    }
    for (const p of picked) {
      files.set(p.name, { content: p.text, handle: p.handle || null, dirty: false });
    }
    if (picked.length) {
      if (projectNameEl.textContent === "Proje yok") projectNameEl.textContent = "Dosyalar";
      renderTree();
      addNote(`📄 ${picked.length} dosya eklendi: ${picked.map((p) => p.name).join(", ")}`);
    }
  } catch (err) {
    if (err?.name !== "AbortError") alert("Dosya eklenemedi: " + (err?.message || err));
  }
}

function pickFilesFallback() {
  return new Promise((resolve) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.multiple = true;
    inp.onchange = async () => {
      const out = [];
      for (const f of inp.files) out.push({ name: f.name, text: await f.text(), handle: null });
      resolve(out);
    };
    inp.click();
  });
}

function renderTree() {
  fileTreeEl.innerHTML = "";
  if (files.size === 0) {
    fileTreeEl.innerHTML =
      '<p class="empty-hint">Henüz dosya yok.<br />Klasör aç veya dosya ekle, yapay zeka dosyalarına erişip düzenleyebilsin.</p>';
    return;
  }
  const paths = [...files.keys()].sort();
  let lastFolder = null;
  for (const path of paths) {
    const parts = path.split("/");
    const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : null;
    if (folder !== lastFolder && folder) {
      const folderEl = document.createElement("div");
      folderEl.className = "tree-folder";
      folderEl.textContent = "📂 " + folder;
      fileTreeEl.appendChild(folderEl);
    }
    lastFolder = folder;

    const item = document.createElement("div");
    item.className = "tree-item" + (path === activePath ? " active" : "") + (files.get(path).dirty ? " dirty" : "");
    item.textContent = "📄 " + parts[parts.length - 1];
    item.title = path;
    item.addEventListener("click", () => openInEditor(path));
    fileTreeEl.appendChild(item);
  }
}

function openInEditor(path) {
  activePath = path;
  const f = files.get(path);
  editorEl.value = f ? f.content : "";
  editorFilenameEl.textContent = path;
  saveBtn.disabled = false;
  renderTree();
}

editorEl.addEventListener("input", () => {
  if (!activePath) return;
  const f = files.get(activePath);
  if (f && f.content !== editorEl.value) {
    f.content = editorEl.value;
    f.dirty = true;
    renderTree();
  }
});

async function saveActiveFile() {
  if (!activePath) return;
  const f = files.get(activePath);
  if (!f) return;
  await writeFile(activePath, f);
}

async function writeFile(path, f) {
  if (f.handle && f.handle.createWritable) {
    try {
      const writable = await f.handle.createWritable();
      await writable.write(f.content);
      await writable.close();
      f.dirty = false;
      renderTree();
      addNote(`💾 ${path} diske kaydedildi.`);
      return;
    } catch (err) {
      addNote(`⚠️ ${path} diske yazılamadı (${err?.message || err}); indirme başlatılıyor.`);
    }
  }
  const blob = new Blob([f.content], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = path.split("/").pop();
  a.click();
  URL.revokeObjectURL(a.href);
  f.dirty = false;
  renderTree();
}

/* ---------- Chat ---------- */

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

function addNote(text) {
  const note = document.createElement("div");
  note.className = "file-change-note";
  note.textContent = text;
  chatEl.appendChild(note);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function buildFileContext() {
  if (files.size === 0) return "";
  let ctx = "\n\n--- PROJE DOSYALARI ---\n";
  ctx += "Dosya listesi: " + [...files.keys()].join(", ") + "\n";

  let used = ctx.length;
  const ordered = activePath ? [activePath, ...[...files.keys()].filter((p) => p !== activePath)] : [...files.keys()];
  for (const path of ordered) {
    const f = files.get(path);
    const block = `\n### ${path}\n\`\`\`\n${f.content}\n\`\`\`\n`;
    if (used + block.length > MAX_CONTEXT_CHARS) {
      ctx += `\n(${path} ve sonrası çok büyük olduğu için içerikleri gönderilmedi; gerekirse kullanıcıdan iste.)\n`;
      break;
    }
    ctx += block;
    used += block.length;
  }
  return ctx;
}

function applyFileEdits(reply) {
  const regex = /```dosya:([^\n]+)\n([\s\S]*?)```/g;
  let match;
  let cleaned = reply;
  const changed = [];
  while ((match = regex.exec(reply)) !== null) {
    const path = match[1].trim();
    const content = match[2].replace(/\n$/, "");
    const existing = files.get(path);
    if (existing) {
      existing.content = content;
      existing.dirty = true;
    } else {
      files.set(path, { content, handle: null, dirty: true });
    }
    changed.push(path);
  }
  if (changed.length) {
    cleaned = reply.replace(regex, (m, p) => `[${p.trim()} güncellendi]`);
    renderTree();
    if (activePath && changed.includes(activePath)) {
      editorEl.value = files.get(activePath).content;
    }
    for (const path of changed) {
      const f = files.get(path);
      if (f.handle) {
        writeFile(path, f);
      } else {
        addNote(`✏️ ${path} güncellendi. Soldan seçip "Kaydet" ile indirebilirsin.`);
      }
    }
    if (!activePath && changed.length) openInEditor(changed[0]);
  }
  return cleaned;
}

async function sendMessage(text) {
  addMessage("user", text);
  history.push({ role: "user", content: text + buildFileContext() });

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

    const cleaned = applyFileEdits(reply);
    bubble.classList.remove("typing");
    bubble.textContent = cleaned;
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
  input.style.height = Math.min(input.scrollHeight, 130) + "px";
});

clearBtn.addEventListener("click", () => {
  history.length = 1;
  chatEl.innerHTML = "";
  addMessage("ai", "Sohbet temizlendi. Yeni bir soru sorabilirsin! 😊");
});

openFolderBtn.addEventListener("click", openFolder);
addFilesBtn.addEventListener("click", addFiles);
saveBtn.addEventListener("click", saveActiveFile);
