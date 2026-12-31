# Monitor kuota 9Router untuk DeepSeek Harness · 1.3.0

Klik **9R** di kolom prompt atau **9Router → Cek sisa** di sidebar. Pilih provider dan akun dari daftar untuk melihat sisa kuota, saldo, serta waktu reset setempat. Kedua tampilan memakai pilihan yang sama. Memilih akun di sini tidak mengubah model, prioritas akun, atau rotasi permintaan di 9Router.

Plugin independen untuk DSH 0.4.0-rc.1 dan 9Router lokal di `127.0.0.1:20128`. Kontrak API yang diperiksa: 9Router 0.6.5. Tidak ada layanan perantara.

## Instalasi

Ekstrak ZIP, lalu pilih **satu** cara. Jika **Plugins** sudah menampilkan versi **1.3.0** dalam keadaan aktif, langsung buka sesi. Paket npm dan installer memuat plugin yang sama.

### Windows x64: installer

1. Jalankan DSH Desktop setidaknya sekali agar profil `desktop` tersedia. Tutup DSH sebelum memasang lewat CLI atau installer.
2. Jalankan `dist\dsh-9router-kuota-1.3.0-windows-amd64.exe` sebagai pengguna biasa. Installer belum ditandatangani secara digital. Bila kebijakan perangkat memerlukan tanda tangan, gunakan paket npm melalui **Plugins**.
3. Installer menyimpan paket di `%LOCALAPPDATA%\DSH-9Router-Kuota\packages` lalu memanggil `dsh.cmd plugin --profile desktop add` bawaan Desktop. Biarkan paket di sana untuk pemasangan ulang oleh DSH. Berkas lain dengan nama sama tetapi isi berbeda tidak akan ditimpa.
4. Buka DSH kembali. Periksa **Plugins → 9Router** dan aktifkan bila sebelumnya dinonaktifkan. Untuk lokasi Desktop yang berbeda, jalankan dari PowerShell di folder hasil ekstraksi:

```powershell
.\dist\dsh-9router-kuota-1.3.0-windows-amd64.exe -desktop 'D:\Program\DeepSeek Harness' -profile desktop
```

Installer memerlukan DSH Desktop, bukan instalasi Node.js atau Go terpisah. Ia tidak memasang 9Router atau membuat akun provider.

### Paket npm lokal: DSH Desktop

1. Letakkan `dist\dsh-9router-kuota-1.3.0.tgz` di lokasi tetap. Jangan ekstrak berkas TGZ.
2. Di **Plugins → Add plugin → Install a third-party plugin**, masukkan path absolut TGZ tanpa tanda petik. Klik **Install**, lalu **Enable now** jika ditawarkan.
3. Jika versi lama masih terdaftar dan DSH menolak pendaftaran ganda, simpan paket lama, hapus hanya `dsh-9router-kuota` lewat **Plugins**, lalu pasang versi baru. Untuk kembali ke versi lama, gunakan langkah yang sama dengan paket sebelumnya.

### DSH Web dari npm

Jalankan dari folder hasil ekstraksi dengan CLI `dsh` milik instalasi Web. Sesuaikan nama profil bila bukan `web`.

```powershell
$paket = (Resolve-Path .\dist\dsh-9router-kuota-1.3.0.tgz).Path
dsh plugin --profile web add "$paket" --ignore-scripts
```

Perintah itu memasang paket sekaligus mendaftarkan bundle di profil Web. `npm install` saja hanya memasang modul, bukan mendaftarkannya pada DSH. CLI npm tidak mengelola profil `desktop`. Paket lokal tidak memerlukan publikasi ke registry npm. Jika memakai folder sumber sebagai tautan instalasi, jangan pindahkan folder tersebut selama masih terdaftar.

## Hubungkan 9Router

1. Aktifkan koneksi yang ingin dipantau di 9Router lokal. Buka sesi DSH, lalu klik **9R**. Jika data sudah tampil, lewati langkah login.
2. Klik **Hubungkan 9Router**. Masukkan hanya sandi dashboard 9Router lokal di kolom sandi, lalu klik **Masuk**. Jangan gunakan sandi provider atau API key. Jangan kirim sandi lewat chat.
3. Pilih koneksi lewat daftar atau panah. Nomor menunjukkan urutan prioritas. Email disamarkan dan kode pendek membedakan akun selama tampilan masih terbuka. Jika koneksi dihapus atau dinonaktifkan, pilih kembali akun yang diinginkan.

Login plugin terpisah dari login browser. Host DSH mengirim sandi ke dashboard lokal; plugin tidak menyimpannya di berkas. Cookie dashboard hanya ada di memori host, terpisah antarjendela. **Putuskan** menghapus sesi plugin. Sesi berakhir paling lambat setelah 8 jam atau 30 menit tanpa pemeriksaan. Anda mungkin perlu masuk kembali setelah memuat ulang DSH. Mode SSO tidak didukung oleh kolom sandi.

## Membaca kuota dan reset

| Koneksi | Yang ditampilkan | Reset |
| --- | --- | --- |
| Codex | Periode yang dilaporkan, termasuk sesi, mingguan, review, atau Spark | Kredit manual pada OAuth atau access token yang memenuhi syarat; jadwal per periode bila tersedia |
| Claude Code | Sesi, mingguan, dan batas khusus model | Kredit manual untuk OAuth dengan hak reset yang dapat dipakai; masa tunggu bila dilaporkan |
| Kimi AI, Gemini CLI, GitHub Copilot, DeepSeek, dan lainnya | Semua periode, model, saldo, atau batas yang dilaporkan untuk akun terpilih | Waktu reset otomatis bila tersedia |
| Qwen, provider kustom, atau koneksi tanpa data sisa kuota | Jumlah permintaan dan token hari ini jika statistik 9Router memuat ID koneksi tersebut | Tidak ada tombol reset manual tanpa API resmi |

Daftar mengikuti seluruh koneksi aktif dari 9Router, bukan daftar nama yang ditentukan plugin. Detail hanya diminta untuk akun yang dipilih. Angka persentase menyatakan **sisa**, bukan pemakaian. Saldo uang, kuota tanpa batas, jumlah terpakai, dan angka nol dibedakan. Jika kuota tidak dilaporkan, plugin tidak menebak persentase dari token. **Token sesi DSH** menghitung masukan termasuk cache dan keluaran sesi ini, terpisah dari statistik harian 9Router.

**Reset manual:** pilih akun, periksa nama provider, kode akun dan kredit, lalu klik **Reset**. Pilih **Batal** atau **Gunakan 1 kredit**. Konfirmasi terakhir dapat menghabiskan satu kredit dan tidak bisa dibatalkan. Host memeriksa kembali akun serta hak reset, menolak konfirmasi lama atau ganda, lalu meminta pembaruan data. Jika hasil belum pasti, periksa **Kuota** sebelum mencoba lagi. Plugin tidak mengulang permintaan reset secara otomatis.

**Reset otomatis:** 9Router 0.6.5 hanya menyediakan API penukaran kredit untuk Codex dan Claude Code. Untuk koneksi lain, provider yang menentukan jadwal reset. Plugin membaca ulang data sesudah waktu itu dan setiap 5 menit selama tampilan aktif. **Segarkan** hanya membaca ulang data. **Jeda** menghentikan pemeriksaan berkala di kedua panel. Menutup detail tidak membatalkan reset yang sudah dikirim. Plugin tidak menghapus riwayat, memodifikasi batas provider, atau membuka blokir akun secara paksa.

## Bila data belum muncul

- **Tanpa akun**: cek apakah koneksi sudah aktif di 9Router.
- **Belum ada**: 9Router belum menyediakan angka sisa kuota. Buka **Kuota** atau **Usage** untuk memeriksa sumbernya.
- **Cek akun**: periksa otorisasi akun provider di 9Router. Sesi dashboard yang masih aktif belum tentu berarti akun provider masih valid.
- **Offline**: pastikan `http://127.0.0.1:20128` dapat diakses pada komputer host DSH. Jika Browser DSH tidak tersedia, buka `http://localhost:20128/dashboard/quota` atau `http://localhost:20128/dashboard/usage` di browser lokal.
- **Reset tidak muncul**: periksa tipe koneksi, sisa kredit, masa tunggu, dan syarat yang ditetapkan provider. Tiket konfirmasi berlaku paling lama 5 menit. Gunakan **Segarkan** setelah datanya berubah.

## Sumber dan pengujian

Jalankan dari folder sumber dalam ZIP. `npm test` memerlukan Node.js 22.19 atau lebih baru. `npm run build` juga membutuhkan Go dan `tar.exe` bawaan Windows yang mendukung ZIP (bsdtar). Tidak ada dependensi npm yang perlu diunduh untuk membangun plugin.

```powershell
npm test
npm run build
```

Build menjalankan pengujian, membuat paket dengan `npm pack`, menyematkan TGZ ke installer Windows x64, lalu mengemas sumber, tes, lisensi dan kedua artefak ke dalam ZIP di `dist`. Pengujian menggunakan server HTTP lokal sementara dan data sintetis, tanpa sandi atau kredit akun nyata.

Host menyediakan rute khusus pemilik DSH `/api/r9kuota.summary`. Ia membaca `/api/providers` (cadangan versi lama: `/api/providers/client`), `/api/usage/{id}` dan, jika kuota tidak tersedia, `/api/usage/stats?period=today`. Login memakai `/api/auth/status` dan `/api/auth/login`. Hanya setelah konfirmasi, penukaran dikirim ke `/api/usage/{id}/codex-reset-credits` atau `/api/usage/{id}/claude-reset`. Kontrak versi 9Router lain dapat berbeda. Pustaka cookie disertakan; lihat `lib/vendor/NOTICES.txt` untuk lisensinya.
