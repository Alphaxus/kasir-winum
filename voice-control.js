// voice-control.js - Kontrol suara Push-to-Talk tanpa AI untuk Kasir Winum

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

const VOICE_DICT = {
  addVerbs: ["tambah", "masukin", "input", "catat", "pesan", "ambil", "bikin"],
  priceVerbs: ["ubah harga", "ganti harga", "set harga", "jadiin", "harganya"],
  checkoutVerbs: ["simpan transaksi", "bayar", "checkout", "selesai"],
  cancelVerbs: ["batal", "cancel", "nggak jadi", "ga jadi", "tutup"],
  tabs: {
    kasir: ["buka kasir", "tab kasir", "ke kasir"],
    rekap: ["buka rekap", "laporan", "ke rekap"],
    menu: ["buka menu", "kelola menu", "ke menu"],
    harga: ["buka harga", "atur harga", "ke harga"]
  },
  channels: {
    Online: ["online", "grab", "grabfood", "gojek", "gofood", "shopee", "delivery"],
    Offline: ["offline", "kasir", "toko", "langsung", "tunai"]
  },
  numberWords: {
    satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5,
    enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
    sebelas: 11, duabelas: 12, selusin: 12, setengah: 0.5
  },
  slangMoney: {
    ceban: 10000, gocap: 50000, seceng: 1000, gopek: 500
  },
  variants: {
    panas: ["panas", "hot"],
    dingin: ["dingin", "es", "ice"],
    hangat: ["hangat", "warm"],
    aren: ["aren", "gula aren", "brown sugar"],
    ori: ["ori", "original", "biasa"],
    large: ["large", "jumbo", "besar", "l"],
    reguler: ["reguler", "regular", "sedang", "m"]
  }
};

let recognition = null;
let isListening = false;
let pendingVoiceState = null;

function normalizeVoiceText(raw) {
  let text = String(raw || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  Object.entries(VOICE_DICT.slangMoney).forEach(([word, val]) => {
    text = text.replace(new RegExp(`\\b${word}\\b`, "g"), String(val));
  });

  Object.entries(VOICE_DICT.numberWords).forEach(([word, val]) => {
    text = text.replace(new RegExp(`\\b${word}\\b`, "g"), String(val));
  });

  text = text.replace(/\b(\d+(?:[.,]\d+)?)\s*(?:ribu|rb|rebu)\b/g, (_, num) => {
    const n = parseFloat(num.replace(",", "."));
    return String(Math.round(n * 1000));
  });

  return text;
}

function speakVoice(message, onDone) {
  if (!("speechSynthesis" in window)) {
    if (onDone) onDone();
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(message);
  utter.lang = "id-ID";
  utter.rate = 1.05;
  utter.onend = () => { if (onDone) onDone(); };
  utter.onerror = () => { if (onDone) onDone(); };
  window.speechSynthesis.speak(utter);
}

function setVoiceStatus(text, active = false) {
  const statusEl = document.getElementById("voice-status-text");
  const btn = document.getElementById("btn-voice-ptt");
  if (statusEl) statusEl.textContent = text;
  if (btn) btn.classList.toggle("voice-listening", active);
}

function levenshteinRatio(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return 1 - dp[a.length][b.length] / Math.max(a.length, b.length);
}

function buildMenuCandidates(normalizedText, menuList) {
  const tokens = normalizedText.split(" ").filter(Boolean);
  const candidates = [];

  (menuList || []).forEach((menu) => {
    const baseName = normalizeVoiceText(menu.name || "");
    const baseTokens = baseName.split(" ").filter(Boolean);

    const scoreBase = (targetStr, targetTokens) => {
      if (normalizedText.includes(targetStr)) return 1.0;
      const hits = targetTokens.filter((t) =>
        tokens.some((w) => w === t || (t.length >= 4 && levenshteinRatio(w, t) >= 0.75))
      ).length;
      const ratio = hits / Math.max(targetTokens.length, 1);
      const fuzzy = levenshteinRatio(normalizedText, targetStr);
      return Math.max(ratio * 0.9, fuzzy * 0.8);
    };

    if (menu.hasVariant && Array.isArray(menu.variants) && menu.variants.length > 0) {
      menu.variants.forEach((v, idx) => {
        const varName = normalizeVoiceText(v.name || "");
        const fullLabel = `${baseName} ${varName}`.trim();
        const varTokens = `${baseName} ${varName}`.split(" ").filter(Boolean);
        let score = scoreBase(fullLabel, varTokens);

        Object.entries(VOICE_DICT.variants).forEach(([, aliases]) => {
          const spokenAlias = aliases.some((a) => normalizedText.includes(a));
          const varHasAlias = aliases.some((a) => varName.includes(a));
          if (spokenAlias && varHasAlias) score += 0.25;
          if (spokenAlias && !varHasAlias) score -= 0.15;
        });

        if (score >= 0.45) {
          candidates.push({
            type: "variant",
            menu,
            variant: v,
            variantIndex: idx,
            label: `${menu.name} (${v.name})`,
            score
          });
        }
      });
    } else {
      const score = scoreBase(baseName, baseTokens);
      if (score >= 0.45) {
        candidates.push({
          type: "menu",
          menu,
          label: menu.name,
          score
        });
      }
    }
  });

  return candidates.sort((a, b) => b.score - a.score);
}

function extractQtyAndPrice(normalizedText) {
  const isPriceCmd = VOICE_DICT.priceVerbs.some((v) => normalizedText.includes(v));
  const numbers = (normalizedText.match(/\b\d+(?:\.\d+)?\b/g) || []).map(Number);

  let qty = 1;
  let priceOverride = null;

  if (isPriceCmd && numbers.length > 0) {
    priceOverride = numbers[numbers.length - 1];
  } else if (numbers.length === 1) {
    qty = numbers[0] >= 500 ? 1 : numbers[0];
  } else if (numbers.length >= 2) {
    qty = numbers[0] < 500 ? numbers[0] : 1;
    priceOverride = numbers.find((n) => n >= 500) || null;
  }

  return { qty, priceOverride, isPriceCmd };
}

function commitCandidate(candidate, qty, priceOverride, isPriceCmd) {
  if (!candidate) return;

  if (isPriceCmd && priceOverride) {
    if (priceOverride < 500) {
      setVoiceStatus(`Nominal harga kurang jelas: ${priceOverride}`);
      speakVoice("Sebutkan nominal harga yang jelas, misalnya 15 ribu.");
      return;
    }
    const varIdx = candidate.type === "variant" ? candidate.variantIndex : null;
    const defaultPrice = candidate.type === "variant" ? candidate.variant.price : candidate.menu.price;
    const channel = (window.currentChannel || window.selectedChannel || "online").toLowerCase();
    const ok = confirm(`Ubah harga ${candidate.label} menjadi Rp ${priceOverride.toLocaleString("id-ID")}?`);
    if (!ok) return;
    if (typeof window.editMenuPrice === "function") {
      window.editMenuPrice(candidate.menu.id, "", defaultPrice, 0, varIdx, channel);
      requestAnimationFrame(() => {
        const inp = document.getElementById("edit-price-input");
        if (inp) {
          inp.value = String(priceOverride);
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
    }
    return;
  }

  const count = Math.max(1, Math.round(qty || 1));
  for (let i = 0; i < count; i++) {
    if (candidate.type === "variant" && typeof window.selectVariantForCart === "function") {
      window.selectVariantForCart(candidate.menu.id, candidate.variantIndex);
    } else if (typeof window.addToCart === "function") {
      window.addToCart(candidate.menu.id);
    }
  }
  setVoiceStatus(`Masuk: ${count}x ${candidate.label}`);
  speakVoice(`${count} ${candidate.label} ditambahkan.`);
}

function openDisambiguationPopup(candidates, qty, priceOverride, isPriceCmd) {
  const top = candidates.slice(0, 4);
  pendingVoiceState = { candidates: top, qty, priceOverride, isPriceCmd };

  const popup = document.getElementById("voice-disambig-popup");
  const listEl = document.getElementById("voice-disambig-list");
  if (!popup || !listEl) return;

  listEl.innerHTML = top
    .map((c, idx) => `
      <button type="button" class="voice-option-btn" onclick="window.resolveVoiceCandidate(${idx})">
        <strong>${idx + 1}.</strong> ${c.label}
      </button>
    `)
    .join("");

  popup.classList.remove("popup-hidden");
  const spoken = top.map((c, i) => `${i + 1}, ${c.label}`).join("; ");
  speakVoice(`Ada beberapa pilihan: ${spoken}. Yang mana?`);
}

window.resolveVoiceCandidate = (idx) => {
  if (!pendingVoiceState) return;
  const chosen = pendingVoiceState.candidates[idx];
  const { qty, priceOverride, isPriceCmd } = pendingVoiceState;
  window.closeVoiceDisambig();
  if (chosen) commitCandidate(chosen, qty, priceOverride, isPriceCmd);
};

window.closeVoiceDisambig = () => {
  pendingVoiceState = null;
  const popup = document.getElementById("voice-disambig-popup");
  if (popup) popup.classList.add("popup-hidden");
};

function handleVoiceCommand(rawTranscript) {
  const clean = normalizeVoiceText(rawTranscript);
  setVoiceStatus(`Terbaca: "${rawTranscript}"`);

  if (!clean) return;

  if (pendingVoiceState) {
    if (VOICE_DICT.cancelVerbs.some((v) => new RegExp(`\\b${v}\\b`).test(clean))) {
      window.closeVoiceDisambig();
      speakVoice("Dibatalkan.");
      return;
    }
    const numMatch = clean.match(/\b([1-4])\b/);
    if (numMatch) {
      window.resolveVoiceCandidate(Number(numMatch[1]) - 1);
      return;
    }
    const pendingMenus = pendingVoiceState.candidates.map((c) => c.menu);
    const subMatch = buildMenuCandidates(clean, pendingMenus);
    if (subMatch.length > 0) {
      const best = subMatch[0];
      const targetIdx = pendingVoiceState.candidates.findIndex((c) =>
        c.menu.id === best.menu.id &&
        (best.type !== "variant" || c.variantIndex === best.variantIndex)
      );
      if (targetIdx >= 0) {
        window.resolveVoiceCandidate(targetIdx);
        return;
      }
    }
  }

  const hasAddVerb = VOICE_DICT.addVerbs.some((v) => new RegExp(`\\b${v}\\b`).test(clean));
  if (VOICE_DICT.cancelVerbs.some((v) => new RegExp(`\\b${v}\\b`).test(clean))) {
    window.closeVoiceDisambig();
    speakVoice("Dibatalkan.");
    return;
  }
  if (!hasAddVerb && VOICE_DICT.checkoutVerbs.some((v) => new RegExp(`\\b${v}\\b`).test(clean))) {
    if (confirm("Simpan transaksi di keranjang sekarang?")) {
      window.simpanTransaksi?.();
    }
    return;
  }

  for (const [tabName, phrases] of Object.entries(VOICE_DICT.tabs)) {
    if (phrases.some((p) => clean.includes(p))) {
      window.switchTab?.(tabName);
      speakVoice(`Membuka ${tabName}.`);
      return;
    }
  }

  const menuList = Array.isArray(window.menus) ? window.menus : [];
  const candidates = buildMenuCandidates(clean, menuList);

  if (candidates.length === 0) {
    for (const [ch, words] of Object.entries(VOICE_DICT.channels)) {
      if (words.some((w) => clean.includes(w))) {
        window.setChannelView?.(ch);
        speakVoice(`Mode ${ch}.`);
        return;
      }
    }
    setVoiceStatus(`Tidak cocok di katalog: "${rawTranscript}"`);
    return;
  }

  const { qty, priceOverride, isPriceCmd } = extractQtyAndPrice(clean);
  const top = candidates[0];
  const second = candidates[1];

  if (second && Math.abs(top.score - second.score) < 0.18) {
    openDisambiguationPopup(candidates, qty, priceOverride, isPriceCmd);
    return;
  }

  commitCandidate(top, qty, priceOverride, isPriceCmd);
}

function initRecognition() {
  if (!SpeechRecognition) {
    setVoiceStatus("Browser tidak mendukung SpeechRecognition");
    return null;
  }
  const rec = new SpeechRecognition();
  rec.lang = "id-ID";
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    handleVoiceCommand(transcript);
  };

  rec.onerror = (e) => {
    setVoiceStatus(`Error suara: ${e.error || "gagal"}`);
  };

  rec.onend = () => {
    isListening = false;
    setVoiceStatus(pendingVoiceState ? "Menunggu pilihan varian..." : "Siap (tahan/klik mic)");
  };

  return rec;
}

window.startVoicePushToTalk = () => {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (!recognition) recognition = initRecognition();
  if (!recognition || isListening) return;
  try {
    isListening = true;
    setVoiceStatus("Mendengarkan...", true);
    recognition.start();
  } catch (err) {
    isListening = false;
    setVoiceStatus("Mic sibuk, coba lagi");
  }
};

window.stopVoicePushToTalk = () => {
  if (!recognition || !isListening) return;
  try {
    recognition.stop();
  } catch (_) {}
};