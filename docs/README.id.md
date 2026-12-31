# 9Router Kuota 1.2.0 untuk DeepSeek Harness

Versi 1.2.0 menambahkan login dashboard lokal dari tombol 9R. Indikator di kolom prompt dan panel sidebar menampilkan sisa kuota Codex 5 jam dan mingguan untuk akun aktif yang dipilih. Keduanya tetap sinkron saat sidebar dilipat. Plugin ini gratis dan dibuat secara independen untuk DSH Desktop 0.4.0-rc.1 dan 9Router di komputer yang sama pada port 20128.

## Pasang atau perbarui di Windows

1. Simpan berkas .tgz di lokasi tetap. Biarkan dalam format .tgz.
2. Tekan Shift sambil klik kanan berkas di File Explorer, lalu pilih **Copy as path**.
3. Di DSH, buka **Plugins → Add plugin → Install a third-party plugin**. Tempel alamat lengkap berkas tanpa tanda petik. Klik **Install**, lalu **Enable now** bila ditawarkan.
4. Buka ulang DSH dan cek bahwa versi yang aktif adalah **1.2.0**. Bila masih tertulis 1.1.0, hapus hanya plugin dsh-9router-kuota lama melalui Plugins, lalu pasang paket baru.
5. Buka sesi di dalam workspace. Tombol **9R** berada di sebelah kiri pilihan model pada kolom prompt.

## Hubungkan ke dashboard

1. Pastikan 9Router lokal sudah berjalan di http://127.0.0.1:20128 dan akun Codex yang ingin dilihat aktif di 9Router.
2. Klik **9R → Hubungkan 9Router**. Jika persentase sudah muncul, langkah ini bisa dilewati.
3. Masukkan kata sandi dashboard 9Router lokal hanya di kolom sandi yang muncul. Klik **Masuk**. Jangan masukkan kata sandi ChatGPT, kata sandi DeepSeek atau API key di sana. Jangan kirim sandi ke chat.
4. Cari label **9Router terhubung**. Persentase muncul jika 9Router melaporkan kuota untuk akun tersebut. **Segarkan** mengulang permintaan. **Putuskan** menghapus sesi milik plugin dari memori.

Login di tab dashboard dan login indikator terpisah. DSH mengirim sandi yang dimasukkan ke layanan lokal 9Router melalui host DSH. Gunakan hanya di instalasi DSH dan 9Router lokal yang Anda percaya. Plugin tidak menyimpan sandi di berkas. Login memberi sesi dashboard ke plugin. Sesi ini tetap di memori host dan hanya digunakan untuk membaca status, daftar akun aktif dan kuota. Plugin tidak mengambil cookie browser, kunci API, atau data login CLI.

Anda mungkin perlu masuk lagi setelah memuat ulang DSH, membuka jendela baru, atau saat sesi berakhir. Sesi plugin berakhir paling lambat setelah 8 jam dan dibersihkan setelah 30 menit tanpa pemeriksaan. Sesi dashboard dapat berakhir lebih awal.

## Baca indikator

- Persentase kiri menunjukkan sisa 5 jam dan persentase kanan menunjukkan sisa mingguan. Label dapat disingkat menjadi 5j dan Mgg pada area sempit. Klik indikator untuk melihat waktu reset setempat.
- Tanda garis berarti angka belum tersedia. Hanya nilai kuota yang benar-benar dilaporkan sebagai nol ditampilkan sebagai 0%.
- Gunakan panah untuk berpindah akun sesuai urutan prioritas 9Router. Misalnya, 2/3 berarti akun aktif kedua dari tiga. Pemilihan ini hanya mengubah tampilan. Saat rotasi akun aktif, akun yang melayani permintaan chat terakhir bisa berbeda.
- Panel **Token sesi DSH** menghitung token masuk, termasuk cache, dan token keluar pada sesi ini. Jumlah tersebut tidak dipakai untuk menaksir kuota akun.
- Pemeriksaan otomatis berjalan setiap 5 menit saat aktif dan bisa lebih awal setelah waktu reset. **Jeda** menghentikan pemantauan di kedua tampilan. **Tutup** atau Esc hanya menutup detail. Plugin menyimpan hasil kuota di memori sampai 20 detik. 9Router juga bisa menyimpan hasil sementara.
- **Kuota** dan **Usage** membuka dashboard asli melalui Browser DSH. Untuk membuka langsung, gunakan http://localhost:20128/dashboard/quota dan http://localhost:20128/dashboard/usage.

## Jika persentase belum muncul

- **Hubungkan** muncul terus — periksa kata sandi dashboard, selesaikan pengaturan awal pada dashboard jika perlu, lalu coba lagi. Mode SSO tanpa login sandi belum didukung.
- **Tanpa akun** — periksa apakah ada akun Codex aktif pada 9Router yang berjalan di port 20128.
- **Belum ada** atau **Cek akun** — periksa akun dan batas pemakaian di Quota Tracker. Perbarui koneksi akun melalui 9Router bila diminta. Bila dashboard tidak melaporkan salah satu periode, plugin menampilkan tanda garis untuk periode itu.
- **Offline** — cek 9Router dan portnya. Tujuan plugin tetap di 127.0.0.1 port 20128.

## Teknis dan pengujian

Komponen tampilan menggunakan slot conversation.input.right dan sidebar.footer.action. Daftar akun dan kuota dibaca melalui GET /api/providers/client serta GET /api/usage/{id}. Login menggunakan GET /api/auth/status dan POST /api/auth/login sesuai antarmuka dashboard 9Router. Dukungan sesi HTTP memakai tough-cookie dengan pustaka pendukung yang disertakan di dalam paket. Lisensi ada di lib/vendor/NOTICES.txt. Versi 9Router lain dapat memiliki API berbeda.

Pengujian login, penyegaran, dan pemutusan dilakukan pada profil web DSH 0.4.0-rc.1 di Linux dengan server 9Router 0.6.5 dengan kata sandi dan tanpa akun Codex. Persentase dan pergantian dua akun diuji dengan data simulasi yang juga memerlukan login. Belum diuji langsung di DSH Desktop Windows atau dengan langganan Codex Anda.
