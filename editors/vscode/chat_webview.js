"use strict";

(function () {
  const vscode = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : { postMessage: () => {} };
  const stream = document.getElementById("chat-stream");
  const question = document.getElementById("question");
  const stateBadge = document.getElementById("state-badge");
  const selectionIndicator = document.getElementById("selection-indicator");
  let currentSelection = "";

  function scrollToBottom() {
    if (stream) {
      stream.scrollTop = stream.scrollHeight;
    }
  }

  function escapeHtml(text) {
    return (text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function highlightHelios(code) {
    let esc = escapeHtml(code);
    esc = esc.replace(/"([^"\\]|\\.)*"/g, '<span class="token-str">$&</span>');
    esc = esc.replace(/\/\/.*/g, '<span class="token-comment">$&</span>');
    esc = esc.replace(/\b(fn|let|if|else|match|with|pure|struct|enum|type|return|assert|pub|loop|while|for|in)\b/g, '<span class="token-kw">$1</span>');
    esc = esc.replace(/\b(net|fs|time|cloud|sys|io|rand)\b/g, '<span class="token-effect">$1</span>');
    esc = esc.replace(/\b(i8|i16|i32|i64|u8|u16|u32|u64|f32|f64|Real|Integer|Text|Boolean|Bool|List|Map|Result|Option)\b/g, '<span class="token-type">$1</span>');
    esc = esc.replace(/\b\d+(\.\d+)?([eE][+-]?\d+)?\b/g, '<span class="token-num">$&</span>');
    esc = esc.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)(?=\s*\()/g, '<span class="token-fn">$1</span>');
    return esc;
  }

  function renderMarkdown(text, originalSelection) {
    if (!text) return "";
    const parts = text.split(/(```[\s\S]*?```)/g);
    let html = "";
    for (const part of parts) {
      if (part.startsWith("```")) {
        const match = part.match(/^```([a-zA-Z0-9_-]+)?\s*\n?([\s\S]*?)```$/);
        const lang = match && match[1] ? match[1].trim() : "helios";
        let rawCode = match ? match[2] : part.slice(3, -3);
        rawCode = rawCode.replace(/^[ \t]*```[a-zA-Z0-9_+-]*[ \t]*\r?\n?/gm, "")
                         .replace(/^[ \t]*```[ \t]*\r?$/gm, "")
                         .replace(/`{3,}/g, "")
                         .trim();
        const highlighted = highlightHelios(rawCode);
        const encoded = encodeURIComponent(rawCode);
        const origEncoded = encodeURIComponent(originalSelection || "");
        const hasDiff = originalSelection && originalSelection.trim().length > 0;

        html += '<div class="code-container">' +
          '<div class="code-bar">' +
            '<span class="code-lang">' + escapeHtml(lang) + '</span>' +
            '<div class="code-actions">' +
              '<button class="btn-copy" data-code="' + encoded + '">📋 Copiar</button>' +
              '<button class="btn-apply-replace" data-code="' + encoded + '">⚡ Aplicar</button>' +
              '<button class="btn-apply-insert" data-code="' + encoded + '">➕ Insertar</button>' +
              (hasDiff ? '<button class="btn-diff" data-orig="' + origEncoded + '" data-mod="' + encoded + '">🔍 Diff</button>' : "") +
            '</div>' +
          '</div>' +
          '<pre><code>' + highlighted + '</code></pre>' +
        '</div>';
      } else {
        let block = escapeHtml(part);
        block = block.replace(/^### (.*$)/gim, '<h4 style="margin:6px 0 3px;">$1</h4>');
        block = block.replace(/^## (.*$)/gim, '<h3 style="margin:8px 0 4px;">$1</h3>');
        block = block.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        block = block.replace(/\*(.*?)\*/g, '<em>$1</em>');
        block = block.replace(/`([^`]+)`/g, '<code class="inline">$1</code>');
        block = block.replace(/\n/g, '<br>');
        html += block;
      }
    }
    return html;
  }

  function addMessage(role, content, originalSel) {
    if (!stream) return;
    const pendings = stream.querySelectorAll(".msg-pending");
    for (let i = 0; i < pendings.length; i++) {
      pendings[i].remove();
    }

    const card = document.createElement("div");
    card.className = "msg-card msg-" + role;
    const title = document.createElement("div");
    title.className = "msg-title";
    title.textContent = role === "user" ? "Tú" : (role === "assistant" ? "☀️ Helios Copilot" : "Aviso");
    const body = document.createElement("div");
    body.className = "msg-body";
    if (role === "assistant") {
      body.innerHTML = renderMarkdown(content, originalSel);
    } else {
      body.textContent = content;
    }
    card.appendChild(title);
    card.appendChild(body);
    stream.appendChild(card);
    scrollToBottom();
  }

  /**
   * The card of the **preview** of a repair: the diff of the original
   * and of the repair, side by side, and the two gestures that accept
   * it or reject it.
   */
  function addDiff(message) {
    if (!stream) return;
    const card = document.createElement("div");
    card.className = "msg-card msg-diff";

    const title = document.createElement("div");
    title.className = "msg-title";
    title.textContent = message.title || "🔍 La reparación propuesta";
    card.appendChild(title);

    const body = document.createElement("div");
    body.className = "msg-body";

    const table = document.createElement("table");
    table.className = "diff-table";
    const script = message.script || [];
    for (const row of script) {
        const sign = row[0];
        const line = row[1] === undefined ? "" : row[1];
        const tr = document.createElement("tr");
        const left = document.createElement("td");
        const right = document.createElement("td");
        if (sign === " ") {
          left.textContent = line;
          left.className = "diff-same";
          right.textContent = line;
          right.className = "diff-same";
        } else if (sign === "-") {
          left.textContent = line;
          left.className = "diff-del";
          right.textContent = "";
          right.className = "diff-empty";
        } else {
          left.textContent = "";
          left.className = "diff-empty";
          right.textContent = line;
          right.className = "diff-add";
        }
        tr.appendChild(left);
        tr.appendChild(right);
        table.appendChild(tr);
      }
    body.appendChild(table);

    const actions = document.createElement("div");
    actions.className = "code-actions";
    const accept = document.createElement("button");
    accept.className = "btn-accept-diff";
    accept.textContent = "✅ Aceptar diff";
    accept.addEventListener("click", function () {
      vscode.postMessage({
        type: "acceptDiff",
        code: message.modified || "",
        mode: message.mode || "replace",
      });
    });
    const reject = document.createElement("button");
    reject.className = "btn-reject-diff";
    reject.textContent = "✖ Rechazar";
    reject.addEventListener("click", function () {
      vscode.postMessage({ type: "rejectDiff" });
    });
    actions.appendChild(accept);
    actions.appendChild(reject);
    body.appendChild(actions);

    card.appendChild(body);
    stream.appendChild(card);
    scrollToBottom();
  }

  function showPending(text) {
    if (!stream) return;
    const pendings = stream.querySelectorAll(".msg-pending");
    for (let i = 0; i < pendings.length; i++) {
      pendings[i].remove();
    }
    const card = document.createElement("div");
    card.className = "msg-card msg-pending";
    card.textContent = "☀️ " + text;
    stream.appendChild(card);
    scrollToBottom();
  }

  // Event delegation on stream container for code buttons
  if (stream) {
    stream.addEventListener("click", function (event) {
      const target = event.target;
      if (!target || target.tagName !== "BUTTON") return;

      if (target.classList.contains("btn-copy")) {
        const raw = decodeURIComponent(target.dataset.code || "");
        navigator.clipboard.writeText(raw);
        const origText = target.textContent;
        target.textContent = "✓ Copiado";
        setTimeout(() => { target.textContent = origText; }, 1500);
      } else if (target.classList.contains("btn-apply-replace")) {
        const raw = decodeURIComponent(target.dataset.code || "");
        vscode.postMessage({ type: "applyCode", code: raw, mode: "replace" });
      } else if (target.classList.contains("btn-apply-insert")) {
        const raw = decodeURIComponent(target.dataset.code || "");
        vscode.postMessage({ type: "applyCode", code: raw, mode: "insert" });
      } else if (target.classList.contains("btn-diff")) {
        const orig = decodeURIComponent(target.dataset.orig || "");
        const mod = decodeURIComponent(target.dataset.mod || "");
        vscode.postMessage({ type: "showDiff", original: orig, modified: mod });
      }
    });
  }

  const toggleBtn = document.getElementById("toggle");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", function () {
      vscode.postMessage({ type: "toggle" });
    });
  }

  const langSelect = document.getElementById("lang-select");
  if (langSelect) {
    langSelect.addEventListener("change", function () {
      vscode.postMessage({ type: "setLanguage", language: langSelect.value });
    });
  }

  const clearBtn = document.getElementById("clear");
  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      if (stream) stream.innerHTML = "";
      vscode.postMessage({ type: "clear" });
    });
  }

  function currentLang() {
    return langSelect ? langSelect.value : "es";
  }

  function doSend() {
    if (!question) return;
    const text = question.value.trim();
    if (!text) return;
    question.value = "";
    addMessage("user", text, null);
    vscode.postMessage({
      type: "ask",
      question: text,
      selection: currentSelection,
      language: currentLang(),
    });
  }

  const sendBtn = document.getElementById("send");
  if (sendBtn) {
    sendBtn.addEventListener("click", doSend);
  }

  if (question) {
    question.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        doSend();
      }
    });
  }

  const explainBtn = document.getElementById("explain");
  if (explainBtn) {
    explainBtn.addEventListener("click", function () {
      const label = currentLang() === "en" ? "⚡ Explain selected code" : "⚡ Explicar código seleccionado";
      addMessage("user", label, currentSelection);
      vscode.postMessage({
        type: "explain",
        selection: currentSelection,
        language: currentLang(),
      });
    });
  }

  const refactorBtn = document.getElementById("refactor");
  if (refactorBtn) {
    refactorBtn.addEventListener("click", function () {
      const label = currentLang() === "en" ? "⚡ Refactor to canonical Helios" : "⚡ Refactorizar a Helios canónico";
      addMessage("user", label, currentSelection);
      vscode.postMessage({
        type: "refactor",
        selection: currentSelection,
        language: currentLang(),
      });
    });
  }

  window.addEventListener("message", function (event) {
    const message = event.data || {};
    if (message.type === "state") {
      if (stateBadge) {
        stateBadge.textContent = message.text;
        stateBadge.style.color = message.enabled ? "#10b981" : "inherit";
      }
      if (langSelect && message.language) {
        langSelect.value = message.language;
      }
      return;
    }
    if (message.type === "selection") {
      currentSelection = message.text || "";
      if (selectionIndicator) {
        if (currentSelection.trim()) {
          const lines = currentSelection.split("\n").length;
          selectionIndicator.style.display = "block";
          selectionIndicator.textContent = "📌 " + lines + " línea(s) seleccionada(s) en el editor";
        } else {
          selectionIndicator.style.display = "none";
        }
      }
      return;
    }
    if (message.type === "pending") {
      showPending(message.text);
      return;
    }
    if (message.type === "notice") {
      addMessage("notice", message.text);
      return;
    }
    if (message.type === "answer") {
      addMessage("assistant", message.text, message.selection || currentSelection);
      return;
    }
    if (message.type === "diff") {
      addDiff(message);
      return;
    }
    if (message.type === "clear") {
      if (stream) stream.innerHTML = "";
      return;
    }
  });
})();
