// ==UserScript==
// @name         cPanel + muse.ai Demo Automator
// @namespace    https://github.com/almamuni/cpanel-automator-
// @version      1.0.4
// @description  Educational demo userscript: automates cPanel email creation, Roundcube Meta code collection, and muse.ai signup (Violentmonkey / Tampermonkey).
// @author       Mamun
// @match        https://s1301.sgp1.mysecurecloudhost.com/*
// @match        https://muse.ai/*
// @match        https://*.muse.ai/*
// @include      https://*:2083/*
// @include      https://*:2096/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/almamuni/cpanel-automator-/main/cpanel-muse-automator.user.js
// @downloadURL  https://raw.githubusercontent.com/almamuni/cpanel-automator-/main/cpanel-muse-automator.user.js
// ==/UserScript==

(function () {
  "use strict";

  const STORAGE_SETTINGS = "cpanel_muse_settings_v1";
  const STORAGE_RUN_STATE = "cpanel_muse_run_state_v1";
  const STORAGE_PANEL_OPEN = "cpanel_muse_panel_open_v1";

  const DEFAULT_SETTINGS = {
    cpanelUrl: "https://s1301.sgp1.mysecurecloudhost.com:2083/",
    cpanelUser: "",
    cpanelPass: "",
    emailDomain: "softgaze.xyz",
    newEmailUser: "",
    newEmailPass: "",
    firstName: "",
    lastName: "",
    manualCode: "",
  };

  const SETTINGS_FIELDS = [
    "cpanelUrl",
    "cpanelUser",
    "cpanelPass",
    "emailDomain",
    "newEmailUser",
    "newEmailPass",
    "firstName",
    "lastName",
    "manualCode",
  ];

  let activeWorkerRunId = null;
  let activeRoundcubeCollectorRunId = null;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function getSettings() {
    const saved = GM_getValue(STORAGE_SETTINGS, {});
    return { ...DEFAULT_SETTINGS, ...(saved || {}) };
  }

  function saveSettings(settings) {
    GM_setValue(STORAGE_SETTINGS, { ...DEFAULT_SETTINGS, ...(settings || {}) });
  }

  function getRunState() {
    const saved = GM_getValue(STORAGE_RUN_STATE, null);
    return (
      saved || {
        runId: "",
        status: "idle",
        stage: "idle",
        activeEmail: "",
        emailUser: "",
        emailDomain: "",
        profileFirstName: "",
        profileLastName: "",
        profileDob: null,
        usedCodes: [],
        collectedCode: "",
        codeCollectionFailed: false,
        stopRequested: false,
        logs: [],
      }
    );
  }

  function updateRunState(patch) {
    const current = getRunState();
    const next = { ...current, ...patch };
    GM_setValue(STORAGE_RUN_STATE, next);
    return next;
  }

  function log(message) {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    const line = `[${time}] ${message}`;
    const current = getRunState();
    const logs = [...(current.logs || []), line].slice(-80);
    updateRunState({ logs });
  }

  function checkAbort(expectedRunId) {
    const st = getRunState();
    if (st.stopRequested || st.status !== "running" || (expectedRunId && st.runId !== expectedRunId)) {
      throw new Error("Stopped by user.");
    }
  }

  function randomUsername(prefix = "user") {
    const bytes = new Uint8Array(3);
    crypto.getRandomValues(bytes);
    return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function randomInt(min, max) {
    const range = max - min + 1;
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return min + (arr[0] % range);
  }

  function generateRandomIdentity() {
    const firstNames = [
      "Oliver", "Liam", "Noah", "Arthur", "George", "Ethan", "Lucas", "Mason", "James", "Henry",
      "Jack", "Harry", "Leo", "Theo", "Benjamin", "Daniel", "Samuel", "Matthew", "Ryan", "Nathan",
      "Caleb", "Owen", "Charlotte", "Amelia", "Olivia", "Emma", "Sophia", "Ava", "Isla", "Mia",
      "Harper", "Evelyn", "Grace", "Chloe", "Emily", "Hannah", "Abigail", "Lily", "Scarlett", "Ella",
    ];
    const lastNames = [
      "Smith", "Johnson", "Williams", "Brown", "Jones", "Miller", "Davis", "Wilson", "Taylor", "Anderson",
      "Thomas", "Jackson", "White", "Harris", "Martin", "Thompson", "Clark", "Lewis", "Robinson", "Walker",
      "Hall", "Allen", "Young", "King", "Wright", "Scott", "Green", "Baker", "Adams", "Nelson",
      "Carter", "Mitchell", "Roberts", "Turner", "Phillips", "Campbell", "Parker", "Evans", "Edwards", "Collins",
    ];
    const months = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];

    const firstName = firstNames[randomInt(0, firstNames.length - 1)];
    const lastName = lastNames[randomInt(0, lastNames.length - 1)];
    const year = randomInt(1986, 2003);
    const monthIndex = randomInt(0, 11);
    const monthName = months[monthIndex];
    const monthShort = monthName.slice(0, 3);
    const monthNum = String(monthIndex + 1);
    const monthPadded = monthNum.padStart(2, "0");
    const day = randomInt(1, 28);
    const dayStr = String(day);
    const dayPadded = dayStr.padStart(2, "0");

    return {
      firstName,
      lastName,
      dob: {
        year: String(year),
        monthIndex,
        monthName,
        monthShort,
        monthNum,
        monthPadded,
        day: dayStr,
        dayPadded,
        formatted: `${monthName} ${dayStr}, ${year}`,
      },
    };
  }

  function setInputVal(el, val) {
    el.click();
    el.focus();
    const pageWin = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    const proto =
      Object.getOwnPropertyDescriptor(pageWin.HTMLInputElement.prototype, "value") ||
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    if (proto && proto.set) {
      proto.set.call(el, val);
    } else {
      el.value = val;
    }
    try {
      el.dispatchEvent(new InputEvent("input", { bubbles: true, cancelable: true, data: val, inputType: "insertText" }));
    } catch (_) {
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function findMuseEmailInput() {
    const selectors = [
      "input.placeholder\\:text-text-secondary.text-text-primary.w-full",
      'input[type="email"]',
      'input[placeholder*="email" i]',
      'input[placeholder*="ইমেইল"]',
      'input[placeholder*="মোবাইল"]',
      "main form input",
      "section form input",
      "form input:not([type='hidden']):not([type='checkbox']):not([type='radio'])",
    ];
    for (const sel of selectors) {
      const candidates = Array.from(document.querySelectorAll(sel));
      const match = candidates.find((el) => el.offsetParent !== null && !el.closest("#cpanel-muse-panel, #cpanel-muse-host"));
      if (match) return match;
    }
    return null;
  }

  async function pollUntil(fn, runId, timeoutMs = 20000, intervalMs = 500) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      checkAbort(runId);
      const res = await fn();
      if (res) return res;
      await sleep(intervalMs);
    }
    return null;
  }

  function isCpanelPage() {
    return location.port === "2083";
  }

  function isWebmailPage() {
    return location.port === "2096" || location.href.toLowerCase().includes("roundcube");
  }

  function isMusePage() {
    return /(^|\.)muse\.ai$/i.test(location.hostname);
  }

  // ==================== STEP 1A: cPanel Login & Email Creation ====================
  async function handleCpanel(state) {
    const runId = state.runId;
    const settings = getSettings();

    if (activeWorkerRunId === `${runId}:${state.stage}`) return;
    activeWorkerRunId = `${runId}:${state.stage}`;

    try {
      const isLoggedInUrl = /\/cpsess\d+\/frontend\//.test(location.href);

      if (state.stage === "cpanel_login") {
        if (!isLoggedInUrl) {
          log("Logging into cPanel...");
          const submitted = await pollUntil(() => {
            const u = document.querySelector("#user");
            const p = document.querySelector("#pass");
            const btn = document.querySelector("#login_submit");
            if (!u || !p || !btn) return false;
            setInputVal(u, settings.cpanelUser);
            setInputVal(p, settings.cpanelPass);
            btn.click();
            return true;
          }, runId, 15000);

          if (!submitted) throw new Error("cPanel login form not found.");
          // Page will reload into /cpsess.../frontend/...
          return;
        }

        log("cPanel login successful.");
        updateRunState({ stage: "cpanel_create_email" });
        state = getRunState();
      }

      if (state.stage === "cpanel_create_email") {
        if (!isLoggedInUrl) {
          updateRunState({ stage: "cpanel_login" });
          return handleCpanel(getRunState());
        }

        if (!location.href.includes("email_accounts")) {
          const match = location.href.match(/(https?:\/\/[^/]+\/cpsess\d+\/frontend\/[^/]+)/);
          if (match) {
            log("Opening Email Accounts...");
            location.href = `${match[1]}/email_accounts/index.html#/list`;
            return;
          }
        }

        log("Opening Create Email form...");
        const clickedCreate = await pollUntil(() => {
          const btn = document.querySelector("#btnCreateEmailAccount");
          if (!btn) return false;
          btn.click();
          return true;
        }, runId, 20000);
        if (!clickedCreate) throw new Error("Create Email button not found.");

        log(`Creating email: ${state.activeEmail}`);
        const filledForm = await pollUntil(() => {
          const userEl = document.querySelector("#txtUserName");
          const passEl = document.querySelector("#txtEmailPassword");
          if (!userEl || !passEl) return false;
          setInputVal(userEl, state.emailUser);
          setInputVal(passEl, settings.newEmailPass);
          return true;
        }, runId, 20000);
        if (!filledForm) throw new Error("Create Email form inputs not found.");

        await sleep(900);
        checkAbort(runId);

        const submitCreateBtn = document.querySelector("#btnCreateEmailAccount");
        if (submitCreateBtn) submitCreateBtn.click();

        const backToList = await pollUntil(() => /#\/list/.test(location.href), runId, 25000, 400);
        if (!backToList) throw new Error("Timeout waiting to return to Email Accounts list.");
        await sleep(1000);
        checkAbort(runId);

        // Click "View" on success toast or filter the email table
        const viewBtn = Array.from(document.querySelectorAll(".alert-success a, .alert-success button, a, button")).find(
          (el) => (el.textContent || "").trim() === "View"
        );
        if (viewBtn) {
          viewBtn.click();
        } else if (!document.querySelector(`[id="email_table_menu_webmail_${state.activeEmail}"]`)) {
          const searchInput =
            document.querySelector("#email_table_search_input") ||
            document.querySelector('#content input[placeholder="Search"]:not(#txtQuickFind)') ||
            document.querySelector('main input[placeholder="Search"]:not(#txtQuickFind)') ||
            document.querySelector('input[placeholder="Search"]:not(#txtQuickFind)');
          if (searchInput) {
            setInputVal(searchInput, state.emailUser);
            searchInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
            searchInput.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", bubbles: true }));
          }
        }

        await sleep(1200);
        log(`Opening Webmail for ${state.activeEmail}...`);

        // Advance stage BEFORE clicking Webmail so the new/reloaded :2096 tab immediately picks it up
        updateRunState({ stage: "roundcube_open" });

        const clickedWebmail = await pollUntil(() => {
          const btn = document.querySelector(`[id="email_table_menu_webmail_${state.activeEmail}"]`);
          if (!btn) return false;
          btn.scrollIntoView({ block: "center" });
          btn.click();
          return true;
        }, runId, 15000);

        if (!clickedWebmail) {
          throw new Error(`Webmail button not found for ${state.activeEmail}.`);
        }
      }
    } catch (err) {
      const st = getRunState();
      log(`ERROR: ${err.message}`);
      updateRunState({ status: st.stopRequested ? "idle" : "error", stage: "idle" });
    }
  }

  // ==================== STEP 1B & 2B: Roundcube Webmail ====================
  async function handleRoundcubeOpen(state) {
    const runId = state.runId;
    if (activeWorkerRunId === `${runId}:roundcube_open`) return;
    activeWorkerRunId = `${runId}:roundcube_open`;

    try {
      await sleep(1000);
      checkAbort(runId);

      if (!location.href.toLowerCase().includes("roundcube")) {
        log('Clicking Roundcube "Open" button...');
        const clickedOpen = await pollUntil(() => {
          const btn =
            document.querySelector("#launchActiveButton") ||
            Array.from(document.querySelectorAll("button, a")).find((el) => (el.textContent || "").trim() === "Open");
          if (!btn) return false;
          btn.click();
          return true;
        }, runId, 15000);

        if (clickedOpen) {
          // Page will navigate into Roundcube and re-trigger this handler
          return;
        }
      }

      log("Roundcube inbox is open!");
      log("=== Step 2: muse.ai Signup ===");
      updateRunState({ stage: "muse_signup" });
      GM_openInTab("https://muse.ai/", { active: true, insert: true });
    } catch (err) {
      const st = getRunState();
      log(`ERROR: ${err.message}`);
      updateRunState({ status: st.stopRequested ? "idle" : "error", stage: "idle" });
    }
  }

  async function collectMetaCodeInRoundcube(state) {
    const runId = state.runId;
    if (activeRoundcubeCollectorRunId === runId) return;
    activeRoundcubeCollectorRunId = runId;

    const rcWin = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    const seen = new Set(state.usedCodes || []);
    const emailToStrip = state.activeEmail || "";

    try {
      for (let attempt = 1; attempt <= 15; attempt++) {
        checkAbort(runId);

        // If still on Webmail launcher page, click Open
        const openBtn =
          document.querySelector("#launchActiveButton") ||
          Array.from(document.querySelectorAll("button, a")).find((el) => (el.textContent || "").trim() === "Open");
        if (openBtn && !location.href.toLowerCase().includes("roundcube")) {
          openBtn.click();
          log("[Step 2] Clicked Roundcube Open button, waiting for inbox...");
          await sleep(3000);
          continue;
        }

        const rows = Array.from(document.querySelectorAll('tr[id^="rcmrow"], #messagelist tr, tr.message'));
        const metaRow = rows.find((tr) => {
          const txt = (tr.innerText || tr.textContent || "").toLowerCase();
          if (txt.includes("client configuration")) return false;
          return txt.includes("meta") || txt.includes("confirm your email address") || txt.includes("ইমেইল অ্যাড্রেস নিশ্চিত");
        });

        if (metaRow) {
          const link = metaRow.querySelector("a[href*='_uid='], td.subject a, a[href]");
          const rawHref = link ? link.getAttribute("href") || "" : "";

          // Extract REAL numeric IMAP UID (decode base64 like "Mg" -> "2" so Roundcube never throws SERVER ERROR!)
          const normalizeUid = (val) => {
            if (!val) return "";
            const s = String(val).trim();
            if (/^\d+$/.test(s)) return s;
            try {
              const decoded = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
              const numMatch = decoded.match(/\d+/);
              if (numMatch) return numMatch[0];
            } catch (_) {}
            return "";
          };

          let uid = "";

          // 1) Best source: _uid= parameter from the row's anchor href
          if (rawHref) {
            const m = rawHref.match(/_uid=([^&]+)/);
            if (m) uid = normalizeUid(decodeURIComponent(m[1]));
          }

          // 2) Next: Roundcube's own message_list.rows registry (normalized to numeric UID)
          if (!uid) {
            try {
              const rcRows = rcWin.rcmail && rcWin.rcmail.message_list && rcWin.rcmail.message_list.rows;
              if (rcRows) {
                for (const key of Object.keys(rcRows)) {
                  const entry = rcRows[key];
                  if (entry && (entry.id === metaRow.id || entry.obj === metaRow)) {
                    uid = normalizeUid(entry.uid != null ? entry.uid : key);
                    if (uid) break;
                  }
                }
              }
            } catch (_) {}
          }

          // 3) Next: metaRow.id ("rcmrow<UID>") normalized to numeric UID
          if (!uid && metaRow.id && metaRow.id.startsWith("rcmrow")) {
            uid = normalizeUid(metaRow.id.replace(/^rcmrow/, ""));
          }

          // 4) Last fallback for brand-new inbox (1 = cPanel config, 2 = Meta)
          const uidCandidates = [];
          if (uid) uidCandidates.push(uid);
          if (!uidCandidates.includes("2")) uidCandidates.push("2");
          const rowCountUid = String(Math.max(rows.length, 2));
          if (!uidCandidates.includes(rowCountUid)) uidCandidates.push(rowCountUid);

          const primaryUid = uidCandidates[0];

          try {
            if (primaryUid && rcWin.rcmail && rcWin.rcmail.message_list) {
              rcWin.rcmail.message_list.select_row(primaryUid, 0, true);
            }
          } catch (_) {}

          const mbox = (rcWin.rcmail && rcWin.rcmail.env && rcWin.rcmail.env.mailbox) || "INBOX";
          const candidateUrls = [];
          for (const u of uidCandidates) {
            candidateUrls.push(
              new URL(
                `?_task=mail&_action=preview&_uid=${encodeURIComponent(u)}&_mbox=${encodeURIComponent(mbox)}&_framed=1`,
                location.href
              ).toString()
            );
            candidateUrls.push(
              new URL(
                `?_task=mail&_action=show&_uid=${encodeURIComponent(u)}&_mbox=${encodeURIComponent(mbox)}`,
                location.href
              ).toString()
            );
          }
          if (rawHref && rawHref.includes("_uid=")) {
            candidateUrls.unshift(new URL(rawHref, location.href).toString());
          }

          const previewUrl = candidateUrls.find((u) => u.includes("_action=preview")) || candidateUrls[0] || "";
          try {
            const iframe = document.querySelector("iframe#messagecontframe");
            if (iframe && previewUrl) {
              iframe.src = previewUrl;
            }
          } catch (_) {}

          let foundCode = null;
          let matchedUid = primaryUid;
          for (const url of candidateUrls) {
            try {
              const resp = await fetch(url, { credentials: "include" });
              if (!resp.ok) continue;
              const html = await resp.text();
              if (/server error|সার্ভার থেকে চিঠি আনা গেলোনা/i.test(html)) continue;

              const doc = new DOMParser().parseFromString(html, "text/html");
              doc.querySelectorAll("script, style, noscript").forEach((el) => el.remove());

              const bodyEl = doc.querySelector("#messagebody") || doc.body;
              let text = (bodyEl ? bodyEl.innerText || bodyEl.textContent : "") || "";
              if (emailToStrip) {
                text = text.split(emailToStrip).join("");
              }

              // 1) 6-8 char uppercase alphanumeric/numeric code with at least 1 digit (e.g. 0ZER8K, 123456)
              const matches = text.match(/\b(?=[A-Z0-9]{6,8}\b)(?=.*\d)[A-Z0-9]{6,8}\b/g) || [];
              const fresh = matches.find((c) => !seen.has(c));
              if (fresh) {
                foundCode = fresh;
                const um = url.match(/_uid=([^&]+)/);
                if (um) matchedUid = decodeURIComponent(um[1]);
                break;
              }

              // 2) Dashed 6-char code like 123-456 or ABC-123
              const dashed = text.match(/\b([A-Z0-9]{3})-([A-Z0-9]{3})\b/g) || [];
              for (const d of dashed) {
                const clean = d.replace("-", "");
                if (/\d/.test(clean) && !seen.has(clean)) {
                  foundCode = clean;
                  break;
                }
              }
              if (foundCode) break;

              // 3) Keyword-preceded code (English + Bengali)
              const kwMatch = text.match(/(?:code|confirmation|verify|কোড|নিশ্চিত)[^\w\n]{0,25}([A-Z0-9]{6,8})\b/i);
              if (kwMatch && !seen.has(kwMatch[1].toUpperCase())) {
                foundCode = kwMatch[1].toUpperCase();
                break;
              }
            } catch (_) {}
          }

          // Fallback: check the rendered preview iframe DOM directly
          if (!foundCode) {
            await sleep(1200);
            try {
              const iframe = document.querySelector("iframe#messagecontframe");
              const iBody = iframe && iframe.contentDocument && iframe.contentDocument.body;
              if (iBody) {
                let iText = iBody.innerText || iBody.textContent || "";
                if (emailToStrip) iText = iText.split(emailToStrip).join("");
                const m = (iText.match(/\b(?=[A-Z0-9]{6,8}\b)(?=.*\d)[A-Z0-9]{6,8}\b/g) || []).find((c) => !seen.has(c));
                if (m) foundCode = m;
              }
            } catch (_) {}
          }

          if (foundCode) {
            log(`[Step 2] Auto-collected Meta code from Roundcube (uid=${matchedUid}): ${foundCode}`);
            updateRunState({
              collectedCode: foundCode,
              stage: "muse_enter_code",
            });
            return;
          }

          log(`[Step 2] Found Meta email (uid=${primaryUid}, attempt ${attempt}/15), retrying code parse...`);
          await sleep(2500);
        } else {
          try {
            if (rcWin.rcmail && typeof rcWin.rcmail.command === "function") {
              rcWin.rcmail.command("checkmail");
            } else {
              const refreshBtn =
                document.querySelector("a.refresh, a[data-command='checkmail'], a[title*='Refresh']") ||
                Array.from(document.querySelectorAll("a, button")).find((el) =>
                  (el.textContent || "").trim().toLowerCase().includes("refresh")
                );
              if (refreshBtn) refreshBtn.click();
            }
          } catch (_) {}

          log(`[Step 2] Meta email not arrived yet (attempt ${attempt}/15). Refreshed inbox...`);
          await sleep(3000);
        }
      }

      updateRunState({
        codeCollectionFailed: true,
        stage: "muse_enter_code",
      });
    } catch (err) {
      if (!getRunState().stopRequested) {
        log(`Roundcube collector error: ${err.message}`);
      }
    } finally {
      activeRoundcubeCollectorRunId = null;
    }
  }

  // ==================== STEP 2: muse.ai Signup & Verification ====================
  function waitForCollectedCode(runId, timeoutMs = 90000) {
    return new Promise((resolve) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const st = getRunState();
        if (st.stopRequested || st.status !== "running" || st.runId !== runId) {
          clearInterval(timer);
          resolve(null);
          return;
        }
        if (st.collectedCode) {
          clearInterval(timer);
          resolve(st.collectedCode);
          return;
        }
        if (st.codeCollectionFailed || Date.now() - start >= timeoutMs) {
          clearInterval(timer);
          resolve(null);
        }
      }, 600);
    });
  }

  async function handleMuse(state) {
    const runId = state.runId;
    if (activeWorkerRunId === `${runId}:muse`) return;
    activeWorkerRunId = `${runId}:muse`;

    const settings = getSettings();

    try {
      await sleep(1500);
      checkAbort(runId);

      log("Checking muse.ai login screen (email box / Use another account)...");
      await pollUntil(() => {
        const emailInput = findMuseEmailInput();
        if (emailInput) return "email_ready";

        const useAnother = Array.from(document.querySelectorAll("button, a, span, div")).find((el) => {
          if (el.children.length > 0 || el.offsetParent === null || el.closest("#cpanel-muse-panel, #cpanel-muse-host")) return false;
          const txt = (el.textContent || "").trim().toLowerCase();
          return (
            txt === "use another account" ||
            txt.includes("use another account") ||
            txt.includes("use another") ||
            txt.includes("another user") ||
            txt.includes("অন্য অ্যাকাউন্ট")
          );
        });
        if (useAnother) {
          useAnother.click();
          return "clicked_use_another";
        }

        const heroLogin =
          document.querySelector("div.landing-hero-login.flex.w-full") ||
          document.querySelector("div.landing-hero-login") ||
          Array.from(document.querySelectorAll("button, a")).find((b) =>
            !b.closest("#cpanel-muse-panel, #cpanel-muse-host") &&
            /log in|sign in|লগইন/i.test((b.textContent || "").trim())
          );
        if (heroLogin) {
          heroLogin.click();
          return "clicked_hero_login";
        }
        return false;
      }, runId, 15000);

      await sleep(1200);
      checkAbort(runId);

      // Handle second "Use another account" prompt if it appeared after hero login
      if (!findMuseEmailInput()) {
        const useAnother = Array.from(document.querySelectorAll("button, a, span, div")).find((el) => {
          if (el.children.length > 0 || el.offsetParent === null || el.closest("#cpanel-muse-panel, #cpanel-muse-host")) return false;
          const txt = (el.textContent || "").trim().toLowerCase();
          return (
            txt === "use another account" ||
            txt.includes("use another account") ||
            txt.includes("use another") ||
            txt.includes("another user") ||
            txt.includes("অন্য অ্যাকাউন্ট")
          );
        });
        if (useAnother) useAnother.click();
      }

      log(`Submitting email: ${state.activeEmail}`);
      const emailEntered = await pollUntil(() => {
        const input = findMuseEmailInput();
        if (!input) return false;
        setInputVal(input, state.activeEmail);
        return true;
      }, runId, 15000);
      if (!emailEntered) throw new Error("muse.ai email input not found.");

      await sleep(700);
      checkAbort(runId);
      const submitEmailBtn =
        document.querySelector("section form div:nth-of-type(2) button:not([disabled])") ||
        document.querySelector('section form button[type="submit"]:not([disabled])') ||
        document.querySelector('form button[type="submit"]:not([disabled])') ||
        Array.from(document.querySelectorAll("button:not([disabled])")).find(
          (b) =>
            !b.closest("#cpanel-muse-panel, #cpanel-muse-host") &&
            /continue|next|চালিয়ে যান|চালিয়ে যান|পরবর্তী/i.test((b.textContent || "").trim())
        );
      if (submitEmailBtn) submitEmailBtn.click();

      log("Waiting for confirmation code screen or profile form...");
      const nextScreen = await pollUntil(() => {
        const lastName = document.querySelector(
          'form > div:nth-of-type(1) > div:nth-of-type(2) input, input[name*="last" i], input[placeholder*="Last" i], input[placeholder*="শেষ নাম"]'
        );
        if (lastName && !lastName.closest("#cpanel-muse-panel, #cpanel-muse-host")) return "profile";

        const otp = document.querySelector(
          'input[autocomplete="one-time-code"], input[inputmode="numeric"], input[maxlength="6"], input[placeholder*="code" i], input[placeholder*="কোড"]'
        );
        const text = (document.body.innerText || "").toLowerCase();
        if (
          (otp && !otp.closest("#cpanel-muse-panel, #cpanel-muse-host")) ||
          text.includes("confirm your email") ||
          text.includes("verification code") ||
          text.includes("check your email") ||
          text.includes("enter the code") ||
          text.includes("কোড লিখুন") ||
          text.includes("কোড পাঠিয়েছি") ||
          text.includes("ইমেইল নিশ্চিত")
        ) {
          return "otp";
        }
        return null;
      }, runId, 18000, 1000);

      if (nextScreen === "otp") {
        let code = settings.manualCode || "";
        if (!code) {
          log("Email confirmation detected! Asking Roundcube tab for Meta code...");
          updateRunState({
            stage: "roundcube_collect_code",
            collectedCode: "",
            codeCollectionFailed: false,
          });
          code = await waitForCollectedCode(runId, 90000);
        }

        checkAbort(runId);
        if (code) {
          const cur = getRunState();
          updateRunState({ usedCodes: [...(cur.usedCodes || []), code] });
          log(`Pasting Meta code (${code}) into muse.ai...`);

          const otp = document.querySelector(
            'input[autocomplete="one-time-code"], input[inputmode="numeric"], input[maxlength="6"], input[placeholder*="code" i]'
          );
          const visibleInputs = Array.from(document.querySelectorAll('input:not([type="hidden"])')).filter(
            (i) => i.offsetParent !== null
          );
          if (otp) {
            setInputVal(otp, code);
          } else if (visibleInputs.length === code.length) {
            visibleInputs.forEach((inp, idx) => setInputVal(inp, code[idx]));
          } else if (visibleInputs[0]) {
            setInputVal(visibleInputs[0], code);
          }

          await sleep(800);
          checkAbort(runId);
          const confirmBtn =
            document.querySelector('section form button[type="submit"]:not([disabled])') ||
            Array.from(document.querySelectorAll("button:not([disabled])")).find((b) =>
              /confirm|continue|verify|next/i.test((b.textContent || "").trim())
            );
          if (confirmBtn) confirmBtn.click();
          await sleep(2000);
        } else {
          log("Warning: Could not auto-detect Meta code; please enter it manually.");
        }
      }

      // Fill Profile Form
      const profileReady = await pollUntil(() => {
        const first = document.querySelector(
          'form > div:nth-of-type(1) > div:nth-of-type(1) input, input[name*="first" i], input[placeholder*="First" i]'
        );
        const last = document.querySelector(
          'form > div:nth-of-type(1) > div:nth-of-type(2) input, input[name*="last" i], input[placeholder*="Last" i]'
        );
        if (!first || !last) return false;
        setInputVal(first, state.profileFirstName);
        setInputVal(last, state.profileLastName);
        return true;
      }, runId, 15000);

      if (profileReady) {
        log(`Filled profile name: ${state.profileFirstName} ${state.profileLastName}`);
        await sleep(500);
        checkAbort(runId);

        const dob = state.profileDob;
        const selects = Array.from(document.querySelectorAll("form select"));
        for (const sel of selects) {
          const opts = Array.from(sel.options);
          const texts = opts.map((o) => (o.textContent || "").trim().toLowerCase());
          let targetOpt = null;
          if (texts.some((t) => t.includes("january") || t === "jan")) {
            targetOpt = opts.find((o) => {
              const t = (o.textContent || "").trim().toLowerCase();
              return (
                t === dob.monthName.toLowerCase() ||
                t === dob.monthShort.toLowerCase() ||
                o.value === dob.monthNum ||
                o.value === dob.monthPadded
              );
            });
          } else if (texts.some((t) => /^19\d\d$|^20\d\d$/.test(t))) {
            targetOpt = opts.find((o) => (o.textContent || "").trim() === dob.year || o.value === dob.year);
          } else if (texts.some((t) => t === "28") && texts.some((t) => t === "1" || t === "01")) {
            targetOpt = opts.find((o) => {
              const t = (o.textContent || "").trim();
              return t === dob.day || t === dob.dayPadded || o.value === dob.day || o.value === dob.dayPadded;
            });
          }
          if (targetOpt) {
            sel.value = targetOpt.value;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }

        const combos = document.querySelectorAll('form button[role="combobox"]');
        if (combos.length > 0) {
          log(`Selecting DOB (${dob.formatted}) across ${combos.length} dropdown(s)...`);
          for (let idx = 0; idx < combos.length; idx++) {
            checkAbort(runId);
            const curCombos = document.querySelectorAll('form button[role="combobox"]');
            const combo = curCombos[idx];
            if (!combo) continue;
            combo.scrollIntoView({ block: "center" });
            combo.click();
            await sleep(450);

            const options = Array.from(document.querySelectorAll('[role="option"]'));
            if (options.length > 0) {
              const texts = options.map((o) => (o.textContent || "").trim().toLowerCase());
              let match = null;
              if (texts.some((t) => t.includes("january") || t === "jan")) {
                match = options.find((o) => {
                  const t = (o.textContent || "").trim().toLowerCase();
                  return (
                    t === dob.monthName.toLowerCase() ||
                    t === dob.monthShort.toLowerCase() ||
                    t.startsWith(dob.monthShort.toLowerCase())
                  );
                });
              } else if (texts.some((t) => /^19\d\d$|^20\d\d$/.test(t))) {
                match = options.find((o) => (o.textContent || "").trim() === dob.year);
              } else if (texts.some((t) => t === "28") && texts.some((t) => t === "1" || t === "01")) {
                match = options.find((o) => {
                  const t = (o.textContent || "").trim();
                  return t === dob.day || t === dob.dayPadded;
                });
              } else {
                match = options[Math.min(Math.floor(options.length / 3), options.length - 1)];
              }
              if (match) {
                match.scrollIntoView({ block: "center" });
                match.click();
              }
            }
            await sleep(350);
          }
        }

        await sleep(700);
        checkAbort(runId);
        const submitProfileBtn =
          document.querySelector("main > section > form > div:nth-of-type(2) > button") ||
          document.querySelector('form button[type="submit"]');
        if (submitProfileBtn) submitProfileBtn.click();
      }

      log("Demo run finished! Check the open tabs.");
      updateRunState({ status: "done", stage: "done" });
    } catch (err) {
      const st = getRunState();
      log(`ERROR: ${err.message}`);
      updateRunState({ status: st.stopRequested ? "idle" : "error", stage: "idle" });
    }
  }

  // ==================== Coordinator / Dispatcher ====================
  function dispatchForCurrentPage(state) {
    if (!state || state.status !== "running" || state.stopRequested) return;

    if (isCpanelPage() && (state.stage === "cpanel_login" || state.stage === "cpanel_create_email")) {
      handleCpanel(state);
    } else if (isWebmailPage() && state.stage === "roundcube_open") {
      handleRoundcubeOpen(state);
    } else if (isWebmailPage() && state.stage === "roundcube_collect_code") {
      collectMetaCodeInRoundcube(state);
    } else if (isMusePage() && state.stage === "muse_signup") {
      handleMuse(state);
    }
  }

  function startAutomation(settings) {
    saveSettings(settings);

    if (!settings.cpanelUrl || !settings.cpanelUser || !settings.cpanelPass || !settings.newEmailPass) {
      updateRunState({
        status: "error",
        stage: "idle",
        logs: ["[Error] Please fill cPanel URL, cPanel User, cPanel Pass, and New Email Password first."],
      });
      return;
    }

    const emailUser = settings.newEmailUser || randomUsername("user");
    const emailDomain = settings.emailDomain || "softgaze.xyz";
    const fullEmail = `${emailUser}@${emailDomain}`;
    const generated = generateRandomIdentity();
    const profileFirstName = (settings.firstName || "").trim() || generated.firstName;
    const profileLastName = (settings.lastName || "").trim() || generated.lastName;
    const profileDob = generated.dob;
    const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    activeWorkerRunId = null;
    activeRoundcubeCollectorRunId = null;

    const time = new Date().toLocaleTimeString([], { hour12: false });
    const nextState = updateRunState({
      runId,
      status: "running",
      stage: "cpanel_login",
      activeEmail: fullEmail,
      emailUser,
      emailDomain,
      profileFirstName,
      profileLastName,
      profileDob,
      usedCodes: [],
      collectedCode: "",
      codeCollectionFailed: false,
      stopRequested: false,
      logs: [
        `[${time}] === Step 1: cPanel (${fullEmail}) ===`,
        `[${time}] Identity: ${profileFirstName} ${profileLastName} | DOB: ${profileDob.formatted}`,
      ],
    });

    if (isCpanelPage()) {
      dispatchForCurrentPage(nextState);
    } else {
      GM_openInTab(settings.cpanelUrl, { active: true, insert: true });
    }
  }

  function stopAutomation() {
    log("Stop requested...");
    updateRunState({ stopRequested: true, status: "idle", stage: "idle" });
  }

  // ==================== Floating Shadow-DOM Control Panel ====================
  function mountUI() {
    if (document.getElementById("cpanel-muse-automator-host")) return;

    const host = document.createElement("div");
    host.id = "cpanel-muse-automator-host";
    host.style.cssText = "position:fixed;bottom:16px;right:16px;z-index:2147483647;font-family:'Segoe UI',system-ui,sans-serif;";
    document.documentElement.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .toggle-btn {
          display: flex; align-items: center; gap: 8px;
          background: #0f172a; color: #f8fafc; border: 1px solid #334155;
          border-radius: 999px; padding: 8px 14px; font-size: 12px; font-weight: 600;
          cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,0.35);
          margin-left: auto;
        }
        .toggle-btn:hover { border-color: #38bdf8; }
        .dot { width: 8px; height: 8px; border-radius: 50%; background: #64748b; }
        .dot.running { background: #3b82f6; }
        .dot.done { background: #22c55e; }
        .dot.error { background: #ef4444; }
        .panel {
          width: 380px; max-height: 85vh; overflow-y: auto;
          background: #0f172a; color: #e2e8f0; border: 1px solid #334155;
          border-radius: 12px; box-shadow: 0 16px 40px rgba(0,0,0,0.5);
          margin-bottom: 10px; font-size: 12px; display: none;
        }
        .panel.open { display: block; }
        .container { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
        .header { display: flex; align-items: center; justify-content: space-between; }
        h1 { font-size: 15px; font-weight: 700; color: #f8fafc; }
        .subtitle { font-size: 11px; color: #94a3b8; margin-top: 2px; }
        .badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; }
        .badge.idle { background: #334155; color: #cbd5e1; }
        .badge.running { background: #1d4ed8; color: #dbeafe; }
        .badge.done { background: #15803d; color: #dcfce7; }
        .badge.error { background: #b91c1c; color: #fee2e2; }
        .card { background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
        h2 { font-size: 12px; font-weight: 600; color: #38bdf8; }
        .row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .field { display: flex; flex-direction: column; gap: 3px; }
        label { font-size: 10.5px; color: #94a3b8; }
        input {
          width: 100%; padding: 6px 8px; border-radius: 6px;
          border: 1px solid #475569; background: #0f172a; color: #f1f5f9;
          font-size: 12px; outline: none;
        }
        input:focus { border-color: #38bdf8; }
        .actions { display: grid; grid-template-columns: 1.5fr 1fr 0.8fr; gap: 8px; }
        .btn { padding: 8px 10px; border: none; border-radius: 6px; font-weight: 600; font-size: 12px; cursor: pointer; }
        .btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .btn.primary { background: #2563eb; color: #ffffff; }
        .btn.danger { background: #dc2626; color: #ffffff; }
        .btn.secondary { background: #334155; color: #e2e8f0; }
        .logs-header { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
        .email-pill { font-size: 10.5px; color: #a5f3fc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 210px; }
        .log-box {
          background: #020617; border: 1px solid #334155; border-radius: 6px;
          padding: 8px; height: 120px; overflow-y: auto;
          font-family: Consolas, monospace; font-size: 11px; line-height: 1.45;
          white-space: pre-wrap; color: #cbd5e1;
        }
      </style>

      <div id="panel" class="panel">
        <div class="container">
          <header class="header">
            <div>
              <h1>Demo Automator</h1>
              <p class="subtitle">cPanel → Roundcube → muse.ai</p>
            </div>
            <span id="statusBadge" class="badge idle">Idle</span>
          </header>

          <section class="card">
            <h2>cPanel Settings (Step 1)</h2>
            <div class="field">
              <label for="cpanelUrl">cPanel URL</label>
              <input id="cpanelUrl" type="url" placeholder="https://...:2083/" />
            </div>
            <div class="row">
              <div class="field">
                <label for="cpanelUser">cPanel User</label>
                <input id="cpanelUser" type="text" placeholder="Enter cPanel user" />
              </div>
              <div class="field">
                <label for="cpanelPass">cPanel Pass</label>
                <input id="cpanelPass" type="password" placeholder="Enter cPanel pass" />
              </div>
            </div>
            <div class="row">
              <div class="field">
                <label for="emailDomain">Domain</label>
                <input id="emailDomain" type="text" placeholder="softgaze.xyz" />
              </div>
              <div class="field">
                <label for="newEmailUser">New Email User (blank = auto)</label>
                <input id="newEmailUser" type="text" placeholder="auto-generate" />
              </div>
            </div>
            <div class="field">
              <label for="newEmailPass">New Email Password</label>
              <input id="newEmailPass" type="password" placeholder="Enter password for new email" />
            </div>
          </section>

          <section class="card">
            <h2>muse.ai Settings (Step 2)</h2>
            <div class="row">
              <div class="field">
                <label for="firstName">First Name (blank = auto US/UK)</label>
                <input id="firstName" type="text" placeholder="Auto US/UK name" />
              </div>
              <div class="field">
                <label for="lastName">Last Name (blank = auto US/UK)</label>
                <input id="lastName" type="text" placeholder="Auto US/UK name" />
              </div>
            </div>
            <div class="field">
              <label for="manualCode">Manual Code (optional, blank = auto)</label>
              <input id="manualCode" type="text" placeholder="Auto-detect from Roundcube" />
            </div>
          </section>

          <div class="actions">
            <button id="startBtn" class="btn primary">Start Demo</button>
            <button id="stopBtn" class="btn danger" disabled>Stop</button>
            <button id="saveBtn" class="btn secondary">Save</button>
          </div>

          <section class="card">
            <div class="logs-header">
              <h2>Live Status</h2>
              <span id="activeEmail" class="email-pill"></span>
            </div>
            <div id="logBox" class="log-box">Ready. Click "Start Demo" to begin.</div>
          </section>
        </div>
      </div>

      <button id="toggleBtn" class="toggle-btn">
        <span id="statusDot" class="dot"></span>
        <span>Demo Automator</span>
      </button>
    `;

    const panel = shadow.getElementById("panel");
    const toggleBtn = shadow.getElementById("toggleBtn");
    const statusDot = shadow.getElementById("statusDot");
    const statusBadge = shadow.getElementById("statusBadge");
    const activeEmailEl = shadow.getElementById("activeEmail");
    const logBox = shadow.getElementById("logBox");
    const startBtn = shadow.getElementById("startBtn");
    const stopBtn = shadow.getElementById("stopBtn");
    const saveBtn = shadow.getElementById("saveBtn");

    function setPanelOpen(open) {
      panel.classList.toggle("open", open);
      GM_setValue(STORAGE_PANEL_OPEN, open);
    }

    function readFormSettings() {
      const s = {};
      for (const id of SETTINGS_FIELDS) {
        s[id] = shadow.getElementById(id).value.trim();
      }
      return s;
    }

    function populateForm(settings) {
      for (const id of SETTINGS_FIELDS) {
        shadow.getElementById(id).value = settings[id] ?? "";
      }
    }

    function renderRunState(state) {
      const status = (state && state.status) || "idle";
      statusBadge.className = `badge ${status}`;
      statusBadge.textContent = status.charAt(0).toUpperCase() + status.slice(1);
      statusDot.className = `dot ${status}`;

      const isRunning = status === "running";
      startBtn.disabled = isRunning;
      stopBtn.disabled = !isRunning;

      activeEmailEl.textContent = (state && state.activeEmail) || "";
      if (state && state.logs && state.logs.length > 0) {
        logBox.textContent = state.logs.join("\n");
        logBox.scrollTop = logBox.scrollHeight;
      } else {
        logBox.textContent = 'Ready. Click "Start Demo" to begin.';
      }
    }

    toggleBtn.addEventListener("click", () => {
      setPanelOpen(!panel.classList.contains("open"));
    });

    saveBtn.addEventListener("click", () => {
      saveSettings(readFormSettings());
      saveBtn.textContent = "Saved!";
      setTimeout(() => {
        saveBtn.textContent = "Save";
      }, 1200);
    });

    startBtn.addEventListener("click", () => {
      startAutomation(readFormSettings());
    });

    stopBtn.addEventListener("click", () => {
      stopAutomation();
    });

    if (typeof GM_registerMenuCommand === "function") {
      GM_registerMenuCommand("Toggle Demo Automator Panel", () => {
        setPanelOpen(!panel.classList.contains("open"));
      });
    }

    setPanelOpen(Boolean(GM_getValue(STORAGE_PANEL_OPEN, false)));
    populateForm(getSettings());
    renderRunState(getRunState());

    GM_addValueChangeListener(STORAGE_RUN_STATE, (_name, _oldVal, newVal) => {
      renderRunState(newVal);
      dispatchForCurrentPage(newVal);
    });
  }

  mountUI();
  dispatchForCurrentPage(getRunState());
})();
