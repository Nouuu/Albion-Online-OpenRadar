# Tutorial Albion Online Android dengan OpenRadar PC

Panduan ini menghubungkan Albion Online yang berjalan di Android ke OpenRadar di PC Windows atau Linux. PCAPdroid menangkap trafik di ponsel dan mengirim stream PCAP melalui jaringan lokal ke OpenRadar. Tidak perlu memasang aplikasi OpenRadar di Android.

## Yang Dibutuhkan

- PC Windows atau Linux dengan OpenRadar versi yang mendukung Android PCAP receiver.
- Ponsel Android dengan Albion Online dan [PCAPdroid](https://github.com/emanuele-f/PCAPdroid) terpasang.
- Ponsel dan PC berada di jaringan Wi-Fi/LAN yang sama.
- TCP port `5057` dapat diakses dari ponsel ke PC.

Koneksi internet game tetap menggunakan jaringan Android. PC dan ponsel hanya bertukar data capture di LAN.

## 1. Jalankan OpenRadar di PC

1. Pastikan OpenRadar dapat menangkap trafik lokal seperti biasa. Di Windows, pasang Npcap jika belum terpasang. Di Linux, pasang dependensi `libpcap` dan berikan izin capture sesuai petunjuk di [README](../README.md#linux).
2. Jalankan OpenRadar.
3. Catat alamat LAN PC dari baris `Server: http://<alamat>:5001 (LAN)` yang muncul di terminal. Gunakan alamat IP yang sama untuk tujuan PCAPdroid, tetapi dengan port `5057`.
4. Pastikan terminal menampilkan `Android PCAP receiver: :5057 (TCP)`. Jika alamat/port berbeda, gunakan alamat dan port yang ditampilkan.

Contoh: bila alamat LAN PC adalah `192.168.1.20`, tujuan PCAPdroid adalah `192.168.1.20`, port `5057`.

## 2. Izinkan Koneksi di Firewall PC

Izinkan koneksi masuk **TCP port `5057`** dari jaringan lokal tepercaya pada firewall Windows atau Linux. Terapkan aturan ke profil/jaringan privat dan, bila firewall mendukungnya, batasi sumber ke subnet Wi-Fi rumah atau LAN yang digunakan.

Port `5001` adalah dashboard OpenRadar; port `5057` adalah penerima capture Android. Ponsel perlu menjangkau port `5057` agar paket game bisa diteruskan.

## 3. Atur PCAPdroid di Android

1. Buka PCAPdroid dan buka pengaturan **Dump mode**.
2. Pilih **TCP Exporter (pcap-over-ip)**. Jangan memilih UDP Exporter.
3. Di pengaturan exporter, masukkan IP LAN PC dan port `5057`.
4. Kembali ke layar utama PCAPdroid dan mulai capture.
5. Saat Android meminta izin koneksi VPN, tinjau permintaannya lalu izinkan agar PCAPdroid dapat menangkap trafik lokal. Android hanya mengizinkan satu VPN aktif pada satu waktu; hentikan VPN lain sementara bila diperlukan.

> Nama atau letak menu dapat sedikit berbeda antarversi PCAPdroid. Pastikan mode yang dipilih adalah TCP Exporter/PCAP-over-IP, bukan mode ekspor file atau UDP.

## 4. Mulai Bermain dan Buka Radar

1. Mulai capture di PCAPdroid terlebih dahulu.
2. Buka Albion Online di ponsel dan masuk ke permainan.
3. Buka dashboard OpenRadar di PC melalui `http://localhost:5001`.
4. Tunggu event game masuk. Untuk melihat dashboard dari browser ponsel/perangkat lain, buka URL LAN OpenRadar pada port `5001`.

OpenRadar memilih paket UDP port Albion `5056` dari stream PCAPdroid dan mengabaikan trafik lainnya. Tidak perlu mengaktifkan dekripsi TLS di PCAPdroid.

## Pemecahan Masalah

- **OpenRadar tidak menerima paket:** pastikan OpenRadar berjalan, terminal menunjukkan receiver pada port `5057`, dan IP tujuan PCAPdroid adalah IP LAN PC yang benar.
- **PCAPdroid gagal terhubung:** pastikan ponsel dan PC berada di Wi-Fi/LAN yang sama, TCP `5057` diizinkan firewall, dan router tidak mengaktifkan client/AP isolation.
- **Capture berjalan tetapi radar kosong:** pastikan Albion sudah dibuka setelah capture dimulai dan PCAPdroid menggunakan TCP Exporter. Coba pindah area atau lakukan aksi dalam game untuk menghasilkan trafik.
- **Tidak bisa memakai VPN lain:** Android hanya mengizinkan satu VPN aktif. Hentikan VPN lain saat menggunakan mode capture PCAPdroid.
- **Dashboard tidak bisa dibuka dari ponsel:** ini terpisah dari pengiriman capture. Gunakan URL LAN OpenRadar dengan port `5001`; dashboard di ponsel tidak diperlukan untuk capture.

## Batasan dan Keamanan

- Penerima OpenRadar tidak mengautentikasi pengirim. Batasi TCP port `5057` ke jaringan lokal tepercaya dan jangan meneruskan port tersebut ke internet.
- PCAPdroid menangkap trafik di perangkat, tetapi OpenRadar tidak dapat mendekripsi paket game yang terenkripsi. Hasil tetap mengikuti batasan protokol dan deteksi OpenRadar.
- Jika perlu menonaktifkan penerima Android, jalankan OpenRadar dengan `-mobile-pcap ""`. Untuk port lain, gunakan `-mobile-pcap ":<port>"` dan samakan port itu di PCAPdroid serta firewall.