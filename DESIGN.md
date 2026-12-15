# DESIGN.md: Buku Hutang

Arah visual: **Apple Liquid Glass** (iOS 26 / macOS 26 Tahoe), diterapkan pada aplikasi kas pribadi pemilik toko.

## Design Read

> Dibaca sebagai: aplikasi keuangan pribadi untuk pemilik toko non-akuntan, dalam bahasa Apple Liquid Glass, dial **ENERGY 1 / RHYTHM 1 / MOTION 2**.

- **ENERGY 1**: tenang, konten adalah fokus, chrome fungsional mengambang tanpa berisik.
- **RHYTHM 1**: satu sistem kartu dan daftar yang konsisten di semua halaman, tanpa variasi komposisi yang mencolok.
- **MOTION 2**: transisi pegas halus dan reaksi tekan nyata, bukan koreografi yang mengambil alih layar.

## Prinsip dan alasan (R-31)

| Keputusan | Alasan satu baris |
| --- | --- |
| Kaca di chrome dan kartu, dengan latar gradasi hidup di belakangnya | Mengikuti permintaan pemilik untuk Liquid Glass penuh (override R-10); gradasi memberi warna untuk diburamkan dan direfraksikan kaca. |
| Topbar tanpa garis dan tanpa bayangan, transparan di puncak halaman lalu menjadi kaca lembut saat digulir | Meniru toolbar macOS Tahoe yang menyatu dengan latar; pembatas hanya muncul saat konten lewat di bawahnya. |
| Kartu kaca transparan 56% dengan blur 30px dan garis highlight tipis | Angka uang tetap terbaca karena permukaan kaca masih cukup pekat; kaca memberi kedalaman tanpa mengurangi kontras. |
| Tipografi SF (`-apple-system`, SF Pro) di semua peran | Bahasa Apple bergantung pada San Francisco; angka memakai `tabular-nums` agar kolom rupiah tetap sejajar. |
| Aksen hijau (tint `#0a7157` terang, `#4cd98a` gelap), bukan biru sistem | Menjaga identitas Buku Hutang sekaligus tetap terasa seperti tint sistem iOS. |
| Merah untuk belanja (`--money-out`) dan biru untuk bayar hutang (`--pay`) | Warna semantik: dua jenis catatan harus langsung terbedakan di daftar dan rekap. |
| Radius konsentris: kartu 22px, kontrol 12px, sheet 28px, pil 999px | Meniru harmoninya sudut perangkat Apple; radius bertingkat memberi hierarki. |
| Latar grouped `#f2f2f7` terang, `#000000` gelap | Warna systemGroupedBackground iOS membuat kartu putih terbaca tanpa garis tebal. |
| Bayangan lembut pada kaca mengambang dan kartu | Bayangan menandai elevasi lapisan di atas gradasi latar, bukan dekorasi tiap elemen. |
| Ikon garis 1.8: keranjang untuk belanja, dompet untuk bayar hutang, sesuai maknanya | Setiap ikon harus menjelaskan isinya; keranjang dan dompet langsung dikenali untuk dua jenis catatan. |
| Fallback `backdrop-filter` berupa latar semi-opak | Browser tanpa dukungan blur tetap mendapat lapisan chrome yang terbaca. |

## Token warna

Terang: `--paper #f2f2f7`, `--surface #ffffff`, `--surface-sunk #ebebf0`, `--ink #1c1c1e`, `--ink-soft #48484a`, `--ink-muted #636366`, `--leaf #0a7157`, `--leaf-strong #07543f`, `--leaf-soft #e3f4ed`, `--money-out #c22f22`, `--pay #0b5fc9`.

Gelap: `--paper #000000`, `--surface #1c1c1e`, `--surface-sunk #2c2c2e`, `--ink #f5f5f7`, `--ink-soft #c7c7cc`, `--ink-muted #98989d`, `--leaf #4cd98a`, `--leaf-strong #8be8b0`, `--leaf-soft #123322`, `--money-out #ff7a6b`, `--pay #6aa9ff`.

Semua pasangan teks diukur ≥ 4.5:1 di kedua tema (terendah 4.85:1, muted di atas `surface-sunk` gelap).

## Kaca (glass) dan catatan override R-10

Pemilik desain meminta arah Apple Liquid Glass penuh: kaca transparan yang terlihat, bukan sekadar chrome. R-10 antislop membatasi glassmorphism ke 1-2 elemen; permintaan pemilik ini dicatat sebagai override R-10 untuk permukaan berikut:

- Chrome navigasi: `.sidebar` (panel kaca mengambang bersudut membulat), `.topbar`, `.tabbar` (kapsul kaca dengan pil aktif yang meluncur), `.fab`.
- Lapisan konten: `.card`, `.today`, `.auth-box`, `.modal`/sheet, tombol, chip, segmented control, input, tooltip grafik.

Kaca hanya terlihat bila ada warna di belakangnya, jadi `body::before` memasang gradasi cahaya lembut ala wallpaper iOS (biru, mint, krem, lilac; versi gelap biru tua, hijau, ungu). Gradasi ini yang diburamkan `backdrop-filter` di setiap panel. Kontras teks sudah diukur ulang di atas permukaan kaca: muted `#636366` di terang dan `#98989d` di gelap tetap ≥ 4.5:1.

## Gerak (MOTION 2)

- Pindah halaman: konten lama geser keluar dan mengecil sedikit, konten baru geser masuk dari sisi arah menu (View Transitions API, cadangan Web Animations), memakai pegas `cubic-bezier(0.34, 1.28, 0.5, 1)` 0.52s. Chrome (sidebar, topbar, tab bar, FAB) diam. Alasan: memberi arah dan posisi seperti navigasi dorong iOS.
- Pil kaca navigasi (tab bar mobile, sidebar desktop, segmented control): saat pindah, pil memanjang mengikuti jarak geser (squash and stretch ala cairan), lalu menyusut ke ukuran baru dengan pegas yang sedikit melewati target, badannya mampat lalu memantul (`elastic.out`), dan kilaunya menyala sebentar. Dianimasikan GSAP lewat `ui.animatePill`; alasan: kaca liquid harus terasa seperti materi yang mengalir, bukan kotak yang bergeser kaku.
- Transisi halaman: fade + naik 10px + skala 0.985, stagger 45ms, `power3.out`. Alasan: kontinuitas saat berpindah halaman tanpa mengganggu.
- Angka sisa hutang naik (count-up 0.9s), progress bar mengisi dari 0. Alasan: memberi arah perhatian ke angka utama.
- Grafik: garis digambar 0.7s dan area muncul perlahan. Alasan: menandai bahwa ini data waktu, bukan hiasan.
- Sheet/modal: backdrop fade 0.25s + buram, modal masuk dengan pegas; mobile naik dari bawah. Alasan: menjelaskan asal lapisan.
- Tekan tombol/kartu/chip: skala 0.97-0.98 dengan pegas. Alasan: umpan balik sentuh ala iOS.
- Indikator sinkronisasi berdenyut dan bilah tipis di atas saat memuat atau mengirim data. Alasan: status loading yang terlihat.
- Semua gerak berhenti di `prefers-reduced-motion: reduce`.

## Batasan yang dijaga

- Bahasa Indonesia, format rupiah integer, tanggal WIB.
- Tanpa em dash di teks UI.
- Semua kontrol native (`button`, `input`, `select`), fokus terlihat, modal menjebak dan mengembalikan fokus, target sentuh ≥ 44px di mobile.
- Tanpa dependensi atau font eksternal; semuanya memakai font sistem.
