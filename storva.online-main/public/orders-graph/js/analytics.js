/* Date ranges, grouping and sales calculations. No DOM code here. */
(function (root) {
  'use strict';

  var DAY = 86400000;

  // Calendar dates are handled as "YYYY-MM-DD" strings; arithmetic is done in UTC.
  function toTime(s) { return Date.parse(s + 'T00:00:00Z'); }
  function toStr(t) { return new Date(t).toISOString().slice(0, 10); }
  function addDays(s, n) { return toStr(toTime(s) + n * DAY); }
  function daysBetween(a, b) { return Math.round((toTime(b) - toTime(a)) / DAY) + 1; }
  function ymd(y, m, d) { return toStr(Date.UTC(y, m, d)); } // m is 0-based; overflow is allowed
  function parts(s) { return { y: +s.slice(0, 4), m: +s.slice(5, 7) - 1, d: +s.slice(8, 10) }; }
  function monthEnd(s) { var p = parts(s); return ymd(p.y, p.m + 1, 0); }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(toTime(s)) && toStr(toTime(s)) === s; }

  function localDate(instant, timeZone) {
    var out = {};
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(instant).forEach(function (p) { out[p.type] = p.value; });
    return out.year + '-' + out.month + '-' + out.day;
  }

  // Same date one year earlier. A month-end stays a month-end (handles leap years).
  function yearBefore(s) {
    var p = parts(s);
    return s === monthEnd(s) ? ymd(p.y - 1, p.m + 1, 0) : ymd(p.y - 1, p.m, p.d);
  }

  /* preset: '7d' | '30d' | '90d' | '1y' | 'custom' */
  function resolveRange(preset, today, options) {
    options = options || {};
    var p = parts(today), from, to = today, axisEnd = today, group, yearly = false;
    if (preset === '7d') { from = addDays(today, -6); group = 'day'; }
    else if (preset === '30d') { from = addDays(today, -29); group = 'day'; }
    else if (preset === '90d') { from = addDays(today, -89); group = 'week'; }
    else if (preset === '1y') {
      group = 'month'; yearly = true;
      if (options.yearMode === 'rolling') from = ymd(p.y, p.m - 11, 1);
      else { from = ymd(p.y, 0, 1); axisEnd = ymd(p.y, 11, 31); }
    } else if (preset === 'custom') {
      from = options.from; to = options.to;
      if (!isDate(from || '') || !isDate(to || '')) throw new Error('Choose both a start date and an end date.');
      if (from > to) throw new Error('The start date must be on or before the end date.');
      if (to > today) throw new Error('The end date cannot be in the future.');
      var n = daysBetween(from, to);
      if (n > 1830) throw new Error('Choose a range of 5 years or less.');
      group = n <= 31 ? 'day' : n <= 180 ? 'week' : 'month';
      axisEnd = to;
    } else throw new Error('Unknown date filter.');

    var length = daysBetween(from, to);
    var shift = yearly ? yearBefore : function (s) { return addDays(s, -length); };
    return {
      preset: preset, from: from, to: to, axisEnd: axisEnd, group: group, today: today,
      prevFrom: shift(from), prevTo: shift(to), shift: shift
    };
  }

  function makeBuckets(range) {
    var list = [], start = range.from;
    while (start <= range.axisEnd) {
      var p = parts(start), fullStart = start, fullEnd = start;
      if (range.group === 'week') { // weeks run Monday to Sunday
        var weekday = (new Date(toTime(start)).getUTCDay() + 6) % 7;
        fullStart = addDays(start, -weekday); fullEnd = addDays(fullStart, 6);
      } else if (range.group === 'month') {
        fullStart = ymd(p.y, p.m, 1); fullEnd = monthEnd(start);
      }
      var end = fullEnd > range.axisEnd ? range.axisEnd : fullEnd;
      var future = start > range.to;
      list.push({
        start: start,
        end: future ? end : (end > range.to ? range.to : end),
        future: future,
        // partial: the bucket is cut by the range, or still includes today
        partial: !future && (start > fullStart || fullEnd > range.to || fullEnd >= range.today)
      });
      start = addDays(end, 1);
    }
    return list;
  }

  /* Turns raw API orders into unique, validated records. Throws on bad data. */
  function normalise(rawOrders, config) {
    var f = config.fields, rules = config.rules, byId = new Map();
    var lower = function (v) { return String(v == null ? '' : v).trim().toLowerCase(); };
    var excluded = rules.excludedStatuses.map(lower);
    var paidList = rules.countedPaymentStatuses && rules.countedPaymentStatuses.map(lower);

    rawOrders.forEach(function (o, i) {
      var where = 'Order ' + (i + 1) + ' from the API';
      if (!o || o[f.id] == null || o[f.id] === '') throw new Error(where + ' has no "' + f.id + '" field.');
      var created = o[f.createdAt];
      // A time zone is required, otherwise orders can land on the wrong day.
      if (typeof created !== 'string' || !/(Z|[+-]\d{2}:?\d{2})$/i.test(created) || isNaN(Date.parse(created))) {
        throw new Error(where + ' needs "' + f.createdAt + '" as an ISO date with a time zone.');
      }
      if (o[f.status] == null) throw new Error(where + ' has no "' + f.status + '" field.');
      if (paidList && o[f.paymentStatus] === undefined) throw new Error(where + ' has no "' + f.paymentStatus + '" field.');

      var money = function (value, name, optional) {
        if (optional && (value == null || value === '')) return 0;
        var n = value === '' || value === null || typeof value === 'boolean' ? NaN : Number(value);
        if (!isFinite(n) || n < 0) throw new Error(where + ' has an invalid "' + name + '" amount.');
        return Math.round(n * 100 / config.amountDivisor); // integer paise
      };
      var total = money(o[f.total], f.total);
      var refund = rules.subtractRefunds ? money(o[f.refundedAmount], f.refundedAmount, true) : 0;
      var net = Math.max(0, total - refund);
      var counted = excluded.indexOf(lower(o[f.status])) === -1 &&
        (!paidList || paidList.indexOf(lower(o[f.paymentStatus])) !== -1) &&
        !(refund > 0 && net === 0);

      var record = {
        id: String(o[f.id]),
        date: localDate(new Date(created), config.timeZone),
        updated: Date.parse(o[f.updatedAt]) || 0,
        paise: net,
        counted: counted
      };
      // Each order is counted once. If it appears twice, the latest version wins.
      var seen = byId.get(record.id);
      if (!seen || record.updated >= seen.updated) byId.set(record.id, record);
    });
    return Array.from(byId.values());
  }

  function sum(records, from, to) {
    var s = { orders: 0, paise: 0, excluded: 0 };
    records.forEach(function (r) {
      if (r.date < from || r.date > to) return;
      if (r.counted) { s.orders += 1; s.paise += r.paise; } else s.excluded += 1;
    });
    return s;
  }

  /* previous may be null when the comparison data could not be loaded. */
  function summarise(range, current, previous) {
    var compare = function (from, to) {
      if (!previous) return null;
      var s = sum(previous, from, to);
      return s.orders > 0 ? { from: from, to: to, orders: s.orders, paise: s.paise } : null;
    };
    var buckets = makeBuckets(range).map(function (b) {
      if (b.future) return Object.assign(b, { orders: null, paise: null, previous: null });
      var s = sum(current, b.start, b.end);
      // Compare like with like: the same dates, one period (or one year) earlier.
      var from = range.shift(b.start), to = range.shift(b.end);
      return Object.assign(b, { orders: s.orders, paise: s.paise, previous: compare(from, to) });
    });
    return {
      range: range,
      buckets: buckets,
      totals: sum(current, range.from, range.to),
      previousTotals: compare(range.prevFrom, range.prevTo),
      comparisonFailed: previous === null
    };
  }

  var api = {
    addDays: addDays, daysBetween: daysBetween, localDate: localDate, yearBefore: yearBefore,
    resolveRange: resolveRange, makeBuckets: makeBuckets, normalise: normalise, summarise: summarise
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSAnalytics = api;
})(this);
