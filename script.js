import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, deleteDoc, doc, query, orderBy, getDocs, where, updateDoc, deleteField } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyACq4Vs5VgKrH24mqOXY9G5R3PUtReM2qw",
  authDomain: "winum-currency.firebaseapp.com",
  projectId: "winum-currency",
  storageBucket: "winum-currency.firebasestorage.app",
  messagingSenderId: "707635196053",
  appId: "1:707635196053:web:fdef60324a2b63ab2dab9c",
  measurementId: "G-F8QJMC14XD"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
let editingCartId = null;
let editingPriceMenuId = null;
let editingPriceCustomerId = null;
let editingPriceVariantIdx = null;
let editingPriceMode = 'customer';
let menus = [];
let transactions = [];
let cart = [];
let selectedChannel = "Offline";
window.selectedChannel = selectedChannel;
window.currentChannel = "offline";
let customers = [];
let customerPrices = [];
let priceDirectCustomerId = null;
let deliveryApps = [];
let menuCategories = [];
let pengeluaranList = [];
let transPengeluaranList = [];
let expandedDetailIds = new Set();
let pengeluaranSubtab = 'lain';
let hasRunMigration = false;
let selectedCustomerId = null;
let selectedCustomerName = null;
let nextCustomerNumber = 1;
let discountItems = [];
let discountRules = [];
let hargaActiveSubtab = 'pelanggan';
let bulkPriceCatFilter = 'all';
let bulkPriceSubcatFilter = '';

let priceCustomerCatFilter = 'all';
let priceCustomerSubcatFilter = '';

let menuManageFilter = { mainCat: 'all', subCat: 'all' };

// State untuk form edit riwayat transaksi
let editingTxId = null;
let editingTxItems = [];
let editingTxAdjustment = 0;
let txPickerItemIndex = null;
let txPickerGroup = 'Makanan';

const customCategories = new Map();

const getMainCat = (cats) => {
  for (const c of cats) {
    const catName = String(c || '').trim();
    if (catName.toLowerCase() === 'minuman') return 'Minuman';
    if (catName.toLowerCase() === 'makanan') return 'Makanan';
    const catData = menuCategories.find(cat => cat.name === c);
    const grup = catData ? catData.group : (customCategories.get(c) || 'Makanan');
    if (String(grup).toLowerCase() === 'minuman') return 'Minuman';
  }
  return 'Makanan';
};

const todayStr = new Date().toLocaleDateString('en-CA');
const filterDateEl = document.getElementById('filter-date');
if (filterDateEl) filterDateEl.value = todayStr;

const rupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

window.parseRupiahInput = function(str) {
  if (!str) return 0;
  const val = String(str).replace(/[^0-9.]/g, '');
  if (!val || val === '.') return 0;
  const num = Number(val);
  return isFinite(num) ? num : 0;
};

window.kaliSeribu = function(inputEl) {
  if (!inputEl) return;
  const val = inputEl.value.replace(/[^0-9.]/g, '');
  if (!val || val === '.') return;
  const num = Number(val);
  if (!isFinite(num)) return;
  inputEl.value = (num * 1000).toString();
  inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  inputEl.focus();
};

window.focusRupiahInput = function(inputEl) {
  if (!inputEl.dataset.originalValue) inputEl.dataset.originalValue = inputEl.value;
  setTimeout(() => {
    inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
  }, 50);
};

window.toggleSidebar = () => {
  const sidebar = document.getElementById('mobile-sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const btn = document.querySelector('.mobile-menu-btn');
  if (sidebar && overlay) {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('open');
    if (btn) btn.classList.toggle('open');
  }
};

// 1. Real-time Menus
onSnapshot(query(collection(db, "menus"), orderBy("name")), (snapshot) => {
  menus = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  window.menus = menus;
  window.customers = customers;
  window.deliveryApps = deliveryApps;
  window.selectedChannel = selectedChannel;
  window.currentChannel = selectedChannel.toLowerCase();
  const statusSync = document.getElementById("status-sync");
  if (statusSync) statusSync.textContent = "🟢 Terhubung Online (Real-time)";

  const menuIds = new Set(menus.map(m => m.id));
  const before = cart.length;
  cart = cart.filter(c => menuIds.has(c.baseMenuId || c.id));
  if (cart.length !== before) {
    renderCart();
  }

  renderMenus();
  renderBulkOnlinePriceList();
  tryRunMigration();
}, (err) => {
  const statusSync = document.getElementById("status-sync");
  if (statusSync) statusSync.textContent = "🔴 Gagal terhubung: " + err.message;
});

// 2. Real-time Transactions
onSnapshot(query(collection(db, "transactions"), orderBy("timestamp", "desc")), (snapshot) => {
  transactions = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderLaporan();
});

// 3. Real-time Customers
onSnapshot(query(collection(db, "customers"), orderBy("name")), (snapshot) => {
  customers = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  window.customers = customers;
  renderCustomerList();
  renderCustomerDropdown();
}, (err) => {
  console.error("Gagal memuat pelanggan:", err);
});

// 4. Real-time Customer Prices
onSnapshot(query(collection(db, "customerPrices"), orderBy("customerId")), (snapshot) => {
  customerPrices = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderPriceList();
  if (selectedChannel === 'Offline') {
    hitungUlangHargaCart(selectedCustomerId);
  }
}, (err) => {
  console.error("Gagal memuat harga pelanggan:", err);
});

// 5. Real-time Delivery Apps
onSnapshot(query(collection(db, "deliveryApps"), orderBy("name")), (snapshot) => {
  deliveryApps = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  window.deliveryApps = deliveryApps;
  renderDeliveryAppList();
  renderDeliveryAppDropdown();
  renderOfflinePaymentDropdown();
}, (err) => {
  console.error("Gagal memuat delivery app:", err);
});

// 5b. Real-time Pengeluaran
onSnapshot(query(collection(db, "pengeluaran"), orderBy("timestamp", "desc")), (snapshot) => {
  pengeluaranList = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderPengeluaran();
}, (err) => {
  console.error("Gagal memuat pengeluaran:", err);
});

// 5c. Real-time Trans Pengeluaran (rekap)
onSnapshot(query(collection(db, "trans_pengeluaran"), orderBy("timestamp", "desc")), (snapshot) => {
  transPengeluaranList = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderLaporan();
}, (err) => {
  console.error("Gagal memuat trans pengeluaran:", err);
});

// 6. Real-time Menu Categories
onSnapshot(query(collection(db, "menuCategories"), orderBy("name")), (snapshot) => {
  menuCategories = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  menuCategories.forEach(c => customCategories.set(c.name, c.group));
  renderQuickMenuLists();
  renderKategoriTable();
  tryRunMigration();
  renderMenus();
}, (err) => {
  console.error("Gagal memuat kategori menu:", err);
});

// 7. Real-time Discount Rules
onSnapshot(query(collection(db, "discountRules"), orderBy("createdAt", "desc")), (snapshot) => {
  discountRules = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderCart();
}, (err) => {
  console.error("Gagal memuat aturan diskon:", err);
});

// Navigasi Tab
window.switchTab = (tabName, btn) => {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('nav button').forEach(el => el.classList.remove('active'));
  const targetTab = document.getElementById('tab-' + tabName);
  if (targetTab) targetTab.classList.add('active');
  if (btn) btn.classList.add('active');

  document.querySelectorAll('.channel-btn').forEach(b => {
    b.classList.remove('active');
  });
  if (tabName === 'kategori') {
    document.querySelectorAll('.channel-btn').forEach(b => {
      if (b.textContent.includes('Kategori Menu')) b.classList.add('active');
    });
  } else {
    document.querySelectorAll('.channel-btn').forEach(b => {
      if (b.textContent.includes(selectedChannel)) b.classList.add('active');
    });
  }

  const customerListEl = document.getElementById('customer-dropdown-list');
  if (customerListEl) customerListEl.style.display = 'none';

  if (tabName === 'harga') {
    if (selectedChannel === 'Online') {
      switchHargaSubtab('online');
    } else {
      switchHargaSubtab(hargaActiveSubtab);
    }
  }
  if (tabName === 'rekap') {
    renderLaporan();
  }
  if (tabName === 'pengeluaran') {
    switchPengeluaranSubtab(pengeluaranSubtab);
  }
};

// Pindah sub-tab di dalam Tab Harga ('pelanggan' atau 'online')
window.switchHargaSubtab = (sub) => {
  hargaActiveSubtab = sub;
  const secPelanggan = document.getElementById('harga-section-pelanggan');
  const secOnline = document.getElementById('harga-section-online');
  const btnPelanggan = document.getElementById('subbtn-harga-pelanggan');
  const btnOnline = document.getElementById('subbtn-harga-online');

  if (sub === 'online') {
    if (secPelanggan) secPelanggan.style.display = 'none';
    if (secOnline) secOnline.style.display = 'block';
    if (btnPelanggan) btnPelanggan.classList.remove('active');
    if (btnOnline) btnOnline.classList.add('active');
    renderBulkPriceSubcatFilters();
    renderBulkOnlinePriceList();
  } else {
    if (secPelanggan) secPelanggan.style.display = 'block';
    if (secOnline) secOnline.style.display = 'none';
    if (btnPelanggan) btnPelanggan.classList.add('active');
    if (btnOnline) btnOnline.classList.remove('active');
    const listView = document.getElementById('customer-list-view');
    const editorView = document.getElementById('customer-price-editor-view');
    if (listView) listView.style.display = 'block';
    if (editorView) editorView.style.display = 'none';
    priceDirectCustomerId = null;
    renderCustomerList();
  }
};

// Pilih Channel (Offline/Online)
window.setChannelView = async (ch, btn) => {
  try {
    if (cart.length > 0) {
      const konfirmasi = confirm(
        "Data keranjang belum disimpan. Anda yakin ingin pindah mode?\n" +
        "Data keranjang akan dihapus dan harus diisi ulang."
      );
      if (!konfirmasi) {
        return;
      }
      cart = [];
      renderCart();
      selectedCustomerId = null;
      selectedCustomerName = null;
      document.getElementById('selected-customer-display').textContent = 'Belum dipilih';
      const onlineCustomerIdEl = document.getElementById('online-customer-id');
      const onlineCustomerNameEl = document.getElementById('online-customer-name');
      const onlineDeliveryAppEl = document.getElementById('online-delivery-app');
      if (onlineCustomerIdEl) onlineCustomerIdEl.value = "";
      if (onlineCustomerNameEl) onlineCustomerNameEl.value = "";
      if (onlineDeliveryAppEl) onlineDeliveryAppEl.value = "";
    }

    selectedChannel = ch;
    window.selectedChannel = selectedChannel;
    window.currentChannel = selectedChannel.toLowerCase();
    const modeText = document.getElementById('channel-mode-text');
    if (modeText) modeText.textContent = ch;

    document.querySelectorAll('.channel-btn').forEach(b => {
      if (b.textContent.includes(ch)) b.classList.add('active');
      else b.classList.remove('active');
    });

    const kasirOffline = document.getElementById('kasir-offline-view');
    const kasirOnline = document.getElementById('kasir-online-view');
    const customerSelectorOffline = document.getElementById('customer-selector-offline');
    const btnAplikasi = document.getElementById('btn-aplikasi');
    const hargaSubtabBar = document.getElementById('harga-subtab-bar');

    if (kasirOffline && kasirOnline) {
      if (ch === 'Online') {
        kasirOffline.style.display = 'none';
        kasirOnline.style.display = 'block';
        if (customerSelectorOffline) customerSelectorOffline.style.display = 'none';
        if (btnAplikasi) btnAplikasi.style.display = 'flex';

        const offlinePaymentEl = document.getElementById('offline-payment-method');
        if (offlinePaymentEl) offlinePaymentEl.style.display = 'none';

        if (hargaSubtabBar) hargaSubtabBar.style.display = 'none';
        switchHargaSubtab('online');

        const cartOfflineSection = document.getElementById('cart-offline-section');
        const cartOnlineSection = document.getElementById('cart-online-section');
        if (cartOfflineSection) cartOfflineSection.style.display = 'none';
        if (cartOnlineSection) cartOnlineSection.style.display = 'flex';

        const onlineTotalSetoranEl = document.getElementById('online-total-setoran');
        if (onlineTotalSetoranEl) onlineTotalSetoranEl.value = "";
        const onlineTotalErrorEl = document.getElementById('online-total-setoran-error');
        if (onlineTotalErrorEl) onlineTotalErrorEl.style.display = 'none';

        if (typeof renderDeliveryAppDropdown === 'function') renderDeliveryAppDropdown();
        if (typeof generateNewCustomerId === 'function') await generateNewCustomerId();
        if (typeof renderMenus === 'function') renderMenus();
      } else {
        kasirOffline.style.display = 'block';
        kasirOnline.style.display = 'none';
        if (customerSelectorOffline) customerSelectorOffline.style.display = 'block';
        if (btnAplikasi) btnAplikasi.style.display = 'flex';

        const offlinePaymentEl = document.getElementById('offline-payment-method');
        if (offlinePaymentEl) offlinePaymentEl.style.display = 'inline-block';

        if (hargaSubtabBar) hargaSubtabBar.style.display = 'flex';
        switchHargaSubtab('pelanggan');

        const cartOfflineSection = document.getElementById('cart-offline-section');
        const cartOnlineSection = document.getElementById('cart-online-section');
        if (cartOfflineSection) cartOfflineSection.style.display = 'flex';
        if (cartOnlineSection) cartOnlineSection.style.display = 'none';

        const cashPaidEl = document.getElementById('cash-paid');
        if (cashPaidEl) cashPaidEl.value = "";
        const changeDisplayEl = document.getElementById('change-display');
        if (changeDisplayEl) changeDisplayEl.textContent = "";

        if (typeof renderCustomerDropdown === 'function') renderCustomerDropdown();
        if (typeof renderMenus === 'function') renderMenus();
        if (typeof renderOfflinePaymentDropdown === 'function') renderOfflinePaymentDropdown();
      }
    }
  } catch (e) {
    console.error('setChannelView error:', e);
  }
};

window.generateNewCustomerId = async () => {
  const newId = await window.generateCustomerId();
  const input = document.getElementById('online-customer-id');
  if (input) {
    input.value = newId;
  }
  return newId;
};

// Tambah Menu ke Firebase
window.tambahMenu = async () => {
  const name = document.getElementById('new-menu-name').value.trim();
  const category = document.getElementById('new-menu-category').value;
  const hasVariant = document.getElementById('new-menu-has-variant')?.checked;

  let price = 0;
  let variants = [];

  if (hasVariant) {
    variants = getVariantsFromForm('main');
    if (variants.length === 0) return alert("Tambah minimal 1 varian dengan nama dan harga!");
    price = variants[0].price;
  } else {
    price = window.parseRupiahInput(document.getElementById('new-menu-price').value);
    if (!name || price <= 0) return alert("Isi nama menu dan harga dengan benar!");
  }

  const catData = menuCategories.find(c => c.name === category);
  const grup = catData ? catData.group : (customCategories.get(category) || 'Makanan');
  const categories = category ? [grup, category] : ['Makanan'];

  const menuData = { name, category: categories };
  if (!hasVariant) {
    menuData.price = price;
  }
  if (hasVariant && variants.length > 0) {
    menuData.hasVariant = true;
    menuData.variants = variants;
  }

  const docRef = await addDoc(collection(db, "menus"), menuData);
  const newMenuId = docRef.id;

  const diskonAmount = window.parseRupiahInput(document.getElementById('diskon-amount')?.value || '0');
  if (discountItems.length > 0 && diskonAmount > 0) {
    await addDoc(collection(db, "discountRules"), {
      triggerMenuId: newMenuId,
      triggerMenuName: name,
      targetMenuIds: discountItems.map(d => d.id),
      discountAmount: diskonAmount,
      createdAt: new Date().getTime()
    });
  }

  document.getElementById('new-menu-name').value = "";
  document.getElementById('new-menu-price').value = "";
  clearVariantFields('main');
  const diskonAmountInput = document.getElementById('diskon-amount');
  if (diskonAmountInput) diskonAmountInput.value = "";
  discountItems = [];
  diskonExpandedGroups = {};
  renderDiskonBar();
  alert("Menu berhasil disimpan! Harga pesanan Online otomatis mengikuti harga Offline sampai Anda mengubahnya di tab Harga.");
};

// Hapus Menu
window.hapusMenu = async (id) => {
  const menu = menus.find(m => m.id === id);
  if (!menu) return alert("Menu tidak ditemukan!");

  const rulesAsTrigger = discountRules.filter(r => r.triggerMenuId === id);
  const rulesAsTarget = discountRules.filter(r => r.targetMenuIds && r.targetMenuIds.includes(id));
  const hasDiskon = rulesAsTrigger.length > 0 || rulesAsTarget.length > 0;

  let pesan = "Hapus menu ini? Semua harga custom untuk menu ini juga akan dihapus.";
  if (hasDiskon) {
    const catLabel = (Array.isArray(menu.category) && menu.category.includes('Minuman')) ? 'minuman' : 'makanan';
    pesan = `Peringatan: ${menu.name} (${catLabel}) memiliki voucher diskon untuk makanan atau minuman lain.\n\nIngin lanjut hapus?\nHarga makanan/minuman yang menggunakan voucher diskon dari ${menu.name} akan hilang.`;
  }

  if (confirm(pesan)) {
    await deleteDoc(doc(db, "menus", id));

    const relatedRuleIds = new Set();
    [...rulesAsTrigger, ...rulesAsTarget].forEach(r => relatedRuleIds.add(r.id));
    for (const ruleId of relatedRuleIds) {
      await deleteDoc(doc(db, "discountRules", ruleId));
    }

    const cpSnap = await getDocs(query(collection(db, "customerPrices"), where("menuId", "==", id)));
    for (const d of cpSnap.docs) {
      await deleteDoc(doc(db, "customerPrices", d.id));
    }
  }
};

window.toggleCategory = (category, btn) => {
  const isOnline = selectedChannel === 'Online';
  const wrapperId = isOnline ? `menu-${category}-items-list` : `menu-${category}-list`;
  const itemsId = isOnline ? `menu-${category}-items-online` : `menu-${category}-items`;

  const listEl = document.getElementById(wrapperId);
  const itemsEl = document.getElementById(itemsId);
  const toggle = btn.querySelector('.menu-category-toggle');
  const isHidden = listEl ? listEl.style.display === 'none' : true;

  document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
    el.style.display = 'none';
  });
  document.querySelectorAll('.menu-category-toggle').forEach(t => {
    t.classList.remove('open');
  });

  if (listEl && isHidden) {
    listEl.style.display = 'block';
    toggle.classList.add('open');
    if (itemsEl && itemsEl.children.length === 0 && itemsEl.innerHTML.trim() === '') {
      itemsEl.innerHTML = `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Klik "+ Tambah ${category === 'makanan' ? 'Makanan' : 'Minuman'}" untuk menampilkan daftar.</p>`;
    }
  }
};

document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu-category-dropdown-wrapper')) {
    document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
      el.style.display = 'none';
    });
    document.querySelectorAll('.menu-category-toggle').forEach(t => {
      t.classList.remove('open');
    });
  }
  if (!e.target.closest('#customer-selector-offline')) {
    const customerListEl = document.getElementById('customer-dropdown-list');
    if (customerListEl) customerListEl.style.display = 'none';
  }
  const popup = document.getElementById('edit-price-popup');
  if (popup && popup.style.display !== 'none' && !e.target.closest('.popup-box')) {
    closeEditPrice();
  }
});

window.filterMenu = (category, searchText) => {
  const isOnline = selectedChannel === 'Online';
  const itemsListEl = document.getElementById(
    isOnline ? `menu-${category}-items-online` : `menu-${category}-items`
  );
  const term = searchText.toLowerCase();
  const filtered = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const cat = cats.map(c => c.toLowerCase());
    if (category === 'makanan' && !cat.includes('makanan')) return false;
    if (category === 'minuman' && !cat.includes('minuman')) return false;
    return m.name.toLowerCase().includes(term);
  });

  if (!itemsListEl) return;

  if (filtered.length === 0) {
    itemsListEl.innerHTML = `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Tidak ditemukan.</p>`;
    return;
  }

  itemsListEl.innerHTML = filtered.map(m => {
    const effectivePrice = isOnline ? (m.onlinePrice ?? m.price) : m.price;
    return `
      <button class="menu-item" onclick="addToCart('${m.id}')">
        <div class="menu-name">${m.name}</div>
        <div class="menu-price">${rupiah(effectivePrice)}</div>
      </button>
    `;
  }).join('');
};

function hitungUlangHargaCart(customerId) {
  if (selectedChannel === 'Online') return;
  cart.forEach(item => {
    const baseId = item.baseMenuId || item.id;
    const menu = menus.find(m => m.id === baseId);
    if (!menu) return;

    let newPrice = item.variantIndex !== undefined && menu.variants?.[item.variantIndex]
      ? menu.variants[item.variantIndex].price
      : menu.price;
    let note = "";

    if (customerId) {
      const cp = customerPrices.find(p => p.customerId === customerId && p.menuId === baseId && (p.variantIdx ?? null) === (item.variantIndex ?? null));
      if (cp && cp.price) {
        newPrice = cp.price;
        note = " (Harga Pelanggan)";
      }
    }

    item.price = newPrice;
    item.priceNote = note;
  });

  renderCart();
}

window.getDisplayPrice = (m) => {
  if (selectedChannel === 'Online') {
    if (m.variantIndex !== undefined && m.variants && m.variants[m.variantIndex]) {
      const v = m.variants[m.variantIndex];
      return { price: v.onlinePrice ?? v.price, note: '' };
    }
    return { price: m.onlinePrice ?? m.price, note: '' };
  }
  if (m.variantIndex !== undefined && m.variants && m.variants[m.variantIndex]) {
    return { price: m.price, note: m.priceNote || '' };
  }
  if (selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === m.id && (p.variantIdx ?? null) === (m.variantIndex ?? null));
    if (cp && cp.price) {
      return { price: cp.price, note: ' (Harga Pelanggan)' };
    }
  }
  return { price: m.price, note: '' };
};

function renderMenus() {
  const kasirMakananItemsEl = document.getElementById('menu-makanan-items');
  const kasirMinumanItemsEl = document.getElementById('menu-minuman-items');
  const onlineMakananItemsEl = document.getElementById('menu-makanan-items-online');
  const onlineMinumanItemsEl = document.getElementById('menu-minuman-items-online');
  const manageEl = document.getElementById('menu-list-manage');
  if (!kasirMakananItemsEl || !kasirMinumanItemsEl || !manageEl) return;

  const makanan = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    return getMainCat(cats) === 'Makanan';
  });
  const minuman = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Minuman')];
    return getMainCat(cats) === 'Minuman';
  });

  if (menus.length === 0) {
    kasirMakananItemsEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada menu. Buka tab <b>Menu</b> di bawah untuk menambah makanan.</p>`;
    kasirMinumanItemsEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada menu minuman.</p>`;
    if (onlineMakananItemsEl) onlineMakananItemsEl.innerHTML = kasirMakananItemsEl.innerHTML;
    if (onlineMinumanItemsEl) onlineMinumanItemsEl.innerHTML = kasirMinumanItemsEl.innerHTML;
    manageEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada menu.</p>`;
    return;
  }

  const buildMenuCardHtml = (m, isOnlineMode) => {
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
    const getVarEffectivePrice = (v) => isOnlineMode ? (v.onlinePrice ?? v.price) : v.price;
    let displayPrice, cheapestVariant, priceNote = '';
    if (hasVariants) {
      cheapestVariant = m.variants.reduce((min, v) => getVarEffectivePrice(v) < getVarEffectivePrice(min) ? v : min, m.variants[0]);
      displayPrice = getVarEffectivePrice(cheapestVariant);
    } else if (isOnlineMode) {
      displayPrice = m.onlinePrice ?? m.price;
    } else {
      const dp = getDisplayPrice(m);
      displayPrice = dp.price;
      priceNote = dp.note;
    }
    const variantBadge = hasVariants ? '<span style="font-size:0.65rem; background:#ea580c; color:#fff; padding:2px 6px; border-radius:4px; margin-left:6px;">Varian</span>' : '';
    const variantNameDisplay = hasVariants ? ` ${cheapestVariant.name}` : '';
    const variantDropdown = hasVariants ? `
      <div class="variant-dropdown-wrapper" style="position:relative; display:inline-block;">
        <button type="button" class="variant-dropdown-toggle" onclick="event.stopPropagation(); toggleVariantDropdown('${m.id}', this)"
                style="background:#f3f4f6; border:none; border-radius:6px; padding:6px 10px; cursor:pointer; font-size:0.75rem; color:#374151; display:flex; align-items:center; gap:4px; transition:background 0.2s;"
                title="Pilih varian lain">▼ <span style="font-size:0.65rem;">Varian</span></button>
        <div class="variant-dropdown-menu" id="variant-dropdown-${m.id}" style="display:none; position:absolute; bottom:100%; right:0; margin-bottom:4px; background:#fff; border:1px solid #e5e7eb; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.15); z-index:100; min-width:180px; max-height:200px; overflow-y:auto;">
          ${m.variants.map((v, idx) => {
            const vEff = getVarEffectivePrice(v);
            const variantPrice = isOnlineMode ? { price: vEff, note: '' } : getDisplayPrice({ ...m, price: v.price });
            const isCheapest = v === cheapestVariant;
            return `
              <button type="button" onclick="event.stopPropagation(); selectVariantForCart('${m.id}', ${idx})"
                      style="width:100%; display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border:none; background:${isCheapest ? '#f0fdf4' : '#fff'}; cursor:pointer; text-align:left; border-bottom:${idx < m.variants.length - 1 ? '1px solid #f3f4f6' : 'none'};">
                <div>
                  <div style="font-weight:600; font-size:0.85rem; color:#111827;">${v.name}${isCheapest ? ' <span style="font-size:0.65rem; background:#16a34a; color:#fff; padding:1px 4px; border-radius:3px; margin-left:4px;">Default</span>' : ''}</div>
                  <div style="font-size:0.75rem; color:#6b7280;">Harga: ${rupiah(vEff)}</div>
                </div>
                <div style="font-weight:700; font-size:0.9rem; color:#ea580c;">${rupiah(variantPrice.price)}${variantPrice.note}</div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';
    return `
      <div class="menu-item-wrapper" style="position:relative;">
        <button class="menu-item" onclick="${hasVariants ? `addCheapestVariantToCart('${m.id}')` : `addToCart('${m.id}')`}" style="width:100%; text-align:left;">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%;">
            <div class="menu-name" style="flex:1;">${m.name}${variantNameDisplay}${variantBadge}</div>
            <div style="display:flex; align-items:center; gap:8px;">
              <div class="menu-price" style="font-weight:700; color:#ea580c;">${rupiah(displayPrice)}${priceNote}</div>
              ${variantDropdown}
            </div>
          </div>
        </button>
      </div>
    `;
  };

  kasirMakananItemsEl.innerHTML = makanan.map(m => buildMenuCardHtml(m, false)).join('') || `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Belum ada makanan.</p>`;
  kasirMinumanItemsEl.innerHTML = minuman.map(m => buildMenuCardHtml(m, false)).join('') || `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Belum ada minuman.</p>`;

  if (onlineMakananItemsEl) onlineMakananItemsEl.innerHTML = makanan.map(m => buildMenuCardHtml(m, true)).join('') || `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Belum ada makanan.</p>`;
  if (onlineMinumanItemsEl) onlineMinumanItemsEl.innerHTML = minuman.map(m => buildMenuCardHtml(m, true)).join('') || `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Belum ada minuman.</p>`;

  manageEl.innerHTML = `
    <div style="display:flex; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
      <button id="manage-filter-all" style="flex:1; min-width:100px; padding:8px 12px; background:#ea580c; color:#fff; border:none; border-radius:6px; font-weight:600; cursor:pointer;">Semua</button>
      <button id="manage-filter-makanan" style="flex:1; min-width:100px; padding:8px 12px; background:#e5e7eb; color:#374151; border:none; border-radius:6px; font-weight:600; cursor:pointer;">Makanan</button>
      <button id="manage-filter-minuman" style="flex:1; min-width:100px; padding:8px 12px; background:#e5e7eb; color:#374151; border:none; border-radius:6px; font-weight:600; cursor:pointer;">Minuman</button>
    </div>
    <div id="manage-filter-subcat" style="display:flex; gap:6px; margin-bottom:12px; flex-wrap:wrap;"></div>
    <div id="manage-menu-list"></div>
  `;

  const listEl = document.getElementById('manage-menu-list');

  document.getElementById('manage-filter-all').onclick = () => filterManageMenu('all');
  document.getElementById('manage-filter-makanan').onclick = () => filterManageMenu('Makanan');
  document.getElementById('manage-filter-minuman').onclick = () => filterManageMenu('Minuman');

  const byMainCat = {};
  menus.forEach(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const mainCat = getMainCat(cats);
    const subCat = cats[1] || 'Lainnya';
    if (!byMainCat[mainCat]) byMainCat[mainCat] = {};
    if (!byMainCat[mainCat][subCat]) byMainCat[mainCat][subCat] = [];
    byMainCat[mainCat][subCat].push(m);
  });

  const renderGroup = (mainCat, subcats) => {
    let html = `
      <div style="font-size:1rem; font-weight:700; color:#111827; margin-bottom:8px; padding-bottom:4px; border-bottom:2px solid #f3f4f6;">${mainCat}</div>`;
    Object.entries(subcats).forEach(([subCat, items]) => {
      let no = 1;
      html += `
        <div style="font-weight:700; color:#92400e; font-size:0.9rem; margin-bottom:6px;">${subCat}</div>
        <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead>
            <tr style="text-align:left;">
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">No</th>
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">Nama Menu</th>
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:right;">Harga</th>
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:center;">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(m => {
              const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
              const hasCustomOnline = m.onlinePrice !== undefined && m.onlinePrice !== null && m.onlinePrice !== m.price;
              const namaHtml = hasVariants ? `
                <div style="display:flex; flex-direction:column; gap:2px; line-height:1.4;">
                  ${m.variants.map(v => `
                    <div style="color:#ea580c; font-size:0.8rem; font-weight:600; line-height:1.4; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${m.name} ${v.name}</div>
                  `).join('')}
                </div>
              ` : `${m.name}${hasCustomOnline ? `<div style="font-size:0.7rem; color:#16a34a;">Online: ${rupiah(m.onlinePrice)}</div>` : ''}`;
              const hargaHtml = hasVariants ? `
                <div style="color:#ea580c; font-size:0.8rem; display:flex; flex-direction:column; gap:2px; text-align:right; line-height:1.4;">
                  ${m.variants.map(v => `<div style="line-height:1.4; white-space:nowrap;">${rupiah(v.price)}</div>`).join('')}
                </div>
              ` : `${rupiah(m.price)}`;
              return `
                <tr style="border-bottom:1px solid #e5e7eb;">
                  <td style="padding:6px 8px; color:#6b7280;">${no++}</td>
                  <td style="padding:6px 8px; vertical-align:top; font-size:0.85rem; text-align:left;">${namaHtml}</td>
                  <td style="padding:6px 8px; text-align:right; vertical-align:top; font-size:0.85rem;">${hargaHtml}</td>
                  <td style="padding:6px 8px; text-align:center;">
                    <div style="display:flex; flex-direction:column; gap:2px; align-items:center;">
                      <button onclick="editMenu('${m.id}')" style="padding:4px 8px; background:#f59e0b; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer; width:70px;">Edit</button>
                      <button onclick="hapusMenu('${m.id}')" style="padding:4px 8px; background:#dc2626; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer; width:70px;">Hapus</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    });
    return html;
  };

  const mainCatOrder = ['Makanan', 'Minuman'];
  const orderedMainCats = mainCatOrder.filter(c => byMainCat[c]);
  Object.keys(byMainCat).forEach(c => {
    if (!mainCatOrder.includes(c)) orderedMainCats.push(c);
  });

  if (menuManageFilter.mainCat !== 'all') {
    filterManageMenu(menuManageFilter.mainCat);
    if (menuManageFilter.subCat && menuManageFilter.subCat !== 'all') {
      filterManageSubcat(menuManageFilter.mainCat, menuManageFilter.subCat);
    }
  } else {
    listEl.innerHTML = orderedMainCats.map(mainCat => renderGroup(mainCat, byMainCat[mainCat])).join('');
    renderQuickMenuLists();
  }
}

window.filterManageMenu = (cat) => {
  document.querySelectorAll('[id^="manage-filter-"]').forEach(b => {
    b.style.background = '#e5e7eb';
    b.style.color = '#374151';
  });
  const btn = document.getElementById('manage-filter-' + cat.toLowerCase());
  if (btn) { btn.style.background = '#ea580c'; btn.style.color = '#fff'; }

  if (cat === 'all') {
    menuManageFilter = { mainCat: 'all', subCat: 'all' };
  } else {
    menuManageFilter.mainCat = cat;
    menuManageFilter.subCat = 'all';
  }

  const subcatEl = document.getElementById('manage-filter-subcat');
  const listEl = document.getElementById('manage-menu-list');

  const byMainCat = {};
  menus.forEach(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const mainCat = getMainCat(cats);
    const subCat = cats[1] || 'Lainnya';
    if (!byMainCat[mainCat]) byMainCat[mainCat] = {};
    if (!byMainCat[mainCat][subCat]) byMainCat[mainCat][subCat] = [];
    byMainCat[mainCat][subCat].push(m);
  });

  if (cat === 'all') {
    subcatEl.style.display = 'none';
    const mainCatOrder = ['Makanan', 'Minuman'];
    const orderedMainCats = mainCatOrder.filter(c => byMainCat[c]);
    Object.keys(byMainCat).forEach(c => {
      if (!mainCatOrder.includes(c)) orderedMainCats.push(c);
    });
    listEl.innerHTML = orderedMainCats.map(mainCat => renderGroupNoActive(mainCat, byMainCat[mainCat])).join('');
    renderQuickMenuLists();
    return;
  }

  const subcats = Object.keys(byMainCat[cat] || {});
  subcatEl.style.display = subcats.length > 0 ? 'flex' : 'none';

  let subcatButtons = '<button id="manage-subcat-all" style="padding:6px 12px; background:#ea580c; color:#fff; border:none; border-radius:6px; font-size:0.8rem; font-weight:600; cursor:pointer;">Semua ' + cat + '</button>';
  subcats.forEach(function(sc) {
    var scId = sc.replace(/\s+/g, '_');
    subcatButtons += '<button id="manage-subcat-' + scId + '" style="padding:6px 12px; background:#e5e7eb; color:#374151; border:none; border-radius:6px; font-size:0.8rem; font-weight:600; cursor:pointer;">' + sc + '</button>';
  });
  subcatEl.innerHTML = subcatButtons;

  document.getElementById('manage-subcat-all').onclick = function() { filterManageSubcat(cat, 'all'); };
  subcats.forEach(function(sc) {
    document.getElementById('manage-subcat-' + sc.replace(/\s+/g, '_')).onclick = function() { filterManageSubcat(cat, sc); };
  });

  listEl.innerHTML = renderGroupNoActive(cat, byMainCat[cat] || {});
  renderQuickMenuLists();
};

const renderGroupNoActive = (mainCat, subcats) => {
  let html = `
    <div style="font-size:1rem; font-weight:700; color:#111827; margin-bottom:8px; padding-bottom:4px; border-bottom:2px solid #f3f4f6;">${mainCat}</div>`;
  Object.entries(subcats).forEach(([subCat, items]) => {
    let no = 1;
    html += `
      <div style="font-weight:700; color:#92400e; font-size:0.9rem; margin-bottom:6px;">${subCat}</div>
      <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
        <thead>
          <tr style="text-align:left;">
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">No</th>
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">Nama Menu</th>
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:right;">Harga</th>
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:center;">Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(m => {
            const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
            const hasCustomOnline = m.onlinePrice !== undefined && m.onlinePrice !== null && m.onlinePrice !== m.price;
            const namaHtml = hasVariants ? `
              <div style="display:flex; flex-direction:column; gap:2px; line-height:1.4;">
                ${m.variants.map(v => `
                  <div style="color:#ea580c; font-size:0.8rem; font-weight:600; line-height:1.4; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${m.name} ${v.name}</div>
                `).join('')}
              </div>
            ` : `${m.name}${hasCustomOnline ? `<div style="font-size:0.7rem; color:#16a34a;">Online: ${rupiah(m.onlinePrice)}</div>` : ''}`;
            const hargaHtml = hasVariants ? `
              <div style="color:#ea580c; font-size:0.8rem; display:flex; flex-direction:column; gap:2px; text-align:right; line-height:1.4;">
                ${m.variants.map(v => `<div style="line-height:1.4; white-space:nowrap;">${rupiah(v.price)}</div>`).join('')}
              </div>
            ` : `${rupiah(m.price)}`;
            return `
              <tr style="border-bottom:1px solid #e5e7eb;">
                <td style="padding:6px 8px; color:#6b7280;">${no++}</td>
                <td style="padding:6px 8px; vertical-align:top; font-size:0.85rem; text-align:left;">${namaHtml}</td>
                <td style="padding:6px 8px; text-align:right; vertical-align:top; font-size:0.85rem;">${hargaHtml}</td>
                <td style="padding:6px 8px; text-align:center;">
                  <div style="display:flex; flex-direction:column; gap:2px; align-items:center;">
                    <button onclick="editMenu('${m.id}')" style="padding:4px 8px; background:#f59e0b; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer; width:70px;">Edit</button>
                    <button onclick="hapusMenu('${m.id}')" style="padding:4px 8px; background:#dc2626; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer; width:70px;">Hapus</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  });
  return html;
};

window.filterManageSubcat = (mainCat, subCat) => {
  document.querySelectorAll('[id^="manage-subcat-"]').forEach(b => {
    b.style.background = '#e5e7eb';
    b.style.color = '#374151';
  });
  const btn = document.getElementById('manage-subcat-' + subCat.replace(/\s+/g, '_'));
  if (btn) { btn.style.background = '#ea580c'; btn.style.color = '#fff'; }

  menuManageFilter.mainCat = mainCat;
  menuManageFilter.subCat = subCat;

  const listEl = document.getElementById('manage-menu-list');

  const byMainCat = {};
  menus.forEach(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const mc = getMainCat(cats);
    const sc = cats[1] || 'Lainnya';
    if (!byMainCat[mc]) byMainCat[mc] = {};
    if (!byMainCat[mc][sc]) byMainCat[mc][sc] = [];
    byMainCat[mc][sc].push(m);
  });

  const renderSingleSubcat = (mainCat, subcats, targetSubcat) => {
    let html = `
      <div style="font-size:1rem; font-weight:700; color:#111827; margin-bottom:8px; padding-bottom:4px; border-bottom:2px solid #f3f4f6;">${mainCat}</div>`;
    Object.entries(subcats).forEach(([sc, items]) => {
      if (targetSubcat !== 'all' && sc !== targetSubcat) return;
      let no = 1;
      html += `
        <div style="font-weight:700; color:#92400e; font-size:0.9rem; margin-bottom:6px;">${sc}</div>
        <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead>
            <tr style="text-align:left;">
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">No</th>
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">Nama Menu</th>
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:right;">Harga</th>
              <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:center;">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(m => {
              const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
              const hasCustomOnline = m.onlinePrice !== undefined && m.onlinePrice !== null && m.onlinePrice !== m.price;
              const namaHtml = hasVariants ? `
                <div style="display:flex; flex-direction:column; gap:2px; line-height:1.4;">
                  ${m.variants.map(v => `
                    <div style="color:#ea580c; font-size:0.8rem; font-weight:600; line-height:1.4; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${m.name} ${v.name}</div>
                  `).join('')}
                </div>
              ` : `${m.name}${hasCustomOnline ? `<div style="font-size:0.7rem; color:#16a34a;">Online: ${rupiah(m.onlinePrice)}</div>` : ''}`;
              const hargaHtml = hasVariants ? `
                <div style="color:#ea580c; font-size:0.8rem; display:flex; flex-direction:column; gap:2px; text-align:right; line-height:1.4;">
                  ${m.variants.map(v => `<div style="line-height:1.4; white-space:nowrap;">${rupiah(v.price)}</div>`).join('')}
                </div>
              ` : `${rupiah(m.price)}`;
              return `
                <tr style="border-bottom:1px solid #e5e7eb;">
                  <td style="padding:6px 8px; color:#6b7280;">${no++}</td>
                  <td style="padding:6px 8px; vertical-align:top; font-size:0.85rem; text-align:left;">${namaHtml}</td>
                  <td style="padding:6px 8px; text-align:right; vertical-align:top; font-size:0.85rem;">${hargaHtml}</td>
                  <td style="padding:6px 8px; text-align:center;">
                    <div style="display:flex; flex-direction:column; gap:2px; align-items:center;">
                      <button onclick="editMenu('${m.id}')" style="padding:4px 8px; background:#f59e0b; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer; width:70px;">Edit</button>
                      <button onclick="hapusMenu('${m.id}')" style="padding:4px 8px; background:#dc2626; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer; width:70px;">Hapus</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    });
    return html;
  };

  if (subCat === 'all') {
    listEl.innerHTML = renderSingleSubcat(mainCat, byMainCat[mainCat] || {}, 'all');
  } else if (byMainCat[mainCat] && byMainCat[mainCat][subCat]) {
    listEl.innerHTML = renderSingleSubcat(mainCat, byMainCat[mainCat], subCat);
  } else {
    listEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem; padding:8px;">Tidak ada menu ${subCat.toLowerCase()}.</p>`;
  }
  renderQuickMenuLists();
};

window.renderQuickMenuLists = function() {
  const newCatSel = document.getElementById('new-menu-category');
  const allCats = [...new Set([...menuCategories.map(c => c.name), ...Array.from(customCategories.keys())])];
  const catOpts = allCats.map(c => `<option value="${c}">${c}</option>`).join('');
  if (newCatSel) newCatSel.innerHTML = catOpts || '<option value="">-- Belum ada jenis --</option>';
};

window.renderKategoriTable = function() {
  const tbody = document.getElementById('kategori-table-body');
  const emptyMsg = document.getElementById('kategori-empty');
  const allCats = [...new Set([...menuCategories.map(c => c.name), ...Array.from(customCategories.keys())])];
  if (tbody) {
    tbody.innerHTML = '';
    if (allCats.length === 0) {
      if (emptyMsg) emptyMsg.style.display = 'block';
    } else {
      if (emptyMsg) emptyMsg.style.display = 'none';
      allCats.forEach(cat => {
        const catData = menuCategories.find(c => c.name === cat);
        const grup = catData ? catData.group : (customCategories.get(cat) || 'Makanan');
        const docId = catData ? catData.id : null;
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td style="padding:8px; border-bottom:1px solid #e5e7eb;">${cat}</td>
          <td style="padding:8px; border-bottom:1px solid #e5e7eb; color:#6b7280;">${grup}</td>
          <td style="padding:8px; border-bottom:1px solid #e5e7eb; text-align:center;">
            <button onclick="editKategori('${cat}', '${grup}', ${docId ? `'${docId}'` : 'null'})" style="padding:4px 8px; background:#f59e0b; border:none; border-radius:4px; color:#fff; font-size:0.75rem; cursor:pointer; margin-right:4px;">Edit</button>
            <button onclick="hapusKategori('${cat}', ${docId ? `'${docId}'` : 'null'})" style="padding:4px 8px; background:#fee2e2; border:none; border-radius:4px; color:#dc2626; font-size:0.75rem; cursor:pointer;">Hapus</button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }
  }
};

window.simpanKategoriMenu = async function() {
  const namaInput = document.getElementById('kategori-nama');
  const grupInput = document.getElementById('kategori-grup');
  const nama = namaInput ? namaInput.value.trim() : '';
  const grup = grupInput ? grupInput.value : 'Makanan';

  if (!nama) return alert("Isi nama jenis menu!");
  if (customCategories.has(nama)) return alert("Jenis '" + nama + "' sudah ada!");

  await addDoc(collection(db, "menuCategories"), { name: nama, group: grup, createdAt: new Date().getTime() });
  customCategories.set(nama, grup);
  alert("Kategori '" + nama + "' tersimpan!");
  namaInput.value = '';
  renderQuickMenuLists();
  renderKategoriTable();
};

window.editKategori = function(namaLama, grupLama, docId) {
  try {
    const namaInput = document.getElementById('kategori-edit-nama');
    const grupInput = document.getElementById('kategori-edit-grup');
    const docIdInput = document.getElementById('kategori-edit-doc-id');
    const popup = document.getElementById('kategori-edit-popup');

    if (!popup || !namaInput || !grupInput || !docIdInput) {
      return alert("Elemen form edit tidak ditemukan!");
    }

    namaInput.value = namaLama;
    namaInput.dataset.namaLama = namaLama;
    grupInput.value = grupLama;
    docIdInput.value = docId || '';
    popup.classList.remove('popup-hidden');
  } catch(err) {
    alert("Error membuka edit: " + err.message);
  }
};

window.closeKategoriEditPopup = function() {
  document.getElementById('kategori-edit-popup').classList.add('popup-hidden');
};

window.simpanEditKategori = async function() {
  const namaInput = document.getElementById('kategori-edit-nama');
  const grupInput = document.getElementById('kategori-edit-grup');
  const docIdInput = document.getElementById('kategori-edit-doc-id');
  const namaBaru = namaInput ? namaInput.value.trim() : '';
  const grup = grupInput ? grupInput.value : 'Makanan';
  const docId = docIdInput ? docIdInput.value : '';
  const namaLama = namaInput ? namaInput.dataset.namaLama : '';

  if (!namaBaru) return alert("Isi nama kategori!");

  if (docId) {
    await updateDoc(doc(db, "menuCategories", docId), { name: namaBaru, group: grup });
  }

  if (namaLama && namaLama !== namaBaru) {
    customCategories.delete(namaLama);
  }
  customCategories.set(namaBaru, grup);

  if (namaLama && namaLama !== namaBaru) {
    for (const m of menus) {
      const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
      const newCats = cats.map(c => c === namaLama ? namaBaru : c);
      if (JSON.stringify(newCats) !== JSON.stringify(cats)) {
        await updateDoc(doc(db, "menus", m.id), { category: newCats });
      }
    }
  }

  alert("Kategori diupdate!");
  closeKategoriEditPopup();
  renderQuickMenuLists();
  renderKategoriTable();
  renderMenus();
};

window.hapusKategori = async function(nama, docId) {
  if (!confirm("Hapus kategori '" + nama + "'?")) return;
  if (docId && docId !== 'null') {
    await deleteDoc(doc(db, "menuCategories", docId));
  }
  if (customCategories.has(nama)) {
    customCategories.delete(nama);
  }
  renderKategoriTable();
  renderQuickMenuLists();
};

window.editMenu = function(id) {
  try {
    const menu = menus.find(m => m.id === id);
    if (!menu) return alert("Menu tidak ditemukan!");

    const popup = document.getElementById('menu-edit-popup');
    const idInput = document.getElementById('menu-edit-id');
    const namaInput = document.getElementById('menu-edit-nama');
    const catSel = document.getElementById('menu-edit-category');
    const hargaInput = document.getElementById('menu-edit-harga');

    if (!popup || !idInput || !namaInput || !catSel || !hargaInput) {
      return alert("Elemen form edit tidak ditemukan!");
    }

    idInput.value = menu.id;
    namaInput.value = menu.name || '';
    hargaInput.value = menu.price || '';

    const allCats = [...new Set([...menuCategories.map(c => c.name), ...Array.from(customCategories.keys())])];
    catSel.innerHTML = allCats.map(c => `<option value="${c}">${c}</option>`).join('');

    const cats = Array.isArray(menu.category) ? menu.category : [(menu.category || 'Makanan')];
    const defaultCat = cats[1] || cats[0] || 'Makanan';
    catSel.value = defaultCat;

    if (menu.hasVariant && menu.variants && menu.variants.length > 0) {
      loadVariantsIntoEditForm(menu.variants);
    } else {
      clearVariantFields('edit');
    }

    discountItems = [];
    diskonExpandedGroups = {};
    const rulesForMenu = discountRules.filter(r => r.triggerMenuId === id);
    if (rulesForMenu.length > 0) {
      const rule = rulesForMenu[rulesForMenu.length - 1];
      rule.targetMenuIds.forEach(tid => {
        const m = menus.find(mm => mm.id === tid);
        if (m && !discountItems.find(d => d.id === m.id)) {
          discountItems.push({ ...m });
        }
      });
      const amtInput = document.getElementById('diskon-amount-edit');
      if (amtInput) amtInput.value = rule.discountAmount || '';
    }

    popup.classList.remove('popup-hidden');
    renderDiskonBar();
    renderDiskonItems();
  } catch(err) {
    alert("Error membuka edit: " + err.message);
  }
};

window.closeMenuEditPopup = function() {
  document.getElementById('menu-edit-popup').classList.add('popup-hidden');
  discountItems = [];
  diskonExpandedGroups = {};
  renderDiskonBar();
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (panelEdit) panelEdit.style.display = 'none';
  const amountWrapperEdit = document.getElementById('diskon-amount-wrapper-edit');
  if (amountWrapperEdit) amountWrapperEdit.style.display = 'none';
};

window.simpanEditMenu = async function() {
  const idInput = document.getElementById('menu-edit-id');
  const namaInput = document.getElementById('menu-edit-nama');
  const catSel = document.getElementById('menu-edit-category');
  const hargaInput = document.getElementById('menu-edit-harga');
  const id = idInput ? idInput.value : '';
  const nama = namaInput ? namaInput.value.trim() : '';
  const kategori = catSel ? catSel.value : 'Makanan';
  const hasVariant = document.getElementById('menu-edit-has-variant')?.checked;
  const oldMenu = menus.find(m => m.id === id);

  let harga = 0;
  let variants = [];

  if (hasVariant) {
    variants = getVariantsFromForm('edit');
    if (variants.length === 0) return alert("Tambah minimal 1 varian dengan nama dan harga!");
    variants = variants.map(v => {
      const oldVar = oldMenu?.variants?.find(ov => ov.name === v.name);
      return (oldVar && oldVar.onlinePrice !== undefined) ? { ...v, onlinePrice: oldVar.onlinePrice } : v;
    });
    harga = variants[0].price;
  } else {
    harga = window.parseRupiahInput(hargaInput ? hargaInput.value : '');
    if (!id || !nama || harga <= 0) return alert("Isi semua data menu dengan benar!");
  }

  const catDataEdit = menuCategories.find(c => c.name === kategori);
  const grupEdit = catDataEdit ? catDataEdit.group : (customCategories.get(kategori) || 'Makanan');
  const categories = kategori ? [grupEdit, kategori] : ['Makanan'];

  const menuData = { name: nama, category: categories };
  if (!hasVariant) {
    menuData.price = harga;
  }
  if (hasVariant && variants.length > 0) {
    menuData.hasVariant = true;
    menuData.variants = variants;
    menuData.price = deleteField();
  } else {
    menuData.hasVariant = false;
    menuData.variants = [];
  }

  await updateDoc(doc(db, "menus", id), menuData);

  const diskonAmount = window.parseRupiahInput(document.getElementById('diskon-amount-edit')?.value || '0');
  const existingRules = discountRules.filter(r => r.triggerMenuId === id);
  for (const r of existingRules) {
    await deleteDoc(doc(db, "discountRules", r.id));
  }

  if (discountItems.length > 0 && diskonAmount > 0) {
    await addDoc(collection(db, "discountRules"), {
      triggerMenuId: id,
      triggerMenuName: nama,
      targetMenuIds: discountItems.map(d => d.id),
      discountAmount: diskonAmount,
      createdAt: new Date().getTime()
    });
  }

  alert("Menu diupdate!");
  closeMenuEditPopup();
  renderMenus();
};

window.migrasiKategoriMenuSilent = async () => {
  const snap = await getDocs(collection(db, "menus"));
  let fixed = 0;
  for (const d of snap.docs) {
    const m = { id: d.id, ...d.data() };
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const subCat = cats[1] || 'Lainnya';
    const mainCat = getMainCat(cats);
    if (cats[0] !== mainCat) {
      await updateDoc(doc(db, "menus", m.id), { category: [mainCat, subCat] });
      fixed++;
    }
  }
  if (fixed > 0) renderMenus();
};

window.tryRunMigration = async () => {
  if (hasRunMigration) return;
  if (menuCategories.length === 0 || menus.length === 0) return;
  hasRunMigration = true;
  await migrasiKategoriMenuSilent();
};

window.openQuickMenuForm = function() {
  switchTab('kategori');
  toggleSidebar();
};

// Keranjang Belanja
window.addToCart = (id) => {
  const baseItem = menus.find(m => m.id === id);
  if (!baseItem) return;

  let price = selectedChannel === 'Online'
    ? (baseItem.onlinePrice ?? baseItem.price)
    : baseItem.price;
  let priceNote = '';

  if (selectedChannel === 'Offline' && selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === id);
    if (cp && cp.price) {
      price = cp.price;
      priceNote = ' (Harga Pelanggan)';
    }
  }

  const existing = cart.find(c => c.id === id);
  if (existing) {
    existing.qty += 1;
    existing.price = price;
    existing.priceNote = priceNote;
  } else {
    cart.push({ ...baseItem, price, qty: 1, priceNote });
  }
  renderCart();
  hitungDiskonOnline();

  document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
    el.style.display = 'none';
  });
  document.querySelectorAll('.menu-category-toggle').forEach(t => {
    t.classList.remove('open');
  });
};

window.updateQty = (id, delta) => {
  const idx = cart.findIndex(c => c.id === id);
  if (idx === -1) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  renderCart();
  hitungDiskonOnline();
};

function hitungDiskonKeranjang() {
  let totalDiscount = 0;
  const detailMap = new Map();

  // Hitung qty tiap menu di keranjang berdasarkan ID induknya
  const cartQtyById = new Map();
  const cartItemsByTarget = new Map();

  cart.forEach(c => {
    const baseId = c.baseMenuId || c.id;
    cartQtyById.set(baseId, (cartQtyById.get(baseId) || 0) + Number(c.qty || 0));
    if (!cartItemsByTarget.has(baseId)) cartItemsByTarget.set(baseId, []);
    cartItemsByTarget.get(baseId).push(c);
  });

  // Deduplikasi rule agar rule kembar di Firestore tidak menggandakan kuota
  const uniqueRules = [];
  const seenRuleKeys = new Set();
  discountRules.forEach(rule => {
    const targets = Array.isArray(rule.targetMenuIds) ? [...rule.targetMenuIds].sort() : [];
    const key = `${rule.triggerMenuId}|${Number(rule.discountAmount || 0)}|${targets.join(',')}`;
    if (!seenRuleKeys.has(key)) {
      seenRuleKeys.add(key);
      uniqueRules.push(rule);
    }
  });

  cartItemsByTarget.forEach((items, targetId) => {
    const targetQty = items.reduce((s, c) => s + Number(c.qty || 0), 0);
    const targetSubtotal = items.reduce((s, c) => s + Number(c.price || 0) * Number(c.qty || 0), 0);
    if (targetQty <= 0 || targetSubtotal <= 0) return;

    // Kumpulkan pemicu yang berlaku untuk target ini.
    // Satu menu pemicu hanya dihitung SEKALI (qty-nya jadi kuota slot diskon),
    // walaupun ada beberapa rule dari pemicu yang sama untuk target ini.
    // Jika nominalnya berbeda, ambil nominal terbesar.
    const triggerMap = new Map();
    uniqueRules.forEach(rule => {
      if (!Array.isArray(rule.targetMenuIds) || !rule.targetMenuIds.includes(targetId)) return;
      const triggerId = rule.triggerMenuId;
      const triggerQty = cartQtyById.get(triggerId) || 0;
      const discAmt = Number(rule.discountAmount || 0);
      if (triggerQty <= 0 || discAmt <= 0) return;

      const prev = triggerMap.get(triggerId);
      if (!prev || discAmt > prev.discountAmount) {
        const triggerMenu = menus.find(m => m.id === triggerId);
        triggerMap.set(triggerId, {
          triggerId,
          triggerName: (triggerMenu && triggerMenu.name) || rule.triggerMenuName || 'Pemicu',
          discountAmount: discAmt,
          remaining: triggerQty
        });
      }
    });

    if (triggerMap.size === 0) return;

    const activeTriggers = Array.from(triggerMap.values());

    // Total slot yang boleh didiskon untuk target ini:
    // dibatasi oleh jumlah target (misal Americano) DAN total qty semua pemicu aktif.
    // Contoh: Katsu 1 + Bubble Katsu 1, Americano 1 -> hanya 1 slot (diskon 2000, bukan 4000).
    // Americano 2 -> 2 slot (4000). Americano 3 -> tetap 2 slot (4000) sampai qty pemicu ditambah.
    const totalTriggerQty = activeTriggers.reduce((s, t) => s + t.remaining, 0);
    const maxSlots = Math.min(targetQty, totalTriggerQty);

    let itemDiscount = 0;

    for (let slot = 0; slot < maxSlots; slot++) {
      if (itemDiscount >= targetSubtotal) break;

      // Ambil pemicu dengan nominal diskon terbesar yang masih punya sisa qty
      activeTriggers.sort((a, b) => b.discountAmount - a.discountAmount);
      const chosen = activeTriggers.find(t => t.remaining > 0);
      if (!chosen) break;

      const nextDiscount = Math.min(itemDiscount + chosen.discountAmount, targetSubtotal);
      const actualAdded = nextDiscount - itemDiscount;
      if (actualAdded <= 0) break;

      itemDiscount = nextDiscount;
      chosen.remaining -= 1;

      if (!detailMap.has(chosen.triggerId)) {
        detailMap.set(chosen.triggerId, {
          triggerName: chosen.triggerName,
          amount: 0,
          targetsMap: new Map()
        });
      }
      const entry = detailMap.get(chosen.triggerId);
      entry.amount += actualAdded;

      items.forEach(t => {
        const m = menus.find(x => x.id === (t.baseMenuId || t.id));
        const cats = Array.isArray(m && m.category) ? m.category : [(m && m.category) || 'Makanan'];
        if (!entry.targetsMap.has(t.id)) {
          entry.targetsMap.set(t.id, { id: t.id, name: t.name, qty: t.qty, cats });
        }
      });
    }

    totalDiscount += itemDiscount;
  });

  const detail = Array.from(detailMap.values()).map(d => ({
    triggerName: d.triggerName,
    amount: d.amount,
    targets: Array.from(d.targetsMap.values())
  }));

  return { totalDiscount, detail };
} 

function renderCart() {
  const cartEl = document.getElementById('cart-items');
  if (!cartEl) return;

  if (cart.length === 0) {
    cartEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada item dipilih.</p>`;
    document.getElementById('cart-total').textContent = "Rp 0";
    document.getElementById('cart-discount').style.display = 'none';
    const foodDrinkEl = document.getElementById('cart-food-drink-total');
    if (foodDrinkEl) foodDrinkEl.style.display = 'none';
    hitungKembalian();
    return;
  }

  let total = 0;
  const { totalDiscount, detail } = hitungDiskonKeranjang();
  cartEl.innerHTML = cart.map(c => {
    const sub = c.price * c.qty;
    total += sub;
    const variantDisplay = c.variantName ? `<br><small style="color:#ea580c; font-weight:600;">Varian: ${c.variantName}</small>` : '';
    return `
      <div class="cart-row">
        <div>
          <b>${c.name} x ${c.qty}</b>${variantDisplay}${c.priceNote ? `<span class="cart-customer-badge">${c.priceNote}</span>` : ''}<br>
          <small>${rupiah(c.price)}</small>
          <button class="edit-price-btn" onclick="event.stopPropagation(); openEditPrice('${c.id}', ${c.price})">Edit</button>
        </div>
        <div class="qty-controls">
          <button class="qty-btn" onclick="updateQty('${c.id}', -1)">-</button>
          <span>${c.qty}</span>
          <button class="qty-btn" onclick="updateQty('${c.id}', 1)">+</button>
        </div>
      </div>
    `;
  }).join('');

  const finalTotal = total - totalDiscount;
  document.getElementById('cart-total').textContent = rupiah(finalTotal);

  const foodDrinkEl = document.getElementById('cart-food-drink-total');
  if (total > 0) {
    foodDrinkEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:6px;">
        <div style="color:#6b7280;">Total makanan &amp; minuman (belum diskon)</div>
        <div style="font-weight:600;">${rupiah(total)}</div>
      </div>
    `;
    foodDrinkEl.style.display = 'block';
  } else {
    foodDrinkEl.style.display = 'none';
  }

  const discountEl = document.getElementById('cart-discount');
  if (totalDiscount > 0 && detail.length > 0) {
    const triggersText = detail.map(d => d.triggerName).join(', ');
    discountEl.innerHTML = `
      <div class="cart-discount-row" style="cursor:pointer;">
        <span>Diskon</span>
        <button type="button" class="cart-discount-eye" title="Detail diskon">👁</button>
        <span style="margin-left:auto;">- ${rupiah(totalDiscount)}</span>
      </div>
    `;
    discountEl.style.display = 'block';

    const eyeBtn = discountEl.querySelector('.cart-discount-eye');
    if (eyeBtn) {
      eyeBtn.onclick = (e) => {
        e.stopPropagation();
        openCartDiscountDetail(triggersText, detail, totalDiscount);
      };
    }
  } else {
    discountEl.style.display = 'none';
  }

  hitungKembalian();
}

window.openCartDiscountDetail = (triggersText, detail, totalDisc) => {
  const modal = document.getElementById('cart-discount-modal');
  const detailEl = document.getElementById('cart-discount-detail-body');
  if (!modal || !detailEl) return;

  const allTargets = [];
  detail.forEach(d => {
    d.targets.forEach(t => allTargets.push({ ...t, triggerName: d.triggerName }));
  });

  const byMainCat = {};
  allTargets.forEach(t => {
    const mainCat = (t.cats && t.cats[0]) || 'Makanan';
    if (!byMainCat[mainCat]) byMainCat[mainCat] = [];
    byMainCat[mainCat].push(t);
  });

  let mainCatHtml = '';
  let mcIndex = 0;
  Object.entries(byMainCat).forEach(([mainCat, items]) => {
    const mainId = 'maincat-' + mcIndex++;
    const bySubCat = {};
    items.forEach(t => {
      const subCat = (t.cats && t.cats[1]) || 'Lainnya';
      if (!bySubCat[subCat]) bySubCat[subCat] = [];
      bySubCat[subCat].push(t);
    });

    let subCatHtml = '';
    let scIndex = 0;
    Object.entries(bySubCat).forEach(([subCat, subItems]) => {
      const subId = 'subcat-' + mcIndex + '-' + scIndex++;
      subCatHtml += `
        <div style="margin:4px 0 0 16px; border-left:2px solid #f59e0b; padding-left:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 8px; cursor:pointer; background:#fef3c7; border-radius:6px; font-size:0.8rem;" onclick="toggleSubCat('${subId}', this)">
            <div style="font-weight:600;">${subCat}</div>
            <div style="font-size:0.65rem; color:#92400e;">▼ buka</div>
          </div>
          <div id="${subId}" style="display:none; padding:0 0 4px 12px;">
            ${subItems.map(t => `<div style="padding:3px 0; font-size:0.75rem;">• ${t.name} x${t.qty}</div>`).join('')}
          </div>
        </div>
      `;
    });

    mainCatHtml += `
      <div style="margin-bottom:10px; border:1px solid #d97706; border-radius:8px; overflow:hidden; background:#fffbeb;">
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; cursor:pointer; background:#fef3c7; border-radius:6px; font-size:0.85rem;" onclick="toggleMainCat('${mainId}', this)">
          <div style="font-weight:700; color:#92400e;">${mainCat}</div>
          <div style="font-size:0.7rem; color:#92400e;">▼ buka detail</div>
        </div>
        <div id="${mainId}" style="display:none; padding:0 12px 8px 12px;">
          ${subCatHtml}
        </div>
      </div>
    `;
  });

  detailEl.innerHTML = `
    <div style="font-size:0.75rem;color:#6b7280;margin-bottom:14px;">
      <b>Total Diskon:</b> ${rupiah(totalDisc)}
    </div>
    <div style="margin-bottom:10px;">
      <div style="font-weight:600;font-size:0.8rem;margin-bottom:4px;">Pemicu Diskon</div>
      <div style="padding:6px 8px;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;font-size:0.85rem;">${triggersText}</div>
    </div>
    <div style="margin-bottom:14px;">
      <div style="font-weight:600;font-size:0.8rem;margin-bottom:4px;">Menu yang Mendapat Diskon</div>
      <div style="padding:6px 8px;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;">
        ${mainCatHtml || '<div style="font-size:0.75rem;color:#6b7280;padding:8px;">Tidak ada menu yang mendapatkan diskon.</div>'}
      </div>
    </div>
    <div class="popup-actions" style="margin-top:8px;">
      <button onclick="closeCartDiscountDetail()" style="padding:8px 16px;background:#ea580c;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;">Tutup</button>
    </div>
  `;
  modal.style.display = 'flex';
};

window.toggleMainCat = (id, btnEl) => {
  const el = document.getElementById(id);
  const arrow = btnEl.querySelector('div:last-child');
  if (el.style.display === 'none') {
    el.style.display = 'block';
    arrow.textContent = '▲ tutup';
  } else {
    el.style.display = 'none';
    arrow.textContent = '▼ buka detail';
  }
};

window.toggleSubCat = (id, btnEl) => {
  const el = document.getElementById(id);
  const arrow = btnEl.querySelector('div:last-child');
  if (el.style.display === 'none') {
    el.style.display = 'block';
    arrow.textContent = '▲ tutup';
  } else {
    el.style.display = 'none';
    arrow.textContent = '▼ buka';
  }
};

window.closeCartDiscountDetail = () => {
  const modal = document.getElementById('cart-discount-modal');
  if (modal) modal.style.display = 'none';
};

window.hitungKembalian = () => {
  if (selectedChannel === 'Online') return;
  const { totalDiscount } = hitungDiskonKeranjang();
  const baseTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
  const total = baseTotal - totalDiscount;
  const cashPaidEl = document.getElementById('cash-paid');
  const disp = document.getElementById('change-display');
  if (!cashPaidEl || !disp) return;

  const paid = window.parseRupiahInput(cashPaidEl.value);
  if (!paid || total === 0) { disp.textContent = ""; return; }
  const diff = paid - total;
  disp.style.color = diff >= 0 ? "#16a34a" : "#dc2626";
  disp.textContent = diff >= 0 ? `Kembalian: ${rupiah(diff)}` : `Kurang: ${rupiah(Math.abs(diff))}`;
};

window.hitungDiskonOnline = () => {
  if (selectedChannel !== 'Online') return;
  const { totalDiscount } = hitungDiskonKeranjang();
  const baseTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
  const total = baseTotal - totalDiscount;
  const setoranEl = document.getElementById('online-total-setoran');
  const infoEl = document.getElementById('online-discount-info');
  const pctEl = document.getElementById('online-discount-pct');
  const amtEl = document.getElementById('online-discount-amount');
  if (!setoranEl || !infoEl || !pctEl || !amtEl) return;

  const setoran = window.parseRupiahInput(setoranEl.value);
  if (!setoran || total === 0) {
    infoEl.style.display = 'none';
    return;
  }

  const disc = total - setoran;
  if (disc <= 0) {
    infoEl.style.display = 'none';
    return;
  }

  const pct = (disc / total) * 100;
  infoEl.style.display = 'block';
  pctEl.textContent = `-${pct.toFixed(2)}%`;
  amtEl.textContent = `-${rupiah(disc)}`;
};

// Simpan Transaksi
window.simpanTransaksi = async () => {
  try {
    if (cart.length === 0) return alert("Pilih minimal 1 menu dulu!");
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-CA');
    const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const { totalDiscount } = hitungDiskonKeranjang();
    const baseTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
    const total = baseTotal - totalDiscount;
    const itemsText = cart.map(c => `${c.name}${c.variantName ? ' ('+c.variantName+')' : ''} (${c.qty}x)`).join(", ");

    let onlineCustomerId = null;
    let onlineCustomerName = null;
    let onlineDeliveryApp = null;
    let onlineTotalSetoran = null;
    let offlinePaymentMethod = null;
    if (selectedChannel === 'Offline') {
      const offlinePaymentEl = document.getElementById('offline-payment-method');
      offlinePaymentMethod = offlinePaymentEl ? offlinePaymentEl.value : 'Tunai';
      if (!offlinePaymentMethod || offlinePaymentMethod === '') offlinePaymentMethod = 'Tunai';
    }
    if (selectedChannel === 'Online') {
      onlineCustomerId = document.getElementById('online-customer-id')?.value || null;
      onlineCustomerName = document.getElementById('online-customer-name')?.value || null;
      onlineDeliveryApp = document.getElementById('online-delivery-app')?.value || null;
      onlineTotalSetoran = document.getElementById('online-total-setoran')?.value || null;
      if (!onlineCustomerId) return alert("ID Pelanggan wajib diisi untuk mode Online!");
      if (!onlineTotalSetoran || onlineTotalSetoran.trim() === "") {
        const errorEl = document.getElementById('online-total-setoran-error');
        if (errorEl) errorEl.style.display = 'block';
        return alert("Total setelah potongan wajib diisi untuk mode Online!");
      }
    }

    const paymentMethod = selectedChannel === 'Offline' ? offlinePaymentMethod : (onlineDeliveryApp || 'Tunai');

    await addDoc(collection(db, "transactions"), {
      date: dateStr,
      time: timeStr,
      timestamp: now.getTime(),
      channel: selectedChannel,
      customerId: onlineCustomerId || selectedCustomerId || null,
      customerName: onlineCustomerName || selectedCustomerName || 'Umum',
      deliveryApp: selectedChannel === 'Online' ? (onlineDeliveryApp || null) : null,
      paymentMethod: paymentMethod,
      totalSetoran: selectedChannel === 'Online' ? onlineTotalSetoran : null,
      items: cart.map(c => ({ ...c })),
      itemsText,
      total
    });

    if (selectedChannel === 'Online' && onlineCustomerId) {
      await addDoc(collection(db, "onlineCustomers"), {
        customerId: onlineCustomerId,
        name: onlineCustomerName || '',
        deliveryApp: onlineDeliveryApp || '',
        createdAt: new Date().getTime()
      });
    }

    cart = [];
    selectedCustomerId = null;
    selectedCustomerName = null;
    document.getElementById('selected-customer-display').textContent = 'Belum dipilih';
    const cashPaidEl = document.getElementById('cash-paid');
    if (cashPaidEl) cashPaidEl.value = "";
    const offlinePaymentEl = document.getElementById('offline-payment-method');
    if (offlinePaymentEl) offlinePaymentEl.value = 'Tunai';
    const onlineTotalSetoranEl = document.getElementById('online-total-setoran');
    if (onlineTotalSetoranEl) onlineTotalSetoranEl.value = "";
    const onlineTotalErrorEl = document.getElementById('online-total-setoran-error');
    if (onlineTotalErrorEl) onlineTotalErrorEl.style.display = 'none';
    const onlineCustomerIdEl = document.getElementById('online-customer-id');
    const onlineCustomerNameEl = document.getElementById('online-customer-name');
    const onlineDeliveryAppEl = document.getElementById('online-delivery-app');
    if (onlineCustomerIdEl) onlineCustomerIdEl.value = "";
    if (onlineCustomerNameEl) onlineCustomerNameEl.value = "";
    if (onlineDeliveryAppEl) onlineDeliveryAppEl.value = "";
    if (selectedChannel === 'Online') {
      await generateNewCustomerId();
    }
    renderCart();
    renderLaporan();
    alert("✅ Transaksi berhasil disimpan!");
  } catch (err) {
    console.error("Error simpan transaksi:", err);
    alert("Gagal menyimpan transaksi: " + err.message);
  }
};

window.renderLaporan = () => {
  const filterDateEl = document.getElementById('filter-date');
  const filterChannelEl = document.getElementById('filter-channel');
  const statOmzetEl = document.getElementById('stat-omzet');
  const statCountEl = document.getElementById('stat-count');
  const histEl = document.getElementById('tx-history');
  const lihatDetailEl = document.getElementById('lihat-detail');
  if (!filterDateEl || !filterChannelEl || !statOmzetEl || !statCountEl || !histEl) return;

  const selectedDate = filterDateEl.value;
  const chFilter = filterChannelEl.value;
  let filtered = transactions.filter(t => t.date === selectedDate);

  if (chFilter !== 'all') {
    filtered = filtered.filter(t => t.channel === chFilter);
  }

  const omzet = filtered.reduce((sum, t) => sum + t.total, 0);

  let omzetTunai = 0;
  let omzetAplikasi = 0;
  filtered.forEach(t => {
    const paymentLabel = t.paymentMethod || t.deliveryApp || 'Tunai';
    if (paymentLabel === 'Tunai') {
      omzetTunai += t.total;
    } else {
      omzetAplikasi += t.total;
    }
  });

  let transPengeluaranFiltered = transPengeluaranList.filter(p => {
    if (!p.timestamp) return false;
    const d = new Date(p.timestamp);
    const dateStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return dateStr === selectedDate;
  });

  const totalPengeluaran = transPengeluaranFiltered.reduce((sum, p) => sum + (p.nominal || 0), 0);
  const bersih = omzetTunai - totalPengeluaran;

  statOmzetEl.textContent = rupiah(omzet);
  statCountEl.textContent = filtered.length + " Order";

  let statPengeluaranEl = document.getElementById('stat-pengeluaran');
  let statBersihEl = document.getElementById('stat-bersih');
  let statAplikasiEl = document.getElementById('stat-aplikasi');
  if (!statPengeluaranEl) {
    statPengeluaranEl = document.createElement('div');
    statPengeluaranEl.id = 'stat-pengeluaran';
    statPengeluaranEl.className = 'stat-box red';
    statOmzetEl.parentNode.parentNode.insertBefore(statPengeluaranEl, statOmzetEl.parentNode.nextSibling);
  }
  if (!statBersihEl) {
    statBersihEl = document.createElement('div');
    statBersihEl.id = 'stat-bersih';
    statBersihEl.className = 'stat-box blue';
    statPengeluaranEl.parentNode.insertBefore(statBersihEl, statPengeluaranEl.nextSibling);
  }
  if (!statAplikasiEl) {
    statAplikasiEl = document.createElement('div');
    statAplikasiEl.id = 'stat-aplikasi';
    statAplikasiEl.className = 'stat-box orange';
    statBersihEl.parentNode.insertBefore(statAplikasiEl, statBersihEl.nextSibling);
  }
  statPengeluaranEl.innerHTML = `<div class="stat-label">Pengeluaran</div><div class="stat-val" style="color:#dc2626;">- ${rupiah(totalPengeluaran)}</div>`;
  statBersihEl.innerHTML = `<div class="stat-label">Sisa / Bersih (Tunai)</div><div class="stat-val">${rupiah(bersih)}</div>`;
  statAplikasiEl.innerHTML = `<div class="stat-label">Omzet Aplikasi</div><div class="stat-val">${rupiah(omzetAplikasi)}</div>`;

  if (filtered.length === 0 && transPengeluaranFiltered.length === 0) {
    histEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Tidak ada transaksi dan pengeluaran pada tanggal ini.</p>`;
    return;
  }

  const showDetail = lihatDetailEl ? lihatDetailEl.checked : false;

  let rows = '';

  filtered.forEach(t => {
    const customerLabel = t.channel === 'Online' && t.customerId
      ? `ID: ${t.customerId}` + (t.customerName ? ` (${t.customerName})` : '')
      : (t.customerName || 'Umum');
    const paymentLabel = t.paymentMethod || t.deliveryApp || 'Tunai';
    const isNonCash = paymentLabel && paymentLabel !== 'Tunai';
    const isExpanded = showDetail || expandedDetailIds.has(t.id);
    const detailHtml = isExpanded && t.itemsText ? `<div style="color:#4b5563;font-size:0.8rem;margin-top:4px;background:#f9fafb;padding:8px;border-radius:6px;border-left:3px solid #e5e7eb;">${t.itemsText}</div>` : '';
    const chevron = isExpanded ? '▲' : '▼';
    rows += `
      <div class="tx-item" style="cursor:pointer;" onclick="toggleDetail('${t.id}')">
        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:4px; align-items:flex-start; flex-wrap:wrap;">
          <span><b>${t.time}</b> • <span class="badge badge-${t.channel}">${t.channel}</span> ${isNonCash ? '<span class="badge" style="background:#e0e7ff; color:#3730a3;">'+paymentLabel+'</span>' : ''} • <span class="badge" style="background:#f0fdf4; color:#166534;">${customerLabel}</span> <span style="font-size:0.7rem;color:#9ca3af;">${chevron}</span></span>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; margin-left:auto;">
            <b style="color:#16a34a; white-space:nowrap;">+ ${rupiah(t.total)}</b>
            <button type="button" class="tx-edit-btn" title="Edit transaksi" onclick="event.stopPropagation(); openEditTransaksi('${t.id}')">✏️ Edit</button>
            <button type="button" class="tx-del-btn" title="Hapus transaksi" onclick="event.stopPropagation(); hapusTransaksi('${t.id}')">🗑</button>
          </div>
        </div>
        ${detailHtml}
      </div>
    `;
  });

  transPengeluaranFiltered.forEach(p => {
    const jam = p.timestamp ? new Date(p.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
    const isExpanded = showDetail || expandedDetailIds.has(p.id);
    const detailHtml = isExpanded ? `<div style="color:#4b5563;font-size:0.8rem;margin-top:4px;background:#f9fafb;padding:8px;border-radius:6px;border-left:3px solid #e5e7eb;">${p.nama}</div>` : '';
    const chevron = isExpanded ? '▲' : '▼';
    rows += `
      <div class="tx-item" style="cursor:pointer;" onclick="toggleDetail('${p.id}')">
        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:4px; align-items:flex-start; flex-wrap:wrap;">
          <span><b>${jam}</b> • <span class="badge" style="background:#fef3c7; color:#92400e;">Pengeluaran</span> ${p.subtab === 'barang' ? '<span class="badge" style="background:#dbeafe; color:#1e40af;">Barang &amp; Bahan</span>' : '<span class="badge" style="background:#fce7f3; color:#be123c;">Biaya Lainnya</span>'} <span style="font-size:0.7rem;color:#9ca3af;">${chevron}</span></span>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; margin-left:auto;">
            <b style="color:#dc2626; white-space:nowrap;">- ${rupiah(p.nominal || 0)}</b>
            <button type="button" class="tx-edit-btn" title="Edit pengeluaran" onclick="event.stopPropagation(); openEditPengeluaranRekap('${p.id}')">✏️ Edit</button>
            <button type="button" class="tx-del-btn" title="Hapus pengeluaran" onclick="event.stopPropagation(); hapusPengeluaranRekap('${p.id}')">🗑</button>
          </div>
        </div>
        ${detailHtml}
      </div>
    `;
  });

  histEl.innerHTML = rows;
};

window.toggleDetail = (clickedId) => {
  const lihatDetailEl = document.getElementById('lihat-detail');
  const showDetail = lihatDetailEl ? lihatDetailEl.checked : false;
  if (showDetail) {
    lihatDetailEl.checked = false;
    const allIds = [];
    document.querySelectorAll('.tx-item').forEach(el => {
      const onclick = el.getAttribute('onclick');
      if (onclick) {
        const match = onclick.match(/toggleDetail\('([^']+)'\)/);
        if (match) {
          allIds.push(match[1]);
        }
      }
    });
    expandedDetailIds.clear();
    allIds.forEach(id => {
      if (id !== clickedId) {
        expandedDetailIds.add(id);
      }
    });
  } else {
    if (expandedDetailIds.has(clickedId)) {
      expandedDetailIds.delete(clickedId);
    } else {
      expandedDetailIds.add(clickedId);
    }
  }
  renderLaporan();
};

window.onLihatDetailChange = () => {
  const lihatDetailEl = document.getElementById('lihat-detail');
  if (!lihatDetailEl || !lihatDetailEl.checked) {
    expandedDetailIds.clear();
  }
  renderLaporan();
};

// ================= EDIT / HAPUS RIWAYAT TRANSAKSI =================

function txEscapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function txItemMainGroup(item) {
  const menu = menus.find(m => String(m.id) === String(item && (item.baseMenuId || item.id)));
  const rawCats = menu ? menu.category : item && item.category;
  const cats = Array.isArray(rawCats) ? rawCats : [rawCats || 'Makanan'];
  return getMainCat(cats);
}

function fillEditTxAddMenuOptions() {
  const sel = document.getElementById('tx-edit-add-menu');
  if (!sel) return;
  sel.innerHTML = menus.length
    ? menus.map(m => `<option value="${txEscapeHtml(m.id)}">${txEscapeHtml(m.name)}</option>`).join('')
    : '<option value="">Tidak ada menu</option>';
}

function buildTxItemFromMenu(menu, oldItem, forcedVariantIdx) {
  const channelEl = document.getElementById('tx-edit-channel');
  const isOnline = channelEl && channelEl.value === 'Online';
  const qty = Math.max(1, parseInt(oldItem && oldItem.qty, 10) || 1);

  if (menu.hasVariant && Array.isArray(menu.variants) && menu.variants.length > 0) {
    let idx = 0;
    const sameMenu = oldItem && String(oldItem.baseMenuId || oldItem.id) === String(menu.id);
    if (forcedVariantIdx !== undefined && forcedVariantIdx !== null && menu.variants[forcedVariantIdx]) {
      idx = Number(forcedVariantIdx);
    } else if (sameMenu && oldItem.variantIndex !== undefined && oldItem.variantIndex !== null && menu.variants[oldItem.variantIndex]) {
      idx = Number(oldItem.variantIndex);
    }
    const variant = menu.variants[idx];
    const price = isOnline ? (variant.onlinePrice ?? variant.price) : variant.price;
    return {
      ...menu,
      id: `${menu.id}_${idx}`,
      baseMenuId: menu.id,
      variantIndex: idx,
      variantName: variant.name,
      price: Number(price) || 0,
      qty,
      priceNote: ''
    };
  }

  const price = isOnline ? (menu.onlinePrice ?? menu.price) : menu.price;
  const item = {
    ...menu,
    id: menu.id,
    baseMenuId: menu.id,
    name: menu.name,
    price: Number(price) || 0,
    qty,
    priceNote: ''
  };
  delete item.variantIndex;
  delete item.variantName;
  return item;
}

function renderEditTxItems() {
  const container = document.getElementById('tx-edit-items');
  if (!container) return;

  if (editingTxItems.length === 0) {
    container.innerHTML = `<p style="color:#9ca3af; font-size:0.8rem; margin:4px 0;">Belum ada item.</p>`;
    return;
  }

  container.innerHTML = editingTxItems.map((item, i) => {
    const price = Number(item.price) || 0;
    const qty = Number(item.qty) || 1;
    const baseId = item.baseMenuId || item.id;
    const menuExists = menus.some(m => String(m.id) === String(baseId));
    const menuMissingNote = !menuExists
      ? `<span style="font-size:0.65rem; color:#dc2626; background:#fef2f2; padding:1px 5px; border-radius:4px; margin-left:4px;">menu lama</span>`
      : '';
    const variantNote = item.variantName
      ? `<div style="font-size:0.7rem; color:#ea580c; font-weight:600; margin-top:2px;">Varian: ${txEscapeHtml(item.variantName)}</div>`
      : '';
    return `
      <div class="tx-edit-item" data-index="${i}">
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px;">
          <div style="flex:1; min-width:0;">
            <div style="font-weight:600; font-size:0.88rem; color:#1f2937; word-break:break-word;">${txEscapeHtml(item.name)}${menuMissingNote}</div>
            ${variantNote}
          </div>
          <button type="button" onclick="openTxItemPicker(${i})" style="padding:6px 10px; background:#fff7ed; color:#ea580c; border:1px solid #fdba74; font-size:0.78rem; white-space:nowrap;">✏️ Ubah</button>
          <button type="button" onclick="hapusItemEditTx(${i})" title="Hapus item" style="padding:6px 9px; background:#fee2e2; color:#dc2626; font-size:0.8rem;">✕</button>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <span style="font-size:0.7rem; color:#6b7280; white-space:nowrap;">Harga</span>
          <input type="number" min="0" step="100" id="tx-edit-item-price-${i}" value="${price}" oninput="hitungTotalEditTx()" style="flex:1; width:auto; margin:0; padding:6px 8px; font-size:0.85rem;" />
          <span style="font-size:0.7rem; color:#6b7280;">Qty</span>
          <input type="number" min="1" step="1" id="tx-edit-item-qty-${i}" value="${qty}" oninput="hitungTotalEditTx()" style="width:58px; margin:0; padding:6px 8px; font-size:0.85rem;" />
        </div>
        <div style="font-size:0.72rem; color:#6b7280; text-align:right; margin-top:5px;">Subtotal: <b id="tx-edit-item-sub-${i}">${rupiah(price * qty)}</b></div>
      </div>
    `;
  }).join('');
}

function syncEditTxItemsFromDOM() {
  editingTxItems.forEach((item, i) => {
    const priceEl = document.getElementById(`tx-edit-item-price-${i}`);
    const qtyEl = document.getElementById(`tx-edit-item-qty-${i}`);
    if (priceEl) {
      const p = Number(priceEl.value);
      item.price = isFinite(p) && p >= 0 ? p : 0;
    }
    if (qtyEl) {
      const q = parseInt(qtyEl.value, 10);
      item.qty = isFinite(q) && q >= 1 ? q : 1;
    }
  });
}

function updateEditTxTotalInfo(subtotal, total) {
  const info = document.getElementById('tx-edit-total-info');
  if (!info) return;
  const diff = subtotal - total;
  if (Math.abs(diff) < 0.5) {
    info.textContent = `Subtotal item: ${rupiah(subtotal)}`;
  } else if (diff > 0) {
    info.textContent = `Subtotal item: ${rupiah(subtotal)} • Potongan/diskon: ${rupiah(diff)}`;
  } else {
    info.textContent = `Subtotal item: ${rupiah(subtotal)} • Tambahan: ${rupiah(Math.abs(diff))}`;
  }
}

window.hitungTotalEditTx = () => {
  let subtotal = 0;
  editingTxItems.forEach((item, i) => {
    const priceEl = document.getElementById(`tx-edit-item-price-${i}`);
    const qtyEl = document.getElementById(`tx-edit-item-qty-${i}`);
    let price = priceEl ? Number(priceEl.value) : Number(item.price);
    let qty = qtyEl ? parseInt(qtyEl.value, 10) : Number(item.qty);
    if (!isFinite(price) || price < 0) price = 0;
    if (!isFinite(qty) || qty < 1) qty = 1;
    item.price = price;
    item.qty = qty;
    const sub = price * qty;
    subtotal += sub;
    const subEl = document.getElementById(`tx-edit-item-sub-${i}`);
    if (subEl) subEl.textContent = rupiah(sub);
  });

  const totalEl = document.getElementById('tx-edit-total');
  if (totalEl) {
    const newTotal = Math.max(0, subtotal - editingTxAdjustment);
    totalEl.value = newTotal;
    updateEditTxTotalInfo(subtotal, newTotal);
  }
};

window.openEditTransaksi = (id) => {
  const t = transactions.find(x => x.id === id);
  if (!t) return alert('Transaksi tidak ditemukan!');
  const popup = document.getElementById('tx-edit-popup');
  if (!popup) return;

  editingTxId = id;
  const sourceItems = Array.isArray(t.items) && t.items.length > 0
    ? t.items.map(it => ({ ...it }))
    : [{ id: 'manual', baseMenuId: 'manual', name: t.itemsText || 'Item', price: Number(t.total) || 0, qty: 1 }];
  editingTxItems = sourceItems;

  const origSubtotal = sourceItems.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 0), 0);
  const savedTotal = Number(t.total) || 0;
  editingTxAdjustment = origSubtotal - savedTotal;

  const setVal = (elId, val) => {
    const el = document.getElementById(elId);
    if (el) el.value = val == null ? '' : val;
  };

  setVal('tx-edit-id', t.id);
  setVal('tx-edit-date', t.date || todayStr);
  const timeInput = String(t.time || '00.00').replace(/[.:]/g, ':');
  setVal('tx-edit-time', /^\d:/.test(timeInput) ? `0${timeInput}` : timeInput);
  setVal('tx-edit-channel', t.channel || 'Offline');
  setVal('tx-edit-customer-name', t.customerName || '');
  setVal('tx-edit-customer-id', t.customerId || '');
  setVal('tx-edit-payment', t.paymentMethod || t.deliveryApp || 'Tunai');
  setVal('tx-edit-total', savedTotal);

  closeTxEditNewMenuForm();
  fillEditTxAddMenuOptions();
  renderEditTxItems();
  hitungTotalEditTx();

  popup.classList.remove('popup-hidden');
};

window.closeEditTransaksi = () => {
  const popup = document.getElementById('tx-edit-popup');
  if (popup) popup.classList.add('popup-hidden');
  const picker = document.getElementById('tx-item-picker-popup');
  if (picker) picker.classList.add('popup-hidden');
  editingTxId = null;
  editingTxItems = [];
  editingTxAdjustment = 0;
  txPickerItemIndex = null;
  closeTxEditNewMenuForm();
};

// ===== Panel pilih menu untuk ganti item di form Edit Transaksi =====

function txPickerIsOnline() {
  const ch = document.getElementById('tx-edit-channel');
  return !!(ch && ch.value === 'Online');
}

window.openTxItemPicker = (index) => {
  syncEditTxItemsFromDOM();
  const item = editingTxItems[index];
  if (!item) return;
  const popup = document.getElementById('tx-item-picker-popup');
  if (!popup) return;

  txPickerItemIndex = index;
  txPickerGroup = txItemMainGroup(item);

  const currentEl = document.getElementById('tx-item-picker-current');
  if (currentEl) {
    currentEl.textContent = `${item.name || ''}${item.variantName ? ' (' + item.variantName + ')' : ''}`;
  }

  const searchEl = document.getElementById('tx-picker-search');
  if (searchEl) searchEl.value = '';

  const tabMakanan = document.getElementById('tx-picker-tab-Makanan');
  const tabMinuman = document.getElementById('tx-picker-tab-Minuman');
  if (tabMakanan) tabMakanan.classList.toggle('active', txPickerGroup === 'Makanan');
  if (tabMinuman) tabMinuman.classList.toggle('active', txPickerGroup === 'Minuman');

  renderTxItemPickerList();
  popup.classList.remove('popup-hidden');
};

window.closeTxItemPicker = () => {
  const popup = document.getElementById('tx-item-picker-popup');
  if (popup) popup.classList.add('popup-hidden');
  txPickerItemIndex = null;
};

window.setTxPickerGroup = (group, btn) => {
  txPickerGroup = group || 'Makanan';
  if (document.querySelectorAll) {
    document.querySelectorAll('#tx-item-picker-popup .picker-group-btn').forEach(b => b.classList.remove('active'));
  }
  if (btn) btn.classList.add('active');
  renderTxItemPickerList();
};

window.renderTxItemPickerList = () => {
  const container = document.getElementById('tx-picker-list');
  if (!container) return;

  const term = ((document.getElementById('tx-picker-search')?.value) || '').toLowerCase();
  const currentItem = txPickerItemIndex !== null ? editingTxItems[txPickerItemIndex] : null;
  const currentBaseId = currentItem ? String(currentItem.baseMenuId || currentItem.id) : '';
  const isOnline = txPickerIsOnline();

  const filtered = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    if (getMainCat(cats) !== txPickerGroup) return false;
    return String(m.name || '').toLowerCase().includes(term);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem; padding:12px; text-align:center; margin:0;">Tidak ada menu.</p>`;
    return;
  }

  container.innerHTML = filtered.map(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const subcat = cats[1] || cats[0] || '';
    const safeId = String(m.id).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const selected = String(m.id) === currentBaseId;
    const hasVariants = m.hasVariant && Array.isArray(m.variants) && m.variants.length > 0;

    if (hasVariants) {
      const variantBtns = m.variants.map((v, idx) => {
        const vp = isOnline ? (v.onlinePrice ?? v.price) : v.price;
        const isChosen = selected && currentItem && Number(currentItem.variantIndex) === idx;
        return `<button type="button" onclick="pilihTxItemMenu('${safeId}', ${idx})" style="padding:6px 10px; background:${isChosen ? '#ea580c' : '#fff7ed'}; color:${isChosen ? '#fff' : '#9a3412'}; border:1px solid #fdba74; border-radius:6px; font-size:0.78rem;">${txEscapeHtml(v.name)} — ${rupiah(vp)}</button>`;
      }).join('');
      return `
        <div style="padding:10px 12px; border-bottom:1px solid #f3f4f6; background:${selected ? '#fff7ed' : '#fff'};">
          <div style="display:flex; justify-content:space-between; gap:8px; align-items:baseline;">
            <span style="font-weight:600; font-size:0.88rem; color:#1f2937;">${txEscapeHtml(m.name)}</span>
            <span style="font-size:0.7rem; color:#6b7280;">${txEscapeHtml(subcat)}</span>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">${variantBtns}</div>
        </div>
      `;
    }

    const price = isOnline ? (m.onlinePrice ?? m.price) : m.price;
    return `
      <button type="button" onclick="pilihTxItemMenu('${safeId}')" style="display:flex; justify-content:space-between; align-items:center; gap:8px; width:100%; text-align:left; padding:10px 12px; background:${selected ? '#fff7ed' : '#fff'}; border:none; border-bottom:1px solid #f3f4f6; border-radius:0; font-size:0.88rem; color:#1f2937;">
        <span style="min-width:0;">
          <span style="font-weight:600; display:block; word-break:break-word;">${txEscapeHtml(m.name)}</span>
          <span style="font-size:0.7rem; color:#6b7280;">${txEscapeHtml(subcat)}</span>
        </span>
        <span style="color:#ea580c; font-weight:700; font-size:0.8rem; white-space:nowrap;">${rupiah(price)}</span>
      </button>
    `;
  }).join('');
};

window.pilihTxItemMenu = (menuId, variantIndex) => {
  if (txPickerItemIndex === null) return;
  const menu = menus.find(m => String(m.id) === String(menuId));
  if (!menu || !editingTxItems[txPickerItemIndex]) return;
  const oldItem = editingTxItems[txPickerItemIndex];
  editingTxItems[txPickerItemIndex] = buildTxItemFromMenu(menu, oldItem, variantIndex);
  closeTxItemPicker();
  renderEditTxItems();
  hitungTotalEditTx();
};

// ===== Tambah menu baru langsung dari form Edit Transaksi =====

window.updateTxEditNewMenuCategories = () => {
  const groupEl = document.getElementById('tx-edit-new-menu-group');
  const catSel = document.getElementById('tx-edit-new-menu-category');
  if (!catSel) return;
  const group = groupEl && groupEl.value === 'Minuman' ? 'Minuman' : 'Makanan';
  const seen = new Set();
  const names = [];
  const sourceCats = Array.isArray(menuCategories) ? menuCategories : [];
  sourceCats.forEach(c => {
    if (!c || !c.name) return;
    const grp = String(c.group || '').trim().toLowerCase();
    if (grp && grp !== group.toLowerCase()) return;
    const key = String(c.name).trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(key);
  });
  catSel.innerHTML = `<option value="">-- Tanpa jenis (${group}) --</option>` +
    names.map(n => `<option value="${txEscapeHtml(n)}">${txEscapeHtml(n)}</option>`).join('');
};

window.openTxEditNewMenuForm = () => {
  const form = document.getElementById('tx-edit-new-menu-form');
  if (!form) return;
  const groupEl = document.getElementById('tx-edit-new-menu-group');
  const nameInput = document.getElementById('tx-edit-new-menu-name');
  const priceInput = document.getElementById('tx-edit-new-menu-price');
  if (groupEl) groupEl.value = 'Makanan';
  if (nameInput) nameInput.value = '';
  if (priceInput) priceInput.value = '';
  updateTxEditNewMenuCategories();
  form.style.display = 'block';
  const btn = document.getElementById('tx-edit-new-menu-btn');
  if (btn) btn.style.display = 'none';
  if (nameInput && nameInput.focus) nameInput.focus();
};

window.closeTxEditNewMenuForm = () => {
  const form = document.getElementById('tx-edit-new-menu-form');
  if (form) form.style.display = 'none';
  const btn = document.getElementById('tx-edit-new-menu-btn');
  if (btn) btn.style.display = 'block';
  const nameInput = document.getElementById('tx-edit-new-menu-name');
  const priceInput = document.getElementById('tx-edit-new-menu-price');
  if (nameInput) nameInput.value = '';
  if (priceInput) priceInput.value = '';
};

window.simpanTxEditNewMenu = async () => {
  try {
    const nameEl = document.getElementById('tx-edit-new-menu-name');
    const priceEl = document.getElementById('tx-edit-new-menu-price');
    const catEl = document.getElementById('tx-edit-new-menu-category');
    const groupEl = document.getElementById('tx-edit-new-menu-group');
    const name = (nameEl ? nameEl.value : '').trim();
    const price = Number((priceEl ? priceEl.value : '').trim());
    if (!name) return alert('Nama menu tidak boleh kosong!');
    if (!isFinite(price) || price <= 0) return alert('Masukkan harga menu yang valid!');

    const group = groupEl && groupEl.value === 'Minuman' ? 'Minuman' : 'Makanan';
    const subcat = (catEl ? catEl.value : '').trim();
    const category = subcat ? [group, subcat] : [group];
    const menuData = { name, category, price };

    const docRef = await addDoc(collection(db, "menus"), menuData);
    const newMenu = { id: docRef.id, ...menuData };
    if (!menus.some(m => String(m.id) === String(newMenu.id))) {
      menus.push(newMenu);
    }
    closeTxEditNewMenuForm();
    syncEditTxItemsFromDOM();
    editingTxItems.push(buildTxItemFromMenu(newMenu, null));
    fillEditTxAddMenuOptions();
    renderEditTxItems();
    hitungTotalEditTx();
    alert(`✅ Menu ${name} berhasil ditambahkan!`);
  } catch (err) {
    console.error('Error tambah menu cepat:', err);
    alert('Gagal menambah menu: ' + err.message);
  }
};

window.tambahItemEditTx = () => {
  const sel = document.getElementById('tx-edit-add-menu');
  const menuId = sel ? sel.value : '';
  const menu = menus.find(m => String(m.id) === String(menuId));
  if (!menu) return alert('Pilih menu yang akan ditambahkan!');
  syncEditTxItemsFromDOM();
  editingTxItems.push(buildTxItemFromMenu(menu, null));
  renderEditTxItems();
  hitungTotalEditTx();
};

window.hapusItemEditTx = (index) => {
  syncEditTxItemsFromDOM();
  editingTxItems.splice(index, 1);
  renderEditTxItems();
  hitungTotalEditTx();
};

window.simpanEditTransaksi = async () => {
  try {
    if (!editingTxId) return;
    syncEditTxItemsFromDOM();
    if (editingTxItems.length === 0) return alert('Minimal harus ada 1 item menu!');

    for (const it of editingTxItems) {
      if (!it.name) return alert('Nama menu tidak boleh kosong!');
      if (!(Number(it.qty) >= 1)) return alert(`Qty untuk ${it.name} minimal 1!`);
      if (!(Number(it.price) >= 0)) return alert(`Harga untuk ${it.name} tidak valid!`);
    }

    const date = (document.getElementById('tx-edit-date')?.value || '').trim();
    const timeRaw = (document.getElementById('tx-edit-time')?.value || '').trim();
    if (!date || !timeRaw) return alert('Tanggal dan jam wajib diisi!');
    const timeDisplay = timeRaw.replace(':', '.');
    const channel = document.getElementById('tx-edit-channel')?.value || 'Offline';
    const customerName = (document.getElementById('tx-edit-customer-name')?.value || '').trim() || 'Umum';
    const customerId = (document.getElementById('tx-edit-customer-id')?.value || '').trim() || null;
    const payment = (document.getElementById('tx-edit-payment')?.value || '').trim() || 'Tunai';
    const totalVal = Number(document.getElementById('tx-edit-total')?.value);
    const total = isFinite(totalVal) && totalVal >= 0 ? totalVal : 0;

    const items = editingTxItems.map(it => {
      const clean = JSON.parse(JSON.stringify(it));
      clean.price = Number(clean.price) || 0;
      clean.qty = Math.max(1, parseInt(clean.qty, 10) || 1);
      return clean;
    });
    const itemsText = items.map(it => `${it.name}${it.variantName ? ' (' + it.variantName + ')' : ''} (${it.qty}x)`).join(', ');

    let timestamp = new Date(`${date}T${timeRaw}:00`).getTime();
    if (!isFinite(timestamp)) {
      const old = transactions.find(x => x.id === editingTxId);
      timestamp = old && old.timestamp ? old.timestamp : Date.now();
    }

    await updateDoc(doc(db, "transactions", editingTxId), {
      date,
      time: timeDisplay,
      timestamp,
      channel,
      customerId,
      customerName,
      paymentMethod: payment,
      deliveryApp: channel === 'Online' ? payment : null,
      items,
      itemsText,
      total
    });

    alert('✅ Transaksi berhasil diupdate!');
    closeEditTransaksi();
    renderLaporan();
  } catch (err) {
    console.error('Error update transaksi:', err);
    alert('Gagal update transaksi: ' + err.message);
  }
};

window.hapusTransaksi = async (id) => {
  try {
    if (!id) return;
    const t = transactions.find(x => x.id === id);
    const label = t ? `${t.date || ''} ${t.time || ''} - ${t.customerName || 'Umum'} (${rupiah(t.total || 0)})` : 'ini';
    if (!confirm(`Hapus transaksi ${label}?\n\nData transaksi akan dihapus permanen dan tidak bisa dikembalikan.`)) return;

    await deleteDoc(doc(db, "transactions", id));
    expandedDetailIds.delete(id);
    alert('🗑️ Transaksi berhasil dihapus!');
    if (editingTxId === id) closeEditTransaksi();
    renderLaporan();
  } catch (err) {
    console.error('Error hapus transaksi:', err);
    alert('Gagal hapus transaksi: ' + err.message);
  }
};

window.hapusTransaksiEdit = async () => {
  return hapusTransaksi(editingTxId);
};

window.exportExcel = () => {
  if (transactions.length === 0) return alert("Belum ada data transaksi untuk di-export!");
  let csv = "Tanggal,Jam,Jenis Order,Metode Pembayaran,Pelanggan,Detail Menu,Total (Rp)\n";
  transactions.forEach(t => {
    const paymentLabel = t.paymentMethod || t.deliveryApp || 'Tunai';
    csv += `"${t.date}","${t.time}","${t.channel}","${paymentLabel}","${t.customerName || 'Umum'}","${t.itemsText}",${t.total}\n`;
  });
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Laporan-Kasir-Winum-${todayStr}.csv`;
  a.click();
};

// ================= PELANGGAN & HARGA (TAB HARGA) =================

function renderCustomerList() {
  const el = document.getElementById('customer-list');
  if (!el) return;
  if (customers.length === 0) {
    el.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada pelanggan. Tambahkan pelanggan di atas.</p>`;
    return;
  }
  el.innerHTML = customers.map(c => `
    <div class="customer-list-item" style="${priceDirectCustomerId === c.id ? 'border-color:#16a34a; background:#f0fdf4;' : ''}">
      <div>
        <strong class="customer-name-link" onclick="gotoHargaCustomer('${c.id}')">${c.name}</strong>
      </div>
      <button class="customer-delete-btn" onclick="hapusPelanggan('${c.id}')">Hapus</button>
    </div>
  `).join('');
}

window.gotoHargaCustomer = (customerId) => {
  priceDirectCustomerId = customerId;
  const listView = document.getElementById('customer-list-view');
  const editorView = document.getElementById('customer-price-editor-view');
  if (listView) listView.style.display = 'none';
  if (editorView) editorView.style.display = 'block';
  priceCustomerCatFilter = 'all';
  priceCustomerSubcatFilter = '';
  renderPriceCustomerCatFilters();
  renderPriceList();
};

window.tutupEditorHargaPelanggan = () => {
  priceDirectCustomerId = null;
  const listView = document.getElementById('customer-list-view');
  const editorView = document.getElementById('customer-price-editor-view');
  if (editorView) editorView.style.display = 'none';
  if (listView) listView.style.display = 'block';
  renderCustomerList();
};

window.tambahPelanggan = async () => {
  const name = document.getElementById('new-customer-name').value.trim();
  if (!name) return alert("Masukkan nama pelanggan!");

  const snap = await getDocs(collection(db, "customers"));
  let maxNum = 0;
  snap.docs.forEach(d => {
    const data = d.data();
    if (data.customerId) {
      const match = data.customerId.match(/^WM(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  const newNum = maxNum + 1;
  const customerId = `WM${String(newNum).padStart(2, '0')}`;

  await addDoc(collection(db, "customers"), { name, customerId, createdAt: new Date().getTime() });
  document.getElementById('new-customer-name').value = "";
  alert("Pelanggan berhasil ditambahkan!");
};

window.hapusPelanggan = async (id) => {
  if (confirm("Hapus pelanggan ini? Semua harga custom juga akan dihapus.")) {
    await deleteDoc(doc(db, "customers", id));
    if (priceDirectCustomerId === id) {
      tutupEditorHargaPelanggan();
    }
    const cpSnap = await getDocs(query(collection(db, "customerPrices"), where("customerId", "==", id)));
    for (const d of cpSnap.docs) {
      await deleteDoc(doc(db, "customerPrices", d.id));
    }
  }
};

window.resetHargaCustomer = async (id) => {
  if (!confirm("Reset semua harga custom pelanggan ini ke harga default?")) return;
  const cpSnap = await getDocs(query(collection(db, "customerPrices"), where("customerId", "==", id)));
  for (const d of cpSnap.docs) {
    await deleteDoc(doc(db, "customerPrices", d.id));
  }
  renderCustomerList();
  renderPriceList();
  renderMenus();
  alert("Semua harga custom pelanggan berhasil direset ke harga default.");
};

window.resetHargaMenu = async (menuId, customerId, variantIdx) => {
  if (!confirm("Reset harga custom menu ini ke harga default?")) return;
  const cpSnap = await getDocs(query(collection(db, "customerPrices"), where("customerId", "==", customerId), where("menuId", "==", menuId)));
  for (const d of cpSnap.docs) {
    const data = d.data();
    if (variantIdx === null || variantIdx === undefined) {
      if (data.variantIdx === undefined || data.variantIdx === null) {
        await deleteDoc(doc(db, "customerPrices", d.id));
      }
    } else {
      if (data.variantIdx === variantIdx) {
        await deleteDoc(doc(db, "customerPrices", d.id));
      }
    }
  }
  renderPriceList();
  renderMenus();
  alert("Harga custom menu berhasil direset ke harga default.");
};

window.resetOnlinePrice = async (menuId, variantIdx) => {
  if (!confirm("Reset harga online menu ini ke harga default (sama dengan harga offline)?")) return;
  const menu = menus.find(m => m.id === menuId);
  if (!menu) return alert("Menu tidak ditemukan!");

  if (variantIdx !== null && variantIdx !== undefined && menu.hasVariant && menu.variants) {
    const updatedVariants = menu.variants.map((v, idx) => {
      if (idx !== variantIdx) return v;
      const { onlinePrice, ...rest } = v;
      return rest;
    });
    await updateDoc(doc(db, "menus", menuId), { variants: updatedVariants });
  } else {
    await updateDoc(doc(db, "menus", menuId), { onlinePrice: deleteField() });
  }

  renderBulkOnlinePriceList();
  renderMenus();
  if (selectedChannel === 'Online') {
    cart.forEach(item => {
      const m = menus.find(m => m.id === (item.baseMenuId || item.id));
      if (!m) return;
      if (item.variantIndex !== undefined && m.variants?.[item.variantIndex]) {
        item.price = m.variants[item.variantIndex].onlinePrice ?? m.variants[item.variantIndex].price;
      } else {
        item.price = m.onlinePrice ?? m.price;
      }
    });
    renderCart();
    hitungDiskonOnline();
  }
  alert("Harga online berhasil direset ke harga default (sama dengan harga offline).");
};

window.renderPriceCustomerCatFilters = () => {
  const container = document.getElementById('pc-subcat-filters');
  if (!container) return;
  const mainCat = priceCustomerCatFilter === 'all' ? '' : priceCustomerCatFilter;
  const subcats = [...new Set(menuCategories.filter(c => !mainCat || c.group === mainCat).map(c => c.name))];
  let html = `<button type="button" class="subcat-chip ${priceCustomerSubcatFilter === '' ? 'active' : ''}" onclick="setPriceCustomerSubcat('', this)">Semua</button>`;
  subcats.forEach(s => {
    html += `<button type="button" class="subcat-chip ${priceCustomerSubcatFilter === s ? 'active' : ''}" onclick="setPriceCustomerSubcat('${String(s).replace(/'/g, "\\'")}', this)">${String(s)}</button>`;
  });
  container.innerHTML = html;
  container.style.display = subcats.length > 0 ? 'flex' : 'none';
};

window.setPriceCustomerCat = (cat, btn) => {
  priceCustomerCatFilter = cat;
  priceCustomerSubcatFilter = '';
  document.querySelectorAll('#pc-filter-all, #pc-filter-makanan, #pc-filter-minuman').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderPriceCustomerCatFilters();
  renderPriceList();
};

window.setPriceCustomerSubcat = (s, btn) => {
  priceCustomerSubcatFilter = s;
  document.querySelectorAll('#pc-subcat-filters .subcat-chip').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderPriceList();
};

function renderCustomerDropdown() {
  const el = document.getElementById('customer-dropdown-items');
  if (!el) return;
  if (customers.length === 0) {
    el.innerHTML = `<div style="padding:8px 12px; color:#9ca3af; font-size:0.8rem;">Belum ada pelanggan. Tambah via tab Harga.</div>`;
    return;
  }
  el.innerHTML = customers.map(c => `
    <div class="customer-dropdown-item ${selectedCustomerId === c.id ? 'selected' : ''}" onclick="event.stopPropagation(); pilihPelanggan('${c.id}', '${c.name}')" style="pointer-events:auto;">
      <span style="pointer-events:none;">${c.name}</span>
      ${selectedCustomerId === c.id ? '<span style="color:#16a34a; pointer-events:none;">✓ Aktif</span>' : ''}
    </div>
  `).join('');
}

window.toggleCustomerDropdown = (btn, e) => {
  try {
    if (e) e.stopPropagation();
    const list = document.getElementById('customer-dropdown-list');
    if (!list) return;
    const isHidden = list.style.display === 'none' || list.style.display === '';
    document.querySelectorAll('.menu-dropdown-overlay').forEach(o => o.style.display = 'none');
    document.querySelectorAll('.menu-category-toggle').forEach(t => t.classList.remove('open'));
    renderCustomerDropdown();
    if (isHidden) {
      list.style.setProperty('display', 'block', 'important');
    } else {
      list.style.setProperty('display', 'none', 'important');
    }
  } catch (e) {
    console.error('toggleCustomerDropdown error:', e);
  }
};

window.pilihPelanggan = (id, name) => {
  selectedCustomerId = id;
  hitungUlangHargaCart(id);
  selectedCustomerName = name;
  document.getElementById('selected-customer-display').textContent = name;
  document.getElementById('customer-dropdown-list').style.display = 'none';
  renderCustomerDropdown();
  renderMenus();
};

window.resetCustomer = () => {
  selectedCustomerId = null;
  selectedCustomerName = null;
  document.getElementById('selected-customer-display').textContent = 'Belum dipilih';
  document.getElementById('customer-dropdown-list').style.display = 'none';
  hitungUlangHargaCart(null);
  renderCustomerDropdown();
  renderMenus();
};

window.renderPriceList = () => {
  const listEl = document.getElementById('price-list');
  const labelName = document.getElementById('price-customer-label-name');
  if (!listEl || !priceDirectCustomerId) return;

  const customer = customers.find(c => c.id === priceDirectCustomerId);
  if (!customer) {
    listEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Pelanggan tidak ditemukan.</p>`;
    return;
  }
  if (labelName) labelName.textContent = customer.name;

  const customerPriceMap = {};
  customerPrices.filter(p => p.customerId === priceDirectCustomerId).forEach(p => {
    const key = (p.variantIdx !== undefined && p.variantIdx !== null) ? `${p.menuId}::${p.variantIdx}` : p.menuId;
    customerPriceMap[key] = p.price;
  });

  let html = '';
  menus.forEach(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    if (priceCustomerCatFilter !== 'all' && getMainCat(cats) !== priceCustomerCatFilter) return;
    if (priceCustomerSubcatFilter !== '') {
      const subCat = cats[1] || 'Lainnya';
      if (subCat !== priceCustomerSubcatFilter) return;
    }
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;

    if (hasVariants) {
      const variantRows = m.variants.map((v, idx) => {
        const key = `${m.id}::${idx}`;
        const customPrice = customerPriceMap[key];
        const hasCustom = customPrice !== undefined;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; border:1px solid #f3f4f6; border-radius:6px; background:#fafafa;">
            <div style="flex:1; min-width:0;">
              <div style="font-size:0.8rem; color:#374151; font-weight:600;">${v.name}</div>
              <div style="font-size:0.7rem; color:#6b7280;">Offline: ${rupiah(v.price)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:4px;">
              <div style="font-size:0.8rem; color:${hasCustom ? '#16a34a' : '#9ca3af'};">
                ${hasCustom ? rupiah(customPrice) : 'Belum diatur'}
              </div>
              <button class="btn-danger" style="padding:4px 8px; font-size:0.75rem;" onclick="event.stopPropagation(); editMenuPrice('${m.id}', '${priceDirectCustomerId}', ${v.price}, ${hasCustom ? customPrice : 0}, ${idx})">Edit</button>
              ${hasCustom ? `<button class="btn-danger" style="padding:4px 8px; font-size:0.7rem; background:#fef3c7; color:#92400e;" onclick="event.stopPropagation(); resetHargaMenu('${m.id}', '${priceDirectCustomerId}', ${idx})">Reset</button>` : ''}
            </div>
          </div>
        `;
      }).join('');

      html += `
        <div style="display:flex; flex-direction:column; gap:6px; padding:10px 10px; border:1px solid #e5e7eb; border-radius:8px; background:#fff;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="flex:1; min-width:0;">
              <div style="font-weight:700; font-size:0.9rem; color:#1f2937;">${m.name}</div>
              <div style="font-size:0.75rem; color:#6b7280;">${m.variants.length} varian • atur harga per varian</div>
            </div>
            <div style="font-size:0.75rem; color:#9ca3af; white-space:nowrap;">Varian</div>
          </div>
          <div style="display:flex; flex-direction:column; gap:4px;">
            ${variantRows}
          </div>
        </div>
      `;
    } else {
      const defaultPrice = m.price;
      const customPrice = customerPriceMap[m.id];
      const hasCustom = customPrice !== undefined;
      html += `
        <div class="price-list-item">
          <div class="price-info">
            <div class="price-name">${m.name}</div>
            <div class="price-category">${Array.isArray(m.category) ? m.category.join(', ') : (m.category || 'Makanan')}</div>
            <div style="font-size:0.8rem; color:#6b7280; margin-top:2px;">Harga Default: ${rupiah(defaultPrice)}</div>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
            <div style="font-size:0.8rem; color:${hasCustom ? '#16a34a' : '#9ca3af'};">${hasCustom ? rupiah(customPrice) : 'Belum diatur'}</div>
            <button class="btn-danger" style="padding:6px 10px; font-size:0.8rem;" onclick="event.stopPropagation(); editMenuPrice('${m.id}', '${priceDirectCustomerId}', ${defaultPrice}, ${hasCustom ? customPrice : 0})">Edit</button>
            ${hasCustom ? `<button class="btn-danger" style="padding:4px 8px; font-size:0.7rem; background:#fef3c7; color:#92400e;" onclick="event.stopPropagation(); resetHargaMenu('${m.id}', '${priceDirectCustomerId}', null)">Reset</button>` : ''}
          </div>
        </div>
      `;
    }
  });

  listEl.innerHTML = html;
};

// ================= HARGA ONLINE MASSAL (TAB HARGA) =================

window.setBulkPriceCat = (cat, btn) => {
  bulkPriceCatFilter = cat;
  bulkPriceSubcatFilter = '';
  document.querySelectorAll('#harga-section-online .subcat-chip').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderBulkPriceSubcatFilters();
  renderBulkOnlinePriceList();
};

window.renderBulkPriceSubcatFilters = () => {
  const container = document.getElementById('bp-subcat-filters');
  if (!container) return;
  const mainCat = bulkPriceCatFilter === 'all' ? '' : bulkPriceCatFilter;
  const subcats = [...new Set(menuCategories.filter(c => !mainCat || c.group === mainCat).map(c => c.name))];
  let html = `<button type="button" class="subcat-chip ${bulkPriceSubcatFilter === '' ? 'active' : ''}" onclick="setBulkPriceSubcat('', this)">Semua</button>`;
  subcats.forEach(s => {
    html += `<button type="button" class="subcat-chip ${bulkPriceSubcatFilter === s ? 'active' : ''}" onclick="setBulkPriceSubcat('${String(s).replace(/'/g, "\\'")}', this)">${String(s)}</button>`;
  });
  container.innerHTML = html;
  container.style.display = subcats.length > 0 ? 'flex' : 'none';
};

window.setBulkPriceSubcat = (s, btn) => {
  bulkPriceSubcatFilter = s;
  document.querySelectorAll('#bp-subcat-filters .subcat-chip').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderBulkOnlinePriceList();
};

window.renderBulkOnlinePriceList = () => {
  const listEl = document.getElementById('bulk-online-price-list');
  const search = (document.getElementById('bulk-price-search')?.value || '').toLowerCase();
  if (!listEl) return;

  const filtered = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    if (bulkPriceCatFilter !== 'all' && getMainCat(cats) !== bulkPriceCatFilter) return false;
    if (bulkPriceSubcatFilter !== '') {
      const subCat = cats[1] || 'Lainnya';
      if (subCat !== bulkPriceSubcatFilter) return false;
    }
    return m.name.toLowerCase().includes(search);
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Tidak ada menu.</p>`;
    return;
  }

  let html = '';
  filtered.forEach(m => {
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;

    if (hasVariants) {
      html += `
        <div style="display:flex; flex-direction:column; gap:6px; padding:10px 10px; border:1px solid #e5e7eb; border-radius:8px; background:#fff;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="flex:1; min-width:0;">
              <div style="font-weight:700; font-size:0.9rem; color:#1f2937;">${m.name}</div>
              <div style="font-size:0.75rem; color:#6b7280;">${m.variants.length} varian • atur harga online per varian</div>
            </div>
            <div style="font-size:0.75rem; color:#9ca3af; white-space:nowrap;">Varian</div>
          </div>
          <div style="display:flex; flex-direction:column; gap:4px;">
            ${m.variants.map((v, idx) => {
              const hasCustom = v.onlinePrice !== undefined && v.onlinePrice !== null && v.onlinePrice !== v.price;
              return `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; border:1px solid #f3f4f6; border-radius:6px; background:#fafafa;">
                  <div style="flex:1; min-width:0;">
                    <div style="font-size:0.8rem; color:#374151; font-weight:600;">${v.name}</div>
                    <div style="font-size:0.7rem; color:#6b7280;">Offline: <b>${rupiah(v.price)}</b></div>
                  </div>
                  <div style="display:flex; align-items:center; gap:4px;">
                    <div style="font-size:0.8rem; color:${hasCustom ? '#16a34a' : '#9ca3af'};">
                      ${hasCustom ? rupiah(v.onlinePrice) : 'Belum diatur'}
                    </div>
                    <button class="btn-danger" style="padding:4px 8px; font-size:0.75rem;" onclick="event.stopPropagation(); editMenuPrice('${m.id}', '', ${v.price}, ${hasCustom ? v.onlinePrice : 0}, ${idx}, 'online')">Edit</button>
                    ${hasCustom ? `<button class="btn-danger" style="padding:4px 8px; font-size:0.7rem; background:#fef3c7; color:#92400e;" onclick="event.stopPropagation(); resetOnlinePrice('${m.id}', ${idx})">Reset</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      const hasCustom = m.onlinePrice !== undefined && m.onlinePrice !== null && m.onlinePrice !== m.price;
      html += `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border:1px solid #e5e7eb; border-radius:8px; background:#fff;">
          <div style="flex:1; min-width:0;">
            <div style="font-weight:600; font-size:0.85rem; color:#1f2937;">${m.name}</div>
            <div style="font-size:0.75rem; color:#6b7280;">Harga Offline: <b>${rupiah(m.price)}</b></div>
          </div>
          <div style="display:flex; align-items:center; gap:4px;">
            <div style="font-size:0.8rem; color:${hasCustom ? '#16a34a' : '#9ca3af'};">
              ${hasCustom ? rupiah(m.onlinePrice) : 'Belum diatur'}
            </div>
            <button class="btn-danger" style="padding:6px 10px; font-size:0.8rem;" onclick="event.stopPropagation(); editMenuPrice('${m.id}', '', ${m.price}, ${hasCustom ? m.onlinePrice : 0}, null, 'online')">Edit</button>
            ${hasCustom ? `<button class="btn-danger" style="padding:4px 8px; font-size:0.7rem; background:#fef3c7; color:#92400e;" onclick="event.stopPropagation(); resetOnlinePrice('${m.id}', null)">Reset</button>` : ''}
          </div>
        </div>
      `;
    }
  });

  listEl.innerHTML = html;
};

window.simpanSemuaHargaOnline = async () => {
  const inputs = document.querySelectorAll('.bulk-online-input');
  const menuUpdates = new Map();

  inputs.forEach(inp => {
    const menuId = inp.dataset.menuId;
    const varIdxStr = inp.dataset.variantIdx;
    const offlinePrice = Number(inp.dataset.offlinePrice);
    const rawVal = inp.value.trim();
    const newPrice = rawVal === '' ? null : window.parseRupiahInput(rawVal);

    if (!menuUpdates.has(menuId)) menuUpdates.set(menuId, []);
    menuUpdates.get(menuId).push({ varIdxStr, offlinePrice, newPrice });
  });

  for (const [menuId, changes] of menuUpdates.entries()) {
    const menu = menus.find(m => m.id === menuId);
    if (!menu) continue;

    if (menu.hasVariant && menu.variants && menu.variants.length > 0 && changes[0].varIdxStr !== '') {
      let changed = false;
      const updatedVariants = menu.variants.map((v, idx) => {
        const ch = changes.find(c => Number(c.varIdxStr) === idx);
        if (!ch) return v;
        const oldOnline = v.onlinePrice ?? null;
        const nextOnline = (ch.newPrice && ch.newPrice > 0 && ch.newPrice !== v.price) ? ch.newPrice : null;
        if (oldOnline !== nextOnline) changed = true;
        if (nextOnline === null) {
          const { onlinePrice, ...rest } = v;
          return rest;
        }
        return { ...v, onlinePrice: nextOnline };
      });
      if (changed) {
        await updateDoc(doc(db, "menus", menuId), { variants: updatedVariants });
      }
    } else {
      const ch = changes[0];
      const oldOnline = menu.onlinePrice ?? null;
      const nextOnline = (ch.newPrice && ch.newPrice > 0 && ch.newPrice !== ch.offlinePrice) ? ch.newPrice : null;
      if (oldOnline !== nextOnline) {
        await updateDoc(doc(db, "menus", menuId), {
          onlinePrice: nextOnline === null ? deleteField() : nextOnline
        });
      }
    }
  }

  alert("✅ Semua perubahan harga Online berhasil disimpan!");
  renderBulkOnlinePriceList();
  renderMenus();
};

// ================= POPUP EDIT HARGA (KERANJANG & PELANGGAN) =================

window.editMenuPrice = (menuId, customerId, defaultPrice, currentCustomPrice, variantIdx = null, mode = 'customer') => {
  editingPriceMenuId = menuId;
  editingPriceCustomerId = customerId;
  editingPriceVariantIdx = variantIdx;
  editingPriceMode = mode;
  const input = document.getElementById('edit-price-input');
  input.value = '';
  input.placeholder = `Harga default: ${rupiah(defaultPrice)}`;

  const variantLabel = variantIdx !== null ? ` (Varian ke-${variantIdx + 1})` : '';
  const isOnline = mode === 'online';
  const langgananLabel = document.getElementById('edit-price-langganan-label');
  if (langgananLabel) {
    if (isOnline) {
      langgananLabel.textContent = `Harga Online saat ini${variantLabel}: ${currentCustomPrice ? rupiah(currentCustomPrice) : 'Belum diatur'}`;
      langgananLabel.style.color = currentCustomPrice ? '#16a34a' : '#9ca3af';
    } else {
      if (currentCustomPrice) {
        langgananLabel.textContent = `Harga Langganan saat ini${variantLabel}: ${rupiah(currentCustomPrice)}`;
        langgananLabel.style.color = '#16a34a';
      } else {
        langgananLabel.textContent = `Harga Langganan saat ini${variantLabel}: Belum diatur`;
        langgananLabel.style.color = '#9ca3af';
      }
    }
  }

  focusRupiahInput(input);
  document.getElementById('edit-price-popup').style.display = 'flex';
  document.getElementById('popup-backdrop').style.display = 'block';

  history.pushState({ editPricePopup: true }, '');

  setTimeout(() => {
    input.focus();
    adjustPopupPosition();
  }, 100);
};

window.openEditPrice = (cartId, currentPrice) => {
  editingCartId = cartId;
  const input = document.getElementById('edit-price-input');
  input.value = '';
  input.placeholder = `Harga saat ini: ${rupiah(currentPrice)}`;

  const langgananLabel = document.getElementById('edit-price-langganan-label');
  if (langgananLabel) {
    langgananLabel.textContent = '';
  }

  focusRupiahInput(input);
  document.getElementById('edit-price-popup').style.display = 'flex';
  document.getElementById('popup-backdrop').style.display = 'block';

  history.pushState({ editPricePopup: true }, '');

  setTimeout(() => {
    input.focus();
    adjustPopupPosition();
  }, 100);
};

// ================= DELIVERY APP MANAGEMENT =================

window.generateCustomerId = async () => {
  const snap = await getDocs(collection(db, "onlineCustomers"));
  let maxNum = 0;
  snap.docs.forEach(d => {
    const data = d.data();
    if (data.customerId) {
      const match = data.customerId.match(/^WM(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  nextCustomerNumber = maxNum + 1;
  const num = String(nextCustomerNumber).padStart(2, '0');
  return `WM${num}`;
};

function renderDeliveryAppList() {
  const el = document.getElementById('delivery-app-list');
  if (!el) return;
  if (deliveryApps.length === 0) {
    el.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada aplikasi delivery. Tambahkan di atas.</p>`;
    return;
  }
  el.innerHTML = deliveryApps.map(a => `
    <div class="customer-list-item">
      <div>
        <strong>${a.name}</strong>
        <div style="font-size:0.75rem; color:#6b7280;">${a.type || 'Pembayaran'}</div>
      </div>
      <button class="customer-delete-btn" onclick="hapusDeliveryApp('${a.id}')">Hapus</button>
    </div>
  `).join('');
}

window.tambahDeliveryApp = async () => {
  const name = document.getElementById('new-delivery-app-name').value.trim();
  const type = document.getElementById('new-delivery-app-type')?.value || 'Pembayaran';
  if (!name) return alert("Masukkan nama aplikasi delivery!");

  if (deliveryApps.find(a => a.name.toLowerCase() === name.toLowerCase())) {
    return alert("Aplikasi delivery sudah terdaftar!");
  }

  await addDoc(collection(db, "deliveryApps"), { name, type, createdAt: new Date().getTime() });
  document.getElementById('new-delivery-app-name').value = "";
  document.getElementById('new-delivery-app-type').value = "Pembayaran";
  alert("Aplikasi delivery berhasil ditambahkan!");
};

window.hapusDeliveryApp = async (id) => {
  if (confirm("Hapus aplikasi delivery ini?")) {
    await deleteDoc(doc(db, "deliveryApps", id));
  }
};

function renderDeliveryAppDropdown() {
  const el = document.getElementById('online-delivery-app');
  if (!el) return;
  const currentValue = el.value;
  const tokoOnlineApps = deliveryApps.filter(a => a.type === 'Toko Online');
  if (tokoOnlineApps.length === 0) {
    el.innerHTML = `<option value="">-- Belum ada aplikasi toko online --</option>`;
    el.value = '';
    return;
  }
  el.innerHTML = '<option value="">-- Pilih Aplikasi Delivery --</option>' +
    tokoOnlineApps.map(a => `<option value="${a.name}">${a.name}</option>`).join('');
  if (tokoOnlineApps.find(a => a.name === currentValue)) {
    el.value = currentValue;
  }
}

function renderOfflinePaymentDropdown() {
  const el = document.getElementById('offline-payment-method');
  if (!el) return;
  const pembayaranApps = deliveryApps.filter(a => a.type === 'Pembayaran');
  let html = '<option value="Tunai">Tunai</option>';
  if (pembayaranApps.length > 0) {
    html += pembayaranApps.map(a => `<option value="${a.name}">${a.name}</option>`).join('');
  }
  el.innerHTML = html;
  el.value = 'Tunai';
}

window.tambahPengeluaran = async (subtab = 'lain') => {
  const namaInput = subtab === 'barang' ? document.getElementById('pengeluaran-barang-nama') : document.getElementById('pengeluaran-nama');
  const nama = namaInput?.value.trim() || '';
  if (!nama) return alert("Isi nama biaya!");

  // Daftar master pengeluaran (barang & bahan / biaya lainnya) tidak memakai nominal.
  // Nominal diisi saat mencatat transaksi pengeluaran lewat tombol "+ Biaya Pengeluaran".
  await addDoc(collection(db, "pengeluaran"), { nama, nominal: 0, subtab, timestamp: new Date().getTime() });
  if (subtab === 'barang') {
    document.getElementById('pengeluaran-barang-nama').value = "";
  } else {
    document.getElementById('pengeluaran-nama').value = "";
  }
};

window.hapusPengeluaran = async (id) => {
  if (!id) return;
  if (!confirm("Hapus pengeluaran ini?")) return;
  await deleteDoc(doc(db, "pengeluaran", id));
  expandedDetailIds.delete(id);
  const popup = document.getElementById('pengeluaran-master-edit-popup');
  const editId = document.getElementById('pengeluaran-master-edit-id');
  if (popup && !popup.classList.contains('popup-hidden') && editId && editId.value === id) {
    closeEditPengeluaranMaster();
  }
  renderPengeluaran();
  renderLaporan();
};

// ================= EDIT / HAPUS REKAP PENGELUARAN =================

function pengeluaranDateTimeParts(ts) {
  const d = ts ? new Date(ts) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return { date: `${y}-${m}-${day}`, time: `${hh}:${mm}` };
}

function parsePengeluaranTimestamp(date, time, fallback) {
  if (!date || !time) return { ok: false, timestamp: fallback || Date.now() };
  const ts = new Date(`${date}T${time}:00`).getTime();
  if (!isFinite(ts)) return { ok: false, timestamp: fallback || Date.now() };
  return { ok: true, timestamp: ts };
}

// --- Edit pengeluaran di tab Rekap (koleksi trans_pengeluaran) ---

window.openEditPengeluaranRekap = (id) => {
  const p = transPengeluaranList.find(x => x.id === id);
  if (!p) return alert('Pengeluaran tidak ditemukan!');
  const popup = document.getElementById('pengeluaran-edit-popup');
  if (!popup) return;

  const setVal = (elId, val) => {
    const el = document.getElementById(elId);
    if (el) el.value = val == null ? '' : val;
  };
  const dt = pengeluaranDateTimeParts(p.timestamp);
  setVal('pengeluaran-edit-id', p.id);
  setVal('pengeluaran-edit-subtab', p.subtab === 'lain' ? 'lain' : 'barang');
  setVal('pengeluaran-edit-nama', p.nama || '');
  setVal('pengeluaran-edit-nominal', Number(p.nominal) || 0);
  setVal('pengeluaran-edit-date', dt.date);
  setVal('pengeluaran-edit-time', dt.time);

  closePengeluaranEditNewForm();
  popup.classList.remove('popup-hidden');
};

window.closeEditPengeluaranRekap = () => {
  const popup = document.getElementById('pengeluaran-edit-popup');
  if (popup) popup.classList.add('popup-hidden');
  closePengeluaranEditNewForm();
};

window.simpanEditPengeluaranRekap = async () => {
  try {
    const id = document.getElementById('pengeluaran-edit-id')?.value || '';
    if (!id) return;
    const old = transPengeluaranList.find(x => x.id === id);
    if (!old) return alert('Pengeluaran tidak ditemukan!');

    const nama = (document.getElementById('pengeluaran-edit-nama')?.value || '').trim();
    const nominal = Number(document.getElementById('pengeluaran-edit-nominal')?.value);
    const subtabInput = document.getElementById('pengeluaran-edit-subtab')?.value;
    const jenis = subtabInput === 'lain' ? 'lain' : (subtabInput === 'barang' ? 'barang' : (old.subtab === 'lain' ? 'lain' : 'barang'));
    const date = (document.getElementById('pengeluaran-edit-date')?.value || '').trim();
    const time = (document.getElementById('pengeluaran-edit-time')?.value || '').trim();

    if (!nama) return alert('Nama pengeluaran tidak boleh kosong!');
    if (!isFinite(nominal) || nominal <= 0) return alert('Masukkan nominal yang valid!');
    const parsed = parsePengeluaranTimestamp(date, time, old.timestamp);
    if (!parsed.ok) return alert('Tanggal dan jam wajib diisi!');

    await updateDoc(doc(db, "trans_pengeluaran", id), {
      nama,
      nominal,
      subtab: jenis,
      timestamp: parsed.timestamp
    });

    alert('✅ Pengeluaran berhasil diupdate!');
    closeEditPengeluaranRekap();
    renderLaporan();
  } catch (err) {
    console.error('Error update pengeluaran:', err);
    alert('Gagal update pengeluaran: ' + err.message);
  }
};

window.hapusPengeluaranRekap = async (id) => {
  try {
    if (!id) return;
    const p = transPengeluaranList.find(x => x.id === id);
    const label = p ? `${p.nama || 'Pengeluaran'} (${rupiah(p.nominal || 0)})` : 'ini';
    if (!confirm(`Hapus pengeluaran ${label}?\n\nData pengeluaran akan dihapus permanen dan tidak bisa dikembalikan.`)) return;

    await deleteDoc(doc(db, "trans_pengeluaran", id));
    expandedDetailIds.delete(id);
    alert('🗑️ Pengeluaran berhasil dihapus!');

    const popup = document.getElementById('pengeluaran-edit-popup');
    const editId = document.getElementById('pengeluaran-edit-id');
    if (popup && !popup.classList.contains('popup-hidden') && editId && editId.value === id) {
      closeEditPengeluaranRekap();
    }
    renderLaporan();
  } catch (err) {
    console.error('Error hapus pengeluaran:', err);
    alert('Gagal hapus pengeluaran: ' + err.message);
  }
};

window.hapusPengeluaranRekapDariPopup = () => {
  const id = document.getElementById('pengeluaran-edit-id')?.value || '';
  if (id) hapusPengeluaranRekap(id);
};

// --- Edit data master pengeluaran di tab Pengeluaran (koleksi pengeluaran) ---

window.openEditPengeluaranMaster = (id) => {
  const p = pengeluaranList.find(x => x.id === id);
  if (!p) return alert('Data pengeluaran tidak ditemukan!');
  const popup = document.getElementById('pengeluaran-master-edit-popup');
  if (!popup) return;

  const setVal = (elId, val) => {
    const el = document.getElementById(elId);
    if (el) el.value = val == null ? '' : val;
  };
  const dt = pengeluaranDateTimeParts(p.timestamp);
  const jenis = p.subtab === 'barang' ? 'barang' : 'lain';
  setVal('pengeluaran-master-edit-id', p.id);
  setVal('pengeluaran-master-edit-jenis', jenis);
  setVal('pengeluaran-master-edit-nama', p.nama || '');
  setVal('pengeluaran-master-edit-date', dt.date);
  setVal('pengeluaran-master-edit-time', dt.time);

  popup.classList.remove('popup-hidden');
};

window.closeEditPengeluaranMaster = () => {
  const popup = document.getElementById('pengeluaran-master-edit-popup');
  if (popup) popup.classList.add('popup-hidden');
};

window.simpanEditPengeluaranMaster = async () => {
  try {
    const id = document.getElementById('pengeluaran-master-edit-id')?.value || '';
    if (!id) return;
    const old = pengeluaranList.find(x => x.id === id);
    if (!old) return alert('Data pengeluaran tidak ditemukan!');

    const nama = (document.getElementById('pengeluaran-master-edit-nama')?.value || '').trim();
    const jenis = document.getElementById('pengeluaran-master-edit-jenis')?.value === 'barang' ? 'barang' : 'lain';
    const date = (document.getElementById('pengeluaran-master-edit-date')?.value || '').trim();
    const time = (document.getElementById('pengeluaran-master-edit-time')?.value || '').trim();

    if (!nama) return alert('Nama tidak boleh kosong!');
    const parsed = parsePengeluaranTimestamp(date, time, old.timestamp);
    if (!parsed.ok) return alert('Tanggal dan jam wajib diisi!');

    // Master pengeluaran tidak memakai nominal (nominal diisi saat transaksi pengeluaran).
    await updateDoc(doc(db, "pengeluaran", id), {
      nama,
      nominal: 0,
      subtab: jenis,
      timestamp: parsed.timestamp
    });

    alert('✅ Data pengeluaran berhasil diupdate!');
    closeEditPengeluaranMaster();
    renderPengeluaran();
    renderLaporan();
  } catch (err) {
    console.error('Error update data pengeluaran:', err);
    alert('Gagal update data pengeluaran: ' + err.message);
  }
};

window.hapusPengeluaranDariMasterPopup = () => {
  const id = document.getElementById('pengeluaran-master-edit-id')?.value || '';
  if (id) hapusPengeluaran(id);
};

let selectedBiayaPengeluaranItems = [];
let biayaPengeluaranSelectSubtab = 'barang';
let biayaPengeluaranSelectMode = 'tambah'; // 'tambah' | 'edit-rekap'

window.openBiayaPengeluaranPopup = () => {
  const btn = document.getElementById('biaya-pengeluaran-item');
  if (!btn) return;
  btn.textContent = 'Pilih Barang & Bahan';
  selectedBiayaPengeluaranItems = [];
  renderSelectedBiayaPengeluaranItems();
  closeBiayaPengeluaranNewForm();
  document.getElementById('biaya-pengeluaran-popup').classList.remove('popup-hidden');
};

window.openBiayaPengeluaranSelectPopup = () => {
  biayaPengeluaranSelectMode = 'tambah';
  biayaPengeluaranSelectSubtab = 'barang';
  selectedBiayaPengeluaranItems = [];
  renderSelectedBiayaPengeluaranItems();
  document.getElementById('biaya-pengeluaran-search').value = '';
  updateBiayaPengeluaranSelectTabButtons();
  renderBiayaPengeluaranSelectList();
  document.getElementById('biaya-pengeluaran-select-popup').classList.remove('popup-hidden');
};

// Dipakai tombol "Ubah" pada form Edit Pengeluaran di Rekap.
// Memakai panel yang sama dengan tombol "Pilih Barang & Bahan" di Tambah Biaya Pengeluaran.
window.openPengeluaranRekapItemPicker = () => {
  const namaEl = document.getElementById('pengeluaran-edit-nama');
  const currentNama = (namaEl ? namaEl.value : '').trim();
  const subtabEl = document.getElementById('pengeluaran-edit-subtab');
  const currentSubtab = subtabEl && subtabEl.value === 'lain' ? 'lain' : 'barang';

  biayaPengeluaranSelectMode = 'edit-rekap';
  biayaPengeluaranSelectSubtab = currentSubtab;

  const match = pengeluaranList.find(p =>
    (p.subtab || 'lain') === currentSubtab &&
    String(p.nama || '').trim().toLowerCase() === currentNama.toLowerCase()
  );
  selectedBiayaPengeluaranItems = match
    ? [{ id: match.id, nama: match.nama, nominal: 0, subtab: currentSubtab }]
    : [];

  const searchEl = document.getElementById('biaya-pengeluaran-search');
  if (searchEl) searchEl.value = '';
  updateBiayaPengeluaranSelectTabButtons();
  renderBiayaPengeluaranSelectList();
  const popup = document.getElementById('biaya-pengeluaran-select-popup');
  if (popup) popup.classList.remove('popup-hidden');
};

window.switchBiayaPengeluaranSelectTab = (sub) => {
  biayaPengeluaranSelectSubtab = sub;
  if (biayaPengeluaranSelectMode === 'edit-rekap') {
    selectedBiayaPengeluaranItems = [];
  }
  updateBiayaPengeluaranSelectTabButtons();
  renderBiayaPengeluaranSelectList();
};

window.updateBiayaPengeluaranSelectTabButtons = () => {
  const btnBarang = document.getElementById('biaya-pengeluaran-select-tab-barang');
  const btnLain = document.getElementById('biaya-pengeluaran-select-tab-lain');
  if (!btnBarang || !btnLain) return;
  if (biayaPengeluaranSelectSubtab === 'barang') {
    btnBarang.className = 'sub-tab-btn active';
    btnBarang.style.borderBottom = '3px solid #ea580c';
    btnBarang.style.background = '#fff';
    btnBarang.style.color = '#ea580c';
    btnBarang.style.fontWeight = '600';
    btnLain.className = 'sub-tab-btn';
    btnLain.style.borderBottom = '3px solid transparent';
    btnLain.style.background = '#f3f4f6';
    btnLain.style.color = '#6b7280';
    btnLain.style.fontWeight = 'normal';
  } else {
    btnLain.className = 'sub-tab-btn active';
    btnLain.style.borderBottom = '3px solid #ea580c';
    btnLain.style.background = '#fff';
    btnLain.style.color = '#ea580c';
    btnLain.style.fontWeight = '600';
    btnBarang.className = 'sub-tab-btn';
    btnBarang.style.borderBottom = '3px solid transparent';
    btnBarang.style.background = '#f3f4f6';
    btnBarang.style.color = '#6b7280';
    btnBarang.style.fontWeight = 'normal';
  }
};

window.closeBiayaPengeluaranSelectPopup = () => {
  document.getElementById('biaya-pengeluaran-select-popup').classList.add('popup-hidden');
};

// ===== Tambah master pengeluaran langsung dari form Tambah Biaya Pengeluaran & form Edit Pengeluaran =====

async function simpanMasterPengeluaranCepat(nama, subtab) {
  const data = { nama, nominal: 0, subtab: subtab === 'lain' ? 'lain' : 'barang', timestamp: new Date().getTime() };
  const docRef = await addDoc(collection(db, "pengeluaran"), data);
  const newItem = { id: docRef.id, ...data };
  if (!pengeluaranList.some(p => String(p.id) === String(newItem.id))) {
    pengeluaranList.unshift(newItem);
  }
  renderPengeluaran();
  return newItem;
}

window.openBiayaPengeluaranNewForm = () => {
  const form = document.getElementById('biaya-pengeluaran-new-form');
  if (!form) return;
  const namaEl = document.getElementById('biaya-pengeluaran-new-nama');
  const subEl = document.getElementById('biaya-pengeluaran-new-subtab');
  if (namaEl) namaEl.value = '';
  if (subEl) subEl.value = 'barang';
  form.style.display = 'block';
  const btn = document.getElementById('biaya-pengeluaran-new-btn');
  if (btn) btn.style.display = 'none';
  if (namaEl && namaEl.focus) namaEl.focus();
};

window.closeBiayaPengeluaranNewForm = () => {
  const form = document.getElementById('biaya-pengeluaran-new-form');
  if (form) form.style.display = 'none';
  const btn = document.getElementById('biaya-pengeluaran-new-btn');
  if (btn) btn.style.display = 'block';
  const namaEl = document.getElementById('biaya-pengeluaran-new-nama');
  if (namaEl) namaEl.value = '';
};

window.simpanBiayaPengeluaranBaru = async () => {
  try {
    const namaEl = document.getElementById('biaya-pengeluaran-new-nama');
    const subEl = document.getElementById('biaya-pengeluaran-new-subtab');
    const nama = (namaEl ? namaEl.value : '').trim();
    if (!nama) return alert('Isi nama barang / biaya terlebih dahulu!');
    const subtab = subEl && subEl.value === 'lain' ? 'lain' : 'barang';
    const newItem = await simpanMasterPengeluaranCepat(nama, subtab);
    selectedBiayaPengeluaranItems.push({ id: newItem.id, nama, nominal: 0, subtab });
    closeBiayaPengeluaranNewForm();
    renderSelectedBiayaPengeluaranItems();
    alert(`✅ ${nama} berhasil ditambahkan!`);
  } catch (err) {
    console.error('Error tambah item pengeluaran:', err);
    alert('Gagal menambah item pengeluaran: ' + err.message);
  }
};

window.openPengeluaranEditNewForm = () => {
  const form = document.getElementById('pengeluaran-edit-new-form');
  if (!form) return;
  const namaEl = document.getElementById('pengeluaran-edit-new-nama');
  const subEl = document.getElementById('pengeluaran-edit-new-subtab');
  const currentSub = document.getElementById('pengeluaran-edit-subtab');
  if (namaEl) namaEl.value = '';
  if (subEl) subEl.value = currentSub && currentSub.value === 'lain' ? 'lain' : 'barang';
  form.style.display = 'block';
  const btn = document.getElementById('pengeluaran-edit-new-btn');
  if (btn) btn.style.display = 'none';
  if (namaEl && namaEl.focus) namaEl.focus();
};

window.closePengeluaranEditNewForm = () => {
  const form = document.getElementById('pengeluaran-edit-new-form');
  if (form) form.style.display = 'none';
  const btn = document.getElementById('pengeluaran-edit-new-btn');
  if (btn) btn.style.display = 'block';
  const namaEl = document.getElementById('pengeluaran-edit-new-nama');
  if (namaEl) namaEl.value = '';
};

window.simpanPengeluaranEditBaru = async () => {
  try {
    const namaEl = document.getElementById('pengeluaran-edit-new-nama');
    const subEl = document.getElementById('pengeluaran-edit-new-subtab');
    const nama = (namaEl ? namaEl.value : '').trim();
    if (!nama) return alert('Isi nama barang / biaya terlebih dahulu!');
    const subtab = subEl && subEl.value === 'lain' ? 'lain' : 'barang';
    const newItem = await simpanMasterPengeluaranCepat(nama, subtab);
    const editNama = document.getElementById('pengeluaran-edit-nama');
    if (editNama) editNama.value = nama;
    const editSub = document.getElementById('pengeluaran-edit-subtab');
    if (editSub) editSub.value = subtab;
    selectedBiayaPengeluaranItems = [{ id: newItem.id, nama, nominal: 0, subtab }];
    closePengeluaranEditNewForm();
    alert(`✅ ${nama} berhasil ditambahkan!`);
  } catch (err) {
    console.error('Error tambah item pengeluaran:', err);
    alert('Gagal menambah item pengeluaran: ' + err.message);
  }
};

window.renderBiayaPengeluaranSelectList = () => {
  const itemsEl = document.getElementById('biaya-pengeluaran-select-items');
  const searchInput = document.getElementById('biaya-pengeluaran-search');
  const countEl = document.getElementById('biaya-pengeluaran-select-count');
  if (!itemsEl) return;
  const term = searchInput ? searchInput.value.toLowerCase() : '';
  const items = pengeluaranList.filter(p => (p.subtab || 'lain') === biayaPengeluaranSelectSubtab);
  const filtered = items.filter(p => p.nama.toLowerCase().includes(term));
  itemsEl.innerHTML = '';
  const tabLabel = biayaPengeluaranSelectSubtab === 'barang' ? 'barang / bahan' : 'biaya lainnya';
  if (filtered.length === 0) {
    itemsEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem; padding:12px;">Tidak ditemukan.</p>`;
    if (countEl) countEl.textContent = `Ditemukan 0 ${tabLabel}`;
    return;
  }
  filtered.forEach(p => {
    const isSelected = selectedBiayaPengeluaranItems.some(i => i.id === p.id);
    const div = document.createElement('div');
    div.style.padding = '8px 10px';
    div.style.borderBottom = '1px solid #f3f4f6';
    div.style.cursor = 'pointer';
    div.style.background = isSelected ? '#f0fdf4' : '#fff';
    div.style.display = 'flex';
    div.style.alignItems = 'center';
    div.style.gap = '8px';
    div.onclick = (e) => {
      if (e.target.tagName === 'INPUT') return;
      toggleBiayaPengeluaranSelectItem(p.id, p.nama);
    };
    div.innerHTML = `
      <input type="checkbox" name="biaya-pengeluaran-select" ${isSelected ? 'checked' : ''} style="width:18px;height:18px;flex-shrink:0;margin:0;" onchange="toggleBiayaPengeluaranSelectItem('${p.id}', '${p.nama.replace(/'/g, "\\'")}')" />
      <div style="flex:1;min-width:0;">
        <div class="menu-name" style="margin-bottom:2px;">${p.nama}</div>
      </div>
    `;
    itemsEl.appendChild(div);
  });
  if (countEl) countEl.textContent = `Ditemukan ${filtered.length} ${tabLabel}`;
};

window.toggleBiayaPengeluaranSelectItem = (id, nama) => {
  const existing = selectedBiayaPengeluaranItems.find(i => i.id === id);
  if (biayaPengeluaranSelectMode === 'edit-rekap') {
    // Mode edit rekap: pilih satu item saja
    selectedBiayaPengeluaranItems = existing
      ? []
      : [{ id, nama, nominal: 0, subtab: biayaPengeluaranSelectSubtab }];
    renderBiayaPengeluaranSelectList();
    return;
  }
  if (existing) {
    selectedBiayaPengeluaranItems = selectedBiayaPengeluaranItems.filter(i => i.id !== id);
  } else {
    selectedBiayaPengeluaranItems.push({ id, nama, nominal: 0, subtab: biayaPengeluaranSelectSubtab });
  }
  renderBiayaPengeluaranSelectList();
  renderSelectedBiayaPengeluaranItems();
};

window.renderSelectedBiayaPengeluaranItems = () => {
  const container = document.getElementById('biaya-pengeluaran-selected-items');
  const totalEl = document.getElementById('biaya-pengeluaran-total-display');
  const btn = document.getElementById('biaya-pengeluaran-item');
  if (!container) return;
  container.innerHTML = '';
  let total = 0;
  selectedBiayaPengeluaranItems.forEach((item, idx) => {
    total += item.nominal || 0;
    container.innerHTML += `
      <div style="display:flex; align-items:center; gap:8px; padding:6px 8px; background:#f3f4f6; border-radius:6px; margin-bottom:6px;">
        <div style="flex:1; min-width:0; font-size:0.85rem;">
          <div style="font-weight:600; color:#1f2937;">${item.nama}</div>
          <div style="font-size:0.75rem; color:#6b7280;">Harga:</div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <input type="text" inputmode="decimal" id="biaya-pengeluaran-item-nominal-${idx}" value="${item.nominal !== 0 ? item.nominal : ''}" onfocus="focusRupiahInput(this)" onclick="focusRupiahInput(this)" oninput="updateBiayaPengeluaranItemNominal(${idx}, this.value)" style="width:110px; padding:6px 8px; border:1px solid #d1d5db; border-radius:6px; font-size:0.85rem;" />
          <button type="button" onclick="kaliSeribu(document.getElementById('biaya-pengeluaran-item-nominal-${idx}'))" style="padding:4px 8px; background:#e5e7eb; color:#374151; border:none; border-radius:4px; font-size:0.75rem; cursor:pointer;">×1000</button>
          <button type="button" onclick="removeBiayaPengeluaranItem(${idx})" style="padding:4px 8px; background:#fee2e2; color:#dc2626; border:none; border-radius:4px; font-size:0.75rem; cursor:pointer;">Hapus</button>
        </div>
      </div>
    `;
  });
  if (btn) btn.textContent = selectedBiayaPengeluaranItems.length > 0 ? `${selectedBiayaPengeluaranItems.length} item dipilih` : 'Pilih Barang & Bahan';
  if (totalEl) totalEl.textContent = selectedBiayaPengeluaranItems.length > 0 ? `Total: ${rupiah(total)}` : '';
};

window.updateBiayaPengeluaranItemNominal = (idx, val) => {
  if (selectedBiayaPengeluaranItems[idx]) {
    selectedBiayaPengeluaranItems[idx].nominal = window.parseRupiahInput(val || '0');
    const totalEl = document.getElementById('biaya-pengeluaran-total-display');
    let total = 0;
    selectedBiayaPengeluaranItems.forEach(i => total += i.nominal || 0);
    if (totalEl) totalEl.textContent = selectedBiayaPengeluaranItems.length > 0 ? `Total: ${rupiah(total)}` : '';
  }
};

window.removeBiayaPengeluaranItem = (idx) => {
  selectedBiayaPengeluaranItems.splice(idx, 1);
  renderSelectedBiayaPengeluaranItems();
};

window.confirmBiayaPengeluaranSelect = () => {
  if (selectedBiayaPengeluaranItems.length === 0) return alert("Pilih barang / bahan terlebih dahulu!");
  if (biayaPengeluaranSelectMode === 'edit-rekap') {
    const picked = selectedBiayaPengeluaranItems[0];
    const namaEl = document.getElementById('pengeluaran-edit-nama');
    if (namaEl) namaEl.value = picked.nama || '';
    const subtabEl = document.getElementById('pengeluaran-edit-subtab');
    if (subtabEl) subtabEl.value = picked.subtab || biayaPengeluaranSelectSubtab || 'barang';
    closeBiayaPengeluaranSelectPopup();
    return;
  }
  closeBiayaPengeluaranSelectPopup();
};

window.closeBiayaPengeluaranPopup = () => {
  document.getElementById('biaya-pengeluaran-popup').classList.add('popup-hidden');
  const btn = document.getElementById('biaya-pengeluaran-item');
  if (btn) btn.textContent = 'Pilih Barang & Bahan';
  selectedBiayaPengeluaranItems = [];
  renderSelectedBiayaPengeluaranItems();
};

window.simpanBiayaPengeluaran = async () => {
  if (selectedBiayaPengeluaranItems.length === 0) return alert("Pilih barang / bahan terlebih dahulu!");

  for (const item of selectedBiayaPengeluaranItems) {
    if (!item.nominal || item.nominal <= 0) return alert(`Masukkan nominal yang valid untuk ${item.nama}!`);
    await addDoc(collection(db, "trans_pengeluaran"), {
      nama: item.nama,
      nominal: item.nominal,
      subtab: item.subtab || 'barang',
      timestamp: new Date().getTime()
    });
  }
  closeBiayaPengeluaranPopup();
  renderLaporan();
};

window.switchPengeluaranSubtab = (sub) => {
  pengeluaranSubtab = sub;
  document.querySelectorAll('#subbtn-pengeluaran-lain, #subbtn-pengeluaran-barang').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('subbtn-pengeluaran-' + sub);
  if (btn) btn.classList.add('active');
  const secLain = document.getElementById('pengeluaran-section-lain');
  const secBarang = document.getElementById('pengeluaran-section-barang');
  if (secLain) secLain.style.display = sub === 'lain' ? 'block' : 'none';
  if (secBarang) secBarang.style.display = sub === 'barang' ? 'block' : 'none';
  renderPengeluaran();
};

window.renderPengeluaran = () => {
  const elLain = document.getElementById('pengeluaran-list-lain');
  const elBarang = document.getElementById('pengeluaran-list-barang');
  if (!elLain || !elBarang) return;

  const byType = { lain: [], barang: [] };
  pengeluaranList.forEach(p => {
    const t = p.subtab || 'lain';
    if (byType[t]) byType[t].push(p);
  });

  const renderTable = (el, items, label) => {
    if (items.length === 0) {
      el.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada ${label}.</p>`;
      return;
    }
    let total = 0;
    el.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
        <thead>
          <tr style="text-align:left;">
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">No</th>
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">Nama Barang &amp; Bahan</th>
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7;">Tanggal</th>
            <th style="padding:6px 8px; border-bottom:2px solid #d97706; background:#fef3c7; text-align:center;">Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${items.map((p, i) => {
            total += p.nominal || 0;
            const tgl = p.timestamp ? new Date(p.timestamp).toLocaleDateString('id-ID') : '-';
            const jam = p.timestamp ? new Date(p.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
            return `
              <tr style="border-bottom:1px solid #e5e7eb;">
                <td style="padding:6px 8px; color:#6b7280;">${i + 1}</td>
                <td style="padding:6px 8px; vertical-align:top; font-size:0.85rem; text-align:left;">${p.nama}</td>
                <td style="padding:6px 8px; vertical-align:top; font-size:0.85rem; color:#6b7280;">${tgl} ${jam}</td>
                <td style="padding:6px 8px; text-align:center;">
                  <div style="display:flex; gap:4px; justify-content:center; flex-wrap:wrap;">
                    <button onclick="event.stopPropagation(); openEditPengeluaranMaster('${p.id}')" style="padding:4px 8px; background:#fef3c7; border:none; border-radius:4px; color:#92400e; font-size:0.7rem; cursor:pointer;">Edit</button>
                    <button onclick="event.stopPropagation(); hapusPengeluaran('${p.id}')" style="padding:4px 8px; background:#dc2626; border:none; border-radius:4px; color:#fff; font-size:0.7rem; cursor:pointer;">Hapus</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
      <div style="display:flex; justify-content:flex-end; padding:8px 12px; border-top:2px solid #f3f4f6; margin-top:8px; background:#fff;">
        <div style="font-weight:700; color:#dc2626;">Total ${label}: - ${rupiah(total)}</div>
      </div>
    `;
  };

  renderTable(elLain, byType.lain, 'Biaya Lainnya');
  renderTable(elBarang, byType.barang, 'Barang & Bahan');
};

function adjustPopupPosition() {
  if (window.innerWidth >= 768) return;
  const overlay = document.getElementById('edit-price-popup');
  if (!overlay || overlay.style.display === 'none') return;

  overlay.style.top = '0';
  overlay.style.left = '0';
  overlay.style.width = '100%';
  overlay.style.height = '100%';

  const popup = overlay.querySelector('.popup-box');
  if (!popup) return;

  const vp = window.visualViewport || window;
  const availableHeight = vp.height;
  const popupHeight = popup.offsetHeight || 260;
  const bottomSafe = 60;

  let top = 60;
  const maxTop = availableHeight - popupHeight - bottomSafe;
  if (top > maxTop) {
    top = Math.max(maxTop, 20);
  }

  popup.style.top = top + 'px';
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    const popup = document.getElementById('edit-price-popup');
    if (popup && popup.style.display !== 'none') {
      adjustPopupPosition();
    }
  });
}

window.closeEditPrice = () => {
  const input = document.getElementById('edit-price-input');
  if (input) {
    input.blur();
    input.value = '';
    delete input.dataset.originalValue;
  }

  const langgananLabel = document.getElementById('edit-price-langganan-label');
  if (langgananLabel) {
    langgananLabel.textContent = '';
  }

  document.getElementById('edit-price-popup').style.display = 'none';
  document.getElementById('popup-backdrop').style.display = 'none';
  editingCartId = null;
  editingPriceMenuId = null;
  editingPriceCustomerId = null;
  editingPriceVariantIdx = null;
  editingPriceMode = 'customer';

  if (history.state && history.state.editPricePopup) {
    history.replaceState(null, '');
  }
};

window.simpanEditHarga = async () => {
  const input = document.getElementById('edit-price-input');
  const rawVal = input ? input.value.trim() : '';
  const newPrice = rawVal === '' ? null : window.parseRupiahInput(rawVal);

  if (editingPriceMode === 'online') {
    const menu = menus.find(m => m.id === editingPriceMenuId);
    if (!menu) return alert("Menu tidak ditemukan!");
    const nextOnline = (newPrice && newPrice > 0 && newPrice !== (editingPriceVariantIdx !== null ? menu.variants?.[editingPriceVariantIdx]?.price : menu.price)) ? newPrice : null;

    if (editingPriceVariantIdx !== null && editingPriceVariantIdx !== undefined && menu.hasVariant && menu.variants) {
      const updatedVariants = menu.variants.map((v, idx) => {
        if (idx !== editingPriceVariantIdx) return v;
        if (nextOnline === null) {
          const { onlinePrice, ...rest } = v;
          return rest;
        }
        return { ...v, onlinePrice: nextOnline };
      });
      await updateDoc(doc(db, "menus", editingPriceMenuId), { variants: updatedVariants });
    } else {
      await updateDoc(doc(db, "menus", editingPriceMenuId), {
        onlinePrice: nextOnline === null ? deleteField() : nextOnline
      });
    }
    alert("Harga Online berhasil disimpan!");
    closeEditPrice();
    renderBulkOnlinePriceList();
    renderMenus();
    if (selectedChannel === 'Online') {
      cart.forEach(item => {
        const m = menus.find(m => m.id === (item.baseMenuId || item.id));
        if (!m) return;
        if (item.variantIndex !== undefined && m.variants?.[item.variantIndex]) {
          item.price = m.variants[item.variantIndex].onlinePrice ?? m.variants[item.variantIndex].price;
        } else {
          item.price = m.onlinePrice ?? m.price;
        }
      });
      renderCart();
      hitungDiskonOnline();
    }
    return;
  }

  if (editingPriceMenuId && editingPriceCustomerId) {
    const existing = customerPrices.find(p => p.customerId === editingPriceCustomerId && p.menuId === editingPriceMenuId && (p.variantIdx ?? null) === (editingPriceVariantIdx ?? null));
    if (!newPrice || newPrice <= 0) {
      if (existing) await deleteDoc(doc(db, "customerPrices", existing.id));
      alert("Harga khusus dihapus. Kembali ke harga default.");
    } else {
      const baseData = { customerId: editingPriceCustomerId, menuId: editingPriceMenuId, price: newPrice };
      if (editingPriceVariantIdx !== null && editingPriceVariantIdx !== undefined) {
        baseData.variantIdx = editingPriceVariantIdx;
      }
      if (existing) {
        await updateDoc(doc(db, "customerPrices", existing.id), { ...baseData, updatedAt: new Date().getTime() });
      } else {
        await addDoc(collection(db, "customerPrices"), { ...baseData, createdAt: new Date().getTime() });
      }
      alert("Harga langganan berhasil disimpan!");
    }
    renderPriceList();
    renderMenus();
    closeEditPrice();
    return;
  }

  if (!newPrice || newPrice <= 0) {
    return alert("Masukkan harga yang valid!");
  }

  const item = cart.find(c => c.id === editingCartId);
  if (item) {
    item.price = newPrice;
    item.priceNote = " (Edit Manual)";
  }

  if (selectedChannel === 'Offline' && selectedCustomerId && editingCartId) {
    const baseId = item?.baseMenuId || editingCartId;
    const variantIdx = item?.variantIndex ?? null;
    const existing = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === baseId && (p.variantIdx ?? null) === variantIdx);
    if (existing) {
      await updateDoc(doc(db, "customerPrices", existing.id), { customerId: selectedCustomerId, menuId: baseId, variantIdx: variantIdx, price: newPrice, updatedAt: new Date().getTime() });
    } else {
      await addDoc(collection(db, "customerPrices"), { customerId: selectedCustomerId, menuId: baseId, variantIdx: variantIdx, price: newPrice, createdAt: new Date().getTime() });
    }
  }

  renderCart();
  hitungDiskonOnline();
  closeEditPrice();
};

document.addEventListener('keydown', (e) => {
  const pricePopup = document.getElementById('edit-price-popup');
  const anyOpen = pricePopup && pricePopup.style.display !== 'none';
  if (!anyOpen) return;

  if (e.key === 'Escape') {
    closeEditPrice();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (pricePopup && pricePopup.style.display !== 'none') simpanEditHarga();
  }
});

window.addEventListener('popstate', () => {
  const popup = document.getElementById('edit-price-popup');
  if (popup && popup.style.display !== 'none') {
    closeEditPrice();
  }
});

// ================= MULTI-SELECT MENU (tombol "+") =================
let menuMultiGroup = 'Makanan';
let menuMultiMode = 'cart';
let menuMultiSubcatFilter = '';
let selectedMenuMulti = new Set();
let menuMultiQty = new Map();
let diskonExpandedGroups = {};

window.openMenuMultiPopup = (group, mode) => {
  menuMultiMode = mode || 'cart';
  menuMultiGroup = group || 'Makanan';
  menuMultiSubcatFilter = '';
  selectedMenuMulti.clear();
  menuMultiQty.clear();
  const popup = document.getElementById('menu-multi-popup');
  if (!popup) return;
  const search = document.getElementById('menu-multi-search');
  if (search) search.value = '';
  const addBtn = document.getElementById('menu-multi-add-btn');
  if (addBtn) {
    addBtn.textContent = menuMultiMode === 'cart' ? 'Tambah ke Keranjang' : 'Tambah Diskon';
  }
  document.querySelectorAll('.main-filter-btn').forEach(b => b.classList.remove('active'));
  const mainBtn = Array.from(document.querySelectorAll('.main-filter-btn')).find(
    b => b.textContent.includes(menuMultiGroup));
  if (mainBtn) mainBtn.classList.add('active');
  renderMenuMultiSubcatFilters();
  renderMenuMultiList();
  const cbAll = document.getElementById('menu-multi-select-all');
  if (cbAll) cbAll.checked = false;
  popup.classList.remove('popup-hidden');
};

window.closeMenuMultiPopup = () => {
  const popup = document.getElementById('menu-multi-popup');
  if (popup) popup.classList.add('popup-hidden');
  selectedMenuMulti.clear();
  selectedVariantMenu.clear();
  menuMultiVariantQty.clear();
  menuMultiMode = 'cart';
};

window.setMenuMultiGroup = (group, btn) => {
  menuMultiGroup = group;
  if (menuMultiMode === 'cart') {
    menuMultiSubcatFilter = '';
  }
  document.querySelectorAll('.main-filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const search = document.getElementById('menu-multi-search');
  if (search) search.value = '';
  renderMenuMultiSubcatFilters();
  renderMenuMultiList();
};

window.setMenuMultiSubcatFilter = (s) => {
  menuMultiSubcatFilter = s;
  renderMenuMultiSubcatFilters();
  renderMenuMultiList();
};

window.renderMenuMultiSubcatFilters = () => {
  const container = document.getElementById('menu-multi-subcat-filters');
  if (!container) return;
  const subcats = [...new Set(menuCategories.filter(c => c.group === menuMultiGroup).map(c => c.name))];
  let html = `<button type="button" class="subcat-chip ${menuMultiSubcatFilter === '' ? 'active' : ''}" onclick="setMenuMultiSubcatFilter('')">Semua</button>`;
  subcats.forEach(s => {
    html += `<button type="button" class="subcat-chip ${menuMultiSubcatFilter === s ? 'active' : ''}" onclick="setMenuMultiSubcatFilter('${String(s).replace(/'/g, "\\'")}')">${String(s)}</button>`;
  });
  container.innerHTML = html;
};

let openVariantRowId = null;
let menuMultiVariantQty = new Map();
let selectedVariantMenu = new Set();

window.renderMenuMultiList = () => {
  const container = document.getElementById('menu-multi-items');
  const countEl = document.getElementById('menu-multi-count');
  if (!container) return;
  const isOnline = selectedChannel === 'Online' && menuMultiMode === 'cart';
  const term = (document.getElementById('menu-multi-search').value || '').toLowerCase();
  const filtered = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    if (!cats.includes(menuMultiGroup)) return false;
    if (menuMultiSubcatFilter && !cats.includes(menuMultiSubcatFilter)) return false;
    return m.name.toLowerCase().includes(term);
  });

  const totalMenu = filtered.length;
  const terpilih = selectedMenuMulti.size;
  if (countEl) countEl.textContent = `Ditemukan ${totalMenu} menu • ${terpilih} dipilih`;

  const cbAll = document.getElementById('menu-multi-select-all');
  if (cbAll) {
    const visibleSelected = filtered.filter(m => selectedMenuMulti.has(m.id)).length;
    cbAll.checked = totalMenu > 0 && visibleSelected === totalMenu;
    cbAll.indeterminate = visibleSelected > 0 && visibleSelected < totalMenu;
  }

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem; padding:10px;">Tidak ada menu.</p>`;
    return;
  }

  const getEffectivePrice = (item) => isOnline ? (item.onlinePrice ?? item.price) : item.price;

  container.innerHTML = filtered.map(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const subcat = cats.find(c => c !== menuMultiGroup) || '-';
    const checked = selectedMenuMulti.has(m.id) ? 'checked' : '';
    const selClass = selectedMenuMulti.has(m.id) ? 'selected' : '';
    const qty = menuMultiQty.get(m.id) || 1;
    const safeId = String(m.id).replace(/'/g, "\\'");
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
    let multiName = String(m.name);
    let multiPrice = getEffectivePrice(m);
    let variantHint = '';
    let cheapest = null;
    if (hasVariants) {
      cheapest = m.variants.reduce((min, v) => getEffectivePrice(v) < getEffectivePrice(min) ? v : min, m.variants[0]);
      multiName = `${m.name} ${cheapest.name}`;
      multiPrice = getEffectivePrice(cheapest);
      variantHint = '<span style="font-size:0.65rem; background:#ea580c; color:#fff; padding:2px 6px; border-radius:4px; margin-left:6px;">Varian</span>';
    }
    const isOpen = openVariantRowId === safeId;
    const variantList = hasVariants && isOpen ? `
      <div style="width:95%;margin-left:5%;margin-top:-1px;border-top:none;border-left:1px solid #e5e7eb;border-right:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;border-radius:0 0 8px 8px;background:#fff;box-shadow:0 4px 12px rgba(0,0,0,0.15);overflow:hidden;">
        ${m.variants.map((v, idx) => {
          if (v === cheapest) return '';
          const variantKey = `${String(m.id)}:::${idx}`;
          const vqty = menuMultiVariantQty.get(variantKey) || 1;
          const vChecked = selectedVariantMenu.has(variantKey) ? 'checked' : '';
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; border-bottom:1px solid #f3f4f6; cursor:pointer;" onclick="event.stopPropagation(); toggleVariantMenu('${variantKey}')">
              <input type="checkbox" value="${variantKey}" ${vChecked} style="width:18px;height:18px;flex-shrink:0;margin:0 8px 0 0;" />
              <div style="flex:1;">
                <div style="font-weight:600; font-size:0.85rem; color:#111827;">${m.name} ${v.name}</div>
                <div style="font-size:0.75rem; color:#6b7280;">Harga: ${rupiah(getEffectivePrice(v))}</div>
              </div>
              ${vChecked ? `
                <div style="display:flex;align-items:center;gap:4px;">
                  <button type="button" onclick="event.stopPropagation(); variantQtyMinus('${safeId}', ${idx})" style="width:24px;height:24px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:0.85rem;font-weight:600;color:#374151;display:flex;align-items:center;justify-content:center;">−</button>
                  <span style="min-width:20px;text-align:center;font-size:0.85rem;font-weight:600;color:#111827;">${vqty}</span>
                  <button type="button" onclick="event.stopPropagation(); variantQtyPlus('${safeId}', ${idx})" style="width:24px;height:24px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:0.85rem;font-weight:600;color:#374151;display:flex;align-items:center;justify-content:center;">+</button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    ` : '';
    const variantBtn = hasVariants ? `
      <button type="button" onclick="event.stopPropagation(); toggleInlineVariant('${safeId}', this)"
              style="width:28px;min-height:28px;max-height:28px;border:1px solid #d1d5db;border-radius:${isOpen ? '6px 6px 0 0' : '6px'};background:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:0.9rem;color:#374151;flex:0 0 auto;align-self:flex-start;box-sizing:border-box;border-bottom:${isOpen ? 'none' : '1px solid #d1d5db'};">${isOpen ? '▲' : '▼'}</button>
    ` : '';
    const qtyControls = checked ? `
      <div style="display:flex;align-items:center;gap:4px;">
        <button type="button" onclick="qtyMinus('${safeId}')" style="width:24px;height:24px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:0.85rem;font-weight:600;color:#374151;display:flex;align-items:center;justify-content:center;">−</button>
        <span style="min-width:20px;text-align:center;font-size:0.85rem;font-weight:600;color:#111827;">${qty}</span>
        <button type="button" onclick="qtyPlus('${safeId}')" style="width:24px;height:24px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:0.85rem;font-weight:600;color:#374151;display:flex;align-items:center;justify-content:center;">+</button>
        ${variantBtn}
      </div>
    ` : (hasVariants ? `
      <div style="display:flex;align-items:center;gap:4px;">
        ${variantBtn}
      </div>
    ` : '');
    const hasOutline = hasVariants && isOpen;
    const outlineWrap = hasOutline ? `
      <div style="width:100%;display:flex;flex-direction:column;gap:0;border:2px solid #9ca3af;border-radius:8px;overflow:hidden;">
    ` : `
      <div style="display:flex;flex-direction:column;gap:0;">
    `;
    const outlineWrapClose = hasOutline ? `</div>` : '';
    return `
      ${outlineWrap}
        <label class="multi-menu-item ${selClass}" style="display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border-bottom:${isOpen ? 'none' : '1px solid #f3f4f6'};cursor:pointer;">
          <input type="checkbox" value="${safeId}" onchange="toggleMenuMulti('${safeId}')" ${checked} style="width:18px;height:18px;flex-shrink:0;margin:0;" />
          <div style="flex:1;min-width:0;">
            <div class="menu-name" style="margin-bottom:2px;">${multiName}${variantHint}</div>
            <div style="font-size:0.8rem;color:#6b7280;">${String(subcat)} • ${rupiah(multiPrice)}</div>
          </div>
          ${qtyControls}
        </label>
        ${variantList}
      ${outlineWrapClose}
    `;
  }).join('');
};

window.toggleMenuMulti = (id) => {
  if (selectedMenuMulti.has(id)) {
    selectedMenuMulti.delete(id);
    menuMultiQty.delete(id);
  } else {
    selectedMenuMulti.add(id);
    if (!menuMultiQty.has(id)) menuMultiQty.set(id, 1);
  }
  renderMenuMultiList();
};

window.qtyMinus = (id) => {
  const q = menuMultiQty.get(id) || 1;
  if (q > 1) menuMultiQty.set(id, q - 1);
  renderMenuMultiList();
};

window.qtyPlus = (id) => {
  const q = menuMultiQty.get(id) || 1;
  menuMultiQty.set(id, q + 1);
  renderMenuMultiList();
};

window.toggleSelectAllMulti = () => {
  const term = (document.getElementById('menu-multi-search').value || '').toLowerCase();
  const filtered = menus.filter(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    if (!cats.includes(menuMultiGroup)) return false;
    if (menuMultiSubcatFilter && !cats.includes(menuMultiSubcatFilter)) return false;
    return m.name.toLowerCase().includes(term);
  });
  const allSelected = filtered.every(m => selectedMenuMulti.has(m.id));
  const cb = document.getElementById('menu-multi-select-all');
  if (cb) cb.checked = !allSelected;

  if (allSelected) {
    filtered.forEach(m => selectedMenuMulti.delete(m.id));
  } else {
    filtered.forEach(m => {
      selectedMenuMulti.add(m.id);
      if (!menuMultiQty.has(m.id)) menuMultiQty.set(m.id, 1);
    });
  }

  renderMenuMultiList();
};

window.toggleInlineVariant = (safeId, btn) => {
  if (openVariantRowId === safeId) {
    openVariantRowId = null;
  } else {
    openVariantRowId = safeId;
    const variantKey = `${safeId}:::0`;
    if (!menuMultiVariantQty.has(variantKey)) menuMultiVariantQty.set(variantKey, 1);
  }
  renderMenuMultiList();
};

window.variantQtyMinus = (safeId, idx) => {
  const variantKey = `${String(safeId)}:::${idx}`;
  const q = menuMultiVariantQty.get(variantKey) || 1;
  if (q > 1) menuMultiVariantQty.set(variantKey, q - 1);
  renderMenuMultiList();
};

window.variantQtyPlus = (safeId, idx) => {
  const variantKey = `${String(safeId)}:::${idx}`;
  const q = menuMultiVariantQty.get(variantKey) || 1;
  menuMultiVariantQty.set(variantKey, q + 1);
  renderMenuMultiList();
};

window.toggleVariantMenu = (variantKey) => {
  if (selectedVariantMenu.has(variantKey)) {
    selectedVariantMenu.delete(variantKey);
    menuMultiVariantQty.delete(variantKey);
  } else {
    selectedVariantMenu.add(variantKey);
    if (!menuMultiVariantQty.has(variantKey)) menuMultiVariantQty.set(variantKey, 1);
  }
  renderMenuMultiList();
};

window.addMultiToCart = () => {
  try {
    if (selectedMenuMulti.size === 0 && selectedVariantMenu.size === 0) return alert("Pilih minimal 1 menu!");

    if (menuMultiMode === 'diskon') {
      selectedMenuMulti.forEach(id => {
        const menu = menus.find(m => m.id === id);
        if (menu && !discountItems.find(d => d.id === id)) {
          discountItems.push({ ...menu, qty: menuMultiQty.get(id) || 1 });
        }
      });
      closeMenuMultiPopup();
      renderDiskonBar();
      renderDiskonItems();
      menuMultiMode = 'cart';
      return;
    }

    selectedMenuMulti.forEach(id => {
      const menu = menus.find(m => m.id === id);
      const qty = menuMultiQty.get(id) || 1;
      const useVariant = menu && menu.hasVariant && menu.variants && menu.variants.length > 0;
      const addFn = useVariant ? addCheapestVariantToCart : addToCart;
      for (let i = 0; i < qty; i++) addFn(id);
    });

    selectedVariantMenu.forEach(variantKey => {
      const parts = variantKey.split(':::');
      const menuId = parts[0];
      const idx = parseInt(parts[1], 10);
      const menu = menus.find(m => String(m.id) === String(menuId));
      if (!menu || !menu.variants || !menu.variants[idx]) return;
      const variant = menu.variants[idx];
      const qty = menuMultiVariantQty.get(variantKey) || 1;
      for (let i = 0; i < qty; i++) addVariantToCart(menuId, variant, idx);
    });

    closeMenuMultiPopup();
  } catch (e) {
    alert("Error tambah ke keranjang: " + e.message);
  }
};

// ================= DISKON BAR =================

window.renderDiskonBar = () => {
  const n = discountItems.length;

  const eyeBtn = document.getElementById('btn-diskon-eye');
  const countEl = document.getElementById('diskon-count');
  const amountWrapper = document.getElementById('diskon-amount-wrapper');
  if (eyeBtn && countEl) {
    countEl.textContent = n + ' item';
    eyeBtn.style.display = n > 0 ? 'flex' : 'none';
    if (amountWrapper) amountWrapper.style.display = n > 0 ? 'block' : 'none';
  }

  const eyeBtnEdit = document.getElementById('btn-diskon-eye-edit');
  const countElEdit = document.getElementById('diskon-count-edit');
  const amountWrapperEdit = document.getElementById('diskon-amount-wrapper-edit');
  if (eyeBtnEdit && countElEdit) {
    countElEdit.textContent = n + ' item';
    eyeBtnEdit.style.display = n > 0 ? 'flex' : 'none';
    if (amountWrapperEdit) amountWrapperEdit.style.display = n > 0 ? 'block' : 'none';
  }
};

window.toggleDiskonView = (type) => {
  const panel = document.getElementById('diskon-panel');
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (type === 'edit') {
    if (!panelEdit) return;
    const isHidden = panelEdit.style.display === 'none';
    if (panel) panel.style.display = 'none';
    panelEdit.style.display = isHidden ? 'block' : 'none';
    if (isHidden) renderDiskonItems('diskon-items-list-edit');
  } else {
    if (!panel) return;
    const isHidden = panel.style.display === 'none';
    if (panelEdit) panelEdit.style.display = 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    if (isHidden) renderDiskonItems('diskon-items-list');
  }
};

window.renderDiskonItems = (targetId) => {
  const renderTo = (containerId) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (discountItems.length === 0) {
      container.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem; padding:8px;">Belum ada item diskon.</p>`;
      return;
    }

    const getSubcats = (m) => {
      const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
      return cats.filter(c => c !== 'Makanan' && c !== 'Minuman');
    };

    const bySubcat = {};
    discountItems.forEach(d => {
      const subcats = getSubcats(d);
      if (subcats.length === 0) {
        if (!bySubcat['Semua']) bySubcat['Semua'] = [];
        bySubcat['Semua'].push(d);
      } else {
        subcats.forEach(sc => {
          if (!bySubcat[sc]) bySubcat[sc] = [];
          bySubcat[sc].push(d);
        });
      }
    });

    let html = '';
    Object.entries(bySubcat).forEach(([subcat, items]) => {
      const allInSubcat = menus.filter(m => {
        const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
        if (!cats.includes(menuMultiGroup)) return false;
        const subcats = getSubcats(m);
        return subcats.includes(subcat) || (subcat === 'Semua' && subcats.length === 0);
      });

      const semuaTerpilih = allInSubcat.length > 0 && allInSubcat.every(m => discountItems.some(d => d.id === m.id));
      const isExpanded = diskonExpandedGroups[subcat] === true;

      if (semuaTerpilih) {
        html += `<div style="border:1px solid #fcd34d; border-radius:8px; margin-bottom:6px; background:#fffbeb; overflow:hidden;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; cursor:pointer;" onclick="toggleDiskonGroup('${String(subcat).replace(/'/g, "\\'")}')">
            <div>
              <div style="font-weight:600; font-size:0.85rem;">📁 ${subcat}</div>
              <div style="font-size:0.75rem; color:#6b7280;">${items.length} item target diskon (semua)</div>
            </div>
            <div style="font-size:0.7rem; color:#16a34a;">${isExpanded ? '▲ tutup' : '▼ buka detail'}</div>
            <button type="button" onclick="event.stopPropagation(); hapusDiskonGroup('${String(subcat).replace(/'/g, "\\'")}')" style="padding:4px 8px; background:#fee2e2; color:#dc2626; border:none; border-radius:4px; font-size:0.75rem; cursor:pointer;">Hapus Semua</button>
          </div>`;

        if (isExpanded) {
          items.forEach((d) => {
            html += `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-top:1px solid #fcd34d; background:#fffbeb;">
              <div style="font-weight:600; font-size:0.85rem;">${String(d.name)}</div>
              <div style="font-size:0.75rem; color:#6b7280;">${rupiah(d.price)}</div>
              <button type="button" onclick="event.stopPropagation(); hapusDiskon('${String(d.id).replace(/'/g, "\\'")}')" style="padding:2px 6px; background:#fee2e2; color:#dc2626; border:none; border-radius:4px; font-size:0.7rem; cursor:pointer;">Hapus</button>
            </div>`;
          });
        }

        html += `</div>`;
      } else {
        items.forEach((d) => {
          html += `<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border:1px solid #e5e7eb; border-radius:8px; margin-bottom:6px; background:#fffbeb;">
            <div>
              <div style="font-weight:600; font-size:0.85rem;">${String(d.name)}</div>
              <div style="font-size:0.75rem; color:#6b7280;">${rupiah(d.price)}</div>
            </div>
            <button type="button" onclick="hapusDiskon('${String(d.id).replace(/'/g, "\\'")}')" style="padding:4px 8px; background:#fee2e2; color:#dc2626; border:none; border-radius:4px; font-size:0.75rem; cursor:pointer;">Hapus</button>
          </div>`;
        });
      }
    });

    container.innerHTML = html;
  };
  if (targetId) {
    renderTo(targetId);
  } else {
    renderTo('diskon-items-list');
    renderTo('diskon-items-list-edit');
  }
};

window.hapusDiskon = (itemId) => {
  const index = discountItems.findIndex(d => d.id === itemId);
  if (index === -1) return;
  discountItems.splice(index, 1);
  renderDiskonBar();
  renderDiskonItems();
  if (discountItems.length === 0) {
    const panel = document.getElementById('diskon-panel');
    const panelEdit = document.getElementById('diskon-panel-edit');
    if (panel) panel.style.display = 'none';
    if (panelEdit) panelEdit.style.display = 'none';
  }
};

window.toggleDiskonGroup = (subcat) => {
  diskonExpandedGroups[subcat] = !diskonExpandedGroups[subcat];
  renderDiskonItems();
};

window.hapusDiskonGroup = (subcat) => {
  const getSubcats = (m) => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    return cats.filter(c => c !== 'Makanan' && c !== 'Minuman');
  };
  discountItems = discountItems.filter(d => {
    const subcats = getSubcats(d);
    if (subcats.length === 0) return subcat !== 'Semua';
    return !subcats.includes(subcat);
  });
  delete diskonExpandedGroups[subcat];
  renderDiskonBar();
  renderDiskonItems();
  if (discountItems.length === 0) {
    const panel = document.getElementById('diskon-panel');
    const panelEdit = document.getElementById('diskon-panel-edit');
    if (panel) panel.style.display = 'none';
    if (panelEdit) panelEdit.style.display = 'none';
  }
};

window.hapusSemuaDiskon = () => {
  discountItems = [];
  diskonExpandedGroups = {};
  renderDiskonBar();
  renderDiskonItems();
  const panel = document.getElementById('diskon-panel');
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (panel) panel.style.display = 'none';
  if (panelEdit) panelEdit.style.display = 'none';
};

window.hapusSemuaDiskonEdit = () => {
  discountItems = [];
  diskonExpandedGroups = {};
  renderDiskonBar();
  renderDiskonItems();
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (panelEdit) panelEdit.style.display = 'none';
};

// ========== VARIANT FUNCTIONS ==========

window.toggleVariantFields = function(mode) {
  const isMain = mode === 'main';
  const checkboxId = isMain ? 'new-menu-has-variant' : 'menu-edit-has-variant';
  const priceWrapperId = isMain ? 'new-menu-price-wrapper' : 'menu-edit-price-wrapper';
  const variantsWrapperId = isMain ? 'new-menu-variants-wrapper' : 'menu-edit-variants-wrapper';
  const containerId = isMain ? 'new-menu-variants-container' : 'menu-edit-variants-container';

  const checkbox = document.getElementById(checkboxId);
  const priceWrapper = document.getElementById(priceWrapperId);
  const variantsWrapper = document.getElementById(variantsWrapperId);

  if (checkbox.checked) {
    priceWrapper.style.display = 'none';
    variantsWrapper.style.display = 'block';
    const container = document.getElementById(containerId);
    if (container && container.children.length === 0) {
      addVariantField(mode);
    }
  } else {
    priceWrapper.style.display = 'flex';
    variantsWrapper.style.display = 'none';
  }
};

window.addVariantField = function(mode, variantData = null) {
  const isMain = mode === 'main';
  const containerId = isMain ? 'new-menu-variants-container' : 'menu-edit-variants-container';
  const container = document.getElementById(containerId);
  if (!container) return;

  const variantName = variantData ? variantData.name : '';
  const variantPrice = variantData ? variantData.price : '';

  const div = document.createElement('div');
  div.style.cssText = 'display:flex; gap:8px; margin-bottom:8px; align-items:center; flex-wrap:wrap;';
  div.innerHTML = `
    <input type="text" placeholder="Nama varian (contoh: Pedas)" value="${variantName}"
           style="flex:1; min-width:120px; padding:8px; border:1px solid #d1d5db; border-radius:6px; font-size:0.9rem; margin:0;"
           data-variant-name="true" />
    <div class="price-row" style="flex:1; min-width:140px; max-width:200px; margin:0;">
      <input type="text" inputmode="decimal" placeholder="Harga (contoh: 15 = 15.000)" value="${variantPrice}"
             onfocus="focusRupiahInput(this)" onclick="focusRupiahInput(this)"
             style="width:100%; padding:8px; border:1px solid #d1d5db; border-radius:6px; font-size:0.9rem;"
             data-variant-price="true" />
      <button type="button" onclick="kaliSeribu(this.previousElementSibling)">×1000</button>
    </div>
    <button type="button" onclick="removeVariantField(this, '${mode}')"
            style="padding:6px 10px; background:#fee2e2; color:#dc2626; border:none; border-radius:6px; font-size:0.8rem; cursor:pointer;"
            title="Hapus varian">✕</button>
  `;
  container.appendChild(div);
};

window.removeVariantField = function(button, mode) {
  const row = button.closest('[data-variant-name="true"]')?.parentElement || button.closest(':scope > div');
  if (row && row.parentElement) {
    row.parentElement.removeChild(row);
  }
};

function getVariantsFromForm(mode) {
  const isMain = mode === 'main';
  const containerId = isMain ? 'new-menu-variants-container' : 'menu-edit-variants-container';
  const container = document.getElementById(containerId);
  if (!container) return [];

  const variants = [];
  const rows = container.querySelectorAll(':scope > div');
  rows.forEach(row => {
    const nameInput = row.querySelector('[data-variant-name="true"]');
    const priceInput = row.querySelector('[data-variant-price="true"]');
    if (nameInput && priceInput) {
      const name = nameInput.value.trim();
      const price = window.parseRupiahInput(priceInput.value);
      if (name && price > 0) {
        variants.push({ name, price });
      }
    }
  });
  return variants;
}

function clearVariantFields(mode) {
  const isMain = mode === 'main';
  const containerId = isMain ? 'new-menu-variants-container' : 'menu-edit-variants-container';
  const container = document.getElementById(containerId);
  if (container) container.innerHTML = '';

  const checkboxId = isMain ? 'new-menu-has-variant' : 'menu-edit-has-variant';
  const priceWrapperId = isMain ? 'new-menu-price-wrapper' : 'menu-edit-price-wrapper';
  const variantsWrapperId = isMain ? 'new-menu-variants-wrapper' : 'menu-edit-variants-wrapper';

  const checkbox = document.getElementById(checkboxId);
  const priceWrapper = document.getElementById(priceWrapperId);
  const variantsWrapper = document.getElementById(variantsWrapperId);

  if (checkbox) checkbox.checked = false;
  if (priceWrapper) priceWrapper.style.display = 'flex';
  if (variantsWrapper) variantsWrapper.style.display = 'none';
}

function loadVariantsIntoEditForm(variants) {
  clearVariantFields('edit');
  if (variants && variants.length > 0) {
    const checkbox = document.getElementById('menu-edit-has-variant');
    if (checkbox) {
      checkbox.checked = true;
      toggleVariantFields('edit');
    }
    variants.forEach(v => addVariantField('edit', v));
  }
}

// ========== VARIANT DROPDOWN (Kasir View) ==========

window.toggleVariantDropdown = function(menuId, button) {
  document.querySelectorAll('.variant-dropdown-menu').forEach(menu => {
    if (menu.id !== `variant-dropdown-${menuId}`) {
      menu.style.display = 'none';
    }
  });
  document.querySelectorAll('.variant-dropdown-toggle').forEach(btn => {
    if (btn !== button) {
      btn.textContent = '▼ Varian';
    }
  });

  const menu = document.getElementById(`variant-dropdown-${menuId}`);
  if (menu) {
    const isOpen = menu.style.display !== 'none';
    menu.style.display = isOpen ? 'none' : 'block';
    button.textContent = isOpen ? '▼ Varian' : '▲ Varian';
  }
};

window.addCheapestVariantToCart = function(menuId) {
  const menu = menus.find(m => m.id === menuId);
  if (!menu || !menu.hasVariant || !menu.variants || menu.variants.length === 0) {
    return addToCart(menuId);
  }

  const isOnline = selectedChannel === 'Online';
  const getVarPrice = (v) => isOnline ? (v.onlinePrice ?? v.price) : v.price;
  const cheapestVariant = menu.variants.reduce((min, v) => getVarPrice(v) < getVarPrice(min) ? v : min, menu.variants[0]);
  const cheapestIndex = menu.variants.indexOf(cheapestVariant);
  addVariantToCart(menuId, cheapestVariant, cheapestIndex);
};

window.selectVariantForCart = function(menuId, variantIndex) {
  const menu = menus.find(m => m.id === menuId);
  if (!menu || !menu.variants || !menu.variants[variantIndex]) return;

  const variant = menu.variants[variantIndex];
  addVariantToCart(menuId, variant, variantIndex);

  const dropdown = document.getElementById(`variant-dropdown-${menuId}`);
  if (dropdown) dropdown.style.display = 'none';
  const toggle = dropdown?.previousElementSibling;
  if (toggle) toggle.textContent = '▼ Varian';
};

function addVariantToCart(menuId, variant, variantIndex) {
  const menu = menus.find(m => String(m.id) === String(menuId));
  if (!menu) return;

  let price = selectedChannel === 'Online'
    ? (variant.onlinePrice ?? variant.price)
    : variant.price;
  let priceNote = '';

  if (selectedChannel === 'Offline' && selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === menuId && p.variantIdx === variantIndex);
    if (cp && cp.price) {
      price = cp.price;
      priceNote = ' (Harga Pelanggan)';
    }
  }

  const cartItemId = `${menuId}_${variantIndex}`;
  const existing = cart.find(c => c.id === cartItemId);

  if (existing) {
    existing.qty += 1;
    existing.price = price;
    existing.priceNote = priceNote;
  } else {
    cart.push({
      ...menu,
      id: cartItemId,
      baseMenuId: menuId,
      variantIndex: variantIndex,
      variantName: variant.name,
      price,
      qty: 1,
      priceNote
    });
  }

  renderCart();
  hitungDiskonOnline();

  document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
    el.style.display = 'none';
  });
  document.querySelectorAll('.menu-category-toggle').forEach(t => {
    t.classList.remove('open');
  });
  document.querySelectorAll('.variant-dropdown-menu').forEach(m => m.style.display = 'none');
  document.querySelectorAll('.variant-dropdown-toggle').forEach(b => b.textContent = '▼ Varian');
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.variant-dropdown-wrapper')) {
    document.querySelectorAll('.variant-dropdown-menu').forEach(m => m.style.display = 'none');
    document.querySelectorAll('.variant-dropdown-toggle').forEach(b => b.textContent = '▼ Varian');
  }
});

window.closeVariantSelector = function() {
  document.getElementById('variant-selector-popup').classList.add('popup-hidden');
};

// Inisialisasi saat halaman pertama kali dimuat
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const snap = await getDocs(collection(db, "customers"));
    let maxNum = 0;
    snap.docs.forEach(d => {
      const data = d.data();
      if (data.customerId) {
        const match = data.customerId.match(/^WM(\d+)$/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    });
    nextCustomerNumber = maxNum + 1;
  } catch (e) {
    console.error('Gagal inisialisasi nextCustomerNumber:', e);
  }

  const offlineBtn = document.querySelector('.channel-btn');
  if (offlineBtn) {
    setChannelView('Offline', offlineBtn);
  }
});