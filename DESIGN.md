# DESIGN.md: Buku Hutang

Arah visual: **Apple Liquid Glass** (iOS 26 / macOS 26 Tahoe) dengan disiplin lapisan Apple yang ketat. Basis: `apple-design` skill (HIG) + HIG Apple.

## Design Read

> Dibaca sebagai: aplikasi keuangan pribadi untuk pemilik toko non-akuntan, dalam bahasa Apple Liquid Glass, dial **ENERGY 1 / RHYTHM 1 / MOTION 2**.

- **ENERGY 1**: tenang, konten adalah fokus, chrome fungsional mengambang tanpa berisik.
- **RHYTHM 1**: satu sistem kartu dan daftar yang konsisten di semua halaman.
- **MOTION 2**: transisi pegas singkat dan reaksi tekan nyata, bukan koreografi yang mengambil alih layar.

## Dua lapisan (liquid-glass.md, materials.md)

Pemilik memilih **disiplin Apple ketat**:

| Lapisan | Isi | Material |
| --- | --- | --- |
| Fungsional (kaca Liquid Glass) | sidebar, topbar saat digulir, tab bar mobile, sheet/modal, tooltip grafik, jam kapsul di topbar | `backdrop-filter` blur 36-44px, saturate 140%, isi 58-72% |
| Konten (material standar) | kartu, kartu ringkasan hari ini, daftar, form, tombol, chip, segmented, auth box | permukaan solid `#ffffff` / `#1c1c1e`, isian sistem `rgba(120,120,128,.12)` / `.20`, tanpa blur kaca |

Latar `body::before` adalah gradasi cahaya lembut ala wallpaper iOS (biru, mint, krem, lilac; gelap: biru tua, hijau, ungu) di belakang segalanya. Gradasi ini yang diburamkan kaca di chrome, seperti konten berwarna di bawah bar Apple.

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
- Target sentuh mobile ≥ 44px (termasuk tombol teks "Lihat kata sandi").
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
| Tab bar mengalah saat scroll (`tabBarMinimizeBehavior`) | Tab bar mobile mengecil dan turun sedikit saat scroll ke bawah (`scale .88`, `translateY 14px`, 0.35s pegas), kembali penuh saat scroll ke atas atau di dekat puncak |
| Scroll edge effect penuh | Topbar: pita kaca ber-mask + pita blur 7px setinggi 18px di bawah bar; tab bar: pita blur 8px setinggi 26px di atasnya |
| Sheet bertingkat (`is-short`, `is-tall`) | Sheet pendek dan konfirmasi memakai kaca lebih tembus pandang (46%), sheet tinggi/form besar lebih pekat (84% terang, 86% gelap) dengan transisi warna 0.28s; bentuk konsentris (sidebar 26/item 14, sheet 28/kontrol 14-16) |
| Rim highlight, tanpa kaca bertumpuk | Isi kaca 46-56% dengan saturasi 150%, gradient highlight atas 34% tipis; pil aktif tab/sidebar tanpa border dan tanpa lapisan highlight kedua |
| Ikon aktif terisi | Ikon menu/tab terpilih memakai `fill-opacity .18` dan stroke 2.05, seperti symbol fill iOS |

Catatan: skill ini menulis kartu boleh memakai kaca; keputusan pemilik tetap disiplin HIG ketat (kartu konten solid, kaca hanya di lapisan fungsional), jadi ini disengaja.

## Khusus web Apple

- **Ikon**: set SVG garis 1.8 buatan sendiri (bag, wallet, grid, list, chart, settings, dll), bukan SF Symbols karena web tidak boleh memakai SF Symbols (`web-build.md › Limits`).
- **Pilihan tema**: Terang / Gelap / Ikuti perangkat dipertahankan sebagai pengecualian permintaan pemilik atas saran `dark-mode.md` (ikuti sistem saja). Tema gelap tetap memakai token semantik yang sama.
- **Tidak ada** logo Apple, nama Apple, atau font SF yang diunduh.

## Alasan keputusan (R-31)

| Keputusan | Alasan satu baris |
| --- | --- |
| Kaca hanya di lapisan fungsional | Mengikuti `liquid-glass.md › Where the material belongs`: material memisahkan kontrol dari konten; kaca di kartu adalah defect. |
| Kartu solid `#ffffff` / `#1c1c1e` | Konten adalah angka uang; permukaan standar menjaga keterbacaan dan hierarki. |
| Gradasi wallpaper di belakang | Memberi warna untuk diburamkan kaca chrome tanpa membuat kartu konten transparan. |
| Hijau hanya di primary, FAB, ikon terpilih | Anggaran warna `liquid-glass.md › Color on glass`: aksen untuk aksi utama dan status terpilih. |
| Skala rem Dynamic Type | Teks ikut zoom pengaturan browser; judul mobile 34px seperti Large Title iOS. |
| Sheet dengan grabber dan aksi di toolbar atas | Mengikuti `sheets.md › Mobile` untuk Cancel di kiri atas dan Done di kanan atas. |
| Ikhtisar gerak 0.3-0.45s | `motion.md` dan `tokens.md`: gerak singkat, presisi, bisa dibatalkan. |
