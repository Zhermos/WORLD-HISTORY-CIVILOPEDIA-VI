/* ==========================================================================
   CIVILOPEDIA VI — INTERACTIVE PRESENTATION & EXAM REVIEW ENGINE
   100% Offline-capable (works directly over file:// without any server)
   ========================================================================== */
(function () {
  "use strict";

  var CHAPTERS = window.CHAPTERS || [];
  var IMG = window.IMG || {};
  var TOOLS = window.STUDY_TOOLS || {};

  // Flatten all slides for linear Next-Turn navigation & Civilopedia search
  var FLAT_SLIDES = [];
  CHAPTERS.forEach(function (ch, cIdx) {
    (ch.slides || []).forEach(function (sl, sIdx) {
      FLAT_SLIDES.push({
        flatIdx: FLAT_SLIDES.length,
        chapterIdx: cIdx,
        slideIdx: sIdx,
        chapter: ch,
        slide: sl
      });
    });
  });

  var state = {
    mode: "slides",          // "slides" | "matrix" | "quiz"
    flatIdx: 0,
    autoNotes: false,
    slideNotesOpen: {},
    fogMode: false,
    theme: localStorage.getItem("civ6_hist_theme") || "dark",
    fontPreset: localStorage.getItem("civ6_hist_font") || "royal",
    xp: parseInt(localStorage.getItem("civ6_hist_xp") || "0", 10) || 0,
    matrixSubTab: "timeline", // "timeline" | "compare" | "traps"
    matrixFilter: "",
    quizSubTab: "mcq",        // "mcq" | "fill" | "flash"
    mcqAnswers: {},           // idx -> chosenOpt
    fillAnswers: {},          // idx -> { val, checked, ok }
    flashIdx: 0,
    flashFlipped: false,
    flashCat: "ทั้งหมด"
  };

  function getImg(key) {
    var entry = IMG[key];
    if (!entry) return { src: "assets/images/civic_recorded_history.png", tier: "Civ VI" };
    return { src: entry[0], tier: entry[1] || "Civ VI" };
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function stripHtml(html) {
    return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  function addXP(pts) {
    state.xp += pts;
    try { localStorage.setItem("civ6_hist_xp", String(state.xp)); } catch (e) {}
    updateHUD();
  }

  /* ------------------------------------------------------------------------
     THEME & HUD UPDATES
     ------------------------------------------------------------------------ */
  var FONT_PRESETS = [
    { id: "royal", label: "ราชสำนัก Civ (Noto Serif + IBM Plex)" },
    { id: "modern", label: "โมเดิร์นคมกริบ (Kanit + Anuphan)" },
    { id: "chronicle", label: "พงศาวดารมีหัว (Taviraj + Bai Jamjuree)" },
    { id: "tactical", label: "ยุทธศาสตร์เกม (Chakra Petch)" }
  ];

  function applyFont(presetId) {
    var found = FONT_PRESETS[0];
    FONT_PRESETS.forEach(function (p) { if (p.id === presetId) found = p; });
    state.fontPreset = found.id;
    document.documentElement.setAttribute("data-font", found.id);
    try { localStorage.setItem("civ6_hist_font", found.id); } catch (e) {}
    var fl = document.getElementById("fontLabel");
    if (fl) fl.textContent = found.label.split(" (")[0];
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("civ6_hist_theme", theme); } catch (e) {}
    var lbl = document.getElementById("themeLabel");
    if (lbl) {
      lbl.textContent = theme === "dark" ? "โหมดแผนที่กระดาษ (Light)" : "โหมด Royal Navy (Dark)";
    }
  }

  function updateHUD() {
    var total = FLAT_SLIDES.length || 1;
    var cur = state.flatIdx + 1;
    var ys = document.getElementById("yieldScience");
    var yc = document.getElementById("yieldCulture");
    var yg = document.getElementById("yieldGold");
    if (ys) ys.textContent = "🧪 สไลด์ " + cur + "/" + total;
    if (yc) yc.textContent = "🎭 " + CHAPTERS.length + " บทเรียน";
    if (yg) yg.textContent = "🪙 " + state.xp + " XP";

    var sc = document.getElementById("sidebarSlideCount");
    if (sc) sc.textContent = total + " สไลด์";

    var autoEl = document.getElementById("autoNotesState");
    if (autoEl) autoEl.textContent = state.autoNotes ? "เปิดทุกหน้า" : "ปิด";

    var fogEl = document.getElementById("fogState");
    if (fogEl) fogEl.textContent = state.fogMode ? "เปิด" : "ปิด";

    // Mode buttons
    ["slides", "matrix", "quiz"].forEach(function (m) {
      var btn = document.querySelector('.mode-btn[data-mode="' + m + '"]');
      if (btn) btn.classList.toggle("active", state.mode === m);
    });

    // Bottom Dock visibility & progress
    var dock = document.getElementById("civDock");
    if (dock) dock.style.display = state.mode === "slides" ? "flex" : "none";

    var item = FLAT_SLIDES[state.flatIdx];
    if (item) {
      var dCh = document.getElementById("dockChapterLabel");
      var dCnt = document.getElementById("dockSlideCounter");
      var dFill = document.getElementById("dockProgressFill");
      if (dCh) dCh.textContent = item.chapter.number + " • " + item.chapter.title;
      if (dCnt) dCnt.textContent = "สไลด์ " + cur + " / " + total + " (หน้า " + (item.slideIdx + 1) + "/" + item.chapter.slides.length + " ของบท)";
      if (dFill) dFill.style.width = ((cur / total) * 100).toFixed(1) + "%";

      var prevB = document.getElementById("btnPrevSlide");
      var nextB = document.getElementById("btnNextSlide");
      if (prevB) prevB.disabled = state.flatIdx <= 0;
      if (nextB) nextB.disabled = state.flatIdx >= total - 1;
    }
  }

  /* ------------------------------------------------------------------------
     LEFT SIDEBAR (CHAPTER & SUB-SLIDE RAIL)
     ------------------------------------------------------------------------ */
  function renderSidebar() {
    var list = document.getElementById("chapterList");
    if (!list) return;
    var curItem = FLAT_SLIDES[state.flatIdx];
    var activeChId = curItem ? curItem.chapter.id : "";

    var html = "";
    CHAPTERS.forEach(function (ch, cIdx) {
      var isActive = ch.id === activeChId && state.mode === "slides";
      var im = getImg(ch.iconKey);
      var firstFlat = 0;
      for (var i = 0; i < FLAT_SLIDES.length; i++) {
        if (FLAT_SLIDES[i].chapterIdx === cIdx) { firstFlat = i; break; }
      }
      var dotCls = ch.examScope === "exam" ? "exam" : "supp";
      var dotTxt = ch.examScope === "exam" ? "ออกสอบกลางภาค" : "มีใน PDF (เสริม)";

      html += '<div class="chapter-item ' + (isActive ? "active" : "") + '" data-jump-flat="' + firstFlat + '">';
      html += '  <div class="chapter-hex"><img src="' + esc(im.src) + '" alt="' + esc(ch.title) + '" loading="lazy" /></div>';
      html += '  <div class="chapter-meta">';
      html += '    <div class="chapter-era-tag"><span>' + esc(ch.number) + ' • ' + esc(ch.eraTag) + '</span><span>' + ch.slides.length + ' หน้า</span></div>';
      html += '    <div class="chapter-name">' + esc(ch.title) + '</div>';
      html += '    <div class="chapter-sub"><span class="scope-dot ' + dotCls + '"></span><span>' + dotTxt + '</span></div>';
      html += '  </div>';

      if (isActive) {
        html += '<div class="chapter-slides-sublist">';
        ch.slides.forEach(function (sl, sIdx) {
          var fIdx = firstFlat + sIdx;
          var subAct = fIdx === state.flatIdx;
          html += '<button type="button" class="subslide-btn ' + (subAct ? "active" : "") + '" data-sub-flat="' + fIdx + '">';
          html += '<span>' + (sIdx + 1) + '.</span><span>' + esc(sl.title) + '</span>';
          html += '</button>';
        });
        html += '</div>';
      }
      html += '</div>';
    });

    list.innerHTML = html;

    list.querySelectorAll("[data-jump-flat]").forEach(function (el) {
      el.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-sub-flat]")) return;
        goToSlide(parseInt(el.getAttribute("data-jump-flat"), 10));
      });
    });

    list.querySelectorAll("[data-sub-flat]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        goToSlide(parseInt(btn.getAttribute("data-sub-flat"), 10));
      });
    });
  }

  /* ------------------------------------------------------------------------
     MAIN PRESENTATION SLIDE RENDERER
     ------------------------------------------------------------------------ */
  function renderSlideView() {
    var container = document.getElementById("viewContainer");
    var item = FLAT_SLIDES[state.flatIdx];
    if (!container || !item) return;

    var ch = item.chapter;
    var sl = item.slide;
    var banner = getImg(sl.bannerKey || ch.bannerKey || "banner_great_library");
    var notesOpen = state.autoNotes || !!state.slideNotesOpen[sl.id];

    var html = '<article class="slide-frame ' + (state.fogMode ? "fog-mode" : "") + '">';

    // 1. Hero Banner with Civ VI Wonder Art & Clickable Leader/Wonder Portrait Cards
    html += '<header class="slide-hero" style="background-image:url(\'' + esc(banner.src) + '\')">';
    html += '  <div class="slide-hero-overlay"></div>';
    html += '  <div class="slide-hero-content">';
    html += '    <div class="slide-badges-row">';
    html += '      <span class="civ-badge era">🏛️ ' + esc(ch.number) + ' • ' + esc(ch.eraTag) + '</span>';
    html += '      <span class="civ-badge ' + esc(sl.examType || "exam-hit") + '">' + esc(sl.examBadge) + '</span>';
    if (sl.sourceRef) {
      html += '    <span class="civ-badge source-ref">📂 ' + esc(sl.sourceRef) + '</span>';
    }
    html += '    </div>';
    html += '    <h1 class="slide-title">' + esc(sl.title) + '</h1>';
    if (sl.subtitle) {
      html += '  <p class="slide-subtitle">' + esc(sl.subtitle) + '</p>';
    }
    html += '  </div>';

    if (sl.portraits && sl.portraits.length) {
      html += '<div class="hero-portraits">';
      sl.portraits.forEach(function (p) {
        var pim = getImg(p.key);
        html += '<div class="civ-portrait-card" data-lightbox-src="' + esc(pim.src) + '" data-lightbox-cap="' + esc(p.caption || p.label) + ' [' + esc(pim.tier) + ']">';
        html += '  <span class="tier-tag">' + esc(pim.tier) + '</span>';
        html += '  <div class="civ-portrait-img-wrap"><img class="' + (p.contain ? "contain-art" : "") + '" src="' + esc(pim.src) + '" alt="' + esc(p.label) + '" /></div>';
        html += '  <div class="civ-portrait-label">' + esc(p.label) + '</div>';
        html += '</div>';
      });
      html += '</div>';
    }
    html += '</header>';

    // 2. Civilization Leader & Unique Trait Ribbon
    if (ch.civTrait) {
      html += '<div class="civ-trait-ribbon">';
      html += '  <div class="trait-left">';
      html += '    <span class="trait-civ-pill">⚔️ ' + esc(ch.civTrait.civName) + '</span>';
      html += '    <span class="trait-ability">👑 <strong>ผู้นำเด่น:</strong> ' + esc(ch.civTrait.leaderName) + '</span>';
      html += '  </div>';
      html += '  <div class="trait-ability" title="' + esc(ch.civTrait.abilityDesc) + '">✨ <strong>' + esc(ch.civTrait.abilityName) + '</strong></div>';
      html += '</div>';
    }

    // 3. Slide Body: Eureka/Trap Boosts + Grid Cards + Data Table
    html += '<div class="slide-body">';

    if (sl.eurekas && sl.eurekas.length) {
      sl.eurekas.forEach(function (eu) {
        var eim = getImg(eu.iconKey || "tech_writing");
        var cls = eu.type === "trap" ? "eureka-banner trap" : "eureka-banner";
        html += '<div class="' + cls + '">';
        html += '  <div class="eureka-icon"><img src="' + esc(eim.src) + '" alt="" /></div>';
        html += '  <div>';
        html += '    <div class="eureka-tag">' + esc(eu.tag) + '</div>';
        html += '    <div class="eureka-text">' + eu.text + '</div>';
        html += '  </div>';
        html += '</div>';
      });
    }

    if (sl.cards && sl.cards.length) {
      var colCls = sl.cardsCols === 3 ? "cols-3" : "cols-2";
      html += '<div class="cards-grid ' + colCls + '">';
      sl.cards.forEach(function (c) {
        var cim = getImg(c.iconKey || ch.iconKey);
        html += '<section class="civ-card ' + (c.highlightExam ? "highlight-exam" : "") + '">';
        html += '  <div class="civ-card-head">';
        html += '    <div class="civ-card-thumb" data-lightbox-src="' + esc(cim.src) + '" data-lightbox-cap="' + esc(c.title) + ' [' + esc(cim.tier) + ']">';
        html += '      <img class="' + (c.contain ? "contain-art" : "") + '" src="' + esc(cim.src) + '" alt="' + esc(c.title) + '" />';
        html += '    </div>';
        html += '    <div class="civ-card-title-wrap">';
        html += '      <div class="civ-card-kicker">' + esc(c.kicker) + '</div>';
        html += '      <h2 class="civ-card-title">' + esc(c.title) + '</h2>';
        html += '    </div>';
        html += '  </div>';
        html += '  <ul class="civ-bullets">';
        (c.bullets || []).forEach(function (b) {
          html += '    <li>' + b + '</li>';
        });
        html += '  </ul>';
        html += '</section>';
      });
      html += '</div>';
    }

    if (sl.table && sl.table.headers) {
      html += '<div class="civ-table-wrap"><table class="civ-table"><thead><tr>';
      sl.table.headers.forEach(function (h) { html += '<th>' + h + '</th>'; });
      html += '</tr></thead><tbody>';
      (sl.table.rows || []).forEach(function (row) {
        html += '<tr>';
        row.forEach(function (cell) { html += '<td>' + cell + '</td>'; });
        html += '</tr>';
      });
      html += '</tbody></table></div>';
    }

    html += '</div>'; // end .slide-body

    // 4. Civilopedia Deep Notes Drawer
    if (sl.deepNotes && sl.deepNotes.length) {
      html += '<section class="deep-notes-section ' + (notesOpen ? "open" : "") + '" id="deepNotesSection">';
      html += '  <button type="button" class="deep-notes-toggle" id="btnInlineDeepNotes">';
      html += '    <span>📜 บันทึกเชิงลึก Civilopedia & เกร็ดเสริมจากคลิปติว/สไลด์ (คลิกหรือกด N เพื่อเปิด–ปิด)</span>';
      html += '    <span id="deepNotesArrow">' + (notesOpen ? "▲ ซ่อนโน้ตเชิงลึก" : "▼ เปิดอ่านโน้ตเชิงลึก (" + sl.deepNotes.length + " หัวข้อ)") + '</span>';
      html += '  </button>';
      html += '  <div class="deep-notes-body">';
      sl.deepNotes.forEach(function (dn) {
        html += '  <div class="deep-note-block">';
        html += '    <h4>' + esc(dn.title) + '</h4>';
        html += '    <ul>';
        (dn.items || []).forEach(function (it) {
          html += '    <li>' + esc(it) + '</li>';
        });
        html += '    </ul>';
        html += '  </div>';
      });
      html += '  </div>';
      html += '</section>';
    }

    html += '</article>';
    container.innerHTML = html;
    container.scrollTop = 0;

    // Bind Deep Notes toggle
    var dnBtn = document.getElementById("btnInlineDeepNotes");
    if (dnBtn) {
      dnBtn.addEventListener("click", function () {
        toggleCurrentSlideNotes();
      });
    }

    // Bind Lightbox triggers
    container.querySelectorAll("[data-lightbox-src]").forEach(function (el) {
      el.addEventListener("click", function () {
        openLightbox(el.getAttribute("data-lightbox-src"), el.getAttribute("data-lightbox-cap"));
      });
    });

    // Bind Fog of War reveal on strong tags
    if (state.fogMode) {
      container.querySelectorAll(".civ-bullets strong, .civ-table td strong, .eureka-text strong").forEach(function (st) {
        st.addEventListener("click", function () {
          st.classList.toggle("fog-revealed");
        });
      });
    }
  }

  function toggleCurrentSlideNotes() {
    var item = FLAT_SLIDES[state.flatIdx];
    if (!item) return;
    var id = item.slide.id;
    var currentlyOpen = state.autoNotes || !!state.slideNotesOpen[id];
    if (state.autoNotes && currentlyOpen) {
      state.autoNotes = false;
      state.slideNotesOpen[id] = false;
    } else {
      state.slideNotesOpen[id] = !currentlyOpen;
    }
    updateHUD();
    if (state.mode === "slides") renderSlideView();
  }

  function goToSlide(flatIdx, forceOpenNotes) {
    if (flatIdx < 0 || flatIdx >= FLAT_SLIDES.length) return;
    state.mode = "slides";
    state.flatIdx = flatIdx;
    if (forceOpenNotes) {
      state.slideNotesOpen[FLAT_SLIDES[flatIdx].slide.id] = true;
    }
    document.getElementById("appShell").classList.remove("mobile-nav-open");
    renderAll();
  }

  /* ------------------------------------------------------------------------
     MODE 2: MASTER TIMELINE, COMPARISON MATRIX & EXAM TRAPS
     ------------------------------------------------------------------------ */
  function renderMatrixView() {
    var container = document.getElementById("viewContainer");
    if (!container) return;

    var html = '<div class="tool-page">';
    html += '<div class="tool-hero-box">';
    html += '  <div>';
    html += '    <h1 class="slide-title" style="font-size:24px;">📜 แผนผังเวลาโลก ตารางเทียบอารยธรรม & 10 กับดักข้อสอบ</h1>';
    html += '    <p class="slide-subtitle">สรุปภาพรวมเปรียบเทียบทุกยุคสมัยและทุกอารยธรรมในหน้าเดียว สำหรับทวนก่อนเข้าห้องสอบ</p>';
    html += '  </div>';
    html += '  <div class="sub-tabs">';
    html += '    <button class="sub-tab-btn ' + (state.matrixSubTab === "timeline" ? "active" : "") + '" data-mtab="timeline">⏳ Master Timeline</button>';
    html += '    <button class="sub-tab-btn ' + (state.matrixSubTab === "compare" ? "active" : "") + '" data-mtab="compare">🏛️ ตารางเทียบอารยธรรม</button>';
    html += '    <button class="sub-tab-btn ' + (state.matrixSubTab === "traps" ? "active" : "") + '" data-mtab="traps">⚠️ 10 จุดหลอกข้อสอบ</button>';
    html += '  </div>';
    html += '</div>';

    if (state.matrixSubTab === "timeline") {
      html += '<div class="timeline-track">';
      (TOOLS.masterTimeline || []).forEach(function (node) {
        var im = getImg(node.iconKey);
        html += '<div class="timeline-node">';
        html += '  <div style="display:flex;align-items:center;gap:10px;">';
        html += '    <img src="' + esc(im.src) + '" alt="" style="width:42px;height:42px;object-fit:contain;" />';
        html += '    <div><div class="timeline-year">' + esc(node.year) + '</div><h3 style="font-size:15.5px;">' + esc(node.era) + '</h3></div>';
        html += '  </div>';
        html += '  <div style="font-size:13px;font-weight:700;color:var(--gold-bright);">' + esc(node.summary) + '</div>';
        html += '  <ul class="civ-bullets" style="font-size:13.2px;">';
        (node.points || []).forEach(function (pt) { html += '<li>' + esc(pt) + '</li>'; });
        html += '  </ul>';
        html += '</div>';
      });
      html += '</div>';
    } else if (state.matrixSubTab === "compare") {
      html += '<div style="display:flex;gap:10px;align-items:center;">';
      html += '  <input type="text" id="matrixFilterInput" class="search-input" style="max-width:420px;" placeholder="กรองตารางเทียบอารยธรรม เช่น กฎหมาย, อักษร, ไนล์, เลขอารบิก..." value="' + esc(state.matrixFilter) + '" />';
      html += '</div>';
      html += '<div class="civ-table-wrap"><table class="civ-table"><thead><tr>';
      ["อารยธรรม", "ลุ่มแม่น้ำ / ที่ตั้ง", "ผู้นำ / บุคคลเด่น", "การปกครอง & กฎหมาย", "ตัวอักษร & วรรณกรรม", "ศาสนา & ปรัชญา", "ศิลปะ & สถาปัตยกรรม", "วิทยาการ & สิ่งประดิษฐ์"].forEach(function (h) {
        html += '<th>' + h + '</th>';
      });
      html += '</tr></thead><tbody>';
      var q = state.matrixFilter.trim().toLowerCase();
      (TOOLS.comparisonMatrix || []).forEach(function (r) {
        var blob = [r.civ, r.river, r.rulers, r.govLaw, r.writingLit, r.religion, r.artArch, r.science].join(" ").toLowerCase();
        if (q && blob.indexOf(q) === -1) return;
        html += '<tr>';
        html += '<td><strong>' + esc(r.civ) + '</strong></td>';
        html += '<td>' + esc(r.river) + '</td>';
        html += '<td>' + esc(r.rulers) + '</td>';
        html += '<td>' + esc(r.govLaw) + '</td>';
        html += '<td>' + esc(r.writingLit) + '</td>';
        html += '<td>' + esc(r.religion) + '</td>';
        html += '<td>' + esc(r.artArch) + '</td>';
        html += '<td>' + esc(r.science) + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table></div>';
    } else {
      html += '<div class="trap-grid">';
      (TOOLS.examTraps || []).forEach(function (tr, idx) {
        html += '<div class="trap-card">';
        html += '  <div style="font-weight:800;font-size:15.5px;color:var(--gold-bright);">⚠️ จุดระวังที่ ' + (idx + 1) + ': ' + esc(tr.title) + '</div>';
        html += '  <div class="trap-right">✅ <strong>จำให้แม่น:</strong> ' + esc(tr.right) + '</div>';
        html += '  <div class="trap-wrong">❌ <strong>กับดักที่ห้ามหลงตอบ:</strong> ' + esc(tr.wrong) + '</div>';
        html += '</div>';
      });
      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;

    container.querySelectorAll("[data-mtab]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.matrixSubTab = b.getAttribute("data-mtab");
        renderMatrixView();
      });
    });

    var mf = document.getElementById("matrixFilterInput");
    if (mf) {
      mf.addEventListener("input", function () {
        state.matrixFilter = mf.value;
        var pos = mf.selectionStart;
        renderMatrixView();
        var mf2 = document.getElementById("matrixFilterInput");
        if (mf2) { mf2.focus(); mf2.setSelectionRange(pos, pos); }
      });
    }
  }

  /* ------------------------------------------------------------------------
     MODE 3: VICTORY CHALLENGE — QUIZ (45 MCQ + 20 FILL-IN) & FLASHCARDS
     ------------------------------------------------------------------------ */
  function renderQuizView() {
    var container = document.getElementById("viewContainer");
    if (!container) return;

    var mcqs = TOOLS.quizMCQ || [];
    var fills = TOOLS.quizFill || [];
    var cards = TOOLS.flashcards || [];

    var mcqCorrect = 0;
    var mcqDone = 0;
    Object.keys(state.mcqAnswers).forEach(function (k) {
      mcqDone++;
      if (state.mcqAnswers[k] === mcqs[k].ans) mcqCorrect++;
    });

    var fillCorrect = 0;
    Object.keys(state.fillAnswers).forEach(function (k) {
      if (state.fillAnswers[k] && state.fillAnswers[k].ok) fillCorrect++;
    });

    var html = '<div class="tool-page">';
    html += '<div class="tool-hero-box">';
    html += '  <div>';
    html += '    <h1 class="slide-title" style="font-size:24px;">⚔️ โหมดจำลองสอบกลางภาค 2/69 & Civilopedia Flashcards</h1>';
    html += '    <p class="slide-subtitle">จำลองโครงสร้างข้อสอบจริงของครูฟิวส์: ปรนัยกากบาท (4 ข้อ = 1 คะแนน) + อัตนัยเติมคำ 20 ช่อง + บัตรคำทวนเร็ว</p>';
    html += '  </div>';
    html += '  <div class="sub-tabs">';
    html += '    <button class="sub-tab-btn ' + (state.quizSubTab === "mcq" ? "active" : "") + '" data-qtab="mcq">🎯 ปรนัย ' + mcqs.length + ' ข้อ (' + mcqCorrect + '/' + mcqDone + ')</button>';
    html += '    <button class="sub-tab-btn ' + (state.quizSubTab === "fill" ? "active" : "") + '" data-qtab="fill">✍️ ข้อเขียนเติมคำ 20 ช่อง (' + fillCorrect + '/20)</button>';
    html += '    <button class="sub-tab-btn ' + (state.quizSubTab === "flash" ? "active" : "") + '" data-qtab="flash">🃏 Flashcards (' + cards.length + ' ใบ)</button>';
    html += '  </div>';
    html += '</div>';

    if (state.quizSubTab === "mcq") {
      var realScore = (mcqCorrect / 4).toFixed(2);
      html += '<div class="eureka-banner">';
      html += '  <div class="eureka-icon"><img src="' + esc(getImg("civic_codelaws").src) + '" alt="" /></div>';
      html += '  <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">';
      html += '    <div><div class="eureka-tag">SCORE TRACKER • คิดคะแนนตามเกณฑ์จริง (ถูก 4 ข้อ = 1 คะแนน)</div>';
      html += '    <div class="eureka-text">ตอบแล้ว <strong>' + mcqDone + ' / ' + mcqs.length + ' ข้อ</strong> • ตอบถูก <strong>' + mcqCorrect + ' ข้อ</strong> = คิดเป็นคะแนนสอบ <strong>' + realScore + ' คะแนน</strong></div></div>';
      html += '    <button class="icon-btn" id="btnResetMCQ">🔄 เริ่มทำปรนัยใหม่</button>';
      html += '  </div>';
      html += '</div>';

      mcqs.forEach(function (item, idx) {
        var chosen = state.mcqAnswers.hasOwnProperty(idx) ? state.mcqAnswers[idx] : null;
        html += '<div class="quiz-box">';
        html += '  <div style="font-size:16px;font-weight:700;color:var(--text-primary);">' + esc(item.q) + '</div>';
        item.opts.forEach(function (opt, oIdx) {
          var cls = "quiz-option";
          if (chosen !== null) {
            if (oIdx === item.ans) cls += " correct";
            else if (oIdx === chosen) cls += " wrong";
          }
          var prefix = ["ก.", "ข.", "ค.", "ง."][oIdx] || "";
          html += '<button type="button" class="' + cls + '" data-mcq-q="' + idx + '" data-mcq-o="' + oIdx + '" ' + (chosen !== null ? "disabled" : "") + '>';
          html += '  <strong>' + prefix + '</strong> <span>' + esc(opt) + '</span>';
          html += '</button>';
        });
        if (chosen !== null) {
          var ok = chosen === item.ans;
          html += '<div style="margin-top:12px;padding:10px 13px;border-radius:6px;background:' + (ok ? "var(--success-bg)" : "var(--danger-bg)") + ';font-size:13.8px;">';
          html += (ok ? "✅ <strong>ถูกต้อง! (+10 XP)</strong> — " : "❌ <strong>ยังไม่ถูก!</strong> — ") + esc(item.exp);
          html += '</div>';
        }
        html += '</div>';
      });
    } else if (state.quizSubTab === "fill") {
      var fillPts = (fillCorrect * 0.5).toFixed(1);
      html += '<div class="eureka-banner">';
      html += '  <div class="eureka-icon"><img src="' + esc(getImg("tech_writing").src) + '" alt="" /></div>';
      html += '  <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">';
      html += '    <div><div class="eureka-tag">WRITING EXAM SIMULATOR • จำลองข้อเขียน 20 ช่องเติม = 10 คะแนน</div>';
      html += '    <div class="eureka-text">ตอบถูกแล้ว <strong>' + fillCorrect + ' / 20 ช่อง</strong> = <strong>' + fillPts + ' / 10.0 คะแนน</strong> (พิมพ์คำตอบแล้วกดตรวจ หรือกดเฉลยเพื่อทบทวน)</div></div>';
      html += '    <button class="icon-btn" id="btnResetFill">🔄 ล้างช่องเติมคำทั้งหมด</button>';
      html += '  </div>';
      html += '</div>';

      fills.forEach(function (f, idx) {
        var st = state.fillAnswers[idx] || { val: "", checked: false, ok: false, revealed: false };
        html += '<div class="quiz-box" style="padding:18px 22px;">';
        html += '  <div style="font-size:15.2px;font-weight:700;margin-bottom:10px;">' + esc(f.prompt) + '</div>';
        html += '  <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">';
        html += '    <input type="text" class="fill-input" data-fill-in="' + idx + '" placeholder="พิมพ์คำตอบที่นี่..." value="' + esc(st.val) + '" />';
        html += '    <button type="button" class="turn-btn" style="padding:8px 15px;font-size:13px;" data-fill-chk="' + idx + '">✔ ตรวจคำตอบ</button>';
        html += '    <button type="button" class="icon-btn" data-fill-rev="' + idx + '">👁️ ดูเฉลย</button>';
        html += '  </div>';
        if (st.checked || st.revealed) {
          var bg = st.ok ? "var(--success-bg)" : "var(--yield-gold-bg)";
          var msg = st.ok
            ? "✅ <strong>ถูกต้อง! (+15 XP)</strong> เฉลยมาตรฐาน: <strong>" + esc(f.displayAns) + "</strong>"
            : "📌 <strong>เฉลยที่ถูกต้องคือ: " + esc(f.displayAns) + "</strong>";
          html += '<div style="margin-top:10px;padding:8px 12px;border-radius:5px;background:' + bg + ';font-size:13.6px;">' + msg + '</div>';
        }
        html += '</div>';
      });
    } else {
      var cats = ["ทั้งหมด"];
      cards.forEach(function (c) { if (cats.indexOf(c.cat) === -1) cats.push(c.cat); });
      var filtered = state.flashCat === "ทั้งหมด" ? cards : cards.filter(function (c) { return c.cat === state.flashCat; });
      if (state.flashIdx >= filtered.length) state.flashIdx = 0;
      var curCard = filtered[state.flashIdx] || { cat: "-", front: "ไม่มีการ์ด", back: "" };

      html += '<div class="quiz-box" style="text-align:center;">';
      html += '  <div class="sub-tabs" style="justify-content:center;margin-bottom:16px;">';
      cats.forEach(function (cat) {
        html += '<button class="sub-tab-btn ' + (state.flashCat === cat ? "active" : "") + '" data-fcat="' + esc(cat) + '">' + esc(cat) + '</button>';
      });
      html += '  </div>';

      html += '  <div class="flashcard-stage">';
      html += '    <div class="flashcard-card" id="flashcardBox">';
      html += '      <span class="civ-badge era" style="margin-bottom:12px;">' + esc(curCard.cat) + ' • ใบที่ ' + (state.flashIdx + 1) + '/' + filtered.length + '</span>';
      if (!state.flashFlipped) {
        html += '    <div style="font-size:21px;font-weight:800;color:var(--text-primary);">❓ ' + esc(curCard.front) + '</div>';
        html += '    <div style="margin-top:16px;font-size:12.5px;color:var(--text-muted);">คลิกที่การ์ดเพื่อพลิกดูคำตอบ</div>';
      } else {
        html += '    <div style="font-size:14px;color:var(--text-muted);margin-bottom:8px;">' + esc(curCard.front) + '</div>';
        html += '    <div style="font-size:18.5px;font-weight:700;color:var(--gold-bright);line-height:1.5;">✨ ' + esc(curCard.back) + '</div>';
      }
      html += '    </div>';
      html += '  </div>';

      html += '  <div style="display:flex;justify-content:center;gap:12px;margin-top:14px;">';
      html += '    <button class="turn-btn secondary" id="btnPrevFlash">⬅ การ์ดก่อนหน้า</button>';
      html += '    <button class="icon-btn" id="btnFlipFlash">🔄 พลิกการ์ด</button>';
      html += '    <button class="turn-btn" id="btnNextFlash">การ์ดถัดไป ➔</button>';
      html += '  </div>';
      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;

    container.querySelectorAll("[data-qtab]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.quizSubTab = b.getAttribute("data-qtab");
        renderQuizView();
      });
    });

    // MCQ handlers
    container.querySelectorAll("[data-mcq-q]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var qi = parseInt(btn.getAttribute("data-mcq-q"), 10);
        var oi = parseInt(btn.getAttribute("data-mcq-o"), 10);
        if (state.mcqAnswers.hasOwnProperty(qi)) return;
        state.mcqAnswers[qi] = oi;
        if (oi === mcqs[qi].ans) addXP(10);
        var scrollY = container.scrollTop;
        renderQuizView();
        container.scrollTop = scrollY;
      });
    });

    var resetM = document.getElementById("btnResetMCQ");
    if (resetM) {
      resetM.addEventListener("click", function () {
        state.mcqAnswers = {};
        renderQuizView();
      });
    }

    // Fill-in handlers
    function checkFillItem(idx) {
      var inp = container.querySelector('[data-fill-in="' + idx + '"]');
      var raw = inp ? inp.value.trim() : "";
      var norm = raw.toLowerCase().replace(/\s+/g, " ");
      var ok = (fills[idx].answers || []).some(function (a) {
        var an = a.toLowerCase().trim();
        return norm === an || (norm.length >= 3 && norm.indexOf(an) !== -1);
      });
      var wasOk = state.fillAnswers[idx] && state.fillAnswers[idx].ok;
      state.fillAnswers[idx] = { val: raw, checked: true, ok: ok, revealed: false };
      if (ok && !wasOk) addXP(15);
      var sy = container.scrollTop;
      renderQuizView();
      container.scrollTop = sy;
    }

    container.querySelectorAll("[data-fill-chk]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        checkFillItem(parseInt(btn.getAttribute("data-fill-chk"), 10));
      });
    });

    container.querySelectorAll("[data-fill-in]").forEach(function (inp) {
      inp.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") {
          checkFillItem(parseInt(inp.getAttribute("data-fill-in"), 10));
        }
      });
    });

    container.querySelectorAll("[data-fill-rev]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = parseInt(btn.getAttribute("data-fill-rev"), 10);
        var inp = container.querySelector('[data-fill-in="' + idx + '"]');
        var curVal = inp ? inp.value : "";
        state.fillAnswers[idx] = { val: curVal, checked: false, ok: false, revealed: true };
        var sy = container.scrollTop;
        renderQuizView();
        container.scrollTop = sy;
      });
    });

    var resetF = document.getElementById("btnResetFill");
    if (resetF) {
      resetF.addEventListener("click", function () {
        state.fillAnswers = {};
        renderQuizView();
      });
    }

    // Flashcard handlers
    container.querySelectorAll("[data-fcat]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.flashCat = b.getAttribute("data-fcat");
        state.flashIdx = 0;
        state.flashFlipped = false;
        renderQuizView();
      });
    });

    var fcBox = document.getElementById("flashcardBox");
    var flipB = document.getElementById("btnFlipFlash");
    if (fcBox) fcBox.addEventListener("click", function () { state.flashFlipped = !state.flashFlipped; renderQuizView(); });
    if (flipB) flipB.addEventListener("click", function () { state.flashFlipped = !state.flashFlipped; renderQuizView(); });

    var prevF = document.getElementById("btnPrevFlash");
    var nextF = document.getElementById("btnNextFlash");
    if (prevF) prevF.addEventListener("click", function () {
      var list = state.flashCat === "ทั้งหมด" ? cards : cards.filter(function (c) { return c.cat === state.flashCat; });
      state.flashIdx = (state.flashIdx - 1 + list.length) % list.length;
      state.flashFlipped = false;
      renderQuizView();
    });
    if (nextF) nextF.addEventListener("click", function () {
      var list = state.flashCat === "ทั้งหมด" ? cards : cards.filter(function (c) { return c.cat === state.flashCat; });
      state.flashIdx = (state.flashIdx + 1) % list.length;
      state.flashFlipped = false;
      addXP(2);
      renderQuizView();
    });
  }

  /* ------------------------------------------------------------------------
     CIVILOPEDIA INSTANT SEARCH & LIGHTBOX
     ------------------------------------------------------------------------ */
  var SEARCH_INDEX = FLAT_SLIDES.map(function (item) {
    var sl = item.slide;
    var ch = item.chapter;
    var mainParts = [ch.title, sl.title, sl.subtitle];
    (sl.eurekas || []).forEach(function (e) { mainParts.push(stripHtml(e.text)); });
    (sl.cards || []).forEach(function (c) {
      mainParts.push(c.title);
      (c.bullets || []).forEach(function (b) { mainParts.push(stripHtml(b)); });
    });
    if (sl.table && sl.table.rows) {
      sl.table.rows.forEach(function (r) { r.forEach(function (cell) { mainParts.push(stripHtml(cell)); }); });
    }
    var deepParts = [];
    (sl.deepNotes || []).forEach(function (dn) {
      deepParts.push(dn.title);
      (dn.items || []).forEach(function (it) { deepParts.push(it); });
    });
    return {
      flatIdx: item.flatIdx,
      chapterNum: ch.number,
      chapterTitle: ch.title,
      slideTitle: sl.title,
      examBadge: sl.examBadge,
      mainBlob: mainParts.join(" • "),
      deepBlob: deepParts.join(" • ")
    };
  });

  function openSearch() {
    var modal = document.getElementById("searchModal");
    var inp = document.getElementById("searchInput");
    if (!modal || !inp) return;
    modal.classList.add("open");
    inp.focus();
    inp.select();
    runSearch(inp.value);
  }

  function closeSearch() {
    var modal = document.getElementById("searchModal");
    if (modal) modal.classList.remove("open");
  }

  function runSearch(query) {
    var box = document.getElementById("searchResults");
    if (!box) return;
    var q = String(query || "").trim().toLowerCase();
    var results = [];

    SEARCH_INDEX.forEach(function (entry) {
      if (!q) {
        results.push({ entry: entry, snippet: entry.mainBlob.slice(0, 150) + "...", inDeep: false });
        return;
      }
      var mIdx = entry.mainBlob.toLowerCase().indexOf(q);
      var dIdx = entry.deepBlob.toLowerCase().indexOf(q);
      if (mIdx !== -1) {
        var start = Math.max(0, mIdx - 45);
        results.push({ entry: entry, snippet: "..." + entry.mainBlob.slice(start, start + 150) + "...", inDeep: false });
      } else if (dIdx !== -1) {
        var dStart = Math.max(0, dIdx - 45);
        results.push({ entry: entry, snippet: "[โน้ตเชิงลึก] ..." + entry.deepBlob.slice(dStart, dStart + 150) + "...", inDeep: true });
      }
    });

    if (!results.length) {
      box.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-muted);">ไม่พบคำว่า "' + esc(query) + '" ในสารานุกรม Civilopedia</div>';
      return;
    }

    var html = "";
    results.slice(0, 30).forEach(function (res) {
      var e = res.entry;
      html += '<div class="search-hit" data-hit-flat="' + e.flatIdx + '" data-hit-deep="' + (res.inDeep ? "1" : "0") + '">';
      html += '  <div style="font-size:11.5px;font-weight:700;color:var(--gold-bright);">' + esc(e.chapterNum) + ' • ' + esc(e.chapterTitle) + ' — ' + esc(e.examBadge) + '</div>';
      html += '  <div style="font-size:15px;font-weight:700;color:var(--text-primary);margin-top:2px;">' + esc(e.slideTitle) + '</div>';
      html += '  <div style="font-size:12.8px;color:var(--text-secondary);margin-top:4px;">' + esc(res.snippet) + '</div>';
      html += '</div>';
    });
    box.innerHTML = html;

    box.querySelectorAll("[data-hit-flat]").forEach(function (el) {
      el.addEventListener("click", function () {
        var fIdx = parseInt(el.getAttribute("data-hit-flat"), 10);
        var inDeep = el.getAttribute("data-hit-deep") === "1";
        closeSearch();
        goToSlide(fIdx, inDeep);
      });
    });
  }

  function openLightbox(src, caption) {
    var m = document.getElementById("lightboxModal");
    var im = document.getElementById("lightboxImg");
    var cap = document.getElementById("lightboxCaption");
    if (!m || !im) return;
    im.src = src;
    if (cap) cap.textContent = caption || "";
    m.classList.add("open");
  }

  function closeLightbox() {
    var m = document.getElementById("lightboxModal");
    if (m) m.classList.remove("open");
  }

  /* ------------------------------------------------------------------------
     MASTER RENDER & EVENT WIRING
     ------------------------------------------------------------------------ */
  function renderAll() {
    updateHUD();
    renderSidebar();
    if (state.mode === "slides") renderSlideView();
    else if (state.mode === "matrix") renderMatrixView();
    else if (state.mode === "quiz") renderQuizView();
  }

  function init() {
    applyTheme(state.theme);
    applyFont(state.fontPreset);

    // Mode buttons
    document.querySelectorAll(".mode-btn[data-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mode = btn.getAttribute("data-mode");
        renderAll();
      });
    });

    // Sidebar toggle
    document.getElementById("btnToggleSidebar").addEventListener("click", function () {
      var shell = document.getElementById("appShell");
      if (window.innerWidth <= 760) {
        shell.classList.toggle("mobile-nav-open");
      } else {
        shell.classList.toggle("sidebar-collapsed");
      }
    });

    // Prev / Next Turn buttons
    document.getElementById("btnPrevSlide").addEventListener("click", function () {
      goToSlide(state.flatIdx - 1);
    });
    document.getElementById("btnNextSlide").addEventListener("click", function () {
      addXP(1);
      goToSlide(state.flatIdx + 1);
    });

    // Deep Notes buttons
    document.getElementById("btnToggleSlideNotes").addEventListener("click", toggleCurrentSlideNotes);
    document.getElementById("btnAutoNotes").addEventListener("click", function () {
      state.autoNotes = !state.autoNotes;
      renderAll();
    });

    // Fog of War button
    var fogBtn = document.getElementById("btnFogMode");
    if (fogBtn) {
      fogBtn.addEventListener("click", function () {
        state.fogMode = !state.fogMode;
        renderAll();
      });
    }

    // Font & Theme & Fullscreen
    var fontBtn = document.getElementById("btnFontToggle");
    if (fontBtn) {
      fontBtn.addEventListener("click", function () {
        var idx = 0;
        FONT_PRESETS.forEach(function (p, i) { if (p.id === state.fontPreset) idx = i; });
        var next = FONT_PRESETS[(idx + 1) % FONT_PRESETS.length];
        applyFont(next.id);
      });
    }

    document.getElementById("btnThemeToggle").addEventListener("click", function () {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    document.getElementById("btnFullscreen").addEventListener("click", function () {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen().catch(function () {});
      }
    });

    // Search modal
    document.getElementById("btnOpenSearch").addEventListener("click", openSearch);
    document.getElementById("btnCloseSearch").addEventListener("click", closeSearch);
    document.getElementById("searchModal").addEventListener("click", function (ev) {
      if (ev.target.id === "searchModal") closeSearch();
    });
    document.getElementById("searchInput").addEventListener("input", function (ev) {
      runSearch(ev.target.value);
    });

    // Lightbox modal
    document.getElementById("btnCloseLightbox").addEventListener("click", closeLightbox);
    document.getElementById("lightboxModal").addEventListener("click", function (ev) {
      if (ev.target.id === "lightboxModal") closeLightbox();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", function (ev) {
      var tag = (ev.target && ev.target.tagName || "").toLowerCase();
      var inInput = tag === "input" || tag === "textarea";

      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        openSearch();
        return;
      }
      if (ev.key === "Escape") {
        closeSearch();
        closeLightbox();
        return;
      }
      if (inInput) return;

      if (ev.key === "/") {
        ev.preventDefault();
        openSearch();
      } else if (state.mode === "slides" && ev.key === "ArrowRight") {
        addXP(1);
        goToSlide(state.flatIdx + 1);
      } else if (state.mode === "slides" && ev.key === "ArrowLeft") {
        goToSlide(state.flatIdx - 1);
      } else if (state.mode === "slides" && ev.key.toLowerCase() === "n") {
        toggleCurrentSlideNotes();
      } else if (state.mode === "slides" && ev.key.toLowerCase() === "f") {
        state.fogMode = !state.fogMode;
        renderAll();
      }
    });

    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
