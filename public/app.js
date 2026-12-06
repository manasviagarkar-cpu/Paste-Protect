(function () {
  'use strict';

  var MAX_CHARS = 3000;
  var GAUGE_ARC_LENGTH = Math.PI * 70; // 219.91148...
  var LANGUAGE_NAMES = {
    en: 'English',
    hi: 'Hindi',
    te: 'Telugu',
  };

  var EXAMPLES = {
    job:
      'Congratulations! Your profile is shortlisted for Amazon India Part-Time Work From Home Job. Earn Rs. 3,500 to 8,000 daily using your mobile by liking products (20 mins/day). No experience required. Contact HR Priya on WhatsApp/Telegram immediately: https://t.me/amzn_hr_desk_in?ref=882',
    kbc:
      'KBC HEAD OFFICE MUMBAI: Congratulations!! Your mobile number has won Rs. 25,00,000 in Kaun Banega Crorepati Jio Lucky Draw 2026. Lottery No: KBC-9041. To claim your prize money, send your Aadhaar copy and Rs. 4,500 refundable processing fee to Rana Pratap Verma on WhatsApp +91-9876501234 today.',
    upi:
      'Dear Customer, Rs. 4,999 cashback refund from PhonePe is approved for your account. Open your UPI app, accept the collect request from merchant-refund@ybl and enter your 4-digit UPI PIN within 10 minutes to credit the refund to your bank account.',
  };

  var form = document.getElementById('analyze-form');
  var textarea = document.getElementById('message-input');
  var charCounter = document.getElementById('char-counter');
  var truncationNote = document.getElementById('truncation-note');
  var analyzeBtn = document.getElementById('analyze-btn');
  var analyzeBtnLabel = document.getElementById('analyze-btn-label');
  var exampleButtons = document.querySelectorAll('.example-chip');

  var errorPanel = document.getElementById('error-panel');
  var errorMessage = document.getElementById('error-message');
  var retryBtn = document.getElementById('retry-btn');

  var resultsPanel = document.getElementById('results-panel');
  var riskGaugeWrap = document.getElementById('risk-gauge-wrap');
  var gaugeFill = document.getElementById('gauge-fill');
  var gaugeArcDot = document.getElementById('gauge-arc-dot');
  var gaugePointer = document.getElementById('gauge-pointer');
  var riskBadge = document.getElementById('risk-badge');
  var riskIcon = document.getElementById('risk-icon');
  var riskLabelEl = document.getElementById('risk-label');
  var riskScoreEl = document.getElementById('risk-score');

  var simpleToggle = document.getElementById('simple-toggle');
  var languageSelect = document.getElementById('language-select');
  var standardVerdictBlock = document.getElementById('standard-verdict-block');
  var summaryTextEl = document.getElementById('summary-text');
  var simpleVerdictBlock = document.getElementById('simple-verdict-block');
  var simpleLangLabel = document.getElementById('simple-lang-label');
  var simpleTextEl = document.getElementById('simple-text');

  var highlightedTextEl = document.getElementById('highlighted-text');
  var highlightHintEl = document.getElementById('highlight-hint');
  var reasonsSection = document.getElementById('reasons-section');
  var reasonsTitle = reasonsSection.querySelector('.section-title');
  var reasonsList = document.getElementById('reasons-list');
  var actionsList = document.getElementById('actions-list');
  var resetBtn = document.getElementById('reset-btn');
  var tooltipEl = document.getElementById('flag-tooltip');

  var currentResult = null;
  var isLoading = false;
  var activeTooltipTarget = null;

  function formatNumber(n) {
    return n.toLocaleString('en-US');
  }

  function clearActiveExampleChips() {
    for (var i = 0; i < exampleButtons.length; i++) {
      exampleButtons[i].classList.remove('is-active');
    }
  }

  function updateInputState() {
    var val = textarea.value;
    if (val.length > MAX_CHARS) {
      textarea.value = val.slice(0, MAX_CHARS);
      truncationNote.hidden = false;
    }
    var len = textarea.value.length;
    charCounter.textContent = formatNumber(len) + ' / ' + formatNumber(MAX_CHARS);
    analyzeBtn.disabled = isLoading || textarea.value.trim().length === 0;
  }

  function setLoading(loading) {
    isLoading = loading;
    textarea.disabled = loading;
    for (var i = 0; i < exampleButtons.length; i++) {
      exampleButtons[i].disabled = loading;
    }
    analyzeBtn.disabled = loading || textarea.value.trim().length === 0;
    if (loading) {
      analyzeBtn.classList.add('is-loading');
      analyzeBtnLabel.textContent = 'Analyzing\u2026';
    } else {
      analyzeBtn.classList.remove('is-loading');
      analyzeBtnLabel.textContent = 'Analyze';
    }
  }

  function hideError() {
    errorPanel.hidden = true;
    errorMessage.textContent = '';
  }

  function showError(msg) {
    resultsPanel.hidden = true;
    resultsPanel.classList.remove('is-visible');
    errorMessage.textContent = msg;
    errorPanel.hidden = false;
  }

  function getRiskKey(label) {
    if (label === 'Likely Safe') return 'safe';
    if (label === 'High Risk') return 'high';
    return 'suspicious';
  }

  function updateRiskGauge(score, riskKey) {
    var parsed = Number(score);
    var clamped = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, Math.round(parsed)))
      : 0;
    riskGaugeWrap.className = 'risk-gauge-wrap risk-gauge--' + riskKey;

    var targetOffset = GAUGE_ARC_LENGTH * (1 - clamped / 100);
    gaugeFill.style.strokeDasharray = GAUGE_ARC_LENGTH.toFixed(3);
    gaugeFill.style.strokeDashoffset = GAUGE_ARC_LENGTH.toFixed(3);

    var angle = Math.PI * (1 - clamped / 100);
    var arcX = 90 + 70 * Math.cos(angle);
    var arcY = 88 - 70 * Math.sin(angle);
    gaugeArcDot.setAttribute('cx', arcX.toFixed(2));
    gaugeArcDot.setAttribute('cy', arcY.toFixed(2));

    gaugePointer.style.left = clamped + '%';
    gaugePointer.setAttribute('data-score', String(clamped));

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        gaugeFill.style.strokeDashoffset = targetOffset.toFixed(3);
      });
    });
  }

  function renderRiskIcon(riskKey) {
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('fill', 'none');

    if (riskKey === 'safe') {
      var circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '10');
      circle.setAttribute('cy', '10');
      circle.setAttribute('r', '8');
      circle.setAttribute('stroke', 'currentColor');
      circle.setAttribute('stroke-width', '1.75');

      var check = document.createElementNS(svgNS, 'path');
      check.setAttribute('d', 'M6.5 10.2L8.9 12.6L13.7 7.6');
      check.setAttribute('stroke', 'currentColor');
      check.setAttribute('stroke-width', '1.75');
      check.setAttribute('stroke-linecap', 'round');
      check.setAttribute('stroke-linejoin', 'round');

      svg.appendChild(circle);
      svg.appendChild(check);
    } else if (riskKey === 'suspicious') {
      var tri = document.createElementNS(svgNS, 'path');
      tri.setAttribute('d', 'M10 2.75L17.75 16.25H2.25L10 2.75Z');
      tri.setAttribute('stroke', 'currentColor');
      tri.setAttribute('stroke-width', '1.65');
      tri.setAttribute('stroke-linejoin', 'round');

      var line = document.createElementNS(svgNS, 'path');
      line.setAttribute('d', 'M10 8V11.5M10 14V14.05');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-width', '1.75');
      line.setAttribute('stroke-linecap', 'round');

      svg.appendChild(tri);
      svg.appendChild(line);
    } else {
      var oct = document.createElementNS(svgNS, 'circle');
      oct.setAttribute('cx', '10');
      oct.setAttribute('cy', '10');
      oct.setAttribute('r', '8');
      oct.setAttribute('stroke', 'currentColor');
      oct.setAttribute('stroke-width', '1.75');

      var cross = document.createElementNS(svgNS, 'path');
      cross.setAttribute('d', 'M7.2 7.2L12.8 12.8M12.8 7.2L7.2 12.8');
      cross.setAttribute('stroke', 'currentColor');
      cross.setAttribute('stroke-width', '1.75');
      cross.setAttribute('stroke-linecap', 'round');

      svg.appendChild(oct);
      svg.appendChild(cross);
    }

    riskIcon.textContent = '';
    riskIcon.appendChild(svg);
  }

  function overlapsAny(start, end, ranges) {
    for (var i = 0; i < ranges.length; i++) {
      if (start < ranges[i].end && end > ranges[i].start) {
        return true;
      }
    }
    return false;
  }

  function findFlagRanges(sourceText, flags) {
    var ranges = [];
    var lowerSource = sourceText.toLowerCase();

    for (var i = 0; i < flags.length; i++) {
      var flag = flags[i];
      if (!flag || !flag.text) continue;
      var needle = flag.text;
      var idx = sourceText.indexOf(needle);

      while (idx !== -1 && overlapsAny(idx, idx + needle.length, ranges)) {
        idx = sourceText.indexOf(needle, idx + 1);
      }

      if (idx === -1) {
        var lowerNeedle = needle.toLowerCase();
        idx = lowerSource.indexOf(lowerNeedle);
        while (idx !== -1 && overlapsAny(idx, idx + needle.length, ranges)) {
          idx = lowerSource.indexOf(lowerNeedle, idx + 1);
        }
      }

      if (idx !== -1) {
        ranges.push({
          start: idx,
          end: idx + needle.length,
          reason: flag.reason,
        });
      }
    }

    ranges.sort(function (a, b) {
      return a.start - b.start;
    });

    return ranges;
  }

  function hideTooltip() {
    tooltipEl.hidden = true;
    tooltipEl.textContent = '';
    activeTooltipTarget = null;
  }

  function showTooltip(targetEl, reasonText) {
    tooltipEl.textContent = reasonText;
    tooltipEl.hidden = false;
    activeTooltipTarget = targetEl;

    var rect = targetEl.getBoundingClientRect();
    var tipRect = tooltipEl.getBoundingClientRect();
    var margin = 10;

    var left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

    var top = rect.top - tipRect.height - 8;
    if (top < margin) {
      top = rect.bottom + 8;
    }

    tooltipEl.style.left = Math.round(left) + 'px';
    tooltipEl.style.top = Math.round(top) + 'px';
  }

  function renderHighlightedText(sourceText, flags, riskKey) {
    hideTooltip();
    highlightedTextEl.textContent = '';

    var ranges = findFlagRanges(sourceText, flags);
    highlightHintEl.hidden = ranges.length === 0;

    var cursor = 0;
    for (var i = 0; i < ranges.length; i++) {
      var r = ranges[i];
      if (r.start > cursor) {
        highlightedTextEl.appendChild(
          document.createTextNode(sourceText.slice(cursor, r.start))
        );
      }

      var mark = document.createElement('mark');
      mark.className = 'flag-mark flag-mark--' + riskKey;
      mark.setAttribute('tabindex', '0');
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-label', 'Flagged phrase: ' + r.reason);
      mark.dataset.reason = r.reason;
      mark.textContent = sourceText.slice(r.start, r.end);

      (function (el, reason) {
        el.addEventListener('mouseenter', function () {
          showTooltip(el, reason);
        });
        el.addEventListener('mouseleave', function () {
          if (activeTooltipTarget === el) hideTooltip();
        });
        el.addEventListener('focus', function () {
          showTooltip(el, reason);
        });
        el.addEventListener('blur', function () {
          if (activeTooltipTarget === el) hideTooltip();
        });
        el.addEventListener('click', function (e) {
          e.stopPropagation();
          if (activeTooltipTarget === el && !tooltipEl.hidden) {
            hideTooltip();
          } else {
            showTooltip(el, reason);
          }
        });
      })(mark, r.reason);

      highlightedTextEl.appendChild(mark);
      cursor = r.end;
    }

    if (cursor < sourceText.length) {
      highlightedTextEl.appendChild(document.createTextNode(sourceText.slice(cursor)));
    }
  }

  function renderExplanationMode() {
    if (!currentResult) return;

    var isSimple = simpleToggle.checked;
    var lang = languageSelect.value || 'en';

    if (isSimple) {
      standardVerdictBlock.hidden = true;
      reasonsSection.hidden = true;
      simpleVerdictBlock.hidden = false;

      var langName = LANGUAGE_NAMES[lang] || 'English';
      simpleLangLabel.textContent = 'Simple explanation \u00b7 ' + langName;
      var simpleMap = currentResult.simple_explanation || {};
      simpleTextEl.textContent =
        simpleMap[lang] || simpleMap.en || currentResult.summary || '';
    } else {
      simpleVerdictBlock.hidden = true;
      standardVerdictBlock.hidden = false;
      reasonsSection.hidden = false;
    }
  }

  function renderResults(data, sourceText) {
    currentResult = data;
    hideError();

    var riskKey = getRiskKey(data.risk_label);

    updateRiskGauge(data.risk_score, riskKey);
    riskBadge.className = 'risk-label-row risk-label-row--' + riskKey;
    renderRiskIcon(riskKey);
    riskLabelEl.textContent = data.risk_label;
    riskScoreEl.textContent = String(data.risk_score);

    summaryTextEl.textContent = data.summary;

    var flags = Array.isArray(data.flags) ? data.flags : [];
    var reasons = Array.isArray(data.reasons) ? data.reasons : [];
    renderHighlightedText(sourceText, flags, riskKey);

    reasonsTitle.textContent =
      riskKey === 'safe' && flags.length === 0
        ? 'Why this looks safe'
        : 'Why this looks risky';

    reasonsList.textContent = '';
    if (flags.length > 0) {
      for (var i = 0; i < flags.length; i++) {
        var li = document.createElement('li');
        var quote = document.createElement('span');
        quote.className = 'flag-quote';
        quote.textContent = '"' + flags[i].text + '"';
        li.appendChild(quote);
        li.appendChild(document.createTextNode(' \u2014 ' + flags[i].reason));
        reasonsList.appendChild(li);
      }
      // Include any extra non-duplicate contextual reasons
      for (var rIdx = 0; rIdx < reasons.length; rIdx++) {
        var extraReason = reasons[rIdx];
        var isDup = false;
        for (var fIdx = 0; fIdx < flags.length; fIdx++) {
          if (flags[fIdx].reason.toLowerCase() === extraReason.toLowerCase()) {
            isDup = true;
            break;
          }
        }
        if (!isDup && reasonsList.children.length < 5) {
          var extraLi = document.createElement('li');
          extraLi.textContent = extraReason;
          reasonsList.appendChild(extraLi);
        }
      }
    } else if (reasons.length > 0) {
      for (var j = 0; j < reasons.length; j++) {
        var reasonLi = document.createElement('li');
        reasonLi.textContent = reasons[j];
        reasonsList.appendChild(reasonLi);
      }
    } else {
      var fallbackLi = document.createElement('li');
      fallbackLi.textContent = data.summary;
      reasonsList.appendChild(fallbackLi);
    }

    actionsList.textContent = '';
    var actions = Array.isArray(data.actions) ? data.actions : [];
    for (var k = 0; k < actions.length; k++) {
      var actionText = actions[k];
      if (/cybercrime\.gov\.in|\b1930\b/i.test(actionText)) {
        continue;
      }
      var actionLi = document.createElement('li');
      actionLi.textContent = actionText;
      actionsList.appendChild(actionLi);
    }

    var helplineLi = document.createElement('li');
    helplineLi.appendChild(document.createTextNode('Report to '));
    var portalLink = document.createElement('a');
    portalLink.href = 'https://cybercrime.gov.in';
    portalLink.target = '_blank';
    portalLink.rel = 'noopener noreferrer';
    portalLink.className = 'action-link';
    portalLink.textContent = 'cybercrime.gov.in';
    helplineLi.appendChild(portalLink);
    helplineLi.appendChild(
      document.createTextNode(" or call 1930 (India's cybercrime helpline).")
    );
    actionsList.appendChild(helplineLi);

    renderExplanationMode();

    resultsPanel.classList.remove('is-visible');
    resultsPanel.hidden = false;
    void resultsPanel.offsetWidth;
    resultsPanel.classList.add('is-visible');
  }

  async function runAnalysis() {
    var text = textarea.value;
    if (text.trim().length === 0 || isLoading) return;

    if (text.length > MAX_CHARS) {
      text = text.slice(0, MAX_CHARS);
      textarea.value = text;
      truncationNote.hidden = false;
    }

    hideTooltip();
    hideError();
    resultsPanel.hidden = true;
    resultsPanel.classList.remove('is-visible');
    setLoading(true);

    try {
      var res = await fetch('/api/analyze', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text }),
      });

      var payload = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }

      if (!res.ok) {
        var errMsg =
          payload && typeof payload.error === 'string'
            ? payload.error
            : 'The server could not analyze this message (HTTP ' + res.status + ').';
        showError(errMsg);
        return;
      }

      if (!payload || typeof payload.risk_score !== 'number') {
        showError('Received an incomplete analysis response. Please try again.');
        return;
      }

      renderResults(payload, text);
    } catch {
      showError('Network error while contacting the analysis service. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  for (var k = 0; k < exampleButtons.length; k++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-example');
        if (!key || !EXAMPLES[key] || isLoading) return;
        clearActiveExampleChips();
        btn.classList.add('is-active');
        textarea.value = EXAMPLES[key];
        truncationNote.hidden = true;
        hideError();
        hideTooltip();
        resultsPanel.hidden = true;
        resultsPanel.classList.remove('is-visible');
        updateInputState();
        textarea.focus();
      });
    })(exampleButtons[k]);
  }

  textarea.addEventListener('input', function () {
    clearActiveExampleChips();
    if (textarea.value.length < MAX_CHARS && !truncationNote.hidden) {
      truncationNote.hidden = true;
    }
    updateInputState();
  });

  textarea.addEventListener('paste', function (e) {
    var clip = e.clipboardData || window.clipboardData;
    var pasted = clip ? clip.getData('text') : '';
    if (!pasted) return;
    var start = textarea.selectionStart || 0;
    var end = textarea.selectionEnd || 0;
    var nextLen = textarea.value.length - (end - start) + pasted.length;
    if (nextLen > MAX_CHARS) {
      truncationNote.hidden = false;
    }
  });

  textarea.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!analyzeBtn.disabled) {
        runAnalysis();
      }
    }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    runAnalysis();
  });

  retryBtn.addEventListener('click', function () {
    runAnalysis();
  });

  simpleToggle.addEventListener('change', function () {
    renderExplanationMode();
  });

  languageSelect.addEventListener('change', function () {
    if (!simpleToggle.checked) {
      simpleToggle.checked = true;
    }
    renderExplanationMode();
  });

  resetBtn.addEventListener('click', function () {
    hideTooltip();
    hideError();
    clearActiveExampleChips();
    resultsPanel.hidden = true;
    resultsPanel.classList.remove('is-visible');
    currentResult = null;
    textarea.value = '';
    truncationNote.hidden = true;
    simpleToggle.checked = false;
    languageSelect.value = 'en';
    updateInputState();
    textarea.focus();
  });

  document.addEventListener('click', function (e) {
    if (activeTooltipTarget && e.target !== activeTooltipTarget) {
      hideTooltip();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !tooltipEl.hidden) {
      hideTooltip();
    }
  });

  window.addEventListener('scroll', hideTooltip, true);
  window.addEventListener('resize', hideTooltip);

  updateInputState();
})();
