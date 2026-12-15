# DESIGN.md: Buku Hutang

Arah visual: **Apple Liquid Glass** (iOS 26 / macOS 26 Tahoe) dengan disiplin lapisan Apple yang ketat. Basis: `apple-design` skill (HIG) + HIG Apple.

## Design Read

> Dibaca sebagai: aplikasi keuangan pribadi untuk pemilik toko non-akuntan, dalam bahasa Apple Liquid Glass, dial **ENERGY 1 / RHYTHM 1 / MOTION 2**.

- **ENERGY 1**: tenang, konten adalah fokus, chrome fungsional mengambang tanpa berisik.
- **RHYTHM 1**: satu sistem kartu dan daftar yang konsisten di semua halaman.
- **MOTION 2**: transisi pegas singkat dan reaksi tekan nyata, bukan koreografi yang mengambil alih layar.

## Kaca di semua lapisan (override penuh pemilik)

Pemilik meminta efek kaca Liquid Glass diterapkan ke **semua elemen**, termasuk kartu, tombol, input, chip, segmented, ikon, dan panel, seperti semangat *Adopting Liquid Glass* tetapi diperluas ke seluruh permukaan. Ini adalah override penuh atas aturan HIG "kaca hanya di lapisan fungsional" dan R-10 antislop, dicatat sebagai keputusan pemilik.

| Kelompok | Isi | Material |
| --- | --- | --- |
| Chrome navigasi | sidebar, topbar saat digulir, tab bar mobile, sheet/modal, tooltip grafik, toast, menu tambah | blur 2px, saturate 200%, isi 7-18%, rim asimetris repo + kroma |
| Kartu dan panel | `.card`, kartu ringkasan hari ini, kartu statistik (highlight hijau), auth box, empty state | blur 2px, brightness 1.1, isi 6-8%, rim, sheen, **cincin refraksi** di tepi |
| Panel dalam | `.summary-line`, `.chart-summary`, `.note-box`, `.hint`, `.auth-notice`, `.empty` | glassmorphism: isi 55% terang / 9% gelap (`--nested-bg`), border tipis, blur 2px, bayangan lembut, di atas kaca kartu (bukan panel WebGL terpisah) |
| Kontrol | tombol netral, tombol kecil, chip, segmented, text button, input, select, search, tanggal, amount, big field, clock | tombol netral, `.big-btn` non-primary, chip non-aktif, `.text-btn`, `.seg` jadi panel WebGL transparan (`.gl-pane`); tombol primary/danger, chip aktif, input, dan chrome tetap kaca CSS yang ikut nilai slider; lebih pekat saat fokus/ditekan |
| Ikon dan badge | `.tx-icon`, `.choose-icon`, `.acc-icon`, `.tag`, nomor langkah | tint kaca (hijau/merah/biru transparan), blur 2px, rim |
| FAB | tombol tambah | tint hijau kaca 85% + blur 2px, melebur jadi menu kaca |

Latar `body::before` adalah **foto pemandangan** (`assets/glass/bg-puncak-bogor.jpg`, kebun teh Puncak Bogor dengan Gunung Gede di belakangnya), `cover`, tetap saat digulir. Di tema terang **tanpa scrim** (`--wallpaper-scrim` transparan 0) sehingga warna foto tampil apa adanya, sesuai permintaan pemilik. Di tema gelap latar tetap tanpa pelapis (`--wallpaper-scrim` 0); panel kaca digambar shader sebagai kaca asap gelap (`mix` ke warna gelap sekitar 72% sebelum sorot dan tint) yang tetap merefraksi foto di belakangnya. Ada centang "Pelapis gelap di latar" di panel kontrol bagian Latar (tampil di tema terang maupun gelap, default mati) yang menambahkan lapisan gelap 0.40 pada latar lewat `body.dim-bg::after`. Shader memakai scrim itu untuk seluruh pemandangan, termasuk sampel kaca (`sampleBlur` memakai `sampleSceneLod`), jadi gambar latar dan semua elemen kaca ikut menggelap seragam; palet teks tetap mengikuti tema agar konsisten.

**Liquid Glass WebGL (utama).** Mengikuti `archisvaze/liquid-glass` versi WebGL: dua kanvas WebGL penuh layar (`js/glass-webgl.js`) memakai shader dan nilai slider yang sama. Kanvas belakang (z-index di atas wallpaper dan scrim, di bawah konten) menggambar wallpaper, scrim, lalu panel kaca konten (`.card`, `.today`, `.auth-box`, `.segmented`, ditambah panel kecil `.btn` netral, `.big-btn` non-primary, `.chip` non-aktif, `.text-btn`, dan `.seg`, maksimal 32 panel per kanvas). Kanvas depan (transparan di luar panel, z-index 15 di atas konten dan di bawah elemen chrome) menggambar kaca chrome: sidebar, jam, tombol dan panel kontrol, serta tab bar mobile, supaya kacanya tidak tertutup kartu saat digulir dan ikut berubah oleh slider. Elemen di dalam modal, menu tambah, atau panel kontrol dikecualikan. `.empty` dan panel dalam lain tidak lagi digambar shader, melainkan glassmorphism CSS di atas kaca kartu. Per fragment: SDF rounded-rect menentukan bentuk panel, bezel melengkung dihitung dengan `surfaceHeight(t) = (1 - (1-t)^4)^0.25`, sinar dibelokkan dengan hukum Snell (`sinR = sin(slopeAngle) / IOR`), lalu wallpaper diambil dengan offset `-grad * displacement` dan di-blur lewat mipmap tekstur (kanvas power-of-two 2048x1024, `generateMipmap`, `LINEAR_MIPMAP_LINEAR`) pada level sesuai slider Blur, diratakan dengan 9 sampel di sekelilingnya; pada Blur maksimum (40) hasilnya kaca frosted yang halus, tanpa bayangan ganda. Ditambah sorot specular dari arah kiri-atas (`pow(rimDot * rimFalloff, 1.5)`), inner shadow, inner rim, tint putih dari slider, dan bayangan luar lembut. Nilai default (sama dengan `webgl.html`): thickness 50, bezel 60, IOR 3.0, blur 1.5, specular 0.55, tint 8%, shadow 0.5. Tidak ada pengangkatan atau penurunan luminance adaptif: shader sama dengan demo `archisvaze/liquid-glass`, ditambah lapisan tint putih paling akhir dan transparansi. Permukaan CSS (tombol primary, input, modal, sheet) tetap memakai isi kaca sendiri (62% putih di terang, 84% gelap di gelap) dengan blur dari slider Blur. Elemen DOM-nya dibuat transparan (`body.glass-webgl`), border/shadow/cincin CSS dimatikan karena shader sudah menggambarnya; panel kecil (tombol, chip, segmen) bertanda kelas `gl-pane`. Nilai slider juga disalin ke variabel CSS (`--lg-blur`, `--glass-rim-line`, `--glass-shadow`, isi kaca) lewat `syncCssFromLook()`, jadi topbar, modal, menu tambah, tombol bertinta, dan input ikut berubah bersama panel WebGL. Posisi panel dibaca ulang tiap frame (scroll, transisi, resize) relatif terhadap kotak kanvas itu sendiri, jadi kaca selalu tepat di atas elemennya walau ada scrollbar atau perbedaan lebar viewport; tema gelap/terang mengganti scrim yang dipakai shader. Tanpa Three.js, tanpa dependensi.

**Warna teks seragam.** Teks memakai satu palet untuk seluruh halaman sesuai tema: tema terang memakai `data-tone="light"` (teks gelap, aksen gelap, halo terang tipis), tema gelap memakai `data-tone="dark"` (teks terang, aksen terang, halo gelap tipis). Atribut ini dipasang di `<html>` oleh `js/theme.js`, jadi semua kartu, sidebar, header, tab bar, dan panel kontrol selalu konsisten dan tidak berubah-ubah saat digulir. Halo tipis menjaga keterbacaan di atas bagian foto yang terang atau gelap.

**Judul halaman di header.** Judul dan subjudul tiap halaman (Beranda, Catatan, Rekap, Pengaturan) pindah dari badan halaman ke `.topbar-heading` di header, sejajar dengan jam dan tombol kontrol, sehingga tidak hilang saat digulir dan tidak menyisakan ruang kosong di atas kartu. `App.render()` memperbarui teksnya dan menganimasikannya halus saat pindah menu.

**Bounce overscroll.** Native overscroll dimatikan (`overscroll-behavior: none`) dan diganti bounce buatan `js/app.js`: saat sudah di puncak/dasar lalu digulir lagi (wheel atau sentuh), `.sidebar`, `.main`, `.tabbar`, `.fab`, dan `.glass-panel` diberi `translate: 0 var(--app-bounce)` dengan redaman karet (maks 88px) lalu dilepas dengan pegas kritis sangat cepat (k=1100, c=66, selesai sekitar 0,1 detik) dan jeda lepas 40ms supaya terasa instan. Karena kaca WebGL membaca `getBoundingClientRect` tiap frame, kartu, tombol, menu, tab bar, FAB, dan kaca ikut memantul bersama teks. Nonaktif saat `prefers-reduced-motion`.

**Panel kontrol.** Tombol sliders di sisi kanan topbar (di sebelah jam, `.topbar-right`, sejajar dengan tepi kolom konten) membuka panel kaca yang ditempatkan tepat di bawah tombolnya dengan tepi kanan sejajar (tinggi maksimum berhenti di atas tab bar di mobile) berisi slider Pembiasan (Ketebalan 10-200, Bezel 2-60, IOR 1.0-3.0 step 0.05) dan Tampilan (Blur 0-40 step 0.5, Specular 0-1 step 0.05, Transparansi 0-100%, Tint 0-40% seperti `webgl.html`, Bayangan 0-1 step 0.05), ditambah "Kembalikan default". Transparansi menurunkan alfa pane kaca (di WebGL, kanvas belakang bercampur dengan latar asli dan kanvas depan makin tembus ke konten di belakangnya; di CSS, isi kaca makin bening). Slider Kejernihan dihapus karena hasilnya hanya sama dengan slider Blur; cukup Blur untuk mengatur keburaman kaca, dan Blur maksimum (40, diperluas dari 12) kini menghasilkan kaca frosted yang halus. Tint adalah campuran ke putih 0-40% persis rentang `webgl.html` (di atas 40% kaca jadi putih susu, jadi maksimumnya dikembalikan ke 40%). Ada juga centang "Pendar teks" (default aktif) dan slider "Tingkat pendar" (0-100%, default 100%) yang mengatur kekuatan halo `text-shadow` di sekitar teks lewat variabel `--text-glow` dan `--text-glow-strong`; saat centang dimatikan, slider nonaktif dan pendar dilepas sepenuhnya. Nilai warna halo mengikuti tema (halo terang untuk teks gelap, halo gelap untuk teks terang). Di bagian Tampilan juga ada pilihan "Warna teks": pemilih warna untuk menimpa `--ink`, `--ink-soft`, dan `--ink-muted` di seluruh halaman lewat `applyTextColor()` (warna redup diturunkan alfanya 0.86 dan 0.74), dengan tombol "Otomatis" untuk kembali ke palet tema. Warna ini tidak mengubah warna aksen (hijau/merah/biru). Nilai default sama dengan demo: thickness 50, bezel 60, IOR 3.0, blur 1.5, specular 0.55, tint 8%, transparansi 0%, shadow 0.5. Tint diterapkan paling akhir sebagai campuran ke putih, jadi tint 0% jernih dan makin naik tint makin menambah putih sedikit demi sedikit seperti demo repo. Nilai disimpan di `localStorage` (`kasbuku.glass.v2`), `Escape` menutup panel, dan berlaku untuk semua kaca WebGL maupun CSS (lihat di atas).

**Pemilih latar.** Panel yang sama punya bagian Latar: 4 preset (Puncak Bogor, Puncak Pangalengan, Puncak Ciwidey, Kebun Teh di `assets/glass/`, sumber Wikimedia Commons), kolom tempel URL gambar (butuh CORS dari server gambar, pesan galat ditampilkan bila gagal), dan tombol unggah gambar (dibaca sebagai data URL, disimpan bila muat di localStorage). Latar tersimpan di `kasbuku.glass.bg.v1`, mengganti tekstur WebGL sekaligus variabel CSS `--wallpaper` (untuk cadangan CSS).

**Topbar saat digulir** adalah kaca jernih tanpa isi, tanpa saturasi, tanpa brightness: hanya `backdrop-filter: blur(12px)` pada lapisan yang lebih tinggi dari bar (`height: calc(100% + 48px)`, 44px di mobile) dengan mask yang memudar mulus dari blur penuh di atas sampai transparan di bawah, jadi konten yang lewat di bawahnya memburam tanpa mengubah warna atau kecerahan dan menyatu dengan sidebar tanpa garis tepi header. Header dibuat lebih tinggi (72px desktop, 64px mobile) supaya lapisan pudarnya punya ruang. Saat header digulir, jam dan tombol kontrol ikut melebur ke blur header: kacanya dilepas dari kanvas depan dan latar CSS-nya dibuat transparan, jadi tidak ada kaca terpisah yang menonjol di atas header. Tidak ada pita blur terpisah atau garis di bawah header; garis pemisah di bawah judul kartu hutang (`debt-main`) dan di bawah judul halaman masuk (`auth-brand`) juga dihapus. Tanpa Three.js, tanpa dependensi.

**Cadangan CSS (bila WebGL mati).** Bila WebGL tidak tersedia atau `prefers-reduced-transparency` aktif, kelas `glass-webgl` dilepas dan kaca CSS berlaku: resep `polidario/Frontend-Projects` (`liquid-glass-vue`) tanpa turbulence, **isi hampir nol** (6-8%), **blur hanya 2px**, `brightness(1.1)`, **rim inset asimetris** `inset 6px 6px 0 -6px` + `inset 0 0 8px 1px`, **kroma tepi 1px**, sheen tipis, dan **cincin refraksi tepi** lewat `::after` berisi salinan wallpaper yang dibelokkan `filter: url(#glassLens)` (peta perpindahan `assets/glass/lens-ring.png` dari SDF, bezel 14%, `mask-composite: exclude` 18px). Refraksi cadangan memakai `filter` biasa karena `backdrop-filter: url(#...)` tidak dijalankan WebKit (bug 245510, diuji langsung).

Kontras di tema terang diatur oleh tint dan kaca itu sendiri, bukan scrim: pada default (tint 8%) kaca menampilkan foto apa adanya dengan lapisan putih tipis seperti demo repo, jadi teks di atas bagian foto yang gelap bisa kurang terbaca; menaikkan Tint menambah putih untuk memperkuat kontras. Di tema gelap, kaca diberi dasar asap gelap 72% di shader tanpa pelapis di latar, jadi teks terang terbaca sambil refraksinya tetap terlihat; pelapis gelap opsional lewat centang di panel kontrol. Permukaan CSS (tombol primary, input, modal, sheet) tetap memakai isi kaca sendiri (62% putih di terang, 84% gelap di gelap) sehingga teksnya tetap terbaca, dan saat WebGL mati (cadangan CSS) kartu memakai isi 62% terang / 84% gelap.

`prefers-reduced-transparency` mematikan kanvas WebGL dan semua blur, mengganti permukaan kaca ke warna opak `--surface`, dan menyembunyikan cincin refraksi; `prefers-contrast: more` mempertegas teks, garis, dan fokus; `prefers-reduced-motion` menghentikan semua gerak.

## Token warna (semantik Apple)

| Peran | Terang | Gelap | Catatan |
| --- | --- | --- | --- |
| `--surface` (bg-cell) | `#ffffff` | `#1c1c1e` | kartu dan kontrol isi |
| `--surface-sunk` (grouped) | `#f2f2f7` | `#2c2c2e` | latar dalam kartu |
| `--field-bg` (fill-2) | `rgba(120,120,128,.12)` | `rgba(120,120,128,.20)` | kepekatan gelap diturunkan dari .24 agar teks redup tetap ≥ 4.5:1 |
| `--ink` (label) | `#000000` | `#ffffff` | 18.5:1+ di semua kaca |
| `--ink-soft` (label-2) | `#3c3c43` | `#d1d1d6` | 9.6:1+ |
| `--ink-muted` | `#636366` | `#a8a8ad` | terendah 4.7:1 pada isian gelap, 5.0:1+ pada kaca terang |
| `--leaf` aksen | `#0a7157` | `#4cd98a` | tombol utama, FAB, ikon terpilih |
| `--money-out` | `#c22f22` | `#ff7a6b` | belanja |
| `--pay` | `#0b5fc9` | `#6aa9ff` | bayar hutang |

Warna aksen dijatah: tombol primary, FAB, ikon tab/menu terpilih. Chip aktif dan pil segmented memakai isian netral (`--chip-active-bg`, `--seg-active`), bukan hijau.

## Tipografi (skala Dynamic Type, rem)

Font sistem: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui`. Tanpa font eksternal, tanpa file SF.

| Gaya | Ukuran | Pemakaian |
| --- | --- | --- |
| Large Title | 2.125rem (34px) | judul halaman di mobile, sisa hutang |
| Title 1 | 1.75rem (28px) | judul auth |
| Title 3 | 1.25rem (20px) | judul kartu, judul modal |
| Headline/Body | 1.0625rem (17px) | teks isi di mobile |
| Subhead | 0.9375rem (15px) | body desktop, nilai rupiah |
| Footnote | 0.8125rem (13px) | label, tombol kecil |
| Caption | 0.75rem (12px) | keterangan, jam |

Semua `font-size` memakai `rem`, jadi ikut pengaturan ukuran teks browser atau sistem.

## Bentuk, bayangan, gerak

- Radius konsentris ala Apple (saran skill: 10/14/22): kartu 22px (24px di mobile), kontrol 14px, sheet 30px, kapsul 999px.
- Bayangan kartu tipis (elevasi 1), bayangan besar hanya untuk lapisan kaca mengambang dan modal.
- Gerak: pil kaca liquid (tab bar, sidebar, segmented) memanjang lalu menyusut dengan pegas 0.36s, badan mampat-memantul `elastic.out` 0.44s, kilau menyala 0.14s; transisi halaman hanya menggeser lapisan konten `#view` 0.34s (`cubic-bezier(0.32, 0.72, 0, 1)`) dengan Web Animations API, chrome tidak dibekukan sehingga pil kaca meluncur tanpa jeda; sheet naik 0.36s; modal 0.36s. Semua berhenti di `prefers-reduced-motion: reduce`.
- Topbar transparan di puncak halaman, lalu kaca lembut ber-mask pudar saat digulir (scroll edge effect), tanpa garis dan tanpa bayangan.

## Aksesibilitas

- Kontras teks diukur ≥ 4.5:1 di terang dan gelap, termasuk di atas kaca dan isian.
- Target sentuh mobile ≥ 44px (termasuk tombol ikon mata 44×44 di dalam kolom kata sandi).
- Fokus terlihat di semua kontrol (`:focus-visible`), modal menjebak dan mengembalikan fokus, Escape menutup, `aria-current="page"` di menu aktif.
- `prefers-reduced-transparency`: kaca jatuh ke permukaan opak. `prefers-contrast: more`: teks, garis, dan fokus dipertegas. `prefers-reduced-motion`: semua gerak berhenti.
- Sheet mobile mengikuti `sheets.md`: grabber di tepi atas, Batal di kiri atas, aksi utama di kanan atas, geser-turun untuk menutup.

## Pemetaan skill `liquid-glass-design` (SwiftUI/UIKit) ke web

| Konsep skill | Implementasi web di sini |
| --- | --- |
| `glassEffect(.regular)` | `backdrop-filter: blur(36-44px) saturate(140%)` + isi 58-72% + border highlight tipis pada sidebar, topbar saat digulir, tab bar, sheet, tooltip |
| `glassEffect(.regular.tint(...))` / `.glassProminent` | Tombol primary, FAB, dan chip/segmented aktif memakai tint hijau atau isian netral; kaca tetap tanpa tint |
| `.interactive()` | Sorot cahaya radial di dalam kaca (`.is-pressed::after`, variabel `--px/--py`) yang mengikuti jari/pointer pada menu, tab, segmen, tombol sheet, dan FAB; aktif saat ditekan dan lewat keyboard |
| `GlassEffectContainer` + `spacing` | Satu set token kaca bersama (blur, saturasi, isi, highlight) untuk semua kaca fungsional; pil aktif di dalam tab bar/sidebar menyatu sebagai lapisan sorot, bukan blur kedua |
| `glassEffectID` + `withAnimation` (morphing) | `ui.animatePill`: pil kaca memanjang lalu menyusut dan memantul saat berpindah menu, tab, dan segmen |
| Scroll edge effect | Topbar memakai mask pudar saat digulir; tab bar mobile punya pita blur 8px yang memudar 26px di atasnya |
| Anti-pattern nested glass | Jam di topbar memakai isian standar `surface-sunk`, bukan kaca, karena berada di atas topbar kaca |
| Tint mode / aksesibilitas kaca | `prefers-reduced-transparency`, `prefers-contrast: more`, dan `prefers-reduced-motion` mematikan blur/sorot/gerak sesuai kebutuhan |
| Tombol bermorph jadi menu (Adopting Liquid Glass) | FAB melebur jadi panel kaca "Catat apa?" yang tumbuh dari posisi FAB (transform-origin pojok kanan bawah, sudut 999px ke 24px); halaman di belakang tetap terlihat, klik di luar atau Escape menutup, tombol kembali |
| Tab bar tetap penuh saat scroll | Perilaku mengecil (`tabBarMinimizeBehavior`) dihapus atas permintaan pemilik; tab bar mobile tetap 62px di semua posisi scroll |
| Scroll edge effect | Topbar: satu lapisan blur ber-mask pudar di bawah bar tanpa pita terpisah (dihapus atas permintaan pemilik karena tampak seperti garis di bawah header); tab bar: pita blur 8px setinggi 26px di atasnya |
| Sheet bertingkat (`is-short`, `is-tall`) | Sheet pendek dan konfirmasi memakai kaca lebih tembus pandang (46%), sheet tinggi/form besar lebih pekat (84% terang, 86% gelap) dengan transisi warna 0.28s; bentuk konsentris (sidebar 26/item 14, sheet 28/kontrol 14-16) |
| Rim highlight, tanpa kaca bertumpuk | Isi kaca 46-56% dengan saturasi 150%, gradient highlight atas 34% tipis; pil aktif tab/sidebar tanpa border dan tanpa lapisan highlight kedua |
| Ikon aktif terisi | Ikon menu/tab terpilih memakai `fill-opacity .18` dan stroke 2.05, seperti symbol fill iOS |

Catatan: skill ini menulis kartu boleh memakai kaca; pemilik kemudian meminta kaca di semua elemen, jadi sekarang kartu, tombol, input, chip, dan ikon juga kaca (lihat bagian "Kaca di semua lapisan").

## Khusus web Apple

- **Ikon**: set SVG garis 1.8 buatan sendiri (bag, wallet, grid, list, chart, settings, dll), bukan SF Symbols karena web tidak boleh memakai SF Symbols (`web-build.md › Limits`).
- **Pilihan tema**: Terang / Gelap / Ikuti perangkat dipertahankan sebagai pengecualian permintaan pemilik atas saran `dark-mode.md` (ikuti sistem saja). Tema gelap tetap memakai token semantik yang sama.
- **Tidak ada** logo Apple, nama Apple, atau font SF yang diunduh.

## Alasan keputusan (R-31)

| Keputusan | Alasan satu baris |
| --- | --- |
| Kaca di semua elemen (chrome, kartu, kontrol, ikon) | Permintaan pemilik untuk Liquid Glass penuh; override HIG dan R-10 dicatat di atas. |
| Topbar tanpa garis dan tanpa bayangan, transparan di puncak halaman lalu menjadi kaca lembut saat digulir | Meniru toolbar macOS Tahoe yang menyatu dengan latar; pembatas hanya muncul saat konten lewat di bawahnya. |
| Kartu kaca transparan 58% dengan blur 28px dan rim highlight | Angka uang tetap terbaca (kontras 18:1) sambil memberi kedalaman kaca seperti demo Liquid Glass. |
| Hijau hanya di primary, FAB, ikon terpilih | Anggaran warna `liquid-glass.md › Color on glass`: aksen untuk aksi utama dan status terpilih. |
| Skala rem Dynamic Type | Teks ikut zoom pengaturan browser; judul mobile 34px seperti Large Title iOS. |
| Sheet dengan grabber dan aksi di toolbar atas | Mengikuti `sheets.md › Mobile` untuk Cancel di kiri atas dan Done di kanan atas. |
| Ikhtisar gerak 0.3-0.45s | `motion.md` dan `tokens.md`: gerak singkat, presisi, bisa dibatalkan. |
| Tombol, chip, dan segmen jadi panel WebGL transparan; panel dalam jadi glassmorphism | Permintaan pemilik: semua kaca harus bening dan menyatu dengan kartu, sedangkan panel di dalam kartu tetap terbaca; satu set slider mengatur keduanya. |
