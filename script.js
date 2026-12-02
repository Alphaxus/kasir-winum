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
let menus = [];
let transactions = [];
let cart = [];
let selectedChannel = "Offline";
let customers = [];
let customerPrices = [];
let priceDirectCustomerId = null;
let deliveryApps = [];
let menuCategories = [];
let hasRunMigration = false;
let selectedCustomerId = null;
let selectedCustomerName = null;
let nextCustomerNumber = 1;
let discountItems = []; // item target diskon (tombol mata 👁)
let discountRules = []; // aturan diskon: { triggerMenuId, triggerMenuName, targetMenuIds[], discountAmount }

// State filter daftar menu manage (agar tidak reset ke Semua setelah edit/simpan)
let menuManageFilter = { mainCat: 'all', subCat: 'all' };

// Tentukan kategori utama (Makanan/Minuman) berdasarkan grup kategori tiap item dalam array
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

// Set default filter tanggal ke hari ini
const todayStr = new Date().toLocaleDateString('en-CA');
const filterDateEl = document.getElementById('filter-date');
if (filterDateEl) filterDateEl.value = todayStr;

const rupiah = (n) => "Rp " + Number(n).toLocaleString("id-ID");

// Parse input harga mentah ke angka murni (tanpa format, tanpa kalikan)
window.parseRupiahInput = function(str) {
  if (!str) return 0;
  const val = String(str).replace(/[^0-9.]/g, '');
  if (!val || val === '.') return 0;
  const num = Number(val);
  return isFinite(num) ? num : 0;
};

// Kali 1000 pada field harga
window.kaliSeribu = function(inputEl) {
  const val = inputEl.value.replace(/[^0-9.]/g, '');
  if (!val || val === '.') return;
  const num = Number(val);
  if (!isFinite(num)) return;
  inputEl.value = (num * 1000).toString();
  inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  inputEl.focus();
};

// Fokus field harga (polis): taruh kursor di akhir
window.focusRupiahInput = function(inputEl) {
  if (!inputEl.dataset.originalValue) inputEl.dataset.originalValue = inputEl.value;
  setTimeout(() => {
    inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
  }, 50);
};

// Blur field harga (polis): biarkan apa adanya
window.blurRupiahInput = function(inputEl) {
  // Tidak ada pemformatan; field tetap apa adanya
};


// Hapus angka sambil melewati titik pemisah (.) saat menekan Backspace/Delete
window.handleRupiahDelete = function(inputEl, e) {
  if (e.key !== 'Backspace' && e.key !== 'Delete') return;
  e.preventDefault();

  const val = inputEl.value;
  const start = inputEl.selectionStart;
  const end = inputEl.selectionEnd;
  let newVal, newPos;

  if (start !== end) {
    newVal = val.slice(0, start) + val.slice(end);
    newPos = start;
  } else if (e.key === 'Backspace') {
    let i = start - 1;
    while (i >= 0 && val[i] === '.') i--;
    if (i < 0) return;
    newVal = val.slice(0, i) + val.slice(i + 1);
    newPos = i;
  } else {
    let i = end;
    while (i < val.length && val[i] === '.') i++;
    if (i >= val.length) return;
    newVal = val.slice(0, i) + val.slice(i + 1);
    newPos = i;
  }

  inputEl.value = newVal;
  inputEl.setSelectionRange(newPos, newPos);
  inputEl.dispatchEvent(new Event('input', { bubbles: true }));
};

// Fungsi Buka/Tutup Sidebar HP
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

// 1. Dengarkan perubahan Menu secara Real-time
onSnapshot(query(collection(db, "menus"), orderBy("name")), (snapshot) => {
  menus = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  const statusSync = document.getElementById("status-sync");
  if (statusSync) statusSync.textContent = "🟢 Terhubung Online (Real-time)";

  // Hapus item dari keranjang jika menu-nya sudah dihapus dari daftar menu
  const menuIds = new Set(menus.map(m => m.id));
  const before = cart.length;
  cart = cart.filter(c => menuIds.has(c.id));
  if (cart.length !== before) {
    renderCart();
  }

  renderMenus();
  tryRunMigration();
}, (err) => {
  const statusSync = document.getElementById("status-sync");
  if (statusSync) statusSync.textContent = "🔴 Gagal terhubung: " + err.message;
});

// 2. Dengarkan perubahan Transaksi secara Real-time
onSnapshot(query(collection(db, "transactions"), orderBy("timestamp", "desc")), (snapshot) => {
  transactions = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderLaporan();
});

// 3. Dengarkan perubahan Pelanggan secara Real-time
onSnapshot(query(collection(db, "customers"), orderBy("name")), (snapshot) => {
  customers = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderCustomerList();
  renderCustomerDropdown();
  renderPriceCustomerSelect();
}, (err) => {
  console.error("Gagal memuat pelanggan:", err);
});

// 4. Dengarkan perubahan Harga Pelanggan secara Real-time
onSnapshot(query(collection(db, "customerPrices"), orderBy("customerId")), (snapshot) => {
  customerPrices = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderPriceList();
  hitungUlangHargaCart(selectedCustomerId);
}, (err) => {
  console.error("Gagal memuat harga pelanggan:", err);
});

// 5. Dengarkan perubahan Delivery App secara Real-time
onSnapshot(query(collection(db, "deliveryApps"), orderBy("name")), (snapshot) => {
  deliveryApps = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderDeliveryAppList();
  renderDeliveryAppDropdown();
}, (err) => {
  console.error("Gagal memuat delivery app:", err);
});

// 6. Dengarkan perubahan Kategori Menu secara Real-time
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

// 7. Dengarkan perubahan Aturan Diskon secara Real-time
onSnapshot(query(collection(db, "discountRules"), orderBy("createdAt", "desc")), (snapshot) => {
  discountRules = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  // Segarkan keranjang kasir agar harga yang sudah ada berubah segera saat aturan diskon dihapus/berubah
  renderCart();
}, (err) => {
  console.error("Gagal memuat aturan diskon:", err);
});

// 6. Hitung nomor pelanggan berikutnya untuk generate ID WMxx
onSnapshot(query(collection(db, "customers")), (snapshot) => {
  let maxNum = 0;
  snapshot.docs.forEach(d => {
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
}, (err) => {
  console.error("Gagal hitung nomor pelanggan:", err);
});

// Navigasi Tab
window.switchTab = (tabName, btn) => {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('nav button').forEach(el => el.classList.remove('active'));
  document.getElementById('tab-' + tabName).classList.add('active');
  if (btn) btn.classList.add('active');

  // Sync tombol sidebar Kategori Menu (serupa Offline/Online)
  document.querySelectorAll('.channel-btn').forEach(b => {
    b.classList.remove('active');
  });
  if (tabName === 'kategori') {
    document.querySelectorAll('.channel-btn').forEach(b => {
      if (b.textContent.includes('Kategori Menu')) b.classList.add('active');
    });
  }
  // Tutup dropdown pelanggan saat pindah dari tab Kasir
  const customerListEl = document.getElementById('customer-dropdown-list');
  if (customerListEl) customerListEl.style.display = 'none';
  if (tabName !== 'harga') priceDirectCustomerId = null;
  if (tabName === 'harga') {
    renderPriceList();
  }
  if (tabName === 'rekap') {
    renderLaporan();
  }
};

// Pilih Channel (Offline/Online) — tidak reload halaman, hanya ganti tampilan
window.setChannelView = async (ch, btn) => {
  try {
    // Jika ada item di keranjang, tanya konfirmasi dulu
    if (cart.length > 0) {
      const konfirmasi = confirm(
        "Data keranjang belum disimpan. Anda yakin ingin pindah mode?\n" +
        "Data keranjang akan dihapus dan harus diisi ulang."
      );
      if (!konfirmasi) {
        return; // Batal, jangan pindah mode
      }
      // Lanjut - hapus semua data keranjang
      cart = [];
      renderCart();
      selectedCustomerId = null;
      selectedCustomerName = null;
      document.getElementById('selected-customer-display').textContent = 'Belum dipilih';
      // Reset online form juga
      const onlineCustomerIdEl = document.getElementById('online-customer-id');
      const onlineCustomerNameEl = document.getElementById('online-customer-name');
      const onlineDeliveryAppEl = document.getElementById('online-delivery-app');
      if (onlineCustomerIdEl) onlineCustomerIdEl.value = "";
      if (onlineCustomerNameEl) onlineCustomerNameEl.value = "";
      if (onlineDeliveryAppEl) onlineDeliveryAppEl.value = "";
    }

    selectedChannel = ch;
    const modeText = document.getElementById('channel-mode-text');
    if (modeText) modeText.textContent = ch;

    document.querySelectorAll('.channel-btn').forEach(b => {
      if (b.textContent.includes(ch)) b.classList.add('active');
      else b.classList.remove('active');
    });

    // Tampilkan/sembunyikan view kasir online/offline
    const kasirOffline = document.getElementById('kasir-offline-view');
    const kasirOnline = document.getElementById('kasir-online-view');
    const customerSelectorOffline = document.getElementById('customer-selector-offline');
    const btnPelanggan = document.getElementById('btn-pelanggan');
    const btnHarga = document.getElementById('btn-harga');
    const btnAplikasi = document.getElementById('btn-aplikasi');
    if (kasirOffline && kasirOnline) {
      if (ch === 'Online') {
        kasirOffline.style.display = 'none';
        kasirOnline.style.display = 'block';
        if (customerSelectorOffline) customerSelectorOffline.style.display = 'none';
        if (btnPelanggan) btnPelanggan.style.display = 'none'; // Sembunyikan tombol Pelanggan di bottom nav saat Online
        if (btnHarga) btnHarga.style.display = 'none'; // Sembunyikan tombol Harga di bottom nav saat Online
        if (btnAplikasi) btnAplikasi.style.display = 'flex'; // Tampilkan tombol Aplikasi di bottom nav saat Online
        // Jika admin berada di tab yang hanya ada di Offline (harga/pelanggan), pindah ke tab Kasir saat ke Online
        const activeTab = document.querySelector('.tab-content.active');
        if (activeTab && (activeTab.id === 'tab-harga' || activeTab.id === 'tab-pelanggan')) {
          const kasirBtn = document.querySelector("nav button[onclick*='kasir']");
          if (kasirBtn) switchTab('kasir', kasirBtn);
        }
        // Tampilkan/sembunyikan section pembayaran di cart sesuai mode
        const cartOfflineSection = document.getElementById('cart-offline-section');
        const cartOnlineSection = document.getElementById('cart-online-section');
        if (cartOfflineSection) cartOfflineSection.style.display = 'none';
        if (cartOnlineSection) cartOnlineSection.style.display = 'flex';
        // Reset input online total setoran saat pindah ke online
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
        if (btnPelanggan) btnPelanggan.style.display = 'flex'; // Tampilkan tombol Pelanggan di bottom nav saat Offline
        if (btnHarga) btnHarga.style.display = 'flex'; // Tampilkan tombol Harga di bottom nav saat Offline
        if (btnAplikasi) btnAplikasi.style.display = 'none'; // Sembunyikan tombol Aplikasi di bottom nav saat Offline
        // Tampilkan section pembayaran offline, sembunyikan online
        const cartOfflineSection = document.getElementById('cart-offline-section');
        const cartOnlineSection = document.getElementById('cart-online-section');
        if (cartOfflineSection) cartOfflineSection.style.display = 'flex';
        if (cartOnlineSection) cartOnlineSection.style.display = 'none';
        // Reset cash paid saat pindah ke offline
        const cashPaidEl = document.getElementById('cash-paid');
        if (cashPaidEl) cashPaidEl.value = "";
        const changeDisplayEl = document.getElementById('change-display');
        if (changeDisplayEl) changeDisplayEl.textContent = "";
        if (typeof renderCustomerDropdown === 'function') renderCustomerDropdown();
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
    // Use first variant price as default price for backward compatibility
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

  // Simpan aturan diskon jika ada item target dan nominal diskon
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
  alert("Menu dan aturan diskon berhasil disimpan!");
};

// Hapus Menu
window.hapusMenu = async (id) => {
  const menu = menus.find(m => m.id === id);
  if (!menu) return alert("Menu tidak ditemukan!");

  // Cek apakah menu ini terlibat dalam aturan diskon (sebagai trigger atau target)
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

    // Hapus semua aturan diskon terkait menu ini (sebagai trigger atau target)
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

// Buka / tutup daftar menu kategori (dropdown overlay)
window.toggleCategory = (category, btn) => {
  // Tentukan ID elemen berdasarkan channel yang aktif (Offline/Online)
  const isOnline = selectedChannel === 'Online';
  const wrapperId = isOnline ? `menu-${category}-items-list` : `menu-${category}-list`;
  const itemsId = isOnline ? `menu-${category}-items-online` : `menu-${category}-items`;

  const listEl = document.getElementById(wrapperId);
  const itemsEl = document.getElementById(itemsId);
  const toggle = btn.querySelector('.menu-category-toggle');
  const isHidden = listEl ? listEl.style.display === 'none' : true;

  // Tutup semua dropdown lain
  document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
    el.style.display = 'none';
  });
  document.querySelectorAll('.menu-category-toggle').forEach(t => {
    t.classList.remove('open');
  });

  if (listEl && isHidden) {
    listEl.style.display = 'block';
    toggle.classList.add('open');
    // Jika items kosong, tampilkan placeholder
    if (itemsEl && itemsEl.children.length === 0 && itemsEl.innerHTML.trim() === '') {
      itemsEl.innerHTML = `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Klik "+ Tambah ${category === 'makanan' ? 'Makanan' : 'Minuman'}" untuk menampilkan daftar.</p>`;
    }
  }
};

// Tutup dropdown saat klik di luar area tombol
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
  // Tutup popup edit harga dan kembalikan nilai asli saat klik di luar popup
  const popup = document.getElementById('edit-price-popup');
  if (popup && popup.style.display !== 'none' && !e.target.closest('.popup-box')) {
    closeEditPrice();
  }
});

// Filter menu berdasarkan pencarian
window.filterMenu = (category, searchText) => {
  // Tentukan ID elemen berdasarkan channel yang aktif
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

  itemsListEl.innerHTML = filtered.map(m => `
    <button class="menu-item" onclick="addToCart('${m.id}')">
      <div class="menu-name">${m.name}</div>
      <div class="menu-price">${rupiah(m.price)}</div>
    </button>
  `).join('');
};

function hitungUlangHargaCart(customerId) {
  cart.forEach(item => {
    const menu = menus.find(m => m.id === item.id);
    if (!menu) return;

    let newPrice = menu.price;
    let note = "";

    if (customerId) {
      const cp = customerPrices.find(p => p.customerId === customerId && p.menuId === item.id);
      if (cp && cp.price) {
        newPrice = cp.price;
        note = " (Harga Pelanggan)";
      }
    }

    item.price = newPrice;
    item.priceNote = note;
  });

  renderCart(); // tampilkan ulang keranjang dengan harga baru
}

// Dapatkan harga tampilan sesuai pelanggan yang dipilih
window.getDisplayPrice = (m) => {
  if (selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === m.id);
    if (cp && cp.price) {
      return { price: cp.price, note: ' (Harga Pelanggan)' };
    }
  }
  return { price: m.price, note: '' };
};

// Render Menu di Tab Kasir & Tab Kelola Menu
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

const makananHtml = makanan.map(m => {
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
    let displayPrice, cheapestVariant, priceNote = '';
    if (hasVariants) {
      cheapestVariant = m.variants.reduce((min, v) => v.price < min.price ? v : min, m.variants[0]);
      displayPrice = cheapestVariant.price;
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
                onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f3f4f6'"
                title="Pilih varian lain">▼ <span style="font-size:0.65rem;">Varian</span></button>
        <div class="variant-dropdown-menu" id="variant-dropdown-${m.id}" style="display:none; position:absolute; bottom:100%; right:0; margin-bottom:4px; background:#fff; border:1px solid #e5e7eb; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.15); z-index:100; min-width:180px; max-height:200px; overflow-y:auto;">
          ${m.variants.map((v, idx) => {
            const variantPrice = getDisplayPrice({ ...m, price: v.price });
            const isCheapest = v === cheapestVariant;
            return `
              <button type="button" onclick="event.stopPropagation(); selectVariantForCart('${m.id}', ${idx})"
                      style="width:100%; display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border:none; background:${isCheapest ? '#f0fdf4' : '#fff'}; cursor:pointer; text-align:left; border-bottom:${idx < m.variants.length - 1 ? '1px solid #f3f4f6' : 'none'};">
                      onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background='${isCheapest ? '#f0fdf4' : '#fff'}'">
                <div>
                  <div style="font-weight:600; font-size:0.85rem; color:#111827;">${v.name}${isCheapest ? ' <span style="font-size:0.65rem; background:#16a34a; color:#fff; padding:1px 4px; border-radius:3px; margin-left:4px;">Default</span>' : ''}</div>
                  <div style="font-size:0.75rem; color:#6b7280;">Harga: ${rupiah(v.price)}</div>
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
  }).join('') || `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Belum ada makanan.</p>`;

const minumanHtml = minuman.map(m => {
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
    let displayPrice, cheapestVariant, priceNote = '';
    if (hasVariants) {
      cheapestVariant = m.variants.reduce((min, v) => v.price < min.price ? v : min, m.variants[0]);
      displayPrice = cheapestVariant.price;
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
                onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f3f4f6'"
                title="Pilih varian lain">▼ <span style="font-size:0.65rem;">Varian</span></button>
        <div class="variant-dropdown-menu" id="variant-dropdown-${m.id}" style="display:none; position:absolute; bottom:100%; right:0; margin-bottom:4px; background:#fff; border:1px solid #e5e7eb; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.15); z-index:100; min-width:180px; max-height:200px; overflow-y:auto;">
          ${m.variants.map((v, idx) => {
            const variantPrice = getDisplayPrice({ ...m, price: v.price });
            const isCheapest = v === cheapestVariant;
            return `
              <button type="button" onclick="event.stopPropagation(); selectVariantForCart('${m.id}', ${idx})"
                      style="width:100%; display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border:none; background:${isCheapest ? '#f0fdf4' : '#fff'}; cursor:pointer; text-align:left; border-bottom:${idx < m.variants.length - 1 ? '1px solid #f3f4f6' : 'none'};">
                      onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background='${isCheapest ? '#f0fdf4' : '#fff'}'">
                <div>
                  <div style="font-weight:600; font-size:0.85rem; color:#111827;">${v.name}${isCheapest ? ' <span style="font-size:0.65rem; background:#16a34a; color:#fff; padding:1px 4px; border-radius:3px; margin-left:4px;">Default</span>' : ''}</div>
                  <div style="font-size:0.75rem; color:#6b7280;">Harga: ${rupiah(v.price)}</div>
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
  }).join('') || `<p style="color:#9ca3af; font-size:0.8rem; padding:8px;">Belum ada minuman.</p>`;

  kasirMakananItemsEl.innerHTML = makananHtml;
  kasirMinumanItemsEl.innerHTML = minumanHtml;

  // Sinkronkan ke view online juga
  if (onlineMakananItemsEl) onlineMakananItemsEl.innerHTML = makananHtml;
  if (onlineMinumanItemsEl) onlineMinumanItemsEl.innerHTML = minumanHtml;

  // Tombol filter untuk daftar menu manage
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

  // Event listener untuk tombol filter utama (dipasang setelah innerHTML)
  document.getElementById('manage-filter-all').onclick = () => filterManageMenu('all');
  document.getElementById('manage-filter-makanan').onclick = () => filterManageMenu('Makanan');
  document.getElementById('manage-filter-minuman').onclick = () => filterManageMenu('Minuman');

  // Kelompokkan menu berdasarkan kategori utama (Makanan/Minuman) lalu sub kategori (cats[1])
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
              const dp = getDisplayPrice(m);
              const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
              // Nama menu di kolom kiri: hanya varian, tanpa nama induk terpisah
              const namaHtml = hasVariants ? `
                <div style="display:flex; flex-direction:column; gap:2px; line-height:1.4;">
                  ${m.variants.slice(0,2).map(v => `
                    <div style="color:#ea580c; font-size:0.8rem; font-weight:600; line-height:1.4; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${m.name} ${v.name}</div>
                  `).join('')}
                </div>
              ` : m.name;
              // Harga kolom kanan: harga tiap varian sejajar dengan namanya di kolom kiri
              const hargaHtml = hasVariants ? `
                <div style="color:#ea580c; font-size:0.8rem; display:flex; flex-direction:column; gap:2px; text-align:right; line-height:1.4;">
                  ${m.variants.slice(0,2).map(v => `<div style="line-height:1.4; white-space:nowrap;">${rupiah(v.price)}</div>`).join('')}
                </div>
              ` : `${rupiah(dp.price)}${dp.note}`;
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

  // Terapkan filter yang sedang aktif, jangan reset ke Semua setelah edit/simpan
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

// Filter tombol daftar menu manage
window.filterManageMenu = (cat) => {
  // Update tombol utama aktif
  document.querySelectorAll('[id^="manage-filter-"]').forEach(b => {
    b.style.background = '#e5e7eb';
    b.style.color = '#374151';
  });
  const btn = document.getElementById('manage-filter-' + cat.toLowerCase());
  if (btn) { btn.style.background = '#ea580c'; btn.style.color = '#fff'; }

  // Simpan state filter agar tidak reset setelah render ulang
  if (cat === 'all') {
    menuManageFilter = { mainCat: 'all', subCat: 'all' };
  } else {
    menuManageFilter.mainCat = cat;
    menuManageFilter.subCat = 'all';
  }

  const subcatEl = document.getElementById('manage-filter-subcat');
  const listEl = document.getElementById('manage-menu-list');

  // Kelompokkan menu berdasarkan kategori utama dan sub kategori
  const byMainCat = {};
  menus.forEach(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    // Tentukan kategori utama: jika ada 'Minuman' dalam array, gunakan Minuman, else Makanan
    const mainCat = getMainCat(cats);
    const subCat = cats[1] || 'Lainnya';
    if (!byMainCat[mainCat]) byMainCat[mainCat] = {};
    if (!byMainCat[mainCat][subCat]) byMainCat[mainCat][subCat] = [];
    byMainCat[mainCat][subCat].push(m);
  });

  // Jika pilih Semua, sembunyikan tombol sub kategori dan tampilkan semua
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

  // Tampilkan tombol sub kategori untuk kategori yang dipilih
  const subcats = Object.keys(byMainCat[cat] || {});
  subcatEl.style.display = subcats.length > 0 ? 'flex' : 'none';
  
  let subcatButtons = '<button id="manage-subcat-all" style="padding:6px 12px; background:#ea580c; color:#fff; border:none; border-radius:6px; font-size:0.8rem; font-weight:600; cursor:pointer;">Semua ' + cat + '</button>';
  subcats.forEach(function(sc) {
    var scId = sc.replace(/\s+/g, '_');
    subcatButtons += '<button id="manage-subcat-' + scId + '" style="padding:6px 12px; background:#e5e7eb; color:#374151; border:none; border-radius:6px; font-size:0.8rem; font-weight:600; cursor:pointer;">' + sc + '</button>';
  });
  subcatEl.innerHTML = subcatButtons;

  // Pasang event listener untuk tombol sub kategori
  document.getElementById('manage-subcat-all').onclick = function() { filterManageSubcat(cat, 'all'); };
  subcats.forEach(function(sc) {
    document.getElementById('manage-subcat-' + sc.replace(/\s+/g, '_')).onclick = function() { filterManageSubcat(cat, sc); };
  });

  listEl.innerHTML = renderGroupNoActive(cat, byMainCat[cat] || {});
  renderQuickMenuLists();
};

// Render grup menu untuk filter (dideklarasi di awal untuk menghindari temporal dead zone)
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
            const dp = getDisplayPrice(m);
            const variantInfo = m.hasVariant && m.variants && m.variants.length > 0 
              ? `<br><small style="color:#ea580c;">Varian: ${m.variants.map(v => `${v.name} (${rupiah(v.price)})`).join(', ')}</small>`
              : '';
            return `
              <tr style="border-bottom:1px solid #e5e7eb;">
                <td style="padding:6px 8px; color:#6b7280;">${no++}</td>
                <td style="padding:6px 8px; font-weight:600;">${m.name}${variantInfo}</td>
                <td style="padding:6px 8px; text-align:right;">${rupiah(dp.price)}${dp.note}</td>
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

// Filter sub kategori daftar menu manage
window.filterManageSubcat = (mainCat, subCat) => {
  // Update tombol sub kategori aktif
  document.querySelectorAll('[id^="manage-subcat-"]').forEach(b => {
    b.style.background = '#e5e7eb';
    b.style.color = '#374151';
  });
  const btn = document.getElementById('manage-subcat-' + subCat.replace(/\s+/g, '_'));
  if (btn) { btn.style.background = '#ea580c'; btn.style.color = '#fff'; }

  menuManageFilter.mainCat = mainCat;
  menuManageFilter.subCat = subCat;

  const listEl = document.getElementById('manage-menu-list');

  // Kelompokkan menu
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
              const dp = getDisplayPrice(m);
              return `
                <tr style="border-bottom:1px solid #e5e7eb;">
                  <td style="padding:6px 8px; color:#6b7280;">${no++}</td>
                  <td style="padding:6px 8px; font-weight:600;">${m.name}</td>
                  <td style="padding:6px 8px; text-align:right;">${rupiah(dp.price)}${dp.note}</td>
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

// Render dropdown kategori di halaman Menu (hanya jenis custom yang ditambahkan admin)
const customCategories = new Map();

window.renderQuickMenuLists = function() {
  const newCatSel = document.getElementById('new-menu-category');

  const allCats = [...new Set([...menuCategories.map(c => c.name), ...Array.from(customCategories.keys())])];
  const catOpts = allCats.map(c => `<option value="${c}">${c}</option>`).join('');
  if (newCatSel) newCatSel.innerHTML = catOpts || '<option value="">-- Belum ada jenis --</option>';
};

// Tabel daftar kategori di halaman Kategori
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

// Simpan kategori menu baru (dari form utama)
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

// Edit kategori - buka popup floating dengan data lama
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
    console.error(err);
  }
};

// Tutup popup edit kategori
window.closeKategoriEditPopup = function() {
  document.getElementById('kategori-edit-popup').classList.add('popup-hidden');
};

// Simpan perubahan edit kategori (dari popup floating)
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

  // Update customCategories map: hapus nama lama, tambah nama baru
  if (namaLama && namaLama !== namaBaru) {
    customCategories.delete(namaLama);
  }
  customCategories.set(namaBaru, grup);

  // Update semua menu yang menggunakan nama kategori lama -> ganti ke nama baru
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

// Hapus kategori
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

// Edit menu - buka popup floating dengan data menu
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
    // Ambil sub kategori (index 1) yang dipilih saat pertama kali menambah menu, fallback ke index 0
    const defaultCat = cats[1] || cats[0] || 'Makanan';
    catSel.value = defaultCat;

    // Load variants if exist
    if (menu.hasVariant && menu.variants && menu.variants.length > 0) {
      loadVariantsIntoEditForm(menu.variants);
    } else {
      clearVariantFields('edit');
    }

    // Muat aturan diskon lama (jika ada) untuk menu yang diedit, agar muncul di tombol mata
    discountItems = [];
    diskonExpandedGroups = {};
    const rulesForMenu = discountRules.filter(r => r.triggerMenuId === id);
    if (rulesForMenu.length > 0) {
      // Ambil rule terakhir (atau gabungkan semua target)
      const rule = rulesForMenu[rulesForMenu.length - 1];
      rule.targetMenuIds.forEach(tid => {
        const m = menus.find(mm => mm.id === tid);
        if (m && !discountItems.find(d => d.id === m.id)) {
          discountItems.push({ ...m });
        }
      });
      // Isi nominal diskon ke input edit
      const amtInput = document.getElementById('diskon-amount-edit');
      if (amtInput) amtInput.value = rule.discountAmount || '';
    }

    popup.classList.remove('popup-hidden');
    renderDiskonBar();
    renderDiskonItems();
  } catch(err) {
    alert("Error membuka edit: " + err.message);
    console.error(err);
  }
};

// Tutup popup edit menu
window.closeMenuEditPopup = function() {
  document.getElementById('menu-edit-popup').classList.add('popup-hidden');
  // Bersihkan state diskon saat tutup popup edit
  discountItems = [];
  diskonExpandedGroups = {};
  renderDiskonBar();
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (panelEdit) panelEdit.style.display = 'none';
  const amountWrapperEdit = document.getElementById('diskon-amount-wrapper-edit');
  if (amountWrapperEdit) amountWrapperEdit.style.display = 'none';
};

// Simpan perubahan edit menu (dari popup floating)
window.simpanEditMenu = async function() {
  const idInput = document.getElementById('menu-edit-id');
  const namaInput = document.getElementById('menu-edit-nama');
  const catSel = document.getElementById('menu-edit-category');
  const hargaInput = document.getElementById('menu-edit-harga');
  const id = idInput ? idInput.value : '';
  const nama = namaInput ? namaInput.value.trim() : '';
  const kategori = catSel ? catSel.value : 'Makanan';
  const hasVariant = document.getElementById('menu-edit-has-variant')?.checked;
  
  let harga = 0;
  let variants = [];
  
  if (hasVariant) {
    variants = getVariantsFromForm('edit');
    if (variants.length === 0) return alert("Tambah minimal 1 varian dengan nama dan harga!");
    // Use first variant price as default price for backward compatibility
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
    // Hapus field harga default lama agar tidak tertinggal saat beralih ke varian
    menuData.price = deleteField();
  } else {
    menuData.hasVariant = false;
    menuData.variants = [];
  }

  await updateDoc(doc(db, "menus", id), menuData);

  // Simpan aturan diskon jika ada item target dan nominal diskon
  const diskonAmount = window.parseRupiahInput(document.getElementById('diskon-amount-edit')?.value || '0');

  // Hapus aturan diskon lama untuk menu ini (trigger) terlebih dahulu
  const existingRules = discountRules.filter(r => r.triggerMenuId === id);
  for (const r of existingRules) {
    await deleteDoc(doc(db, "discountRules", r.id));
  }

  // Simpan aturan baru hanya jika ada item target dan nominal diskon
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

// Migrasi: perbaiki semua menu lama yang kategori utamanya salah (semua jadi Makanan)
window.migrasiKategoriMenu = async () => {
  if (!confirm("Perbaiki semua data menu lama di Firebase agar kategorinya benar (Makanan/Minuman)?")) return;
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
  alert("Migrasi selesai. " + fixed + " menu diperbaiki.");
  renderMenus();
};

// Migrasi diam (tanpa konfirmasi), dipanggil otomatis saat kategori & menu termuat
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
  if (fixed > 0) {
    renderMenus();
  }
};

// Coba jalankan migrasi setelah menus dan menuCategories keduanya termuat
window.tryRunMigration = async () => {
  if (hasRunMigration) return;
  if (menuCategories.length === 0 || menus.length === 0) return;
  hasRunMigration = true;
  await migrasiKategoriMenuSilent();
};

// Buka halaman Kategori Menu (tab terpisah)
window.openQuickMenuForm = function() {
  switchTab('kategori');
};

// Simpan kategori menu baru ke Firebase (di halaman Kategori terpisah)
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

// Keranjang Belanja
window.addToCart = (id) => {
  const baseItem = menus.find(m => m.id === id);
  let price = baseItem.price;
  let priceNote = '';
  if (selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === id);
    if (cp && cp.price) {
      price = cp.price;
      priceNote = ' (Harga Pelanggan)';
    }
  }
  
  const existing = cart.find(c => c.id === id);  // ← cuma cek id, bukan price
  if (existing) {
    existing.qty += 1;
    existing.price = price;      // ← update ke harga terbaru
    existing.priceNote = priceNote;
  } else {
    cart.push({ ...baseItem, price, qty: 1, priceNote });
  }
  renderCart();

  // Tutup semua dropdown setelah memilih menu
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
};

// Hitung total diskon keranjang: diskon diterapkan sekali (flat) pada total
// item target ketika trigger ada di keranjang. Tidak dikalikan qty tiap item.
function hitungDiskonKeranjang() {
  let totalDiscount = 0;
  const detail = []; // { triggerName, targets: [{name, qty}], amount }
  discountRules.forEach(rule => {
    // Check trigger - match against baseMenuId for variant items
    const triggerQty = cart.filter(c => (c.baseMenuId || c.id) === rule.triggerMenuId).reduce((s, c) => s + c.qty, 0);
    if (triggerQty === 0) return;
    // Check targets - match against baseMenuId for variant items
    const targets = cart.filter(c => rule.targetMenuIds && rule.targetMenuIds.includes(c.baseMenuId || c.id));
    if (targets.length === 0) return;
    const targetSubtotal = targets.reduce((s, c) => s + c.price * c.qty, 0);
    if (targetSubtotal === 0) return;
    const targetQty = targets.reduce((s, c) => s + c.qty, 0);
    const discountAmount = rule.discountAmount || 0;
    // Setiap trigger (misal ayam katsu) beri 1 voucher diskon untuk 1 minuman.
    // Maksimal diskon = min(voucher dari trigger, voucher yang bisa dipakai minuman, subtotal target)
    const ruleDiscount = Math.min(discountAmount * triggerQty, discountAmount * targetQty, targetSubtotal);
    totalDiscount += ruleDiscount;
    const trigger = menus.find(m => m.id === rule.triggerMenuId);
    detail.push({
      triggerName: trigger ? trigger.name : rule.triggerMenuName,
      amount: ruleDiscount,
      targets: targets.map(t => {
        const m = menus.find(x => x.id === (t.baseMenuId || t.id));
        const cats = Array.isArray(m && m.category) ? m.category : [(m && m.category) || 'Makanan'];
        return { id: t.id, name: t.name, qty: t.qty, cats };
      })
    });
  });
  return { totalDiscount, detail };
}

function renderCart() {
  const cartEl = document.getElementById('cart-items');
  if (!cartEl) return;

  if (cart.length === 0) {
    cartEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada item dipilih.</p>`;
    document.getElementById('cart-total').textContent = "Rp 0";
    document.getElementById('cart-discount').style.display = 'none';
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

  // Tampilkan total makanan & minuman belum dicacah diskon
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

  // Tampilkan keterangan diskon dengan format "-"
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

    // Pasang event listener tombol mata (dipasang ulang setiap render karena innerHTML diganti)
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

  // Gabungkan semua targets dari semua aturan
  const allTargets = [];
  detail.forEach(d => {
    d.targets.forEach(t => allTargets.push({ ...t, triggerName: d.triggerName }));
  });

  // Level 1: Kelompokkan berdasarkan kategori utama (cats[0])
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
    // Level 2: Kelompokkan berdasarkan sub kategori (cats[1] atau 'Lainnya')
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

// Hitung dan tampilkan potongan (%) dan rupiah untuk mode Online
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

// Simpan Transaksi ke Firebase
window.simpanTransaksi = async () => {
  if (cart.length === 0) return alert("Pilih minimal 1 menu dulu!");
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA');
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const { totalDiscount } = hitungDiskonKeranjang();
  const baseTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
  const total = baseTotal - totalDiscount;
  const itemsText = cart.map(c => `${c.name} (${c.qty}x)`).join(", ");

  // Ambil data pelanggan online jika mode Online
  let onlineCustomerId = null;
  let onlineCustomerName = null;
  let onlineDeliveryApp = null;
  let onlineTotalSetoran = null;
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

  await addDoc(collection(db, "transactions"), {
    date: dateStr,
    time: timeStr,
    timestamp: now.getTime(),
    channel: selectedChannel,
    customerId: onlineCustomerId || selectedCustomerId || null,
    customerName: onlineCustomerName || selectedCustomerName || 'Umum',
    deliveryApp: onlineDeliveryApp || null,
    totalSetoran: selectedChannel === 'Online' ? onlineTotalSetoran : null,
    items: cart.map(c => ({ ...c })),
    itemsText,
    total
  });

  // Simpan customer online ke collection onlineCustomers (terpisah dari customers Offline)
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
  const onlineTotalSetoranEl = document.getElementById('online-total-setoran');
  if (onlineTotalSetoranEl) onlineTotalSetoranEl.value = "";
  const onlineTotalErrorEl = document.getElementById('online-total-setoran-error');
  if (onlineTotalErrorEl) onlineTotalErrorEl.style.display = 'none';
  // Reset online form
  const onlineCustomerIdEl = document.getElementById('online-customer-id');
  const onlineCustomerNameEl = document.getElementById('online-customer-name');
  const onlineDeliveryAppEl = document.getElementById('online-delivery-app');
  if (onlineCustomerIdEl) onlineCustomerIdEl.value = "";
  if (onlineCustomerNameEl) onlineCustomerNameEl.value = "";
  if (onlineDeliveryAppEl) onlineDeliveryAppEl.value = "";
  // Auto-generate ID pelanggan baru setelah transaksi online disimpan
  if (selectedChannel === 'Online') {
    await generateNewCustomerId();
  }
  renderCart();
  alert("✅ Transaksi berhasil disimpan!");
};

// Render Laporan & Filter Tanggal & Channel
window.renderLaporan = () => {
  const filterDateEl = document.getElementById('filter-date');
  const filterChannelEl = document.getElementById('filter-channel');
  const statOmzetEl = document.getElementById('stat-omzet');
  const statCountEl = document.getElementById('stat-count');
  const histEl = document.getElementById('tx-history');
  if (!filterDateEl || !filterChannelEl || !statOmzetEl || !statCountEl || !histEl) return;

  const selectedDate = filterDateEl.value;
  const selectedChannel = filterChannelEl.value;
  let filtered = transactions.filter(t => t.date === selectedDate);

  // Filter by channel
  if (selectedChannel !== 'all') {
    filtered = filtered.filter(t => t.channel === selectedChannel);
  }

  const omzet = filtered.reduce((sum, t) => sum + t.total, 0);
  statOmzetEl.textContent = rupiah(omzet);
  statCountEl.textContent = filtered.length + " Order";

  if (filtered.length === 0) {
    histEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Tidak ada transaksi pada tanggal ini.</p>`;
    return;
  }

  histEl.innerHTML = filtered.map(t => {
    // Tampilkan ID pelanggan untuk online, nama pelanggan untuk offline
    const customerLabel = t.channel === 'Online' && t.customerId
      ? `ID: ${t.customerId}` + (t.customerName ? ` (${t.customerName})` : '')
      : (t.customerName || 'Umum');
    return `
    <div class="tx-item">
      <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
        <span><b>${t.time}</b> • <span class="badge badge-${t.channel}">${t.channel}</span> ${t.deliveryApp ? '<span class="badge" style="background:#e0e7ff; color:#3730a3;">'+t.deliveryApp+'</span>' : ''} • <span class="badge" style="background:#f0fdf4; color:#166534;">${customerLabel}</span></span>
        <b style="color:#ea580c;">${rupiah(t.total)}</b>
      </div>
      <div style="color:#4b5563;">${t.itemsText}</div>
    </div>
  `;
  }).join('');
};

// Export ke CSV
window.exportExcel = () => {
  if (transactions.length === 0) return alert("Belum ada data transaksi untuk di-export!");
  let csv = "Tanggal,Jam,Jenis Order,Delivery App,Pelanggan,Detail Menu,Total (Rp)\n";
  transactions.forEach(t => {
    csv += `"${t.date}","${t.time}","${t.channel}","${t.deliveryApp || '-'}","${t.customerName || 'Umum'}","${t.itemsText}",${t.total}\n`;
  });
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Laporan-Kasir-Winum-${todayStr}.csv`;
  a.click();
};

// ================= PELANGGAN =================

// Render daftar pelanggan di Tab Pelanggan
function renderCustomerList() {
  const el = document.getElementById('customer-list');
  if (!el) return;
  if (customers.length === 0) {
    el.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada pelanggan. Tambahkan pelanggan di atas.</p>`;
    return;
  }
  el.innerHTML = customers.map(c => `
    <div class="customer-list-item">
      <div>
        <strong class="customer-name-link" onclick="gotoHargaCustomer('${c.id}')">${c.name}</strong>
      </div>
      <button class="customer-delete-btn" onclick="hapusPelanggan('${c.id}')">Hapus</button>
    </div>
  `).join('');
}

// Klik nama pelanggan di Tab Pelanggan -> pindah ke Tab Harga dengan pelanggan tersebut terpilih
window.gotoHargaCustomer = (customerId) => {
  priceDirectCustomerId = customerId;
  const select = document.getElementById('price-customer-select');
  if (select) select.value = customerId;
  switchTab('harga');
};

// Tambah pelanggan baru (OFFLINE ONLY - simpan ke collection customers)
window.tambahPelanggan = async () => {
  const name = document.getElementById('new-customer-name').value.trim();
  if (!name) return alert("Masukkan nama pelanggan!");

  // Generate ID pelanggan OFFLINE dari collection customers (terpisah dari Online)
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

// Hapus pelanggan
window.hapusPelanggan = async (id) => {
  if (confirm("Hapus pelanggan ini? Semua harga custom juga akan dihapus.")) {
    await deleteDoc(doc(db, "customers"), id);
    // Hapus semua harga custom milik pelanggan ini
    const cpSnap = await getDocs(query(collection(db, "customerPrices"), where("customerId", "==", id)));
    for (const d of cpSnap.docs) {
      await deleteDoc(doc(db, "customerPrices", d.id));
    }
  }
};

// Render dropdown pelanggan di kasir
function renderCustomerDropdown() {
  const el = document.getElementById('customer-dropdown-items');
  if (!el) {
    console.error('customer-dropdown-items element not found');
    return;
  }
  
  console.log('renderCustomerDropdown called, customers.length =', customers.length);
  
  if (customers.length === 0) {
    el.innerHTML = `<div style="padding:8px 12px; color:#9ca3af; font-size:0.8rem;">Belum ada pelanggan. Tambah via tab Pelanggan.</div>`;
    return;
  }
  
  const items = customers.map(c => `
    <div class="customer-dropdown-item ${selectedCustomerId === c.id ? 'selected' : ''}" onclick="event.stopPropagation(); pilihPelanggan('${c.id}', '${c.name}')" style="pointer-events:auto;">
      <span style="pointer-events:none;">${c.name}</span>
      ${selectedCustomerId === c.id ? '<span style="color:#16a34a; pointer-events:none;">✓ Aktif</span>' : ''}
    </div>
  `).join('');
  
  el.innerHTML = items;
  console.log('renderCustomerDropdown: rendered', customers.length, 'items');
}

// Toggle dropdown pelanggan di kasir
window.toggleCustomerDropdown = (btn, e) => {
  console.log('toggleCustomerDropdown called');
  try {
    if (e) e.stopPropagation();
    const list = document.getElementById('customer-dropdown-list');
    if (!list) {
      console.error('customer-dropdown-list element not found');
      return;
    }
    const isHidden = list.style.display === 'none' || list.style.display === '';
    console.log('list display before:', list.style.display, 'isHidden:', isHidden);
    
    // Tutup dropdown menu makanan/minuman yang mungkin sedang terbuka
    document.querySelectorAll('.menu-dropdown-overlay').forEach(o => o.style.display = 'none');
    document.querySelectorAll('.menu-category-toggle').forEach(t => t.classList.remove('open'));

    // Selalu render ulang dropdown sebelum ditampilkan
    renderCustomerDropdown();
    
    if (isHidden) {
      list.style.setProperty('display', 'block', 'important');
      console.log('Dropdown opened');
    } else {
      list.style.setProperty('display', 'none', 'important');
    }
  } catch (e) {
    console.error('toggleCustomerDropdown error:', e);
  }
};

// Pilih pelanggan di kasir
window.pilihPelanggan = (id, name) => {

  selectedCustomerId = id;
  hitungUlangHargaCart(id); // update harga di keranjang sesuai pelanggan
  selectedCustomerName = name;
  document.getElementById('selected-customer-display').textContent = name;
  document.getElementById('customer-dropdown-list').style.display = 'none';
  renderCustomerDropdown();
  renderMenus(); // refresh tampilan harga sesuai pelanggan
};

// Reset pelanggan
window.resetCustomer = () => {
  selectedCustomerId = null;
  selectedCustomerName = null;
  document.getElementById('selected-customer-display').textContent = 'Belum dipilih';
  document.getElementById('customer-dropdown-list').style.display = 'none';
  renderCustomerDropdown();
  renderMenus();
};

// Render select pelanggan di tab Harga
function renderPriceCustomerSelect() {
  const el = document.getElementById('price-customer-select');
  if (!el) return;
  const currentValue = el.value;
  el.innerHTML = '<option value="">-- Pilih Pelanggan --</option>' +
    customers.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  el.value = currentValue;
  if (!customers.find(c => c.id === currentValue)) el.value = '';
}

// Render daftar harga untuk pelanggan yang dipilih
window.renderPriceList = () => {
  const customerSelect = document.getElementById('price-customer-select');
  const listEl = document.getElementById('price-list');
  const container = document.getElementById('price-customer-container');
  const label = document.getElementById('price-customer-label');
  const labelName = document.getElementById('price-customer-label-name');
  if (!listEl) return;

  let customerId = null;
  let customer = null;

  if (priceDirectCustomerId) {
    customerId = priceDirectCustomerId;
    customer = customers.find(c => c.id === customerId);
    if (container) container.style.display = 'none';
    if (label) {
      label.style.display = 'block';
      if (labelName && customer) labelName.textContent = customer.name;
    }
  } else {
    customerId = customerSelect ? customerSelect.value : '';
    if (container) container.style.display = '';
    if (label) label.style.display = 'none';
    if (!customerId) {
      listEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Pilih pelanggan terlebih dahulu untuk mengedit harga.</p>`;
      return;
    }
    customer = customers.find(c => c.id === customerId);
    if (!customer) {
      listEl.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Pelanggan tidak ditemukan.</p>`;
      return;
    }
  }

  const customerPriceMap = {};
  customerPrices.filter(p => p.customerId === customerId).forEach(p => {
    customerPriceMap[p.menuId] = p.price;
  });

  listEl.innerHTML = `<div style="font-weight:600; color:#166534; margin-bottom:8px;">Edit Harga untuk: <span style="color:#16a34a;">${customer.name}</span></div>` +
    menus.map(m => {
      const customPrice = customerPriceMap[m.id];
      const hasCustom = customPrice !== undefined;
      return `
        <div class="price-list-item">
          <div class="price-info">
            <div class="price-name">${m.name}</div>
            <div class="price-category">${Array.isArray(m.category) ? m.category.join(', ') : (m.category || 'Makanan')}</div>
            <div style="font-size:0.8rem; color:#6b7280; margin-top:2px;">Harga Default: ${rupiah(m.price)}</div>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
            <div style="font-size:0.8rem; color:${hasCustom ? '#16a34a' : '#9ca3af'};">${hasCustom ? rupiah(customPrice) : 'Belum diatur'}</div>
            <button class="btn-danger" style="padding:6px 10px; font-size:0.8rem;" onclick="event.stopPropagation(); editMenuPrice('${m.id}', '${customerId}', ${m.price}, ${hasCustom ? customPrice : 0})">Edit</button>
          </div>
        </div>
      `;
    }).join('');
};

// Edit harga menu untuk pelanggan tertentu — buka popup form
window.editMenuPrice = (menuId, customerId, defaultPrice, currentCustomPrice) => {
  editingPriceMenuId = menuId;
  editingPriceCustomerId = customerId;
  const input = document.getElementById('edit-price-input');
  input.placeholder = `Harga default: ${rupiah(defaultPrice)}`;
  
  // Tampilkan label Harga Langganan
  const langgananLabel = document.getElementById('edit-price-langganan-label');
  if (langgananLabel) {
    if (currentCustomPrice) {
      langgananLabel.textContent = `Harga Langganan saat ini: ${rupiah(currentCustomPrice)}`;
      langgananLabel.style.color = '#16a34a';
    } else {
      langgananLabel.textContent = 'Harga Langganan saat ini: Belum diatur';
      langgananLabel.style.color = '#9ca3af';
    }
  }
  
  // Simpan nilai asli dan kosongkan field sebelum popup ditampilkan
  focusRupiahInput(input);
  document.getElementById('edit-price-popup').style.display = 'flex';
  document.getElementById('popup-backdrop').style.display = 'block';

  history.pushState({ editPricePopup: true }, '');

  // Focus setelah popup ditampilkan
  setTimeout(() => {
    input.focus();
    adjustPopupPosition();
  }, 100);
};
window.openEditPrice = (cartId, currentPrice) => {
  editingCartId = cartId;
  const input = document.getElementById('edit-price-input');
  input.placeholder = `Harga saat ini: ${rupiah(currentPrice)}`;
  
  // Sembunyikan label Harga Langganan saat edit dari keranjang
  const langgananLabel = document.getElementById('edit-price-langganan-label');
  if (langgananLabel) {
    langgananLabel.textContent = '';
  }
  
  // Simpan nilai asli dan kosongkan field sebelum popup ditampilkan
  focusRupiahInput(input);
  document.getElementById('edit-price-popup').style.display = 'flex';
  document.getElementById('popup-backdrop').style.display = 'block';

  // Push state agar tombol back HP bisa menutup popup
  history.pushState({ editPricePopup: true }, '');

  // Focus setelah popup ditampilkan (keyboard muncul di HP)
  setTimeout(() => {
    input.focus();
    adjustPopupPosition();
  }, 100);
};

// ================= DELIVERY APP MANAGEMENT =================

// Generate ID pelanggan otomatis untuk mode Online: WM01, WM02, WM03...
// HANYA membaca dari koleksi onlineCustomers, TIDAK membaca dari customers (Offline)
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
  console.log('generateCustomerId (Online): maxNum=', maxNum, 'nextCustomerNumber=', nextCustomerNumber, 'result=WM' + num);
  return `WM${num}`;
};

// Render daftar delivery app di tab aplikasi (bottom bar)
function renderDeliveryAppList() {
  const el = document.getElementById('delivery-app-list');
  if (!el) return;
  if (deliveryApps.length === 0) {
    el.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem;">Belum ada aplikasi delivery. Tambahkan di bawah.</p>`;
    return;
  }
  el.innerHTML = deliveryApps.map(a => `
    <div class="customer-list-item">
      <div>
        <strong>${a.name}</strong>
        <div style="font-size:0.75rem; color:#6b7280;">${a.type || 'Delivery'}</div>
      </div>
      <button class="customer-delete-btn" onclick="hapusDeliveryApp('${a.id}')">Hapus</button>
    </div>
  `).join('');
}

// Tambah delivery app baru
window.tambahDeliveryApp = async () => {
  const name = document.getElementById('new-delivery-app-name').value.trim();
  const type = document.getElementById('new-delivery-app-type').value || 'Delivery';
  if (!name) return alert("Masukkan nama aplikasi delivery!");
  
  // Cek duplikasi nama
  if (deliveryApps.find(a => a.name.toLowerCase() === name.toLowerCase())) {
    return alert("Aplikasi delivery sudah terdaftar!");
  }
  
  await addDoc(collection(db, "deliveryApps"), { name, type, createdAt: new Date().getTime() });
  document.getElementById('new-delivery-app-name').value = "";
  document.getElementById('new-delivery-app-type').value = "";
  alert("Aplikasi delivery berhasil ditambahkan!");
};

// Hapus delivery app
window.hapusDeliveryApp = async (id) => {
  if (confirm("Hapus aplikasi delivery ini?")) {
    await deleteDoc(doc(db, "deliveryApps", id));
  }
};

// Render dropdown delivery app untuk kasir online
function renderDeliveryAppDropdown() {
  const el = document.getElementById('online-delivery-app');
  if (!el) return;
  const currentValue = el.value;
  if (deliveryApps.length === 0) {
    el.innerHTML = `<option value="">-- Belum ada aplikasi delivery --</option>`;
    el.value = '';
    return;
  }
  el.innerHTML = '<option value="">-- Pilih Aplikasi Delivery --</option>' +
    deliveryApps.map(a => `<option value="${a.name}">${a.name}</option>`).join('');
  // Restore previous selection if still available
  if (deliveryApps.find(a => a.name === currentValue)) {
    el.value = currentValue;
  }
}

// Render select delivery app di tab aplikasi (untuk referensi)
window.renderDeliveryAppSelect = () => {
  // Not needed separately, dropdown is rendered in kasir tab
};

// Sesuaikan posisi popup saat keyboard HP muncul / hilang (hanya HP)
function adjustPopupPosition() {
  // Di PC, biarkan CSS yang menengahkan popup, jangan di-override JS
  if (window.innerWidth >= 768) return;

  const overlay = document.getElementById('edit-price-popup');
  if (!overlay || overlay.style.display === 'none') return;

  // Pastikan overlay menutupi layar penuh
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

// Deteksi resize visualViewport (keyboard muncul/hilang di HP)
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

  // Reset label Harga Langganan
  const langgananLabel = document.getElementById('edit-price-langganan-label');
  if (langgananLabel) {
    langgananLabel.textContent = '';
  }

  document.getElementById('edit-price-popup').style.display = 'none';
  document.getElementById('popup-backdrop').style.display = 'none';
  editingCartId = null;
  editingPriceMenuId = null;
  editingPriceCustomerId = null;

  // Hapus state yang di-push saat popup dibuka (tanpa navigasi)
  if (history.state && history.state.editPricePopup) {
    history.replaceState(null, '');
  }
};
window.simpanEditHarga = async () => {
  const input = document.getElementById('edit-price-input');
  const newPrice = input ? window.parseRupiahInput(input.value) : null;
  
  if (!newPrice || newPrice <= 0) {
    return alert("Masukkan harga yang valid!");
  }

  // Jika editing dari tab Harga (menu price untuk pelanggan)
  if (editingPriceMenuId && editingPriceCustomerId) {
    const existing = customerPrices.find(p => p.customerId === editingPriceCustomerId && p.menuId === editingPriceMenuId);
    if (existing) {
      await addDoc(collection(db, "customerPrices"), { customerId: editingPriceCustomerId, menuId: editingPriceMenuId, price: newPrice, updatedAt: new Date().getTime() });
      await deleteDoc(doc(db, "customerPrices", existing.id));
    } else {
      await addDoc(collection(db, "customerPrices"), { customerId: editingPriceCustomerId, menuId: editingPriceMenuId, price: newPrice, createdAt: new Date().getTime() });
    }
    alert("Harga langganan berhasil disimpan!");
    renderPriceList();
    renderMenus();
    closeEditPrice();
    return;
  }

  // 1. Update item di cart (editing dari keranjang kasir)
  const item = cart.find(c => c.id === editingCartId);
  if (item) {
    item.price = newPrice;
    item.priceNote = " (Edit Manual)";
  }

  // 2. Jika ada pelanggan yang dipilih, update juga customerPrices di Firebase
  if (selectedCustomerId && editingCartId) {
    const existing = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === editingCartId);
    if (existing) {
      await addDoc(collection(db, "customerPrices"), { customerId: selectedCustomerId, menuId: editingCartId, price: newPrice, updatedAt: new Date().getTime() });
      await deleteDoc(doc(db, "customerPrices", existing.id));
    } else {
      await addDoc(collection(db, "customerPrices"), { customerId: selectedCustomerId, menuId: editingCartId, price: newPrice, createdAt: new Date().getTime() });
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

// Handle tombol back HP (Android hardware back) untuk menutup popup
window.addEventListener('popstate', () => {
  const popup = document.getElementById('edit-price-popup');
  if (popup && popup.style.display !== 'none') {
    closeEditPrice();
  }
});
// Simpan harga custom untuk menu item tertentu ke pelanggan
window.simpanHargaPelanggan = async (menuId) => {
  const customerSelect = document.getElementById('price-customer-select');
  const customerId = customerSelect ? customerSelect.value : '';
  if (!customerId) return alert("Pilih pelanggan terlebih dahulu!");

  const input = document.getElementById(`custom-price-${menuId}`);
  const newPrice = input ? window.parseRupiahInput(input.value) : null;

  if (newPrice === null || newPrice === '' || isNaN(newPrice)) {
    // Kosongkan = hapus harga custom, kembali ke default
    const existing = customerPrices.find(p => p.customerId === customerId && p.menuId === menuId);
    if (existing) {
      await deleteDoc(doc(db, "customerPrices", existing.id));
    }
    alert("Harga custom dihapus. Akan menggunakan harga default.");
  } else if (newPrice <= 0) {
    return alert("Harga harus lebih dari 0!");
  } else {
    const existing = customerPrices.find(p => p.customerId === customerId && p.menuId === menuId);
    if (existing) {
      await addDoc(collection(db, "customerPrices"), { customerId, menuId, price: newPrice, updatedAt: new Date().getTime() });
      await deleteDoc(doc(db, "customerPrices", existing.id));
    } else {
      await addDoc(collection(db, "customerPrices"), { customerId, menuId, price: newPrice, createdAt: new Date().getTime() });
    }

    alert("Harga berhasil disimpan!");

  }
  hitungUlangHargaCart(selectedCustomerId);
  renderPriceList();
  renderMenus();

};


// ================= MULTI-SELECT MENU (tombol "+") =================
let menuMultiGroup = 'Makanan';
let menuMultiMode = 'cart'; // 'cart' atau 'diskon'
let menuMultiSubcatFilter = ''; // '' = tampilkan semua (tidak difilter sub kategori)
let selectedMenuMulti = new Set();
let menuMultiQty = new Map(); // { [menuId]: qty } jumlah item per menu yang dipilih
let diskonExpandedGroups = {}; // { [subcat]: true } untuk expand/tutup detail item

// Buka popup pilihan multi menu -> langsung tampilkan semua menu (filter semua)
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
  // Update label tombol aksi sesuai mode
  const addBtn = document.getElementById('menu-multi-add-btn');
  if (addBtn) {
    addBtn.textContent = menuMultiMode === 'cart' ? 'Tambah ke Keranjang' : 'Tambah Diskon';
  }
  // tandai tombol utama aktif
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

// Tutup popup multi menu
window.closeMenuMultiPopup = () => {
  const popup = document.getElementById('menu-multi-popup');
  if (popup) popup.classList.add('popup-hidden');
  selectedMenuMulti.clear();
  selectedVariantMenu.clear();
  menuMultiVariantQty.clear();
  menuMultiMode = 'cart';
};

// Pilih filter utama Makanan/Minuman -> reset sub filter, tampilkan semua menu grup tsb
window.setMenuMultiGroup = (group, btn) => {
  menuMultiGroup = group;
  if (menuMultiMode === 'cart') {
    menuMultiSubcatFilter = '';
    // selectedMenuMulti.dihapus sengaja: agar pilihan Makanan & Minuman tetap tersimpan saat pindah grup
  }
  document.querySelectorAll('.main-filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const search = document.getElementById('menu-multi-search');
  if (search) search.value = '';
  renderMenuMultiSubcatFilters();
  renderMenuMultiList();
};

// Pilih sub kategori (jenis dari input admin) -> saring daftar menu
window.setMenuMultiSubcatFilter = (s) => {
  menuMultiSubcatFilter = s;
  // Jangan hapus selectedMenuMulti: pilihan antar jenis tetap tersimpan,
  // makanan yang punya 2 jenis akan otomatis terpilih di keduanya
  renderMenuMultiSubcatFilters();
  renderMenuMultiList();
};

// Render tombol filter sub kategori (jenis kategori) untuk grup yang aktif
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

// State untuk inline variant selector di form pilih menu (multi-select)
let openVariantRowId = null;
let menuMultiVariantQty = new Map(); // key: "${menuId}_${variantIndex}" -> qty
let selectedVariantMenu = new Set(); // key: "${menuId}_${variantIndex}"

// Render daftar menu multi-select (dikombinasikan filter grup + sub kategori + pencarian)
// Saat pertama kali dibuka, menuMultiSubcatFilter = '' sehingga semua menu ditampilkan
window.renderMenuMultiList = () => {
  const container = document.getElementById('menu-multi-items');
  const countEl = document.getElementById('menu-multi-count');
  if (!container) return;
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

  // Sinkronkan state checkbox "Pilih semua"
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

  container.innerHTML = filtered.map(m => {
    const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
    const subcat = cats.find(c => c !== menuMultiGroup) || '-';
    const checked = selectedMenuMulti.has(m.id) ? 'checked' : '';
    const selClass = selectedMenuMulti.has(m.id) ? 'selected' : '';
    const qty = menuMultiQty.get(m.id) || 1;
    const safeId = String(m.id).replace(/'/g, "\\'");
    const hasVariants = m.hasVariant && m.variants && m.variants.length > 0;
    let multiName = String(m.name);
    let multiPrice = m.price;
    let variantHint = '';
    let cheapest = null;
    if (hasVariants) {
      cheapest = m.variants.reduce((min, v) => v.price < min.price ? v : min, m.variants[0]);
      multiName = `${m.name} ${cheapest.name}`;
      multiPrice = cheapest.price;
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
              <input type="checkbox" value="${variantKey}" ${vChecked} style="width:18px;height:18px;flex-shrink:0;" />
              <div style="flex:1;">
                <div style="font-weight:600; font-size:0.85rem; color:#111827;">${m.name} ${v.name}</div>
                <div style="font-size:0.75rem; color:#6b7280;">Harga: ${rupiah(v.price)}</div>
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
          <input type="checkbox" value="${safeId}" onchange="toggleMenuMulti('${safeId}')" ${checked} style="width:18px;height:18px;flex-shrink:0;" />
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

// Toggle pilihan satu menu (multi-select)
window.toggleMenuMulti = (id) => {
  if (selectedMenuMulti.has(id)) {
    selectedMenuMulti.delete(id);
    menuMultiQty.delete(id);
  } else {
    selectedMenuMulti.add(id);
    if (!menuMultiQty.has(id)) menuMultiQty.set(id, 1);
  }
  const countEl = document.getElementById('menu-multi-count');
  if (countEl) countEl.textContent = `Ditemukan ${document.getElementById('menu-multi-items').querySelectorAll('.multi-menu-item').length} menu • ${selectedMenuMulti.size} dipilih`;
  renderMenuMultiList();
};

// Kurangi jumlah item pada menu yang dipilih
window.qtyMinus = (id) => {
  const q = menuMultiQty.get(id) || 1;
  if (q > 1) menuMultiQty.set(id, q - 1);
  renderMenuMultiList();
};

// Tambah jumlah item pada menu yang dipilih
window.qtyPlus = (id) => {
  const q = menuMultiQty.get(id) || 1;
  menuMultiQty.set(id, q + 1);
  renderMenuMultiList();
};

// Pilih / batalkan semua menu yang tampil sesuai filter saat ini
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

  const countEl = document.getElementById('menu-multi-count');
  if (countEl) countEl.textContent = `Ditemukan ${filtered.length} menu • ${selectedMenuMulti.size} dipilih`;
  renderMenuMultiList();
};

// Tambahkan semua menu yang dipilih ke keranjang (mode cart) atau ke daftar diskon (mode diskon)
// Toggle inline variant selector di form pilih menu (multi-select)
window.toggleInlineVariant = (safeId, btn) => {
  if (openVariantRowId === safeId) {
    openVariantRowId = null;
  } else {
    openVariantRowId = safeId;
    const variantKey = `${safeId}_0`;
    if (!menuMultiVariantQty.has(variantKey)) menuMultiVariantQty.set(variantKey, 1);
  }
  renderMenuMultiList();
};

// Kurangi qty variant di inline dropdown
window.variantQtyMinus = (safeId, idx) => {
  const variantKey = `${String(safeId)}:::${idx}`;
  const q = menuMultiVariantQty.get(variantKey) || 1;
  if (q > 1) menuMultiVariantQty.set(variantKey, q - 1);
  renderMenuMultiList();
};

// Tambah qty variant di inline dropdown
window.variantQtyPlus = (safeId, idx) => {
  const variantKey = `${String(safeId)}:::${idx}`;
  const q = menuMultiVariantQty.get(variantKey) || 1;
  menuMultiVariantQty.set(variantKey, q + 1);
  renderMenuMultiList();
};

// Toggle pilihan variant di inline dropdown (multi-select variant)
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

// Pilih varian dari inline dropdown di form pilih menu dan tambahkan ke keranjang
window.selectVariantInline = (safeId, variantIndex) => {
  const menu = menus.find(m => m.id === safeId);
  if (!menu || !menu.variants || !menu.variants[variantIndex]) return;
  const variant = menu.variants[variantIndex];
  const variantKey = `${safeId}_${variantIndex}`;
  const qty = menuMultiVariantQty.get(variantKey) || 1;
  for (let i = 0; i < qty; i++) addVariantToCart(safeId, variant, variantIndex);
  openVariantRowId = null;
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

    // Tambahkan varian terpilih dari inline dropdown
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

// ================= DISKON BAR (tombol mata 👁 di samping Diskon +) =================

// Render tampilan bar diskon (tombol mata + jumlah item) untuk form Tambah Menu dan popup Edit Menu
window.renderDiskonBar = () => {
  const n = discountItems.length;

  // Form Tambah Menu
  const eyeBtn = document.getElementById('btn-diskon-eye');
  const countEl = document.getElementById('diskon-count');
  const amountWrapper = document.getElementById('diskon-amount-wrapper');
  if (eyeBtn && countEl) {
    countEl.textContent = n + ' item';
    eyeBtn.style.display = n > 0 ? 'flex' : 'none';
    if (amountWrapper) amountWrapper.style.display = n > 0 ? 'block' : 'none';
  }

  // Popup Edit Menu
  const eyeBtnEdit = document.getElementById('btn-diskon-eye-edit');
  const countElEdit = document.getElementById('diskon-count-edit');
  const amountWrapperEdit = document.getElementById('diskon-amount-wrapper-edit');
  if (eyeBtnEdit && countElEdit) {
    countElEdit.textContent = n + ' item';
    eyeBtnEdit.style.display = n > 0 ? 'flex' : 'none';
    if (amountWrapperEdit) amountWrapperEdit.style.display = n > 0 ? 'block' : 'none';
  }
};

// Tampilkan / sembunyikan panel daftar item diskon (type: 'main' = form Tambah Menu, 'edit' = popup Edit Menu)
window.toggleDiskonView = (type) => {
  const panel = document.getElementById('diskon-panel');
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (type === 'edit') {
    if (!panelEdit) return;
    const isHidden = panelEdit.style.display === 'none';
    // Saat membuka panel edit, sembunyikan panel utama
    if (panel) panel.style.display = 'none';
    panelEdit.style.display = isHidden ? 'block' : 'none';
    // Render hanya ke panel edit, bukan ke panel utama
    if (!isHidden) renderDiskonItems('diskon-items-list-edit');
  } else {
    if (!panel) return;
    const isHidden = panel.style.display === 'none';
    // Saat membuka panel utama, sembunyikan panel edit
    if (panelEdit) panelEdit.style.display = 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    // Render hanya ke panel utama, bukan ke panel edit
    if (!isHidden) renderDiskonItems('diskon-items-list');
  }
};

// Render daftar item di dalam panel diskon (targetId: 'diskon-items-list' atau 'diskon-items-list-edit', kosong = keduanya)
window.renderDiskonItems = (targetId) => {
  const renderTo = (containerId) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (discountItems.length === 0) {
      container.innerHTML = `<p style="color:#9ca3af; font-size:0.85rem; padding:8px;">Belum ada item diskon.</p>`;
      return;
    }

    // Dapatkan sub kategori dari menu (kategori yang bukan Makanan/Minuman)
    const getSubcats = (m) => {
      const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
      return cats.filter(c => c !== 'Makanan' && c !== 'Minuman');
    };

    // Kelompokkan discountItems berdasarkan sub kategori (item bisa muncul di beberapa sub kategori)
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

    // Untuk setiap sub kategori, cek apakah SEMUA menu dari sub kategori tersebut ada di discountItems
    Object.entries(bySubcat).forEach(([subcat, items]) => {
      // Semua menu dari sub kategori ini (sesuai grup utama saat ini)
      const allInSubcat = menus.filter(m => {
        const cats = Array.isArray(m.category) ? m.category : [(m.category || 'Makanan')];
        if (!cats.includes(menuMultiGroup)) return false;
        const subcats = getSubcats(m);
        return subcats.includes(subcat) || (subcat === 'Semua' && subcats.length === 0);
      });

      const semuaTerpilih = allInSubcat.length > 0 && allInSubcat.every(m => discountItems.some(d => d.id === m.id));
      const isExpanded = diskonExpandedGroups[subcat] === true;

      if (semuaTerpilih) {
        // Baris ringkas judul sub kategori (klik untuk expand/tutup detail)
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
        // Tampilkan individual per item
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

// Hapus satu item diskon berdasarkan id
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

// Toggle expand/tutup detail item pada satu sub kategori
window.toggleDiskonGroup = (subcat) => {
  diskonExpandedGroups[subcat] = !diskonExpandedGroups[subcat];
  renderDiskonItems();
};

// Hapus semua item diskon dari satu sub kategori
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

// Hapus semua item diskon (kedua form)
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

// Hapus semua item diskon dari popup Edit Menu
window.hapusSemuaDiskonEdit = () => {
  discountItems = [];
  diskonExpandedGroups = {};
  renderDiskonBar();
  renderDiskonItems();
  const panelEdit = document.getElementById('diskon-panel-edit');
  if (panelEdit) panelEdit.style.display = 'none';
};

// Simpan aturan diskon (trigger = menu yang sedang dibuat di form Tambah Menu)
window.simpanDiskon = () => {
  const diskonAmount = window.parseRupiahInput(document.getElementById('diskon-amount')?.value || '0');
  if (!diskonAmount || diskonAmount <= 0) return alert("Masukkan nominal diskon!");

  const triggerName = document.getElementById('new-menu-name')?.value.trim() || '';
  if (!triggerName) return alert("Isi nama menu trigger (misal: ketoprak) di form Tambah Menu!");

  const triggerMenu = menus.find(m => m.name === triggerName);
  if (!triggerMenu) return alert("Menu trigger '" + triggerName + "' belum tersimpan. Simpan menu dulu!");

  // Jika tidak ada item target, tidak menyimpan aturan baru (diskon dihapus)
  if (discountItems.length === 0) {
    discountItems = [];
    diskonExpandedGroups = {};
    renderDiskonBar();
    renderDiskonItems();
    const diskonAmountInput = document.getElementById('diskon-amount');
    if (diskonAmountInput) diskonAmountInput.value = "";
    alert("Item target diskon sudah dihapus. Aturan diskon tidak disimpan.");
    return;
  }

  // Cek duplikasi aturan (trigger + target sama)
  const exists = discountRules.some(r =>
    r.triggerMenuId === triggerMenu.id &&
    r.targetMenuIds.length === discountItems.length &&
    r.targetMenuIds.every(id => discountItems.includes(id))
  );
  if (exists) return alert("Aturan diskon untuk menu ini dan target yang sama sudah ada!");

  addDoc(collection(db, "discountRules"), {
    triggerMenuId: triggerMenu.id,
    triggerMenuName: triggerMenu.name,
    targetMenuIds: discountItems.map(d => d.id),
    discountAmount: diskonAmount,
    createdAt: new Date().getTime()
  }).then(() => {
    discountItems = [];
    diskonExpandedGroups = {};
    renderDiskonBar();
    renderDiskonItems();
    const diskonAmountInput = document.getElementById('diskon-amount');
    if (diskonAmountInput) diskonAmountInput.value = "";
    alert("Aturan diskon disimpan!");
  }).catch(err => {
    alert("Gagal simpan diskon: " + err.message);
  });
};

// ========== VARIANT FUNCTIONS ==========

// Toggle variant fields visibility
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
    // Add first variant field if empty (kosong, jangan bawa harga lama agar tidak menimpa harga satuan)
    const container = document.getElementById(containerId);
    if (container && container.children.length === 0) {
      addVariantField(mode);
    }
  } else {
    priceWrapper.style.display = 'flex';
    variantsWrapper.style.display = 'none';
  }
};

// Add a variant input row
window.addVariantField = function(mode, variantData = null) {
  const isMain = mode === 'main';
  const containerId = isMain ? 'new-menu-variants-container' : 'menu-edit-variants-container';
  const container = document.getElementById(containerId);
  
  if (!container) return;
  
  const variantIndex = container.children.length;
  const variantName = variantData ? variantData.name : '';
  const variantPrice = variantData ? variantData.price : '';
  
  const div = document.createElement('div');
  div.style.cssText = 'display:flex; gap:8px; margin-bottom:8px; align-items:center; flex-wrap:wrap;';
  div.innerHTML = `
    <input type="text" placeholder="Nama varian (contoh: Pedas)" value="${variantName}" 
           style="flex:1; min-width:120px; padding:8px; border:1px solid #d1d5db; border-radius:6px; font-size:0.9rem;" 
           data-variant-name="true" />
    <div class="price-row" style="flex:1; min-width:140px; max-width:200px;">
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

// Remove a variant input row
window.removeVariantField = function(button, mode) {
  const row = button.closest('[data-variant-name="true"]')?.parentElement || button.closest(':scope > div');
  if (row && row.parentElement) {
    row.parentElement.removeChild(row);
  }
};

// Get variants data from form
function getVariantsFromForm(mode) {
  const isMain = mode === 'main';
  const containerId = isMain ? 'new-menu-variants-container' : 'menu-edit-variants-container';
  const container = document.getElementById(containerId);
  
  if (!container) return [];
  
  const variants = [];
  // Select direct child divs (each variant row)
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

// Clear variant fields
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

// Load variants into edit form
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

// Toggle variant dropdown
window.toggleVariantDropdown = function(menuId, button) {
  // Tutup semua dropdown lain terlebih dahulu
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

// Add cheapest variant to cart (default click)
window.addCheapestVariantToCart = function(menuId) {
  const menu = menus.find(m => m.id === menuId);
  if (!menu || !menu.hasVariant || !menu.variants || menu.variants.length === 0) {
    return addToCart(menuId);
  }

  // Find cheapest variant
  const cheapestVariant = menu.variants.reduce((min, v) => v.price < min.price ? v : min, menu.variants[0]);
  const cheapestIndex = menu.variants.indexOf(cheapestVariant);
  addVariantToCart(menuId, cheapestVariant, cheapestIndex);
};

// Select specific variant from dropdown and add to cart
window.selectVariantForCart = function(menuId, variantIndex) {
  const menu = menus.find(m => m.id === menuId);
  if (!menu || !menu.variants || !menu.variants[variantIndex]) return;

  const variant = menu.variants[variantIndex];
  addVariantToCart(menuId, variant, variantIndex);

  // Close dropdown
  const dropdown = document.getElementById(`variant-dropdown-${menuId}`);
  if (dropdown) dropdown.style.display = 'none';
  const toggle = dropdown?.previousElementSibling;
  if (toggle) toggle.textContent = '▼ Varian';
};

// Add variant to cart
function addVariantToCart(menuId, variant, variantIndex) {
  const menu = menus.find(m => String(m.id) === String(menuId));
  if (!menu) return;
  let price = variant.price;
  let priceNote = '';
  
  if (selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === menuId);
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

  // Tutup semua dropdown setelah memilih menu
  document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
    el.style.display = 'none';
  });
  document.querySelectorAll('.menu-category-toggle').forEach(t => {
    t.classList.remove('open');
  });
  // Close variant dropdowns
  document.querySelectorAll('.variant-dropdown-menu').forEach(m => m.style.display = 'none');
  document.querySelectorAll('.variant-dropdown-toggle').forEach(b => b.textContent = '▼ Varian');
}

// Close variant dropdowns when clicking outside
document.addEventListener('click', (e) => {
  if (!e.target.closest('.variant-dropdown-wrapper')) {
    document.querySelectorAll('.variant-dropdown-menu').forEach(m => m.style.display = 'none');
    document.querySelectorAll('.variant-dropdown-toggle').forEach(b => b.textContent = '▼ Varian');
  }
});

// ========== VARIANT SELECTOR POPUP ==========
let variantSelectorMenuId = null;

// Open variant selector popup
window.openVariantSelector = function(menuId) {
  const menu = menus.find(m => m.id === menuId);
  if (!menu || !menu.hasVariant || !menu.variants || menu.variants.length === 0) {
    return addToCart(menuId); // Fallback to direct add
  }
  
  variantSelectorMenuId = menuId;
  const popup = document.getElementById('variant-selector-popup');
  const nameEl = document.getElementById('variant-selector-menu-name');
  const listEl = document.getElementById('variant-selector-list');
  
  nameEl.textContent = menu.name;
  
  let html = '';
  menu.variants.forEach((variant, index) => {
    const dp = getDisplayPrice({ ...menu, price: variant.price });
    html += `
      <button type="button" onclick="selectVariant(${index})" 
              style="width:100%; display:flex; justify-content:space-between; align-items:center; padding:12px 16px; border:1px solid #e5e7eb; border-radius:8px; margin-bottom:8px; background:#fff; cursor:pointer; text-align:left; transition:background 0.2s;"
              onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background='#fff'">
        <div>
          <div style="font-weight:600; font-size:0.95rem; color:#111827;">${variant.name}</div>
          <div style="font-size:0.8rem; color:#6b7280;">Harga: ${rupiah(variant.price)}</div>
        </div>
        <div style="font-weight:700; font-size:1.1rem; color:#ea580c;">${rupiah(dp.price)}${dp.note}</div>
      </button>
    `;
  });
  
  listEl.innerHTML = html;
  popup.classList.remove('popup-hidden');
};

// Close variant selector popup
window.closeVariantSelector = function() {
  document.getElementById('variant-selector-popup').classList.add('popup-hidden');
  variantSelectorMenuId = null;
};

// Select a variant and add to cart
window.selectVariant = function(variantIndex) {
  if (variantSelectorMenuId === null) return;
  
  const menu = menus.find(m => m.id === variantSelectorMenuId);
  if (!menu || !menu.variants || !menu.variants[variantIndex]) return;
  
  const variant = menu.variants[variantIndex];
  let price = variant.price;
  let priceNote = '';
  
  if (selectedCustomerId) {
    const cp = customerPrices.find(p => p.customerId === selectedCustomerId && p.menuId === variantSelectorMenuId);
    if (cp && cp.price) {
      price = cp.price;
      priceNote = ' (Harga Pelanggan)';
    }
  }
  
  // Create cart item with variant info
  const cartItemId = `${menu.id}_${variantIndex}`; // Unique ID for variant
  const existing = cart.find(c => c.id === cartItemId);
  
  if (existing) {
    existing.qty += 1;
    existing.price = price;
    existing.priceNote = priceNote;
  } else {
    cart.push({ 
      ...menu, 
      id: cartItemId, 
      baseMenuId: menu.id,
      variantIndex: variantIndex,
      variantName: variant.name,
      price, 
      qty: 1, 
      priceNote 
    });
  }
  
  renderCart();
  closeVariantSelector();
  
  // Tutup semua dropdown setelah memilih menu
  document.querySelectorAll('.menu-dropdown-overlay').forEach(el => {
    el.style.display = 'none';
  });
  document.querySelectorAll('.menu-category-toggle').forEach(t => {
    t.classList.remove('open');
  });
};

// Update getDisplayPrice to handle variant menu items (cart items with variant)
const originalGetDisplayPrice = window.getDisplayPrice;
window.getDisplayPrice = function(m) {
  // If it's a variant cart item, use its price directly
  if (m.variantIndex !== undefined && m.variants && m.variants[m.variantIndex]) {
    return { price: m.price, note: m.priceNote || '' };
  }
  return originalGetDisplayPrice(m);
};

// Inisialisasi saat halaman pertama kali dimuat
document.addEventListener('DOMContentLoaded', async () => {  // Inisialisasi nextCustomerNumber dari customers collection (Offline ONLY)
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
    console.log('nextCustomerNumber (Offline) diinisialisasi:', nextCustomerNumber);
  } catch (e) {
    console.error('Gagal inisialisasi nextCustomerNumber:', e);
  }

  const offlineBtn = document.querySelector('.channel-btn');
  if (offlineBtn) {
    setChannelView('Offline', offlineBtn);
  }
});
