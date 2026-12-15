/* =========================================================
   八槽 · 交互试验版脚本
   - 扇面翻页：滚轮一次一页、临界点切换、scroll-snap 对齐整页
   - 主卡不透明居中，邻页压暗后置，切换清晰不交叠
   - 八槽进水互动（有隔舱 / 无隔舱）
   - 二级图版页（灯箱）
   - 光标 / 悬停倾斜 / 键盘导航
   ========================================================= */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('has-js');

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  if (fine) root.classList.add('has-cursor');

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
  var locked = false;
  var tiltX = 0, tiltY = 0;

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
      ribs.style.transform = 'translateX(-50%) rotate(' + ((i - (N - 1) / 2) * 10).toFixed(1) + 'deg)';
    }
  }

  function goTo(i) {
    i = clamp(i, 0, N - 1);
    if (i === page && !locked) return;
    setPage(i);
    locked = true;
    var top = metrics.top + (i / (N - 1)) * metrics.max;
    window.scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' });
    clearTimeout(goTo._t);
    goTo._t = setTimeout(function () { locked = false; }, reduce ? 80 : 760);
  }

  /* 原生滚动（触屏 / 拖动滚动条）：滑过中点（临界点）即切换，松手由 scroll-snap 吸到整页 */
  var scrollTick = false;
  window.addEventListener('scroll', function () {
    if (locked) return;
    if (!scrollTick) {
      scrollTick = true;
      requestAnimationFrame(function () {
        scrollTick = false;
        var idx = pageFromScroll();
        if (idx !== page) setPage(idx);
      });
    }
  }, { passive: true });

  /* 滚轮：一次滚动只翻一页 */
  var wAcc = 0, wLast = 0, wFired = 0;
  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey || galleryOpen) return;
    e.preventDefault();
    var now = Date.now();
    if (now - wLast > 200) wAcc = 0;
    wLast = now;
    if (now - wFired < 900) return;
    wAcc += e.deltaY;
    if (Math.abs(wAcc) >= 30) {
      wFired = now;
      wAcc = 0;
      goTo(page + (e.deltaY > 0 ? 1 : -1));
    }
  }, { passive: false });

  /* ============ 2. 键盘 / 进度点 ============ */
  document.addEventListener('keydown', function (e) {
    if (galleryOpen) {
      if (e.key === 'Escape') { closeGallery(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { stepGallery(-1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { stepGallery(1); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); goTo(page + 1); }
    else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); goTo(page - 1); }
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
      var hoverSel = 'a,button,.mat,.cell,.hcell,.inv__item,.leaf--cover,.thumb';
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
          inn.style.transform = 'perspective(1200px) rotateY(' + (tiltX * 5).toFixed(2) + 'deg) rotateX(' + (-tiltY * 4).toFixed(2) + 'deg)';
        } else if (inn.style.transform) {
          inn.style.transform = '';
        }
      }
      if (coverBoat) {
        coverBoat.style.transform = 'translate3d(' + (tiltX * 10).toFixed(1) + 'px,' + (tiltY * 6).toFixed(1) + 'px,0)';
      }
    }
    requestAnimationFrame(tiltLoop);
  }

  /* ============ 4. 二级页：图版数据 ============ */
  var GALLERIES = {
    cover: {
      kicker: '图版 00 · 封面',
      title: '八槽战船',
      items: [
        { src: 'assets/boat.svg', alt: '八槽战船侧视示意', cap: '八槽战船侧视示意：八道横隔舱把船腹分成八格。', note: '据馆方相关公众号与科普时报文字复原' },
        { src: 'assets/eight-top.svg', alt: '八槽俯视示意', cap: '俯视：八个木槽横隔舱，一舱进水，其余仍干。', note: '据馆方相关公众号文字复原' },
        { src: 'assets/cutaway.svg', alt: '水密隔舱剖面示意', cap: '船底破洞，水只灌进破掉的那一舱。', note: '据科普时报水密隔舱原理示意' }
      ]
    },
    eight: {
      kicker: '图版 01 · 起',
      title: '八槽与十三舱',
      items: [
        { src: 'assets/eight-top.svg', alt: '八槽俯视示意', cap: '“八槽”即八个木槽横隔舱（水密舱），馆内首次复原晋代战船。', note: '馆方相关公众号 / 科普时报' },
        { src: 'assets/song-ship.svg', alt: '南宋海船十三舱示意', cap: '1974 年泉州湾后渚港出土南宋海船：12 道隔舱板，隔出 13 个船舱。', note: '央视《泉州海外交通史博物馆讲解“南宋海船”》' }
      ]
    },
    cutaway: {
      kicker: '图版 02 · 承',
      title: '一舱进水，其余仍干',
      items: [
        { src: 'assets/cutaway.svg', alt: '水密隔舱剖面示意', cap: '水密隔舱：隔板把船舱分成互不相通的独立小格。', note: '科普时报 / 《中国科学技术史·交通卷》' },
        { src: 'assets/song-ship.svg', alt: '南宋海船十三舱示意', cap: '从内河到远洋：南宋海船已用隔舱板分成 13 舱。', note: '央视报道' }
      ]
    },
    craft: {
      kicker: '图版 03 · 转',
      title: '让缝真正“水密”',
      items: [
        { src: 'assets/joinery.svg', alt: '榫卯拼接示意', cap: '木板之间靠榫卯咬合拼接。', note: '科普时报' },
        { src: 'assets/iron.svg', alt: '扁铁钩钉固定示意', cap: '隔舱板与船体，先用扁铁和钩钉固定相连。', note: '科普时报' },
        { src: 'assets/caulk.svg', alt: '捻缝材料示意', cap: '麻丝、桐油、石灰配成填料，封死所有缝隙。', note: '科普时报 / 《中国科学技术史·交通卷》' }
      ]
    },
    three: {
      kicker: '图版 04 · 合',
      title: '中国古代造船三大发明',
      items: [
        { src: 'assets/three.svg', alt: '三大发明示意', cap: '馆内资料：晋代水密隔舱、汉代尾舵、唐代尖底龙骨。', note: '馆方相关公众号（待展板原文核对）' },
        { src: 'assets/boat.svg', alt: '八槽战船侧视示意', cap: '八槽战船：一舱进水，不沉一船。', note: '馆方相关公众号 / 科普时报' }
      ]
    }
  };

  var gallery = $('#gallery');
  var gKicker = $('#gKicker'), gTitle = $('#gTitle'), gImg = $('#gImg'),
      gCap = $('#gCap'), gSrc = $('#gSrc'), gThumbs = $('#gThumbs'),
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
  var LEAF_KEYS = ['cover', 'eight', 'cutaway', 'craft', 'three'];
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

  /* ============ 6. 02 破洞互动 ============ */
  var hull = $('#hull');
  var hullCells = $$('.hcell');
  var hullStatus = $('#hullStatus');
  var hullMeta = $('#hullMeta');
  var mode = 'bulkhead';
  var hole = -1;
  var NO = ['一', '二', '三', '四', '五', '六', '七', '八'];

  function updateHull() {
    hullCells.forEach(function (c, i) {
      var flooded = (mode === 'none') ? (hole >= 0) : (i === hole);
      c.classList.toggle('is-flooded', flooded);
      c.classList.toggle('is-hole', i === hole);
      c.setAttribute('aria-pressed', flooded ? 'true' : 'false');
    });
    hull.classList.toggle('is-open', mode === 'none');
    if (hole < 0) {
      hullStatus.innerHTML = (mode === 'none')
        ? '无隔舱：点任意一格，<b>戳破船底</b>。'
        : '点任意一格，<b>戳破船底</b>。';
      hullStatus.classList.remove('is-danger');
    } else if (mode === 'none') {
      hullStatus.innerHTML = '无隔舱：水灌满整条船，<b>8 个舱一起进水</b>。';
      hullStatus.classList.add('is-danger');
    } else {
      hullStatus.innerHTML = '第' + NO[hole] + '舱进水 · 其余 <b>7 舱仍干燥</b>';
      hullStatus.classList.remove('is-danger');
    }
    hullMeta.textContent = (mode === 'none')
      ? '俯视示意 · 无隔舱（整船通舱）'
      : '俯视示意 · 八个独立舱';
  }

  hullCells.forEach(function (c, i) {
    c.addEventListener('click', function () {
      hole = (hole === i) ? -1 : i;
      updateHull();
    });
  });
  $$('.seg[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      mode = b.dataset.mode;
      hole = -1;
      $$('.seg[data-mode]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
      updateHull();
    });
  });
  var resetBtn = $('[data-reset]');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () { hole = -1; updateHull(); });
  }
  updateHull();

  /* ============ 7. 03 材料卡倾斜 ============ */
  if (fine && !reduce) {
    $$('.mat').forEach(function (m) {
      m.addEventListener('pointermove', function (e) {
        var r = m.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        m.style.transform = 'perspective(700px) rotateY(' + (px * 10).toFixed(2) + 'deg) rotateX(' + (-py * 8).toFixed(2) + 'deg) translateY(-4px)';
      });
      m.addEventListener('pointerleave', function () {
        m.style.transform = '';
      });
    });
  }

  /* ============ 8. 启动 ============ */
  measure();
  var start = pageFromScroll();
  if (start < 0) start = 0;
  if (start > N - 1) start = N - 1;
  setPage(start);
  addEventListener('resize', function () { measure(); });
  addEventListener('load', function () { measure(); });
  requestAnimationFrame(tiltLoop);
})();
