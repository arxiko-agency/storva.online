/* The "Order & Revenue Overview" card. */
(function () {
  'use strict';
  var A = window.GSAnalytics;
  var NS = 'http://www.w3.org/2000/svg';
  var FILTERS = [['7d', '7 Days'], ['30d', '30 Days'], ['90d', '90 Days'], ['1y', '1 Year'], ['custom', 'Custom Date Range']];

  function el(tag, attrs, children) {
    var svg = /^(svg|g|path|line|circle|text|rect|defs|linearGradient|stop)$/.test(tag);
    var node = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k]; else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  function mount(container, config) {
    var state = { preset: '1y', from: '', to: '', data: null, selected: null, table: false };
    var requestNumber = 0, controller = null;

    // ---------- formatting ----------
    var money = new Intl.NumberFormat(config.locale, { style: 'currency', currency: config.currency, maximumFractionDigits: 2 });
    var count = new Intl.NumberFormat(config.locale);
    var symbol = money.formatToParts(0).filter(function (p) { return p.type === 'currency'; })[0].value;
    function rupees(paise) { return money.format(paise / 100); }
    function shortMoney(v) {
      var units = config.currency === 'INR' ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
      for (var i = 0; i < units.length; i++) {
        if (v >= units[i][0]) return symbol + +(v / units[i][0]).toFixed(2) + units[i][1];
      }
      return symbol + +v.toFixed(2);
    }
    function date(s, options) {
      return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, options)).format(new Date(s + 'T00:00:00Z'));
    }
    function fullDate(s) { return date(s, { day: 'numeric', month: 'short', year: 'numeric' }); }
    function span(a, b) { return a === b ? fullDate(a) : fullDate(a) + ' – ' + fullDate(b); }
    function bucketTitle(b, group) {
      if (group === 'day') return date(b.start, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
      if (group === 'week') return span(b.start, b.end);
      var name = date(b.start, { month: 'long', year: 'numeric' });
      var wholeStart = b.start.slice(8) === '01';
      var wholeEnd = A.addDays(b.end, 1).slice(8) === '01';
      return wholeStart && (wholeEnd || b.partial) ? name : name + ' (' + date(b.start, { day: 'numeric' }) + '–' + date(b.end, { day: 'numeric' }) + ')';
    }

    // ---------- fixed layout ----------
    var filterBar = el('div', { class: 'gs-filters', role: 'group', 'aria-label': 'Date range' });
    FILTERS.forEach(function (f) {
      var b = el('button', { type: 'button', 'data-preset': f[0], 'aria-pressed': String(f[0] === state.preset), text: f[1] });
      b.addEventListener('click', function () { choose(f[0]); });
      filterBar.appendChild(b);
    });
    var fromInput = el('input', { type: 'date', id: 'gs-from' });
    var toInput = el('input', { type: 'date', id: 'gs-to' });
    var customError = el('p', { class: 'gs-form-error', role: 'alert' });
    var customForm = el('form', { class: 'gs-custom', hidden: '' }, [
      el('label', { for: 'gs-from', text: 'From' }), fromInput,
      el('label', { for: 'gs-to', text: 'To' }), toInput,
      el('button', { type: 'submit', text: 'Apply' }), customError
    ]);
    customForm.addEventListener('submit', function (e) {
      e.preventDefault(); customError.textContent = '';
      try { A.resolveRange('custom', today(), { from: fromInput.value, to: toInput.value }); }
      catch (err) { customError.textContent = err.message; return; }
      state.preset = 'custom'; state.from = fromInput.value; state.to = toInput.value;
      pressed('custom'); load();
    });
    var rangeText = el('p', { class: 'gs-range' });
    var body = el('div', { class: 'gs-body', 'aria-live': 'polite' });
    container.textContent = '';
    container.appendChild(el('section', { class: 'gs-card', 'aria-labelledby': 'gs-title' }, [
      el('header', { class: 'gs-header' }, [
        el('div', {}, [el('p', { class: 'gs-brand', text: 'GREEN SEELS' }), el('h2', { id: 'gs-title', text: 'Order & Revenue Overview' }), rangeText]),
        filterBar
      ]),
      customForm, body
    ]));

    function today() { return A.localDate(new Date(), config.timeZone); }
    function pressed(preset) {
      filterBar.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-preset') === preset));
      });
    }
    function choose(preset) {
      customError.textContent = '';
      if (preset === 'custom') { // wait for the dates before loading
        customForm.hidden = false; pressed('custom');
        toInput.max = fromInput.max = today();
        if (!fromInput.value) { fromInput.value = A.addDays(today(), -29); toInput.value = today(); }
        fromInput.focus(); return;
      }
      customForm.hidden = true; state.preset = preset; pressed(preset); load();
    }

    // ---------- loading from the backend ----------
    function fetchRange(from, to, signal) {
      var all = [];
      function page(n, visited) {
        var url = new URL(config.apiUrl, window.location.href);
        url.searchParams.set('from', from); url.searchParams.set('to', to); url.searchParams.set('page', n);
        return fetch(url, Object.assign({}, config.requestOptions, { signal: signal })).then(function (res) {
          if (res.status === 401 || res.status === 403) throw new Error('Please sign in as a store admin (error ' + res.status + ').');
          if (!res.ok) throw new Error('The server returned error ' + res.status + '.');
          return res.json().catch(function () { throw new Error('The server did not return valid order data.'); });
        }).then(function (json) {
          var list = Array.isArray(json) ? json : json && json.orders;
          if (!Array.isArray(list)) throw new Error('The server response has no "orders" list.');
          all = all.concat(list);
          var next = Array.isArray(json) ? null : json.nextPage;
          if (next == null || next === false) return all;
          // Never show partial totals: stop with an error if paging goes wrong.
          if (visited.has(String(next)) || visited.size > 2000) throw new Error('The server paging did not finish.');
          visited.add(String(next));
          return page(next, visited);
        });
      }
      return page(1, new Set(['1']));
    }

    function load() {
      var run = ++requestNumber;
      if (controller) controller.abort();
      var range = A.resolveRange(state.preset, today(), { from: state.from, to: state.to, yearMode: config.yearMode });
      rangeText.textContent = span(range.from, range.to) + ' · ' + { day: 'Daily', week: 'Weekly', month: 'Monthly' }[range.group];
      state.data = null; state.selected = null;
      if (!config.apiUrl) {
        message('Not connected to your store yet', 'Add your orders API address to config.js. No figures are shown until real orders can be loaded.');
        return;
      }
      message('Loading orders…', '', null, 'gs-loading');
      controller = new AbortController();
      var signal = controller.signal, timedOut = false;
      var timer = setTimeout(function () { timedOut = true; controller.abort(); }, 30000);
      var own = controller;
      signal.addEventListener('abort', function () { clearTimeout(timer); });
      var current = fetchRange(range.from, range.to, signal).then(function (raw) { return A.normalise(raw, config); });
      var previous = fetchRange(range.prevFrom, range.prevTo, signal)
        .then(function (raw) { return A.normalise(raw, config); })
        .catch(function () { return null; }); // the graph still works without a comparison
      Promise.all([current, previous]).then(function (r) {
        if (run !== requestNumber) return;
        clearTimeout(timer);
        state.data = A.summarise(range, r[0], r[1]);
        render();
      }).catch(function (err) {
        if (run !== requestNumber) return;
        clearTimeout(timer); own.abort();
        var why = timedOut ? 'The server took too long to respond.'
          : err instanceof TypeError ? 'Could not reach the server. Check your internet connection.' : err.message;
        message('Could not load your orders', why, load, 'gs-error');
      });
    }

    function message(title, text, retry, cls) {
      body.textContent = '';
      var box = el('div', { class: 'gs-message ' + (cls || ''), role: retry ? 'alert' : 'status' }, [
        el('h3', { text: title }), text ? el('p', { text: text }) : null
      ]);
      if (retry) {
        var b = el('button', { type: 'button', text: 'Retry' });
        b.addEventListener('click', retry); box.appendChild(b);
      }
      body.appendChild(box);
    }

    // ---------- comparison wording ----------
    function change(now, before) {
      if (before === 0) return now === 0 ? 'no change' : 'previous was zero';
      var pct = (now - before) / before * 100;
      if (Math.abs(pct) < 0.05) return 'no change';
      return (pct > 0 ? '▲ ' : '▼ ') + Math.abs(pct).toFixed(1) + '% ' + (pct > 0 ? 'higher' : 'lower');
    }

    // ---------- results ----------
    var chartBox, detail;
    function tile(label, value, note, cls) {
      return el('div', { class: 'gs-total ' + cls }, [
        el('span', { class: 'gs-key' }, []), el('p', { text: label }), el('strong', { text: value }), el('small', { text: note })
      ]);
    }
    function render() {
      var d = state.data, t = d.totals, p = d.previousTotals;
      var none = d.comparisonFailed ? 'Comparison could not be loaded' : 'No previous-period data to compare';
      var versus = p ? ' than ' + span(p.from, p.to) : '';
      body.textContent = '';
      body.appendChild(el('div', { class: 'gs-totals' }, [
        tile('Total orders', count.format(t.orders), p ? change(t.orders, p.orders) + versus : none, 'orders'),
        tile('Total revenue', rupees(t.paise), p ? change(t.paise, p.paise) + versus : none, 'revenue')
      ]));
      if (t.orders === 0) {
        body.appendChild(el('div', { class: 'gs-empty', role: 'status' }, [
          el('strong', { text: 'No sales in this period' }),
          el('span', { text: 'Choose another date range, or check back after your next order.' })
        ]));
      }
      if (t.excluded) {
        body.appendChild(el('p', { class: 'gs-note', text: count.format(t.excluded) + ' order(s) not counted: cancelled, failed, refunded or not paid.' }));
      }
      var toggle = el('button', { type: 'button', class: 'gs-link', text: state.table ? 'Show graph' : 'Show as table' });
      toggle.addEventListener('click', function () { state.table = !state.table; render(); body.querySelector('.gs-link').focus(); });
      body.appendChild(el('div', { class: 'gs-toolbar' }, [
        el('p', { text: state.table ? 'Exact figures' : 'Tap or hover on the graph to see exact figures' }), toggle
      ]));
      chartBox = el('div', { class: 'gs-chart' });
      detail = el('div', { class: 'gs-detail', role: 'status', hidden: '' });
      if (state.table) { chartBox = null; body.appendChild(table(d)); return; }
      body.appendChild(el('div', { class: 'gs-plot' }, [chartBox, detail]));
      draw();
    }

    function table(d) {
      var rows = d.buckets.filter(function (b) { return !b.future; }).map(function (b) {
        return el('tr', {}, [
          el('th', { scope: 'row', text: bucketTitle(b, d.range.group) + (b.partial ? ' *' : '') }),
          el('td', { text: count.format(b.orders) }), el('td', { text: rupees(b.paise) })
        ]);
      });
      return el('div', { class: 'gs-table' }, [
        el('table', {}, [
          el('thead', {}, [el('tr', {}, [el('th', { text: 'Period' }), el('th', { text: 'Orders' }), el('th', { text: 'Revenue' })])]),
          el('tbody', {}, rows)
        ]),
        el('p', { class: 'gs-note', text: '* Part of a period only' })
      ]);
    }

    // ---------- graph: two panels, one shared date axis ----------
    function niceMax(v, whole) {
      if (v <= 0) return 4;
      var raw = v / 4, pow = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / pow;
      var step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
      if (whole) step = Math.max(1, Math.ceil(step));
      return step * 4;
    }
    // Monotone cubic curve: smooth, and never dips below the real values.
    function curve(pts) {
      if (pts.length < 2) return '';
      var n = pts.length, slope = [], m = [], i;
      for (i = 0; i < n - 1; i++) slope.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
      m.push(slope[0]);
      for (i = 1; i < n - 1; i++) {
        m.push(slope[i - 1] * slope[i] <= 0 ? 0 : 2 / (1 / slope[i - 1] + 1 / slope[i]));
      }
      m.push(slope[n - 2]);
      var path = 'M' + pts[0][0] + ',' + pts[0][1];
      for (i = 0; i < n - 1; i++) {
        var h = (pts[i + 1][0] - pts[i][0]) / 3;
        // limit end slopes so the curve cannot overshoot
        var a = m[i], b = m[i + 1];
        if (slope[i] === 0) a = b = 0;
        else { if (a / slope[i] > 3) a = 3 * slope[i]; if (b / slope[i] > 3) b = 3 * slope[i]; }
        path += 'C' + (pts[i][0] + h) + ',' + (pts[i][1] + a * h) + ' ' +
          (pts[i + 1][0] - h) + ',' + (pts[i + 1][1] - b * h) + ' ' + pts[i + 1][0] + ',' + pts[i + 1][1];
      }
      return path;
    }

    function draw() {
      if (!chartBox || !state.data) return;
      var d = state.data, buckets = d.buckets, n = buckets.length;
      var width = Math.max(260, Math.floor(chartBox.clientWidth));
      var narrow = width < 620;
      var left = narrow ? 48 : 64, right = narrow ? 14 : 24;
      var panelH = narrow ? 150 : 190, top1 = 34, top2 = top1 + panelH + 52;
      var bottom = top2 + panelH, height = bottom + 58;
      var step = n > 1 ? (width - left - right - 24) / (n - 1) : 0;
      function x(i) { return n > 1 ? left + 12 + step * i : (left + width - right) / 2; }

      var series = [
        { key: 'orders', name: 'Orders', cls: 'orders', top: top1, scale: 1, tick: function (v) { return count.format(v); }, whole: true },
        { key: 'paise', name: 'Revenue', cls: 'revenue', top: top2, scale: 100, tick: shortMoney, whole: false }
      ];
      var svg = el('svg', {
        width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, tabindex: '0', role: 'img',
        'aria-label': 'Line graphs of orders and revenue. ' + count.format(d.totals.orders) + ' orders, ' +
          rupees(d.totals.paise) + ' revenue. Use left and right arrow keys to read each point.'
      });
      var grad = el('linearGradient', { id: 'gs-fill', x1: 0, y1: 0, x2: 0, y2: 1 }, [
        el('stop', { offset: '0%', class: 'gs-stop-a' }), el('stop', { offset: '100%', class: 'gs-stop-b' })
      ]);
      svg.appendChild(el('defs', {}, [grad]));
      var cross = el('line', { class: 'gs-cross', y1: top1 - 8, y2: bottom, visibility: 'hidden' });

      series.forEach(function (s) {
        var values = buckets.map(function (b) { return b.future ? null : b[s.key] / s.scale; });
        var max = niceMax(Math.max.apply(null, values.map(function (v) { return v || 0; })), s.whole);
        s.y = function (v) { return s.top + panelH - v / max * panelH; };
        svg.appendChild(el('line', { class: 'gs-legend ' + s.cls, x1: 4, x2: 26, y1: s.top - 18, y2: s.top - 18 }));
        svg.appendChild(el('text', { class: 'gs-panel', x: 34, y: s.top - 13, text: s.name }));
        for (var k = 0; k <= 4; k++) {
          var v = max * k / 4, gy = s.y(v);
          svg.appendChild(el('line', { class: k ? 'gs-grid' : 'gs-base', x1: left, x2: width - right, y1: gy, y2: gy }));
          svg.appendChild(el('text', { class: 'gs-tick', x: left - 8, y: gy + 4, 'text-anchor': 'end', text: s.tick(v) }));
        }
        var pts = [];
        values.forEach(function (v, i) { if (v !== null) pts.push([x(i), s.y(v)]); });
        s.points = values;
        if (d.totals.orders === 0) return;
        var line = curve(pts);
        if (line) {
          if (s.key === 'orders') {
            svg.appendChild(el('path', { class: 'gs-area', d: line + 'L' + pts[pts.length - 1][0] + ',' + s.y(0) + 'L' + pts[0][0] + ',' + s.y(0) + 'Z' }));
          }
          svg.appendChild(el('path', { class: 'gs-line ' + s.cls, d: line }));
        }
        var showAll = step >= 22 || n === 1;
        values.forEach(function (v, i) {
          if (v === null) return;
          if (showAll || i === pts.length - 1) {
            svg.appendChild(el('circle', { class: 'gs-dot ' + s.cls + (buckets[i].partial ? ' partial' : ''), cx: x(i), cy: s.y(v), r: 4 }));
          }
        });
      });

      // date labels
      var rotate = d.range.group === 'month' && n > 1 && step < 74;
      var every = d.range.group === 'month' && n <= 12 ? 1 : Math.max(1, Math.ceil((rotate ? 28 : 62) / (step || width)));
      var years = buckets[0].start.slice(0, 4) !== buckets[n - 1].start.slice(0, 4);
      buckets.forEach(function (b, i) {
        if (i % every) return;
        var label;
        if (d.range.group === 'month') {
          var long = !rotate && !years && step >= 74;
          label = date(b.start, { month: long ? 'long' : 'short' }) + (years ? " ’" + b.start.slice(2, 4) : '');
        } else label = date(b.start, { day: 'numeric', month: 'short' });
        var tx = x(i), ty = bottom + 22;
        var attrs = { class: 'gs-tick gs-date' + (b.future ? ' future' : ''), x: tx, y: ty, 'text-anchor': rotate ? 'end' : 'middle', text: label };
        if (rotate) attrs.transform = 'rotate(-50 ' + tx + ' ' + ty + ')';
        svg.appendChild(el('text', attrs));
      });

      svg.appendChild(cross);
      var marks = series.map(function (s) {
        var c = el('circle', { class: 'gs-selected ' + s.cls, r: 7, visibility: 'hidden' });
        svg.appendChild(c); return c;
      });
      var hit = el('rect', { class: 'gs-hit', x: left, y: top1 - 10, width: width - left - right, height: bottom - top1 + 20 });
      svg.appendChild(hit);

      var lastIndex = 0;
      buckets.forEach(function (b, i) { if (!b.future) lastIndex = i; });
      function nearest(e) {
        var px = e.clientX - svg.getBoundingClientRect().left;
        var i = step ? Math.round((px - left - 12) / step) : 0;
        return Math.max(0, Math.min(lastIndex, i));
      }
      function show(i) {
        if (i === null) {
          cross.setAttribute('visibility', 'hidden'); detail.hidden = true;
          marks.forEach(function (m) { m.setAttribute('visibility', 'hidden'); });
          return;
        }
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
        series.forEach(function (s, k) {
          marks[k].setAttribute('cx', x(i)); marks[k].setAttribute('cy', s.y(s.points[i])); marks[k].setAttribute('visibility', 'visible');
        });
        fillDetail(buckets[i], d.range.group);
        detail.hidden = false;
        detail.classList.toggle('docked', narrow);
        if (narrow) detail.style.left = detail.style.top = '';
        else {
          var w = detail.offsetWidth, px = x(i) + 16;
          if (px + w > width - 4) px = x(i) - w - 16;
          detail.style.left = Math.max(4, px) + 'px'; detail.style.top = top1 + 'px';
        }
      }
      function select(i) { state.selected = i; show(i); }
      hit.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') show(nearest(e)); });
      hit.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') show(state.selected); });
      hit.addEventListener('click', function (e) { select(nearest(e)); });
      svg.addEventListener('keydown', function (e) {
        var i = state.selected === null ? lastIndex : state.selected;
        if (e.key === 'ArrowLeft') i = Math.max(0, i - 1);
        else if (e.key === 'ArrowRight') i = Math.min(lastIndex, i + 1);
        else if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = lastIndex;
        else if (e.key === 'Escape') i = null;
        else return;
        e.preventDefault(); select(i);
      });

      chartBox.textContent = ''; chartBox.appendChild(svg);
      if (buckets.some(function (b) { return b.partial; }) && d.totals.orders) {
        chartBox.appendChild(el('p', { class: 'gs-note', text: 'A hollow point is a part period (for example, a month that is not over yet).' }));
      }
      show(state.selected);
    }

    function fillDetail(b, group) {
      function row(cls, name, value) {
        return el('div', { class: 'gs-row ' + cls }, [el('span', { text: name }), el('strong', { text: value })]);
      }
      detail.textContent = '';
      detail.appendChild(el('p', { class: 'gs-when', text: bucketTitle(b, group) }));
      if (b.partial) detail.appendChild(el('p', { class: 'gs-part', text: 'Part period: ' + span(b.start, b.end) }));
      detail.appendChild(row('orders', 'Orders', count.format(b.orders)));
      detail.appendChild(row('revenue', 'Revenue', rupees(b.paise)));
      var p = b.previous;
      if (p) {
        detail.appendChild(el('div', { class: 'gs-compare' }, [
          el('p', { text: 'Compared with ' + span(p.from, p.to) }),
          el('p', { text: 'Orders: ' + count.format(p.orders) + ' (' + change(b.orders, p.orders) + ')' }),
          el('p', { text: 'Revenue: ' + rupees(p.paise) + ' (' + change(b.paise, p.paise) + ')' })
        ]));
      } else detail.appendChild(el('p', { class: 'gs-compare', text: 'No previous-period data to compare' }));
    }

    // redraw when the available width changes
    var lastWidth = 0;
    new ResizeObserver(function () {
      var w = body.clientWidth;
      if (w !== lastWidth) { lastWidth = w; requestAnimationFrame(draw); }
    }).observe(body);

    load();
    return { reload: load };
  }

  window.GSOrdersGraph = { mount: mount };
})();
