/* =========================================================
   八槽 · 交互试验版脚本
   - 桌面：纵向滚动翻页（滚轮按幅度可翻多页 + 临界点切换 + scroll-snap）
   - 触屏：左右滑动翻页（跟手拖拽反馈）
   - 主卡不透明居中，邻页压暗后置，切换清晰不交叠
   - 八槽进水互动：戳破 → 进水 → 再点补洞
   - 二级图版页（实拍图 + 示意图，AI/实拍分别标注）
   - 堵漏挑战小游戏
   ========================================================= */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('has-js');

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  var isTouch = matchMedia('(hover:none) and (pointer:coarse)').matches;
  if (fine) root.classList.add('has-cursor');
  if (isTouch) root.classList.add('is-touch');

  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ============ 1. 扇面翻页 ============ */
  var track = $('#fanTrack');
  var leaves = $$('.leaf');
  var N = leaves.length;
  var dots = $$('.dot');
  var ribs = $('#fanRibs');
  var coverBoat = $('.cover__boat');

  var metrics = { top: 0, max: 1 };
  var page = 0;
  var desired = 0;
  var locked = false;
  var tiltX = 0, tiltY = 0;
  var GAME_LEAF = 7;

  function measure() {
    metrics.top = track.offsetTop;
    metrics.max = Math.max(1, track.offsetHeight - window.innerHeight);
  }
  function pageFromScroll() {
    var p = clamp((window.scrollY - metrics.top) / metrics.max, 0, 1);
    return Math.round(p * (N - 1));
  }

  function setPage(i) {
    i = clamp(i, 0, N - 1);
    page = i;
    for (var k = 0; k < N; k++) {
      var el = leaves[k];
      var d = k - i;
      el.classList.remove('is-front', 'is-left', 'is-right', 'is-far-left', 'is-far-right');
      if (d === 0) el.classList.add('is-front');
      else if (d === -1) el.classList.add('is-left');
      else if (d === 1) el.classList.add('is-right');
      else if (d < -1) el.classList.add('is-far-left');
      else el.classList.add('is-far-right');
    }
    for (var j = 0; j < dots.length; j++) dots[j].classList.toggle('is-on', j === i);
    if (ribs) {
      ribs.style.transform = 'translateX(-50%) rotate(' + ((i - (N - 1) / 2) * 6).toFixed(1) + 'deg)';
    }
    if (i !== GAME_LEAF) pauseGame();
  }

  function goTo(i) {
    i = clamp(i, 0, N - 1);
    if (i === page && !locked) return;
    desired = i;
    setPage(i);
    if (!isTouch) {
      var top = metrics.top + (i / (N - 1)) * metrics.max;
      window.scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' });
    }
    locked = true;
    clearTimeout(goTo._t);
    goTo._t = setTimeout(function () { locked = false; }, reduce ? 80 : (isTouch ? 520 : 780));
  }

  /* 原生滚动（桌面拖动滚动条）：滑过中点即切换 */
  var scrollTick = false;
  window.addEventListener('scroll', function () {
    if (locked || isTouch) return;
    if (!scrollTick) {
      scrollTick = true;
      requestAnimationFrame(function () {
        scrollTick = false;
        var idx = pageFromScroll();
        if (idx !== page) { desired = idx; setPage(idx); }
      });
    }
  }, { passive: true });

  /* 桌面滚轮：每约 100px 行程翻一页；滚得越猛/越久，一次翻越多页，可一滑到底 */
  var wAcc = 0, wLast = 0;
  var WHEEL_STEP = 100;
  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey || galleryOpen || isTouch) return;
    e.preventDefault();
    var now = Date.now();
    if (now - wLast > 180) wAcc = 0;
    wLast = now;
    wAcc += e.deltaY;
    var mag = Math.abs(wAcc);
    if (mag < WHEEL_STEP) return;
    var dir = wAcc > 0 ? 1 : -1;
    var steps = Math.max(1, Math.floor(mag / WHEEL_STEP));
    if (steps > N - 1) steps = N - 1;
    wAcc = (mag - steps * WHEEL_STEP) * dir;
    goTo(desired + dir * steps);
  }, { passive: false });

  /* 触屏：左右滑动翻页（带跟手反馈） */
  if (isTouch) {
    var stageEl = $('#fanStage');
    var tX = 0, tY = 0, tT = 0, touching = false;
    stageEl.addEventListener('touchstart', function (e) {
      if (galleryOpen || e.touches.length !== 1) { touching = false; return; }
      var t = e.touches[0];
      tX = t.clientX; tY = t.clientY; tT = Date.now();
      touching = true;
    }, { passive: true });
    stageEl.addEventListener('touchmove', function (e) {
      if (!touching || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - tX, dy = t.clientY - tY;
      if (Math.abs(dx) > Math.abs(dy)) {
        var v = Math.max(-56, Math.min(56, dx * 0.34));
        var rot = Math.max(-3.5, Math.min(3.5, dx * 0.028));
        stageEl.style.setProperty('--drag-x', v.toFixed(1) + 'px');
        stageEl.style.setProperty('--drag-rot', rot.toFixed(2) + 'deg');
        stageEl.classList.add('is-dragging');
      }
    }, { passive: true });
    var touchEnd = function (e) {
      if (!touching) return;
      touching = false;
      var dx = 0, dy = 0;
      if (e.changedTouches && e.changedTouches[0]) {
        dx = e.changedTouches[0].clientX - tX;
        dy = e.changedTouches[0].clientY - tY;
      }
      stageEl.style.removeProperty('--drag-x');
      stageEl.style.removeProperty('--drag-rot');
      stageEl.classList.remove('is-dragging');
      if (galleryOpen) return;
      var adx = Math.abs(dx), ady = Math.abs(dy);
      if (adx > 42 && adx > ady * 1.1) {
        goTo(page + (dx < 0 ? 1 : -1));
      } else if (ady > 56) {
        goTo(page + (dy < 0 ? 1 : -1));
      }
    };
    stageEl.addEventListener('touchend', touchEnd, { passive: true });
    stageEl.addEventListener('touchcancel', touchEnd, { passive: true });
  }

  /* ============ 2. 键盘 / 进度点 ============ */
  document.addEventListener('keydown', function (e) {
    if (galleryOpen) {
      if (e.key === 'Escape') { closeGallery(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { stepGallery(-1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { stepGallery(1); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goTo(page + 1); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goTo(page - 1); }
    else if (e.key === 'Home') { e.preventDefault(); goTo(0); }
    else if (e.key === 'End') { e.preventDefault(); goTo(N - 1); }
  });

  /* ============ 3. 光标 + 扇叶倾斜 ============ */
  if (fine && !reduce) {
    var dotC = $('#cursorDot'), ringC = $('#cursorRing');
    if (dotC && ringC) {
      var dx = innerWidth / 2, dy = innerHeight / 2, rx = dx, ry = dy;
      document.addEventListener('mousemove', function (e) { dx = e.clientX; dy = e.clientY; }, { passive: true });
      (function cLoop() {
        rx += (dx - rx) * 0.18;
        ry += (dy - ry) * 0.18;
        dotC.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
        ringC.style.transform = 'translate3d(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px,0)';
        requestAnimationFrame(cLoop);
      })();
      var hoverSel = 'a,button,.mat,.cell,.hcell,.inv__item,.leaf--cover,.thumb,.photo';
      document.addEventListener('mouseover', function (e) {
        if (e.target.closest(hoverSel)) root.classList.add('cursor-hover');
      });
      document.addEventListener('mouseout', function (e) {
        if (e.target.closest(hoverSel)) root.classList.remove('cursor-hover');
      });
      var stage = $('#fanStage');
      stage.addEventListener('mousemove', function (e) {
        tiltX = (e.clientX / innerWidth - 0.5) * 2;
        tiltY = (e.clientY / innerHeight - 0.5) * 2;
      }, { passive: true });
      stage.addEventListener('mouseleave', function () { tiltX = 0; tiltY = 0; });
    }
  }

  function tiltLoop() {
    if (!reduce && fine) {
      for (var i = 0; i < N; i++) {
        var inn = leaves[i].querySelector('.leaf__inner');
        if (!inn) continue;
        if (i === page) {
          inn.style.transform = 'perspective(1200px) rotateY(' + (tiltX * 4).toFixed(2) + 'deg) rotateX(' + (-tiltY * 3).toFixed(2) + 'deg)';
        } else if (inn.style.transform) {
          inn.style.transform = '';
        }
      }
      if (coverBoat) {
        coverBoat.style.transform = 'translate3d(' + (tiltX * 8).toFixed(1) + 'px,' + (tiltY * 5).toFixed(1) + 'px,0)';
      }
    }
    requestAnimationFrame(tiltLoop);
  }

  /* ============ 4. 二级页：图版数据 ============ */
  var AI_TAG = 'AI 生成示意 · 非文物实拍';
  var REAL_TAG = '实拍照片 · 公开报道配图';
  var SONG_SRC = '新福建·泉州发布（2025-12-09）';
  var JX_SRC = '嘉兴市交通运输局（2024-08-30）';
  var GALLERIES = {
    cover: {
      kicker: '图版 00 · 封面',
      title: '八槽战船',
      items: [
        { src: 'assets/cover.svg', alt: '八槽战船主视觉示意', cap: '主视觉：月下运河，八槽战船。船腹被横隔舱分成八格。', note: '依据馆方相关公众号与科普时报文字绘制' },
        { src: 'assets/boat.svg', alt: '八槽战船侧视示意', cap: '八槽战船侧视示意：八道横隔舱把船腹分成八格。', note: '依据馆方相关公众号与科普时报文字绘制' },
        { src: 'assets/eight-top.svg', alt: '八槽俯视示意', cap: '俯视：八个木槽横隔舱，一舱进水，其余仍干。', note: '依据馆方相关公众号文字绘制' },
        { src: 'assets/cutaway.svg', alt: '水密隔舱剖面示意', cap: '船底破洞，水只灌进破掉的那一舱。', note: '依据科普时报水密隔舱原理示意' }
      ]
    },
    eight: {
      kicker: '图版 01 · 起',
      title: '八槽与十三舱',
      items: [
        { src: 'assets/eight-top.svg', alt: '八槽俯视示意', cap: '“八槽”即八个木槽横隔舱（水密舱），馆内首次复原晋代战船。', note: '馆方相关公众号 / 科普时报' },
        { src: 'assets/song-ship.svg', alt: '南宋海船十三舱示意', cap: '1974 年泉州湾后渚港出土南宋海船：12 道隔舱板，隔出 13 个船舱。', note: '央视《泉州海外交通史博物馆讲解“南宋海船”》' },
        { src: 'assets/photo-model.jpg', alt: '福船模型', tag: REAL_TAG, cap: '福船模型（科普时报配图）。', note: '科普时报' }
      ]
    },
    cutaway: {
      kicker: '图版 02 · 承',
      title: '一舱进水，其余仍干',
      items: [
        { src: 'assets/cutaway.svg', alt: '水密隔舱剖面示意', cap: '水密隔舱：隔板把船舱分成互不相通的独立小格。', note: '科普时报 / 《中国科学技术史·交通卷》' },
        { src: 'assets/photo-hull.jpg', alt: '泉州湾宋代古船内部结构展示', tag: REAL_TAG, cap: '泉州湾宋代古船内部结构展示（陈起拓 摄）。', note: SONG_SRC },
        { src: 'assets/photo-song.jpg', alt: '泉州海交馆古船陈列馆内的宋代古船', tag: REAL_TAG, cap: '泉州海外交通史博物馆古船陈列馆内的宋代古船（陈英杰 摄）。', note: SONG_SRC }
      ]
    },
    craft: {
      kicker: '图版 03 · 转',
      title: '让缝真正“水密”',
      items: [
        { src: 'assets/joinery.svg', alt: '榫卯拼接示意', cap: '木板之间靠榫卯咬合拼接。', note: '科普时报' },
        { src: 'assets/iron.svg', alt: '扁铁钩钉固定示意', cap: '隔舱板与船体，先用扁铁和钩钉固定相连。', note: '科普时报' },
        { src: 'assets/caulk.svg', alt: '捻缝材料示意', cap: '麻丝、桐油、石灰配成“桐油灰”，封死所有缝隙。', note: '科普时报 / 《中国科学技术史·交通卷》' },
        { src: 'assets/photo-marco.jpg', alt: '马可波罗记录隔舱板展板', tag: REAL_TAG, cap: '马可·波罗记录中国船隔舱板及水密隔舱的设置（展板，泉州文旅 图）。', note: SONG_SRC }
      ]
    },
    three: {
      kicker: '图版 04 · 合',
      title: '中国古代造船三大发明',
      items: [
        { src: 'assets/photo-fuchuan.jpg', alt: '按1比1比例还原的水密隔舱福船', tag: REAL_TAG, cap: '按 1:1 比例还原、纯手工制造的水密隔舱福船。', note: '泉州福船古船模制作有限公司供图 / 新福建·泉州发布' },
        { src: 'assets/three.svg', alt: '三大发明示意', cap: '馆内资料：晋代水密隔舱、汉代尾舵、唐代尖底龙骨。', note: '馆方相关公众号（待展板原文核对）' },
        { src: 'assets/photo-model.jpg', alt: '福船模型', tag: REAL_TAG, cap: '福船模型（科普时报配图）。', note: '科普时报' },
        { src: 'assets/cover.svg', alt: '八槽战船主视觉', cap: '八槽战船：一舱进水，不沉一船。', note: 'AI 生成示意' }
      ]
    },
    song: {
      kicker: '图版 05 · 实拍',
      title: '宋代古船 · 实拍图集',
      items: [
        { src: 'assets/photo-song.jpg', alt: '泉州海交馆古船陈列馆内的宋代古船', tag: REAL_TAG, cap: '泉州海外交通史博物馆古船陈列馆内的宋代古船（陈英杰 摄）。', note: SONG_SRC },
        { src: 'assets/photo-hull.jpg', alt: '泉州湾宋代古船内部结构展示', tag: REAL_TAG, cap: '泉州湾宋代古船内部结构展示（陈起拓 摄）。', note: SONG_SRC },
        { src: 'assets/photo-marco.jpg', alt: '马可波罗记录隔舱板展板', tag: REAL_TAG, cap: '马可·波罗记录中国船隔舱板及水密隔舱的设置（展板，泉州文旅 图）。', note: SONG_SRC },
        { src: 'assets/photo-incense.jpg', alt: '宋代古船上的香料', tag: REAL_TAG, cap: '宋代古船上的沉香等香料（陈起拓 摄）。', note: SONG_SRC },
        { src: 'assets/photo-fuchuan.jpg', alt: '按1比1比例还原的水密隔舱福船', tag: REAL_TAG, cap: '按 1:1 比例还原、纯手工制造的水密隔舱福船。', note: '泉州福船古船模制作有限公司供图 / 新福建·泉州发布' }
      ]
    },
    museum: {
      kicker: '图版 06 · 实拍',
      title: '嘉兴船文化博物馆 · 实拍图集',
      items: [
        { src: 'assets/photo-jiaxing.jpg', alt: '嘉兴船文化博物馆内复原的水乡民俗场景', tag: REAL_TAG, cap: '嘉兴船文化博物馆内复原的水乡民俗场景（市交通运输局 图）。', note: JX_SRC },
        { src: 'assets/photo-museum.jpg', alt: '讲解员在漕舫船模型前讲解', tag: REAL_TAG, cap: '讲解员在漕舫船模型前讲解（市交通运输局 图）。', note: JX_SRC },
        { src: 'assets/photo-port.jpg', alt: '从数智调度中心远眺嘉兴港', tag: REAL_TAG, cap: '从数智调度中心远眺嘉兴港（市交通运输局 图）。', note: JX_SRC },
        { src: 'assets/photo-caofang.jpg', alt: '2004年开馆报道中的古船模型', tag: REAL_TAG, cap: '2004 年开馆报道中的古船模型（新浪新闻配图）。', note: '新浪新闻（2004-01-02）' },
        { src: 'assets/photo-model.jpg', alt: '福船模型', tag: REAL_TAG, cap: '福船模型（科普时报配图）。', note: '科普时报' }
      ]
    }
  };

  var gallery = $('#gallery');
  var gKicker = $('#gKicker'), gTitle = $('#gTitle'), gImg = $('#gImg'),
      gCap = $('#gCap'), gSrc = $('#gSrc'), gTag = $('#gTag'), gThumbs = $('#gThumbs'),
      gPrev = $('#gPrev'), gNext = $('#gNext');
  var gState = { key: null, idx: 0 };
  var galleryOpen = false;

  function renderGallery() {
    var g = GALLERIES[gState.key];
    if (!g) return;
    var it = g.items[gState.idx];
    gImg.style.animation = 'none';
    void gImg.offsetWidth;
    gImg.style.animation = '';
    gImg.src = it.src;
    gImg.alt = it.alt || '';
    gCap.textContent = it.cap;
    gSrc.textContent = '来源：' + (it.note || '—');
    gTag.textContent = it.tag || AI_TAG;

    if (gThumbs.childElementCount !== g.items.length) {
      gThumbs.innerHTML = '';
      g.items.forEach(function (item, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'thumb';
        b.dataset.idx = String(i);
        b.setAttribute('aria-label', '查看第 ' + (i + 1) + ' 张');
        var im = document.createElement('img');
        im.src = item.src;
        im.alt = item.alt || '';
        b.appendChild(im);
        gThumbs.appendChild(b);
      });
    }
    Array.prototype.forEach.call(gThumbs.children, function (b, i) {
      b.classList.toggle('is-on', i === gState.idx);
    });
    var multi = g.items.length > 1;
    gPrev.style.display = multi ? '' : 'none';
    gNext.style.display = multi ? '' : 'none';
  }

  function openGallery(key, idx) {
    if (!GALLERIES[key]) return;
    pauseGame();
    gState.key = key;
    gState.idx = idx || 0;
    gKicker.textContent = GALLERIES[key].kicker;
    gTitle.textContent = GALLERIES[key].title;
    renderGallery();
    gallery.classList.add('is-open');
    gallery.setAttribute('aria-hidden', 'false');
    root.classList.add('lock');
    galleryOpen = true;
    var closeBtn = $('.gallery__close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }
  function closeGallery() {
    gallery.classList.remove('is-open');
    gallery.setAttribute('aria-hidden', 'true');
    root.classList.remove('lock');
    galleryOpen = false;
  }
  function stepGallery(d) {
    var g = GALLERIES[gState.key];
    if (!g) return;
    var n = g.items.length;
    gState.idx = (gState.idx + d + n) % n;
    renderGallery();
  }

  gPrev.addEventListener('click', function () { stepGallery(-1); });
  gNext.addEventListener('click', function () { stepGallery(1); });
  gallery.addEventListener('click', function (e) {
    if (e.target.closest('[data-close-gallery]')) closeGallery();
  });
  gThumbs.addEventListener('click', function (e) {
    var b = e.target.closest('.thumb');
    if (!b) return;
    gState.idx = parseInt(b.dataset.idx, 10);
    renderGallery();
  });

  /* 全局委托：打开图版 / 跳转屏 */
  var LEAF_KEYS = ['cover', 'eight', 'cutaway', 'song', 'craft', 'three', 'museum', 'cutaway', 'cover'];
  document.addEventListener('click', function (e) {
    var gb = e.target.closest('[data-gallery]');
    if (gb) {
      openGallery(gb.dataset.gallery, parseInt(gb.dataset.item || '0', 10));
      return;
    }
    var gt = e.target.closest('[data-goto]');
    if (gt) {
      goTo(parseInt(gt.dataset.goto, 10));
    }
  });
  var hudGallery = $('#hudGallery');
  if (hudGallery) {
    hudGallery.addEventListener('click', function () {
      openGallery(LEAF_KEYS[page] || 'cover');
    });
  }

  /* ============ 5. 01 数格子 ============ */
  $$('.cell').forEach(function (c) {
    c.addEventListener('click', function () { openGallery('eight'); });
  });

  /* ============ 6. 02 破洞互动（戳破 → 进水 → 再点补洞） ============ */
  var hull = $('#hull');
  var hullCells = $$('#hull .hcell');
  var hullStatus = $('#hullStatus');
  var hullMeta = $('#hullMeta');
  var mode = 'bulkhead';
  var hole = -1;
  var repaired = -1;
  var repairTimer = null;
  var NO = ['一', '二', '三', '四', '五', '六', '七', '八'];

  function clearRepair() {
    repaired = -1;
    clearTimeout(repairTimer);
  }

  function updateHull() {
    hullCells.forEach(function (c, i) {
      var flooded = (mode === 'none') ? (hole >= 0) : (i === hole);
      c.classList.toggle('is-flooded', flooded);
      c.classList.toggle('is-hole', i === hole);
      c.classList.toggle('is-repairing', i === repaired);
      c.setAttribute('aria-pressed', flooded ? 'true' : 'false');
    });
    hull.classList.toggle('is-open', mode === 'none');
    if (hole < 0 && repaired >= 0) {
      hullStatus.innerHTML = (mode === 'none')
        ? '已补上破洞 · <b>全船 8 舱恢复干燥</b>'
        : '已补上破洞 · 第' + NO[repaired] + '舱<b>恢复干燥</b>';
      hullStatus.classList.remove('is-danger');
    } else if (hole < 0) {
      hullStatus.innerHTML = (mode === 'none')
        ? '无隔舱：点任意一格，<b>戳破船底</b>；再点一次补上。'
        : '点任意一格，<b>戳破船底</b>；再点一次，补上破洞。';
      hullStatus.classList.remove('is-danger');
    } else if (mode === 'none') {
      hullStatus.innerHTML = '无隔舱：水灌满整条船，<b>8 个舱一起进水</b>。';
      hullStatus.classList.add('is-danger');
    } else {
      hullStatus.innerHTML = '第' + NO[hole] + '舱进水 · 其余 <b>7 舱仍干燥</b>；再点一次可补洞。';
      hullStatus.classList.remove('is-danger');
    }
    hullMeta.textContent = (mode === 'none')
      ? '俯视示意 · 无隔舱（整船通舱）'
      : '俯视示意 · 八个独立舱';
  }

  hullCells.forEach(function (c, i) {
    c.addEventListener('click', function () {
      if (hole === i) {
        hole = -1;
        repaired = i;
        clearTimeout(repairTimer);
        repairTimer = setTimeout(function () { repaired = -1; updateHull(); }, 1200);
      } else {
        hole = i;
        clearRepair();
      }
      updateHull();
    });
  });
  $$('.seg[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      mode = b.dataset.mode;
      hole = -1;
      clearRepair();
      $$('.seg[data-mode]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
      updateHull();
    });
  });
  var resetBtn = $('[data-reset]');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () { hole = -1; clearRepair(); updateHull(); });
  }
  updateHull();

  /* ============ 7. 03 材料卡倾斜 ============ */
  if (fine && !reduce) {
    $$('.mat').forEach(function (m) {
      m.addEventListener('pointermove', function (e) {
        var r = m.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        m.style.transform = 'perspective(700px) rotateY(' + (px * 8).toFixed(2) + 'deg) rotateX(' + (-py * 6).toFixed(2) + 'deg) translateY(-3px)';
      });
      m.addEventListener('pointerleave', function () {
        m.style.transform = '';
      });
    });
  }

  /* ============ 8. 07 堵漏挑战小游戏 ============ */
  var game = {
    running: false, ended: false, t: 0, holes: [], water: [0, 0, 0, 0, 0, 0, 0, 0],
    plugged: 0, spawnTimer: 0, lastTs: 0, raf: 0
  };
  var GAME_GOAL = 30;
  var GAME_MAX_FLOOD = 5;
  var gTime = $('#gTime'), gPlug = $('#gPlug'), gFlood = $('#gFlood');
  var gameCells = $$('.gcell');
  var gameStatus = $('#gameStatus');
  var gameResult = $('#gameResult');
  var gameResultTitle = $('#gameResultTitle'), gameResultSub = $('#gameResultSub');
  var gameStartBtn = $('#gameStart'), gameResetBtn = $('#gameReset'), gameAgainBtn = $('#gameAgain');

  function gameRenderCells() {
    for (var i = 0; i < gameCells.length; i++) {
      var c = gameCells[i];
      var w = c.querySelector('.hcell__water');
      if (w) w.style.height = (game.water[i] * 62).toFixed(1) + '%';
      c.classList.toggle('is-hole', game.holes.indexOf(i) >= 0);
      c.classList.toggle('is-flooded', game.water[i] >= 0.99);
    }
  }

  function gameResetState() {
    game.running = false;
    game.ended = false;
    game.t = 0;
    game.holes = [];
    game.water = [0, 0, 0, 0, 0, 0, 0, 0];
    game.plugged = 0;
    game.spawnTimer = 0;
    game.lastTs = 0;
    cancelAnimationFrame(game.raf);
    if (gameResult) gameResult.hidden = true;
    if (gameCells) gameCells.forEach(function (c) { c.classList.remove('is-hole', 'is-repairing', 'is-flooded'); });
    gameRenderCells();
    if (gTime) gTime.textContent = '0.0';
    if (gPlug) gPlug.textContent = '0';
    if (gFlood) gFlood.textContent = '0';
    if (gameStatus) {
      gameStatus.className = 'game__status';
      gameStatus.textContent = '点「开始游戏」，破洞会随机出现；点中破洞即可补上。';
    }
    if (gameStartBtn) gameStartBtn.textContent = '开始游戏';
  }

  function pauseGame() {
    if (!game || !game.running) return;
    gameResetState();
  }

  function gameLoop(ts) {
    if (!game.running) return;
    if (!game.lastTs) game.lastTs = ts;
    var dt = Math.min(0.05, (ts - game.lastTs) / 1000);
    game.lastTs = ts;
    game.t += dt;

    /* 随机冒出新破洞 */
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      var free = [];
      for (var i = 0; i < 8; i++) {
        if (game.holes.indexOf(i) < 0 && game.water[i] < 0.88) free.push(i);
      }
      if (free.length) {
        var pick = free[Math.floor(Math.random() * free.length)];
        game.holes.push(pick);
        gameCells[pick].classList.add('is-hole');
      }
      game.spawnTimer = Math.max(0.85, 1.55 - game.t * 0.02);
    }

    /* 进水 / 排水 */
    var flooded = 0;
    for (var j = 0; j < 8; j++) {
      if (game.holes.indexOf(j) >= 0) {
        game.water[j] = Math.min(1, game.water[j] + dt * 0.25);
      } else if (game.water[j] > 0) {
        game.water[j] = Math.max(0, game.water[j] - dt * 0.55);
      }
      if (game.water[j] >= 0.99) {
        flooded++;
        if (game.holes.indexOf(j) < 0) game.water[j] = 1;
      }
    }
    gameRenderCells();
    if (gTime) gTime.textContent = game.t.toFixed(1);
    if (gFlood) gFlood.textContent = String(flooded);

    if (game.t >= GAME_GOAL) { gameEnd(true); return; }
    if (flooded >= GAME_MAX_FLOOD) { gameEnd(false); return; }
    game.raf = requestAnimationFrame(gameLoop);
  }

  function gameEnd(win) {
    game.running = false;
    game.ended = true;
    cancelAnimationFrame(game.raf);
    if (gTime) gTime.textContent = game.t.toFixed(1);
    var flooded = 0;
    for (var i = 0; i < 8; i++) if (game.water[i] >= 0.99) flooded++;
    if (gameStatus) {
      gameStatus.className = 'game__status ' + (win ? 'is-win' : 'is-lose');
      gameStatus.textContent = win
        ? '撑住了！八槽把进水关在各自舱里。'
        : '5 个舱进水，船沉了……再来一局。';
    }
    if (gameResult) {
      gameResult.hidden = false;
      if (gameResultTitle) gameResultTitle.textContent = win ? '撑住了！' : '船沉了';
      if (gameResultSub) gameResultSub.textContent = '撑过 ' + game.t.toFixed(1) + ' 秒 · 补上 ' + game.plugged + ' 个洞 · 进水 ' + flooded + ' 舱';
    }
    if (gameStartBtn) gameStartBtn.textContent = '再来一局';
  }

  function gameStart() {
    gameResetState();
    game.running = true;
    game.ended = false;
    game.lastTs = 0;
    game.spawnTimer = 0.45;
    if (gameResult) gameResult.hidden = true;
    if (gameStatus) {
      gameStatus.className = 'game__status';
      gameStatus.textContent = '破洞出现 —— 点它，把它补上！';
    }
    if (gameStartBtn) gameStartBtn.textContent = '重新开始';
    game.raf = requestAnimationFrame(gameLoop);
  }

  gameCells.forEach(function (c, i) {
    c.addEventListener('click', function () {
      if (!game.running) return;
      var hi = game.holes.indexOf(i);
      if (hi < 0) return;
      game.holes.splice(hi, 1);
      game.plugged++;
      c.classList.remove('is-hole');
      c.classList.add('is-repairing');
      clearTimeout(c._t);
      c._t = setTimeout(function () { c.classList.remove('is-repairing'); }, 520);
      if (gPlug) gPlug.textContent = String(game.plugged);
      if (gameStatus) {
        gameStatus.className = 'game__status';
        gameStatus.textContent = '补上第' + NO[i] + '舱！其余舱仍干燥。';
      }
    });
  });
  if (gameStartBtn) gameStartBtn.addEventListener('click', gameStart);
  if (gameAgainBtn) gameAgainBtn.addEventListener('click', gameStart);
  if (gameResetBtn) {
    gameResetBtn.addEventListener('click', function () {
      gameResetState();
    });
  }
  gameResetState();
  document.addEventListener('visibilitychange', function () { if (document.hidden) pauseGame(); });

  /* ============ 9. 启动 ============ */
  measure();
  var start = clamp(pageFromScroll(), 0, N - 1);
  page = start;
  desired = start;
  setPage(start);
  addEventListener('resize', function () { measure(); });
  addEventListener('load', function () { measure(); });
  requestAnimationFrame(tiltLoop);
})();
