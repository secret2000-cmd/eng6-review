/* 六上英语 · 期末朗读小花园 —— 交互与评分 */
(function () {
  "use strict";

  const UNITS = [].concat(window.UNITS_A || [], window.UNITS_B || []);
  const TOTAL = UNITS.reduce((n, u) => n + u.questions.length, 0);
  const STORE_KEY = "eng6.garden.v1";

  /* ---------------- 状态 ---------------- */
  const state = {
    name: "",
    answers: {},     // qid -> string | string[] (chip indexes)
    result: null,    // 交卷后的评分结果
    slow: false
  };

  /* ---------------- 工具 ---------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // 英文引号排成弯引号，排版更细腻
  const escT = (s) => esc(s).replace(/&quot;([^&]*?)&quot;/g, "\u201c$1\u201d");
  const norm = (s) => String(s == null ? "" : s).toLowerCase()
    .replace(/[\u2019\u2018`\u00b4]/g, "'")
    .replace(/[.,!?;:"\u201c\u201d()]/g, " ")
    .replace(/\s+/g, " ").trim();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        name: state.name, answers: state.answers, result: state.result, updated: Date.now()
      }));
    } catch (e) { /* 隐私模式下忽略 */ }
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d && typeof d === "object") {
        state.name = d.name || "";
        state.answers = d.answers || {};
        state.result = d.result || null;
      }
    } catch (e) { /* ignore */ }
  }

  const allQuestions = () => UNITS.flatMap((u) => u.questions.map((q) => ({ u, q })));
  const isAnswered = (q) => {
    const a = state.answers[q.id];
    if (q.type === "choice" || q.type === "qa") return typeof a === "string" && a.trim() !== "";
    if (q.type === "order") return Array.isArray(a) && a.length > 0;
    return false;
  };
  const answeredCount = () => allQuestions().filter(({ q }) => isAnswered(q)).length;

  /* ---------------- 评分 ---------------- */
  function matchGroup(n, tokens, alts) {
    return alts.some((a) => {
      const x = norm(a);
      if (!x) return false;
      if (x.includes(" ")) return (" " + n + " ").includes(" " + x + " ");
      return tokens.some((t) => t === x || t.startsWith(x));
    });
  }
  function gradeQuestion(q) {
    const a = state.answers[q.id];
    if (q.type === "choice") {
      const ok = typeof a === "string" && norm(a) === norm(q.answer);
      return { score: ok ? 1 : 0, ok, given: a || "" };
    }
    if (q.type === "order") {
      const given = Array.isArray(a) ? a.map((i) => q.chips[i]).join(" ") : "";
      const ok = !!given && norm(given) === norm(q.answer);
      return { score: ok ? 1 : 0, ok, given };
    }
    if (q.type === "qa") {
      const given = typeof a === "string" ? a.trim() : "";
      const n = norm(given);
      if (!n) return { score: 0, ok: false, given };
      const tokens = n.split(" ");
      let best = 0;
      for (const rule of q.accept) {
        let hit = 0;
        for (const alts of rule) if (matchGroup(n, tokens, alts)) hit++;
        if (hit === rule.length) return { score: 1, ok: true, given };
        best = Math.max(best, hit / rule.length);
      }
      if (best >= 0.5) return { score: 0.5, ok: false, partial: true, given };
      return { score: 0, ok: false, given };
    }
    return { score: 0, ok: false, given: "" };
  }
  function correctText(q) {
    if (q.type === "choice") return q.answer;
    if (q.type === "order") return q.answer;
    return q.ref;
  }

  /* ---------------- 朗读 ---------------- */
  const speech = window.speechSynthesis || null;
  let voices = [];
  let curUtter = null;
  function pickVoice() {
    if (!voices.length && speech) voices = speech.getVoices() || [];
    const prefs = ["Samantha", "Daniel", "Karen", "Moira", "Alex", "Google UK English Female"];
    for (const p of prefs) {
      const v = voices.find((x) => x.name && x.name.includes(p));
      if (v) return v;
    }
    return voices.find((x) => /^en[-_]/i.test(x.lang)) || null;
  }
  if (speech) {
    voices = speech.getVoices() || [];
    if (typeof speech.addEventListener === "function") speech.addEventListener("voiceschanged", () => { voices = speech.getVoices() || []; });
  }
  function stopSpeak() {
    if (speech) speech.cancel();
    $$(".stx.playing").forEach((el) => el.classList.remove("playing"));
  }
  function speak(text, el) {
    if (!speech) return;
    stopSpeak();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    u.rate = state.slow ? 0.72 : 0.95;
    u.pitch = 1.02;
    const v = pickVoice();
    if (v) u.voice = v;
    if (el) {
      el.classList.add("playing");
      u.onend = () => el.classList.remove("playing");
      u.onerror = () => el.classList.remove("playing");
    }
    curUtter = u;
    speech.speak(u);
  }
  function speakAll(unit, btn) {
    if (!speech) return;
    stopSpeak();
    const story = $(`#${unit.id} [data-story]`);
    if (!story) return;
    if (btn.getAttribute("aria-pressed") === "true") { btn.setAttribute("aria-pressed", "false"); return; }
    btn.setAttribute("aria-pressed", "true");
    const spans = $$(".stx", story);
    let i = 0;
    const next = () => {
      $$(".stx.playing").forEach((el) => el.classList.remove("playing"));
      if (i >= spans.length) { btn.setAttribute("aria-pressed", "false"); return; }
      const sp = spans[i++];
      sp.classList.add("playing");
      const u = new SpeechSynthesisUtterance(sp.dataset.say || sp.textContent);
      u.lang = "en-GB";
      u.rate = state.slow ? 0.72 : 0.95;
      const v = pickVoice(); if (v) u.voice = v;
      u.onend = next;
      u.onerror = () => { btn.setAttribute("aria-pressed", "false"); };
      curUtter = u;
      speech.speak(u);
    };
    next();
  }

  /* ---------------- 渲染：目录 ---------------- */
  function renderNav() {
    const nav = $("#unitsNav");
    nav.innerHTML = UNITS.map((u) => {
      let dots = "";
      for (const q of u.questions) {
        let cls = "";
        if (state.result) {
          const g = state.result.items[q.id];
          cls = g ? (g.score >= 1 ? "good" : g.score >= 0.5 ? "mid" : "bad") : "";
        } else if (isAnswered(q)) cls = "on";
        dots += `<i class="${cls}"></i>`;
      }
      return `<a class="nav-card" href="#${u.id}">
        <div class="nc-top"><span class="nc-no">${esc(u.unit)}</span><svg aria-hidden="true"><use href="#i-${u.icon}"/></svg></div>
        <b>${esc(u.en)}</b>
        <span>${esc(u.zh)} · ${esc(u.tagline)}</span>
        <div class="nc-dots" aria-hidden="true">${dots}</div>
      </a>`;
    }).join("");
  }

  /* ---------------- 渲染：单元 ---------------- */
  function promptHtml(q) {
    return escT(q.prompt).replace(/_{2,}/g, (m) => `<button class="blank" type="button" data-blank="${q.id}" aria-label="点击清除这个空的答案"></button>`);
  }

  function questionCard(q, n) {
    const locked = !!state.result;
    const g = state.result ? state.result.items[q.id] : null;
    const cls = g ? (g.score >= 1 ? " right" : g.score >= 0.5 ? " half" : " wrong") : "";
    const mark = g ? (g.score >= 1 ? "✓ 正确" : g.score >= 0.5 ? "△ 半对" : "✗ 再想想") : "";
    let body = "";
    if (q.type === "choice") {
      body = `<div class="q-prompt">${promptHtml(q)}</div>
        <div class="q-zh">${esc(q.zh)}</div>
        <div class="bank" role="group" aria-label="选词填空：选一个词">${q.bank.map((w) =>
          `<button class="chip" type="button" data-choice="${q.id}" data-val="${esc(w)}">${esc(w)}</button>`).join("")}</div>`;
    } else if (q.type === "qa") {
      const v = typeof state.answers[q.id] === "string" ? state.answers[q.id] : "";
      body = `<div class="q-prompt">${escT(q.prompt)}</div>
        <div class="q-zh">${esc(q.zh)}</div>
        <input class="qa-input" type="text" inputmode="text" ${locked ? "disabled" : ""} data-qa="${q.id}"
          value="${esc(v)}" placeholder="用英文写一句话，句末加标点" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="第 ${n} 题的回答">`;
    } else {
      body = `<div class="q-prompt">${esc(q.zh)}</div>
        <div class="q-zh">把下面打乱的单词排成一个正确的英文句子。</div>
        <div class="order-answer empty" data-order-answer="${q.id}"></div>
        <div class="order-tray" data-order-tray="${q.id}" role="group" aria-label="单词卡片"></div>
        <div class="order-foot"><button class="mini-btn" type="button" data-clear="${q.id}" ${locked ? "disabled" : ""}>清空重排</button></div>`;
    }
    const box = g ? `<div class="answer-box">
        <div class="ab-row"><span class="ab-k">你的答案</span><span class="ab-yours">${esc(g.given || "（没有作答）")}</span></div>
        <div class="ab-row"><span class="ab-k">正确答案</span><span class="ab-v">${escT(correctText(q))}</span></div>
        <div class="ab-why">${esc(q.why)}</div>
      </div>` : "";
    return `<div class="q${cls}${locked ? " locked" : ""}" id="q-${q.id}" data-qid="${q.id}">
      <div class="q-top">
        <span class="q-num">${n}</span>
        <div class="q-body">${body}${box}</div>
        <span class="q-mark">${mark}</span>
      </div>
    </div>`;
  }

  function quizPanel(u) {
    const qs = u.questions;
    const groups = [
      { key: "choice", zh: "一、选词填空", en: "Choose and fill", list: qs.filter((q) => q.type === "choice") },
      { key: "qa", zh: "二、回答问题", en: "Answer the question", list: qs.filter((q) => q.type === "qa") },
      { key: "order", zh: "三、连词成句", en: "Put in order", list: qs.filter((q) => q.type === "order") }
    ];
    let n = 0;
    return `<div class="quiz-intro"><span>本单元共 <b>10</b> 小题</span><span>选词填空 <b>4</b> 题</span><span>问答 <b>3</b> 题</span><span>连词成句 <b>3</b> 题</span></div>` +
      groups.map((gr) => `<div class="qtype">${gr.zh}<i>${gr.en}</i></div>
        <div class="qlist">${gr.list.map((q) => questionCard(q, ++n)).join("")}</div>`).join("");
  }

  function readPanel(u) {
    let idx = 0;
    const ps = u.paras.map((p) => "<p>" + p.map((i) =>
      `<span class="stx" data-i="${i}" data-say="${esc(u.sentences[i])}" tabindex="0" role="button" aria-label="朗读这句英文">${escT(u.sentences[i])}</span>` +
      `<span class="zh">${esc(u.sentencesZh[i])}</span>`).join(" ") + "</p>").join("");
    return `<div class="story-head">
        <h3>${esc(u.story)}</h3><span class="story-zh">${esc(u.storyZh)}</span>
        <div class="story-tools">
          <button class="tool-btn" type="button" data-speak-all aria-pressed="false"><svg aria-hidden="true"><use href="#i-speaker"/></svg>朗读全文</button>
          <button class="tool-btn" type="button" data-speed aria-pressed="false">慢速</button>
          <button class="tool-btn" type="button" data-zh aria-pressed="false">显示中文</button>
        </div>
      </div>
      <div class="story" data-story>${ps}</div>
      <p class="story-hint">点任意一句听朗读（再点一次停）；「显示中文」可以把中文译文放在每句下面。</p>`;
  }

  function notesPanel(u) {
    return `<div class="notes">
      <div class="note-block">
        <h4>重点单词 · Words</h4>
        <div class="word-grid">${u.words.map((w) =>
          `<button class="word" type="button" data-say="${esc(w.w)}"><b>${esc(w.w)}</b><span>${esc(w.zh)}</span></button>`).join("")}</div>
      </div>
      <div class="note-block">
        <h4>语音小彩蛋 · Phonics</h4>
        <div class="tip-box"><p>${esc(u.phonic)}</p></div>
        <h4 style="margin-top:18px">句型结构 · Sentence stems</h4>
        <div class="stem-list">${u.stems.map((s) =>
          `<button class="stem" type="button" data-say="${esc(s.s.replace(/\.\.\.|…/g, " something "))}"><b>${esc(s.s)}</b><span>${esc(s.zh)}</span></button>`).join("")}</div>
      </div>
      <div class="note-block wide">
        <h4>常考短语 · Chunks</h4>
        <div class="chunk-list">${u.chunks.map((c) =>
          `<button class="chunk" type="button" data-say="${esc(c.p.replace(/\.\.\./g, " someone "))}"><b>${esc(c.p)}</b><span>${esc(c.zh)}</span></button>`).join("")}</div>
      </div>
      <div class="note-block wide tip-box">
        <p><b>语法小贴士：</b>${esc(u.tip)}</p>
      </div>
    </div>`;
  }

  function unitSection(u) {
    const graded = !!state.result;
    const active = graded ? "quiz" : "read";
    const tab = (id, label, extra) => `<button class="tab" type="button" role="tab" id="${u.id}-tab-${id}"
        aria-selected="${active === id}" aria-controls="${u.id}-${id}" data-tab="${id}">${label}${extra || ""}</button>`;
    const panel = (id, html) => `<div class="panel" id="${u.id}-${id}" role="tabpanel" aria-labelledby="${u.id}-tab-${id}"${active === id ? "" : " hidden"}>${html}</div>`;
    return `<section class="unit" id="${u.id}" data-unit="${u.id}">
      <div class="unit-inner">
        <div class="unit-head">
          <svg class="unit-icon" aria-hidden="true"><use href="#i-${u.icon}"/></svg>
          <div>
            <div class="unit-no">${esc(u.unit)}${u.unit === "Review" ? " · 复习" : ""}</div>
            <h2 class="unit-title">${esc(u.en)}<small>${esc(u.zh)}</small></h2>
          </div>
          <span class="unit-tag">${esc(u.tagline)}</span>
        </div>
        <div class="tabs" role="tablist" aria-label="${esc(u.unit)} 学习内容">
          ${tab("read", "读短文")}${tab("notes", "知识清单")}${tab("quiz", "做练习", ' <span class="tab-count">10</span>')}
        </div>
        ${panel("read", readPanel(u))}
        ${panel("notes", notesPanel(u))}
        ${panel("quiz", quizPanel(u))}
      </div>
    </section>`;
  }

  function renderUnits() {
    $("#units").innerHTML = UNITS.map(unitSection).join("");
    // 恢复已答题状态
    allQuestions().forEach(({ q }) => syncQuestion(q));
  }

  /* ---------------- 同步单题 DOM ---------------- */
  function syncQuestion(q) {
    const card = $(`#q-${q.id}`);
    if (!card) return;
    const a = state.answers[q.id];
    if (q.type === "choice") {
      const blank = $(".blank", card);
      if (blank) {
        blank.textContent = a || "";
        blank.classList.toggle("filled", !!a);
      }
      $$(".chip[data-choice]", card).forEach((c) => {
        c.classList.toggle("used", c.dataset.val === a);
        c.setAttribute("aria-pressed", c.dataset.val === a ? "true" : "false");
      });
    } else if (q.type === "order") {
      const arr = Array.isArray(a) ? a : [];
      const ansBox = $(`[data-order-answer="${q.id}"]`, card);
      const tray = $(`[data-order-tray="${q.id}"]`, card);
      const locked = !!state.result;
      ansBox.innerHTML = arr.map((i) =>
        `<button class="chip" type="button" data-order-remove="${q.id}" data-idx="${i}" ${locked ? "disabled" : ""}>${esc(q.chips[i])}</button>`).join("");
      ansBox.classList.toggle("empty", arr.length === 0);
      tray.innerHTML = q.chips.map((w, i) => {
        const used = arr.indexOf(i) >= 0;
        return `<button class="chip${used ? " used" : ""}" type="button" data-order-add="${q.id}" data-idx="${i}" ${used || locked ? "disabled" : ""}>${esc(w)}</button>`;
      }).join("");
    }
  }

  /* ---------------- 进度 ---------------- */
  function updateProgress() {
    const done = answeredCount();
    $("#answeredCount").textContent = done;
    $("#dockDone").textContent = done;
    $("#dockFill").style.width = (done / TOTAL * 100).toFixed(1) + "%";
    const hint = $("#dockHint");
    if (state.result) hint.textContent = "已交卷，可以导出答题档案";
    else if (done === 0) hint.textContent = "先读短文，再来做题";
    else if (done < TOTAL) hint.textContent = `还剩 ${TOTAL - done} 题`;
    else hint.textContent = "全部答完啦，可以交卷";
    // 目录圆点
    $$(".nav-card").forEach((card, idx) => {
      const u = UNITS[idx];
      $$(".nc-dots i", card).forEach((dot, k) => {
        const q = u.questions[k];
        dot.className = "";
        if (state.result) {
          const g = state.result.items[q.id];
          dot.className = g ? (g.score >= 1 ? "good" : g.score >= 0.5 ? "mid" : "bad") : "";
        } else if (isAnswered(q)) dot.className = "on";
      });
    });
  }

  /* ---------------- 交卷 / 评分 ---------------- */
  function collectResult() {
    const items = {};
    let total = 0;
    const units = UNITS.map((u) => {
      let sum = 0;
      const per = u.questions.map((q) => {
        const g = gradeQuestion(q);
        items[q.id] = {
          score: g.score, ok: !!g.ok, given: g.given || "", correct: correctText(q),
          tag: q.tag || "", type: q.type
        };
        sum += g.score;
        return q.id;
      });
      total += sum;
      return { id: u.id, unit: u.unit, en: u.en, zh: u.zh, score: sum, outOf: u.questions.length };
    });
    return {
      student: state.name || "同学",
      submittedAt: new Date().toISOString(),
      total: Math.round(total * 10) / 10, full: TOTAL, items, units
    };
  }

  function openModal() {
    const left = TOTAL - answeredCount();
    const hasResult = !!state.result;
    const m = $("#modal");
    if (hasResult) {
      $("#modalTitle").textContent = "交卷之后还可以重做一次";
      $("#modalBody").textContent = "你已经交过卷了。要重新作答并重新评分吗？旧的记录会被替换。";
    } else if (left > 0) {
      $("#modalTitle").textContent = "还有 " + left + " 题没做完";
      $("#modalBody").textContent = "现在交卷也可以评分，没做的题会算 0 分。要不要回去再检查一下？";
    } else {
      $("#modalTitle").textContent = "现在交卷吗？";
      $("#modalBody").textContent = "交卷后会马上给出总分、每个单元的得分和每道题的正确答案。答案可以导出保存，之后随时发给我做薄弱点分析。";
    }
    m.hidden = false;
    $("#modalOk").focus();
  }
  function closeModal() { $("#modal").hidden = true; }

  function doSubmit() {
    closeModal();
    state.result = collectResult();
    save();
    renderAll();
    updateProgress();
    renderResult();
    const r = $("#result");
    r.hidden = false;
    r.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scoreWord(pct) {
    if (pct >= 0.95) return "花开满园，太稳了！";
    if (pct >= 0.85) return "开得很好，再浇浇水就满分啦";
    if (pct >= 0.7) return "不错哦，把错的题读两遍故事就记住了";
    if (pct >= 0.6) return "及格啦，错题是最好养的小花";
    return "先把短文朗读三遍，再回来做一次";
  }

  function renderResult() {
    const r = $("#result");
    const res = state.result;
    if (!res) { r.hidden = true; r.innerHTML = ""; return; }
    const pct = res.total / res.full;
    const bars = res.units.map((u) => {
      const p = Math.round(u.score / u.outOf * 100);
      return `<div class="bar-row"><span class="bl">${esc(u.unit)} ${esc(u.en)}</span>
        <span class="bar"><i style="width:${p}%"></i></span><span class="bv">${u.score}/${u.outOf}</span></div>`;
    }).join("");

    const wrong = allQuestions().filter(({ q }) => {
      const g = res.items[q.id];
      return !g || g.score < 1;
    });
    const tagMap = new Map();
    wrong.forEach(({ q }) => { const t = (q.tag || "未标注").split(" · ")[0] + " · " + (q.tag || "").split(" · ")[1]; tagMap.set(t, (tagMap.get(t) || 0) + 1); });
    const weakList = Array.from(tagMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([t, c]) => `<li>${esc(t)}（错 ${c} 题）</li>`).join("");

    const fixes = wrong.map(({ u, q }) => {
      const g = res.items[q.id];
      return `<li><b>${esc(u.unit)} 第 ${u.questions.indexOf(q) + 1} 题</b>：<span class="ab-v" style="font-size:14.5px">${esc(shortPrompt(q))}</span>
        <div class="ab-why">你的答案：${esc(g.given || "（未作答）")} ｜ 正确：<b>${esc(g.correct)}</b> ｜ ${esc(q.why)}</div></li>`;
    }).join("");

    r.innerHTML = `<div class="result-inner">
      <div class="result-head">
        <div>
          <p class="eyebrow" style="margin-bottom:8px">期末复习 · 成绩单</p>
          <h2>${esc(res.student)}，你的小花园开花了</h2>
          <p>${new Date(res.submittedAt).toLocaleString("zh-CN", { hour12: false })} 交卷 · 共 8 篇短文 80 题</p>
          <p class="score-word">${esc(scoreWord(pct))}</p>
        </div>
        <div class="score-big"><b>${res.total}</b><span>/ ${res.full}</span></div>
      </div>
      <div class="bars">${bars}</div>
      ${weakList ? `<div class="weak"><h3>最该补的小角落</h3><ul>${weakList}</ul></div>` : `<div class="weak"><h3>全部答对，没有错题！</h3><p>把八篇短文再朗读一遍，然后点「导出答题档案」留个纪念。</p></div>`}
      <div class="result-actions">
        <button class="btn btn-primary" type="button" data-export>导出答题档案 (.json)</button>
        <button class="btn btn-ghost" type="button" data-copy>复制答案文本</button>
        <button class="btn btn-ghost" type="button" data-print>打印 / 存为 PDF</button>
        <button class="btn btn-ghost" type="button" data-reset>清空重做一遍</button>
      </div>
      <p class="result-note">导出的 .json 文件和复制出来的文本里，都保存了你的原始答案、对错和正确答案。把文件或文本发给爱马，就能分析薄弱点、出更对路的加强练习。</p>
      <h3 class="review-title">错题订正</h3>
      <p class="review-sub">下面只列出不完美的题（半对也算在内）。每道题的原位解析在各自单元的「做练习」里。</p>
      ${fixes ? `<ul class="fix-list">${fixes}</ul>` : `<p style="font-size:14px;color:var(--ink-2)">没有错题，真棒！</p>`}
    </div>`;
  }

  function shortPrompt(q) {
    if (q.type === "choice") return q.prompt.replace(/_{2,}/g, "（ " + q.answer + " ）");
    if (q.type === "qa") return q.prompt;
    return q.answer;
  }

  function renderAll() {
    renderNav();
    renderUnits();
    updateProgress();
    if (state.result) { $("#result").hidden = true; renderResult(); }
  }

  /* ---------------- 导出 ---------------- */
  function exportObject() {
    const res = state.result;
    return {
      sheet: "教科版（广州）2026 新版 六年级上册英语 · 期末朗读小花园",
      student: res.student,
      submittedAt: res.submittedAt,
      total: res.total, full: res.full,
      units: res.units,
      answers: allQuestions().map(({ u, q }) => {
        const g = res.items[q.id];
        return {
          unit: u.unit, en: u.en, qno: u.questions.indexOf(q) + 1, id: q.id, type: q.type, tag: q.tag,
          question: shortPrompt(q), studentAnswer: g.given || "", correctAnswer: g.correct,
          score: g.score, ok: g.ok
        };
      })
    };
  }
  function exportText() {
    const o = exportObject();
    const lines = [`【六上英语·期末小花园】${o.student}  ${new Date(o.submittedAt).toLocaleString("zh-CN", { hour12: false })}  总分 ${o.total}/${o.full}`];
    lines.push("各单元：" + o.units.map((u) => `${u.unit} ${u.score}/${u.outOf}`).join("｜"));
    o.answers.forEach((a) => {
      lines.push(`${a.unit} Q${a.qno} [${a.score === 1 ? "对" : a.score === 0.5 ? "半对" : "错"}] ${a.tag}｜我的答案：${a.studentAnswer || "（空）"}｜正确：${a.correctAnswer}`);
    });
    return lines.join("\n");
  }
  function download(filename, text) {
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function slugDate() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }
  async function copyText() {
    const t = exportText();
    try {
      await navigator.clipboard.writeText(t);
      toast("已复制！可以粘贴到微信发给爱马");
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast("已复制！可以粘贴到微信发给爱马"); }
      catch (err) { toast("复制失败，请改用「导出答题档案」"); }
      ta.remove();
    }
  }
  function toast(msg) {
    const old = $(".toast"); if (old) old.remove();
    const el = document.createElement("div");
    el.className = "toast"; el.textContent = msg;
    el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:90;background:rgba(44,95,68,.94);color:#fff;padding:12px 20px;border-radius:999px;font-size:14px;box-shadow:0 12px 30px -12px rgba(0,0,0,.4)";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function resetAll() {
    state.answers = {};
    state.result = null;
    save();
    stopSpeak();
    renderAll();
    $("#result").hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("已清空，可以重新开始啦");
  }

  /* ---------------- 事件 ---------------- */
  document.addEventListener("click", (ev) => {
    const t = ev.target;

    const tab = t.closest(".tab");
    if (tab) {
      const sec = tab.closest(".unit");
      const id = sec.dataset.unit;
      $$(".tab", sec).forEach((b) => b.setAttribute("aria-selected", b === tab ? "true" : "false"));
      $$(".panel", sec).forEach((p) => { p.hidden = p.id !== `${id}-${tab.dataset.tab}`; });
      return;
    }

    const stx = t.closest(".stx");
    if (stx) {
      if (stx.classList.contains("playing")) { stopSpeak(); return; }
      speak(stx.dataset.say || stx.textContent, stx);
      return;
    }

    const speakAllBtn = t.closest("[data-speak-all]");
    if (speakAllBtn) { speakAll(UNITS.find((u) => u.id === speakAllBtn.closest(".unit").dataset.unit), speakAllBtn); return; }

    const speedBtn = t.closest("[data-speed]");
    if (speedBtn) {
      state.slow = !state.slow;
      speedBtn.setAttribute("aria-pressed", state.slow ? "true" : "false");
      speedBtn.textContent = state.slow ? "正常速度" : "慢速";
      toast(state.slow ? "已切换为慢速朗读" : "已切换为正常速度");
      return;
    }

    const zhBtn = t.closest("[data-zh]");
    if (zhBtn) {
      const story = $("[data-story]", zhBtn.closest(".panel"));
      const on = story.classList.toggle("show-zh");
      zhBtn.setAttribute("aria-pressed", on ? "true" : "false");
      zhBtn.textContent = on ? "隐藏中文" : "显示中文";
      return;
    }

    const sayBtn = t.closest("[data-say]");
    if (sayBtn && !t.closest(".stx")) { speak(sayBtn.dataset.say, null); return; }

    const choice = t.closest("[data-choice]");
    if (choice) {
      if (state.result) return;
      const qid = choice.dataset.choice;
      const q = allQuestions().find((x) => x.q.id === qid).q;
      state.answers[qid] = state.answers[qid] === choice.dataset.val ? "" : choice.dataset.val;
      save(); syncQuestion(q); updateProgress();
      return;
    }
    const blank = t.closest("[data-blank]");
    if (blank) {
      if (state.result) return;
      const qid = blank.dataset.blank;
      const q = allQuestions().find((x) => x.q.id === qid).q;
      state.answers[qid] = "";
      save(); syncQuestion(q); updateProgress();
      return;
    }

    const add = t.closest("[data-order-add]");
    if (add) {
      if (state.result) return;
      const qid = add.dataset.orderAdd;
      const q = allQuestions().find((x) => x.q.id === qid).q;
      const arr = Array.isArray(state.answers[qid]) ? state.answers[qid].slice() : [];
      arr.push(Number(add.dataset.idx));
      state.answers[qid] = arr;
      save(); syncQuestion(q); updateProgress();
      return;
    }
    const rem = t.closest("[data-order-remove]");
    if (rem) {
      if (state.result) return;
      const qid = rem.dataset.orderRemove;
      const q = allQuestions().find((x) => x.q.id === qid).q;
      const arr = (state.answers[qid] || []).filter((i) => i !== Number(rem.dataset.idx));
      state.answers[qid] = arr;
      save(); syncQuestion(q); updateProgress();
      return;
    }
    const clr = t.closest("[data-clear]");
    if (clr) {
      if (state.result) return;
      const qid = clr.dataset.clear;
      const q = allQuestions().find((x) => x.q.id === qid).q;
      state.answers[qid] = [];
      save(); syncQuestion(q); updateProgress();
      return;
    }

    if (t.closest("#submitBtn")) { openModal(); return; }
    if (t.closest("#modalCancel")) { closeModal(); return; }
    if (t.closest("#modalOk")) { doSubmit(); return; }
    if (t === $("#modal")) { closeModal(); return; }

    if (t.closest("[data-export]")) {
      download(`六上英语答题档案-${state.result.student}-${slugDate()}.json`, JSON.stringify(exportObject(), null, 2));
      toast("已开始导出；若没看到下载，请点「复制答案文本」");
      return;
    }
    if (t.closest("[data-copy]")) { copyText(); return; }
    if (t.closest("[data-print]")) { window.print(); return; }
    if (t.closest("[data-reset]")) { if (confirm("确定要清空所有答案，重新做一遍吗？")) resetAll(); return; }
  });

  document.addEventListener("input", (ev) => {
    const inp = ev.target.closest("[data-qa]");
    if (inp) {
      state.answers[inp.dataset.qa] = inp.value;
      save(); updateProgress();
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !$("#modal").hidden) closeModal();
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("stx")) {
      ev.preventDefault(); ev.target.click();
    }
  });

  const nameInput = $("#studentName");
  nameInput.addEventListener("input", () => { state.name = nameInput.value.trim(); save(); });

  /* ---------------- 启动 ---------------- */
  load();
  nameInput.value = state.name || "";
  renderAll();
  if (state.result) {
    $("#result").hidden = false;
    renderResult();
  }
  updateProgress();

  // 封面在视野内时收起底部操作条，露出干净的首屏
  const coverEl = $("#cover");
  if (coverEl && "IntersectionObserver" in window) {
    const dock = $("#dock");
    new IntersectionObserver((entries) => {
      entries.forEach((e) => dock.classList.toggle("away", e.isIntersecting));
    }, { rootMargin: "-10% 0px 0px 0px" }).observe(coverEl);
  }

  // 调试/测试入口：导出结构（不影响使用）
  window.__garden = { exportObject, exportText, state };

  // 离线缓存（PWA）
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
