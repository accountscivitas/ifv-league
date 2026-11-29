(function () {
  "use strict";

  // ---- the pure half: no DOM, every rule number from `rules` ------------

  function sum(xs) {
    return xs.reduce(function (a, b) { return a + b; }, 0);
  }

  function contractTotal(rules, base, n) {
    return n * (base + rules.annual_step * n);
  }

  // N x (base + step x N) divides by N exactly, so every year of an even
  // split is base + step x N: no remainder to place.
  function evenSplit(rules, base, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(base + rules.annual_step * n);
    return out;
  }

  function bYear(rules, a) {
    return a + rules.b_step;
  }

  function faBase(rules, bid, prior) {
    return Math.max(bid, prior == null ? 0 : prior, rules.fa_floor);
  }

  // `index` (0-based) rides on a below-base item so the page can name the
  // season; the parity test compares rule_id, expected and actual only.
  function verdict(rules, base, salaries, n) {
    var out = [];
    if (n < 1 || n > rules.max_years) {
      out.push({rule_id: "contract_length", expected: rules.max_years,
                actual: n});
    }
    var expected = contractTotal(rules, base, n);
    var actual = sum(salaries);
    if (actual !== expected) {
      out.push({rule_id: "contract_total", expected: expected,
                actual: actual});
    }
    salaries.forEach(function (s, i) {
      if (s < base) {
        out.push({rule_id: "salary_below_base", expected: base, actual: s,
                  index: i});
      }
    });
    return out;
  }

  // Row k: cut before year k's auction, so years k..N-1 each charge half of
  // THEIR OWN salary, rounded up (RULES.md, the Eli Manning example).
  function deadMoney(salaries) {
    return salaries.map(function (_, k) {
      return salaries.slice(k).map(function (s) { return Math.ceil(s / 2); });
    });
  }

  function contractSeasons(season, next, n) {
    var first = season + (next === "B" ? 2 : 1);
    var out = [];
    for (var i = 0; i < n; i++) out.push(first + i);
    return out;
  }

  // "$21" and " 21 " are $21; anything but whole dollars is null.
  function readMoney(text) {
    var t = String(text == null ? "" : text).replace(/[\s$]/g, "");
    return /^\d+$/.test(t) ? parseInt(t, 10) : null;
  }

  // The A-year price field, read as someone types into it. Blank is not
  // typing at all; a lone "$" is the start of "$21", never an error (the
  // field is text precisely so people can type money that way).
  function priceField(text) {
    var t = String(text == null ? "" : text).trim();
    if (!t) return {state: "blank"};
    if (t === "$") return {state: "typing"};
    var base = readMoney(t);
    return base !== null && base >= 1 ? {state: "ok", base: base}
      : {state: "bad"};
  }

  // 2027 and 2028 -> "2027–28".
  function span(first, last) {
    return first === last ? String(first)
      : first + "–" + String(last).slice(2);
  }

  // One row per contract length. The Length cell holds a real button, so a
  // keyboard reaches every length; a click anywhere on the row does the same.
  function optionRows(rules, season, s, n) {
    var rows = "";
    for (var k = 1; k <= rules.max_years; k++) {
      var yk = contractSeasons(season, s.next, k);
      var each = evenSplit(rules, s.base, k)[0];
      rows += '<tr data-n="' + k + '"' + (k === n ? ' class="on"' : "") +
        '><td><button type="button" aria-pressed="' + (k === n) + '">' + k +
        (k === 1 ? " yr" : " yrs") + "</button></td><td>" +
        span(yk[0], yk[k - 1]) + "</td><td>$" +
        contractTotal(rules, s.base, k) + "</td><td>$" + each +
        (k === 1 ? "" : " a year") + "</td></tr>";
    }
    return rows;
  }

  function dollars(x) {
    return "$" + x;
  }

  function messages(rules, base, salaries, seasons) {
    var n = salaries.length;
    var found = verdict(rules, base, salaries, n);
    if (!found.length) {
      return {ok: true, lines: ["✓ Legal: adds up to " +
        dollars(sum(salaries)) + " and no year is below the " +
        dollars(base) + " base."]};
    }
    var lines = found.map(function (v) {
      if (v.rule_id === "contract_length") {
        return "A contract runs 1 to " + rules.max_years + " years.";
      }
      if (v.rule_id === "contract_total") {
        var gap = v.expected - v.actual;
        return "Adds up to " + dollars(v.actual) + ". A " + n +
          "-year contract on a " + dollars(base) + " base must total " +
          dollars(v.expected) + ": " + dollars(Math.abs(gap)) +
          (gap > 0 ? " short." : " over.");
      }
      return seasons[v.index] + " is " + dollars(v.actual) +
        ", below the " + dollars(base) + " base.";
    });
    return {ok: false, lines: lines};
  }

  // A link is read key by key, and a malformed key is DROPPED rather than
  // trusted: a stale or hand-edited address must never break the page.
  // A player id may be negative -- a team defense's is (-16004).
  function parseQuery(rules, search) {
    var params = {};
    String(search || "").replace(/^\?/, "").split("&").forEach(function (pair) {
      if (!pair) return;
      var at = pair.indexOf("=");
      var key = at < 0 ? pair : pair.slice(0, at);
      var value = at < 0 ? "" : pair.slice(at + 1);
      try {
        params[decodeURIComponent(key)] = decodeURIComponent(value);
      } catch (e) { /* malformed escape: drop the pair */ }
    });
    var out = {};
    if (/^-?\d+$/.test(params.p || "")) out.p = params.p;
    var base = readMoney(params.base);
    if (base !== null && base >= 1) out.base = base;
    if (params.next === "B" || params.next === "C") out.next = params.next;
    var n = /^\d+$/.test(params.n || "") ? parseInt(params.n, 10) : null;
    if (n !== null && n >= 1 && n <= rules.max_years) out.n = n;
    if (params.s) {
      var s = params.s.split(",").map(readMoney);
      if (s.length <= rules.max_years &&
          s.every(function (x) { return x !== null; })) out.s = s;
    }
    return out;
  }

  function buildQuery(state) {
    var parts = [];
    if (state.p != null) parts.push("p=" + encodeURIComponent(state.p));
    if (state.base != null) parts.push("base=" + state.base);
    if (state.next != null) parts.push("next=" + state.next);
    if (state.n != null) parts.push("n=" + state.n);
    if (state.s && state.s.length) parts.push("s=" + state.s.join(","));
    return parts.join("&");
  }

  var api = {
    contractTotal: contractTotal, evenSplit: evenSplit, bYear: bYear,
    faBase: faBase, verdict: verdict, deadMoney: deadMoney,
    contractSeasons: contractSeasons, readMoney: readMoney,
    priceField: priceField, optionRows: optionRows,
    messages: messages, parseQuery: parseQuery, buildQuery: buildQuery
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  // ---- the page half: only in a browser ---------------------------------

  if (typeof document === "undefined") return;

  function el(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return {"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;"}[c];
    });
  }

  function start() {
    var data = JSON.parse(el("calc-data").textContent);
    var R = data.rules;
    var season = data.season;
    var where = {};                       // player id -> {team, player}
    data.teams.forEach(function (t, ti) {
      t.players.forEach(function (p) { where[p.id] = {team: ti, player: p}; });
    });

    // What is being calculated: a chosen player, or a typed price.
    var chosen = null;                    // player id
    var manual = null;                    // {base, next}
    var n = 1;                            // contract length
    var typed = [];                       // the schedule, as typed

    var teamSel = el("calc-team");
    teamSel.innerHTML = '<option value="">Choose a team</option>' +
      data.teams.map(function (t, i) {
        return '<option value="' + i + '">' + esc(t.name) + "</option>";
      }).join("");

    function subject() {
      if (chosen && where[chosen]) {
        var p = where[chosen].player;
        return {base: p.base, next: p.next, player: p,
                team: data.teams[where[chosen].team].name};
      }
      return manual;
    }

    function nextRadio() {
      var on = document.querySelector('input[name="calc-next"]:checked');
      return on ? on.value : "C";
    }

    function showPlayers() {
      var t = data.teams[teamSel.value];
      var box = el("calc-players");
      if (!t) { box.innerHTML = ""; return; }
      if (!t.players.length) {
        box.innerHTML = '<p class="sub">No one on this roster can be kept.</p>';
        return;
      }
      function group(title, list) {
        if (!list.length) return "";
        return '<div class="group"><h3>' + title + "</h3>" +
          list.map(function (p) {
            var price = p.next === "C" ? "base $" + p.base
              : "A $" + p.base + (p.how === "waiver" ? ", waiver" : "");
            return '<button type="button" data-id="' + esc(p.id) + '"' +
              (p.id === chosen ? ' class="on"' : "") + ">" + esc(p.name) +
              ' <span class="dim">' + esc(p.pos) + " · " + price +
              "</span></button>";
          }).join("") + "</div>";
      }
      box.innerHTML =
        group("In their B year — a contract next",
              t.players.filter(function (p) { return p.next === "C"; })) +
        group("In their A year — a B year next",
              t.players.filter(function (p) { return p.next !== "C"; }));
    }

    function writeUrl(s) {
      var state = {};
      if (chosen) state.p = chosen;
      else if (manual) { state.base = manual.base; state.next = manual.next; }
      else s = null;
      if (s) {
        state.n = n;
        var nums = typed.map(readMoney);
        if (nums.every(function (x) { return x !== null; })) state.s = nums;
      }
      var q = buildQuery(state);
      try {
        history.replaceState(null, "", q ? "?" + q : location.pathname);
      } catch (e) { /* a file:// page may refuse; the screen is unaffected */ }
    }

    // Rebuild everything below the pickers. Called when the subject, the
    // length or the whole schedule changes -- NOT on each keystroke, which
    // would rebuild the inputs and steal the focus.
    function build() {
      var s = subject();
      el("calc-result").hidden = !s;
      if (!s) { writeUrl(null); return; }
      var ys = contractSeasons(season, s.next, n);
      var who = s.player
        ? esc(s.player.name) + " · " + esc(s.player.pos) + " · " +
          esc(s.team) + " · "
        : "";
      el("calc-summary").innerHTML = who + (s.next === "C"
        ? "base $" + s.base + " · a C contract from " + (season + 1)
        : "A $" + s.base + " · a B year in " + (season + 1));
      var by = el("calc-byear");
      by.hidden = s.next !== "B";
      by.textContent = s.next === "B"
        ? "B year in " + (season + 1) + ": $" + bYear(R, s.base) + " (A $" +
          s.base + " + $" + R.b_step + "). A C contract would start in " +
          (season + 2) + ", from the same $" + s.base + " base:"
        : "";
      el("calc-options").tBodies[0].innerHTML = optionRows(R, season, s, n);
      el("calc-schedule-head").textContent = "Your schedule — " + n +
        (n === 1 ? " year" : " years") + ", must total $" +
        contractTotal(R, s.base, n) + ", every year at least $" + s.base;
      el("calc-schedule").innerHTML = ys.map(function (y, i) {
        return '<label>' + y + ' <input type="text" inputmode="numeric" ' +
          'autocomplete="off" data-i="' + i + '" value="' +
          esc(typed[i] == null ? "" : typed[i]) + '"></label>';
      }).join("");
      update();
    }

    // The verdict, the money left to place and the dead money: cheap, and
    // run on every keystroke.
    function update() {
      var s = subject();
      if (!s) return;
      var ys = contractSeasons(season, s.next, n);
      var nums = typed.map(readMoney);
      var whole = nums.every(function (x) { return x !== null; });
      var total = contractTotal(R, s.base, n);
      var left = el("calc-left");
      var verdictBox = el("calc-verdict");
      var dead = el("calc-dead");
      if (!whole) {
        left.textContent = "";
        verdictBox.innerHTML = '<p class="note">Enter a whole-dollar salary ' +
          "for every year.</p>";
        dead.innerHTML = "";
        writeUrl(true);
        return;
      }
      var gap = total - nums.reduce(function (a, b) { return a + b; }, 0);
      left.textContent = gap > 0 ? "$" + gap + " left to place"
        : gap < 0 ? "$" + (-gap) + " over" : "";
      var m = messages(R, s.base, nums, ys);
      verdictBox.innerHTML = m.ok
        ? '<p class="ok">' + esc(m.lines[0]) + "</p>"
        : '<div class="note">' + m.lines.map(function (line) {
            return "<p>" + esc(line) + "</p>";
          }).join("") + "</div>";
      dead.innerHTML = m.ok ? deadTable(nums, ys) : "";
      writeUrl(true);
    }

    function deadTable(nums, ys) {
      var rows = deadMoney(nums).map(function (charges, k) {
        var label = ys[k] + " auction" +
          (k ? " (or during " + (ys[k] - 1) + ")" : "");
        var cells = ys.map(function (_, j) {
          return "<td>" + (j < k ? "" : "$" + charges[j - k]) + "</td>";
        }).join("");
        var sumk = charges.reduce(function (a, b) { return a + b; }, 0);
        return "<tr><td>" + label + "</td>" + cells + "<td>$" + sumk +
          "</td></tr>";
      }).join("");
      return "<h3>Dead money if he is cut</h3>" +
        "<table data-managed><thead><tr><th>Cut before the …</th>" +
        ys.map(function (y) { return "<th>" + y + "</th>"; }).join("") +
        "<th>Total</th></tr></thead><tbody>" + rows + "</tbody></table>" +
        '<p class="sub">Each remaining year is charged half of that ' +
        "year's salary, rounded up. A drop during a season leaves that " +
        "season's salary already spent, so the charge starts the next " +
        "season. Dead money is charged on a C contract (RULES.md: " +
        "“During the contract period, if you cut a player…”); " +
        "this page shows no figure for dropping a player in his B year.</p>";
    }

    function setLength(k) {
      var s = subject();
      n = k;
      typed = s ? evenSplit(R, s.base, n).map(String) : [];
      build();
    }

    function choose(id) {
      chosen = id;
      manual = null;
      el("calc-base").value = "";
      el("calc-msg").hidden = true;
      if (where[id]) teamSel.value = String(where[id].team);
      showPlayers();
      setLength(1);
    }

    // Anything typed here replaces a chosen player (spec 6.3), so a bad or
    // half-typed price never sits beside another player's tables. Clearing
    // the field leaves a chosen player alone.
    function readManual() {
      var got = priceField(el("calc-base").value);
      var msg = el("calc-msg");
      msg.hidden = got.state !== "bad";
      if (got.state === "bad") {
        msg.textContent = "Enter an A-year price of $1 or more.";
      }
      manual = got.state === "ok" ? {base: got.base, next: nextRadio()} : null;
      if (got.state !== "blank") chosen = null;
      showPlayers();
      setLength(1);
    }

    function faHelper() {
      var bid = readMoney(el("calc-fa-bid").value);
      var prior = readMoney(el("calc-fa-prior").value);
      var out = el("calc-fa-out");
      var use = el("calc-fa-use");
      if (bid === null) { out.textContent = ""; use.hidden = true; return; }
      var a = faBase(R, bid, prior);
      out.textContent = "A-year price: $" + a;
      use.hidden = false;
      use.dataset.base = String(a);
    }

    teamSel.addEventListener("change", showPlayers);
    el("calc-players").addEventListener("click", function (ev) {
      var b = ev.target.closest("button[data-id]");
      if (b) choose(b.getAttribute("data-id"));
    });
    el("calc-base").addEventListener("input", readManual);
    Array.prototype.forEach.call(
      document.querySelectorAll('input[name="calc-next"]'), function (r) {
        r.addEventListener("change", function () {
          if (manual) { manual.next = nextRadio(); setLength(1); }
        });
      });
    el("calc-options").addEventListener("click", function (ev) {
      var tr = ev.target.closest("tr[data-n]");
      if (!tr) return;
      var k = tr.getAttribute("data-n");
      var fromButton = ev.target.closest("button");
      setLength(parseInt(k, 10));
      // The rows were rebuilt; put the keyboard back on the same length.
      var again = fromButton &&
        el("calc-options").querySelector('tr[data-n="' + k + '"] button');
      if (again) again.focus();
    });
    el("calc-schedule").addEventListener("input", function (ev) {
      var i = ev.target.getAttribute("data-i");
      if (i === null) return;
      typed[parseInt(i, 10)] = ev.target.value;
      update();
    });
    el("calc-even").addEventListener("click", function () { setLength(n); });
    el("calc-fa-bid").addEventListener("input", faHelper);
    el("calc-fa-prior").addEventListener("input", faHelper);
    el("calc-fa-use").addEventListener("click", function () {
      el("calc-base").value = el("calc-fa-use").dataset.base;
      var b = document.querySelector('input[name="calc-next"][value="B"]');
      if (b) b.checked = true;
      readManual();
    });

    // Open on what the link says; a key that does not parse was dropped.
    var q = parseQuery(R, location.search);
    if (q.p) {
      if (where[q.p]) {
        chosen = q.p;
        teamSel.value = String(where[q.p].team);
      } else {
        el("calc-msg").textContent = "That player is not on the keeper list now.";
        el("calc-msg").hidden = false;
      }
    } else if (q.base) {
      manual = {base: q.base, next: q.next || "C"};
      el("calc-base").value = String(q.base);
      var r = document.querySelector('input[name="calc-next"][value="' +
                                     manual.next + '"]');
      if (r) r.checked = true;
    }
    el("calc").hidden = false;
    showPlayers();
    var s0 = subject();
    n = q.n || 1;
    typed = q.s && q.s.length === n ? q.s.map(String)
      : s0 ? evenSplit(R, s0.base, n).map(String) : [];
    build();
  }

  start();
})();
