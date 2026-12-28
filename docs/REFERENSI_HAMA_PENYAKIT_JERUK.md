# Referensi Hama, Penyakit, dan Gangguan Tanaman Jeruk (`CITRUS`)

Disusun dari basis pengetahuan terverifikasi TaniPilot: [`backend/src/knowledge-base/data/citrus-knowledge.json`](../backend/src/knowledge-base/data/citrus-knowledge.json) (versi `1.2.0`, **44 entri**).

> **Catatan Kejujuran Sumber:** Seluruh entri diringkas dari halaman publik yang benar-benar berhasil dibuka (`HTTP 200`) pada **2026-12-27** (32 entri awal) dan **2026-12-29** (+12 entri tambahan). Tidak ada gejala, referensi, maupun dosis bahan kimia yang dikarang. 11 entri dari EPPO Global Database hanya memuat metadata taksonomi, kode EPPO, sinonim, dan nama umum sesuai isi halaman *overview* publiknya.

## Ringkasan Sumber

| Sumber | Jumlah Entri | Cakupan Informasi | Status Akses |
|---|---:|---|---|
| **UC Statewide IPM Program (UC ANR)** (`ipm.ucanr.edu`) | 33 | Deskripsi, gejala, faktor lingkungan, rekomendasi pengendalian non-dosis | Terbuka publik tanpa login (`HTTP 200`) |
| **EPPO Global Database** (`gd.eppo.int`) | 11 | Taksonomi resmi, kode EPPO (`XANTCI`, `CTV000`, `DIAPCI`, `ELSIFA`, `DACUDO`, `PENIDI`, `PENIIT`, `GUIGCI`, `MYCOCI`, `AONDAU`, `CERTCA`), sinonim, nama umum | Terbuka publik tanpa login (`HTTP 200`) |

## Tabel Ringkas Seluruh Referensi (44 Entri)

| # | Masalah / Hama / Penyakit | Nama Ilmiah | Topik | Sumber | Tautan | Pembaruan |
|---:|---|---|---|---|---|---|
| 1 | Huanglongbing (HLB / Citrus Greening / CVPD) | *Candidatus Liberibacter asiaticus* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/huanglongbing](https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/) | 2023-07 |
| 2 | Busuk Pangkal Batang / Blendok (Phytophthora Gummosis) | *Phytophthora spp.* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/phytophthora-gummosis](https://ipm.ucanr.edu/agriculture/citrus/phytophthora-gummosis/) | 2019-01 |
| 3 | Busuk Akar Phytophthora (Phytophthora Root Rot) | *Phytophthora citrophthora / Phytophthora parasitica* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/phytophthora-root-rot](https://ipm.ucanr.edu/agriculture/citrus/phytophthora-root-rot/) | 2019-01 |
| 4 | Busuk Cokelat Buah (Brown Rot) | *Phytophthora spp.* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/brown-rot](https://ipm.ucanr.edu/agriculture/citrus/brown-rot/) | 2019-01 |
| 5 | Busuk Akar Armillaria (Oak Root Fungus) | *Armillaria mellea* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/armillaria-root-rot](https://ipm.ucanr.edu/agriculture/citrus/armillaria-root-rot/) | 2019-01 |
| 6 | Busuk Akar Kering (Dry Root Rot) | *Fusarium solani* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/dry-root-rot](https://ipm.ucanr.edu/agriculture/citrus/dry-root-rot/) | 2019-01 |
| 7 | Bercak Septoria Buah (Septoria Spot) | *Septoria citri* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/septoria-spot](https://ipm.ucanr.edu/agriculture/citrus/septoria-spot/) | 2019-01 |
| 8 | Exocortis (Viroid Kulit Batang Mengelupas) | *Citrus exocortis viroid (CEVd)* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/exocortis](https://ipm.ucanr.edu/agriculture/citrus/exocortis/) | 2019-01 |
| 9 | Psorosis (Penyakit Sisik Kulit Batang Jeruk) | *Citrus psorosis ophiovirus* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/psorosis](https://ipm.ucanr.edu/agriculture/citrus/psorosis/) | 2019-01 |
| 10 | Virus Tristeza Jeruk (Citrus Tristeza Virus / CTV) | *Closterovirus tristezae* | `disease` | EPPO Global Database | [eppo:CTV000](https://gd.eppo.int/taxon/CTV000) | — |
| 11 | Melanose / Busuk Pangkal Buah Phomopsis | *Diaporthe citri* | `disease` | EPPO Global Database | [eppo:DIAPCI](https://gd.eppo.int/taxon/DIAPCI) | — |
| 12 | Kudis / Scab Jeruk (Citrus Scab) | *Elsinoë fawcettii* | `disease` | EPPO Global Database | [eppo:ELSIFA](https://gd.eppo.int/taxon/ELSIFA) | — |
| 13 | Antraknosa Jeruk (Anthracnose) | *Colletotrichum gloeosporioides* | `disease` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/anthracnose](https://ipm.ucanr.edu/agriculture/citrus/anthracnose/) | 2019-01 |
| 14 | Jamur Hijau Pascapanen Jeruk (Green Mould / Penicillium digitatum) | *Penicillium digitatum* | `disease` | EPPO Global Database | [eppo:PENIDI](https://gd.eppo.int/taxon/PENIDI) | — |
| 15 | Jamur Biru Pascapanen Jeruk (Blue Mould / Penicillium italicum) | *Penicillium italicum* | `disease` | EPPO Global Database | [eppo:PENIIT](https://gd.eppo.int/taxon/PENIIT) | — |
| 16 | Bercak Berminyak Jeruk (Greasy Spot of Citrus) | *Zasmidium citri-griseum* | `disease` | EPPO Global Database | [eppo:MYCOCI](https://gd.eppo.int/taxon/MYCOCI) | — |
| 17 | Kutu Loncat Jeruk (Asian Citrus Psyllid / ACP) | *Diaphorina citri* | `vector` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/asian-citrus-psyllid](https://ipm.ucanr.edu/agriculture/citrus/asian-citrus-psyllid/) | 2024-11 |
| 18 | Kanker Jeruk (Asiatic Citrus Canker) | *Xanthomonas citri pv. citri* | `quarantine` | EPPO Global Database | [eppo:XANTCI](https://gd.eppo.int/taxon/XANTCI) | — |
| 19 | Bercak Hitam Jeruk (Citrus Black Spot / CBS) | *Phyllosticta citricarpa* | `quarantine` | EPPO Global Database | [eppo:GUIGCI](https://gd.eppo.int/taxon/GUIGCI) | — |
| 20 | Penggerek / Ulat Peliang Daun Jeruk (Citrus Leafminer) | *Phyllocnistis citrella* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citrus-leafminer](https://ipm.ucanr.edu/agriculture/citrus/citrus-leafminer/) | 2025-02 |
| 21 | Kutu Daun Jeruk (Aphids) | *Aphis spiraecola / Aphis gossypii / Toxoptera aurantii* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/aphids](https://ipm.ucanr.edu/agriculture/citrus/aphids/) | 2020-07 |
| 22 | Trips Jeruk (Citrus Thrips) | *Scirtothrips citri* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citrus-thrips](https://ipm.ucanr.edu/agriculture/citrus/citrus-thrips/) | 2025-01 |
| 23 | Kutu Kebul Jeruk (Whiteflies) | *Dialeurodes citri / Aleurothrixus floccosus / Siphoninus phillyreae / Parabemisia myricae* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/whiteflies](https://ipm.ucanr.edu/agriculture/citrus/whiteflies/) | 2025-02 |
| 24 | Kutu Putih / Kutu Dompolan Jeruk (Mealybugs) | *Planococcus citri / Pseudococcus spp.* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/mealybugs](https://ipm.ucanr.edu/agriculture/citrus/mealybugs/) | 2017-02 |
| 25 | Tungau Merah Jeruk (Citrus Red Mite) | *Panonychus citri* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citrus-red-mite](https://ipm.ucanr.edu/agriculture/citrus/citrus-red-mite/) | 2025-01 |
| 26 | Tungau Kuning / Broad Mite | *Polyphagotarsonemus latus* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/broad-mite](https://ipm.ucanr.edu/agriculture/citrus/broad-mite/) | 2025-01 |
| 27 | Kutu Perisai Hitam (Black Scale) | *Saissetia oleae* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/black-scale](https://ipm.ucanr.edu/agriculture/citrus/black-scale/) | 2017-02 |
| 28 | Kutu Lunak Cokelat (Brown Soft Scale) | *Coccus hesperidum* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/brown-soft-scale](https://ipm.ucanr.edu/agriculture/citrus/brown-soft-scale/) | 2017-02 |
| 29 | Kutu Perisai Berbantal Kapas (Cottony Cushion Scale) | *Icerya purchasi* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/cottony-cushion-scale](https://ipm.ucanr.edu/agriculture/citrus/cottony-cushion-scale/) | 2017-02 |
| 30 | Kutu Sisik Citricola (Citricola Scale) | *Coccus pseudomagnoliarum* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citricola-scale](https://ipm.ucanr.edu/agriculture/citrus/citricola-scale/) | 2025-01 |
| 31 | Penggerek Kulit Buah Jeruk (Citrus Peelminer) | *Marmara gulosa* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citrus-peelminer](https://ipm.ucanr.edu/agriculture/citrus/citrus-peelminer/) | 2017-02 |
| 32 | Siput Kebun Cokelat (Brown Garden Snail) | *Cantareus aspersus (= Helix aspersa)* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/brown-garden-snail](https://ipm.ucanr.edu/agriculture/citrus/brown-garden-snail/) | 2017-02 |
| 33 | Nematoda Jeruk (Citrus Slow Decline) | *Tylenchulus semipenetrans / Hemicycliophora arenaria* | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/nematodes](https://ipm.ucanr.edu/agriculture/citrus/nematodes/) | 2018-08 |
| 34 | Lalat Buah Oriental (Oriental Fruit Fly) | *Bactrocera dorsalis* | `pest` | EPPO Global Database | [eppo:DACUDO](https://gd.eppo.int/taxon/DACUDO) | — |
| 35 | Kutu Perisai Ungu (Purple Scale) | — | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/purple-scale](https://ipm.ucanr.edu/agriculture/citrus/purple-scale/) | 2017-02 |
| 36 | Tungau Datar Jeruk (Citrus Flat Mite) | — | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citrus-flat-mite](https://ipm.ucanr.edu/agriculture/citrus/citrus-flat-mite/) | 2025-01 |
| 37 | Tungau Kuncup Jeruk (Citrus Bud Mite) | — | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/citrus-bud-mite](https://ipm.ucanr.edu/agriculture/citrus/citrus-bud-mite/) | 2025-01 |
| 38 | Tungau Laba-laba Bintik Dua (Twospotted Spider Mite) | — | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/twospotted-spider-mite](https://ipm.ucanr.edu/agriculture/citrus/twospotted-spider-mite/) | 2025-01 |
| 39 | Belalang Daun Jeruk (Katydids) | — | `pest` | UC Statewide IPM Program (UC ANR) | [ucipm:agriculture/citrus/katydids](https://ipm.ucanr.edu/agriculture/citrus/katydids/) | 2025-01 |
| 40 | Kutu Perisai Merah California (California Red Scale) | *Aonidiella aurantii* | `pest` | EPPO Global Database | [eppo:AONDAU](https://gd.eppo.int/taxon/AONDAU) | — |
| 41 | Lalat Buah Mediterania (Mediterranean Fruit Fly / Medfly) | *Ceratitis capitata* | `pest` | EPPO Global Database | [eppo:CERTCA](https://gd.eppo.int/taxon/CERTCA) | — |
| 42 | Embun Jelaga (Sooty Mold) | *Capnodium / Fumago / Scorias spp.* | `secondary_condition` | UC Statewide IPM Program (UC ANR) | [ucipm:pestnotes/pn74108](https://ipm.ucanr.edu/PMG/PESTNOTES/pn74108.html) | 2020-09 |
| 43 | Defisiensi dan Toksisitas Mineral pada Jeruk (Hara Makro/Mikro) | — | `nutrient_deficiency` | UC Statewide IPM Program (UC ANR) | [ucipm:home-and-landscape/mineral-deficiencies-and-toxicities](https://ipm.ucanr.edu/home-and-landscape/mineral-deficiencies-and-toxicities/) | — |
| 44 | Luka Bakar Matahari pada Kulit Batang & Cabang (Sunburn) | — | `physiological_disorder` | UC Statewide IPM Program (UC ANR) | [ucipm:home-and-landscape/sunburn-fruits-and-nuts](https://ipm.ucanr.edu/home-and-landscape/sunburn-fruits-and-nuts/) | — |

---

## 1. Penyakit Tanaman Jeruk (16 Entri)

### Huanglongbing (HLB / Citrus Greening / CVPD)
- **Nama Ilmiah:** *Candidatus Liberibacter asiaticus*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Huanglongbing (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/)
- **ID Dokumen:** `ucipm:agriculture/citrus/huanglongbing` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2023-07

Penyakit bakteri pembuluh serius pada jeruk yang menurunkan mutu dan hasil buah, menyebabkan kemunduran pohon, hingga kematian pohon. Gejala sering menyerupai gangguan nutrisi lain sehingga konfirmasi memerlukan uji laboratorium (PCR). Tidak ada obat penyembuh untuk pohon terinfeksi; ditularkan oleh kutu loncat jeruk (Diaphorina citri) dan okulasi/sambung pucuk.

**Gejala yang terlihat:**
- tunas menguning dengan daun muda hijau pucat hingga kuning
- belang kuning tidak simetris pada kedua sisi tulang daun tengah (blotchy mottle)
- daun menebal dan terasa kaku seperti kulit
- tulang daun tengah membesar dan bergabus
- gejala mirip defisiensi seng dengan daun tumbuh lebih tegak
- daun rontok, buah gugur, dan mati pucuk pada tahap lanjut
- buah kecil, tidak simetris/miring, warna tidak merata (tetap hijau di ujung bawah)
- jaringan pembuluh di pangkal buah kecokelatan dan biji kecil kecokelatan/abortif

**Faktor lingkungan / pemicu:**
- keberadaan serangga vektor kutu loncat jeruk (Diaphorina citri atau Trioza erytreae)
- strain patogen dan tanaman inang Rutaceae di sekitar kebun

**Rekomendasi penanganan (non-dosis):**
- Jaga kesehatan umum pohon terutama sistem perakaran sebagai upaya pendukung ketahanan.
- Pantau dan kendalikan keberadaan vektor kutu loncat jeruk (Diaphorina citri) sesuai pedoman otoritas pertanian setempat.
- Lakukan pengambilan sampel daun atau vektor untuk uji konfirmasi laboratorium (PCR) karena gejala visual dapat menyerupai gangguan lain.
- Pada program pengendalian resmi, pohon terkonfirmasi positif perlu ditangani sesuai aturan karantina/eradikasi setempat; tidak ada obat penyembuh.

> **Keterbatasan:** Panduan berasal dari UC IPM (konteks California, AS). Status karantina dan regulasi penanganan berbeda di Indonesia — ikuti arahan dinas pertanian/karantina setempat dan jangan membuat diagnosis pasti hanya dari foto.

### Busuk Pangkal Batang / Blendok (Phytophthora Gummosis)
- **Nama Ilmiah:** *Phytophthora spp.*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Phytophthora Gummosis (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/phytophthora-gummosis/)
- **ID Dokumen:** `ucipm:agriculture/citrus/phytophthora-gummosis` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Infeksi jamur air (oomycete) pada pangkal batang jeruk. Gejala awal berupa keluarnya getah/blendok dari retakan kecil kulit batang yang tampak 'berdarah'. Lesi dapat melingkari batang sehingga memperlambat atau mematikan pohon bila tidak ditangani sejak dini. Berkembang cepat pada kondisi lembap dan sejuk.

**Gejala yang terlihat:**
- getah/cairan blendok keluar dari retakan kecil pada kulit batang bawah
- kulit batang tetap keras lalu mengering, retak, dan mengelupas
- lesi gelap meluas mengelilingi batang (girdling)
- kemunduran pohon bertahap atau cepat bila lesi memutus aliran di batang

**Faktor lingkungan / pemicu:**
- kondisi tanah dan udara lembap serta sejuk
- percikan air hujan/irigasi membawa zoospora dari tanah ke batang bawah
- masalah drainase atau posisi tanam terlalu dalam

**Rekomendasi penanganan (non-dosis):**
- Perbaiki kondisi tanah, drainase, dan irigasi agar area pangkal batang tidak terus-menerus basah.
- Pada penanaman baru, tanam di gundukan (berm) agar sambungan/pangkal batang cukup tinggi dan akar lateral pertama tertutup tipis.
- Deteksi dini sangat penting: bersihkan bagian kulit batang gelap yang sakit berikut margin jaringan sehat di tepinya agar area luka dapat mengering (lakukan pemeriksaan ulang berkala).
- Jika >= 50% keliling batang dewasa sudah terinfeksi melingkar, pertimbangkan evaluasi kelayakan penggantian pohon bersama ahli lapangan.

> **Keterbatasan:** Gejala awal sering sulit dikenali dan blendok dapat tercuci hujan lebat. Untuk pilihan fungisida/dosis, rujuk aturan dosis terverifikasi atau konsultan agronomi lokal.

### Busuk Akar Phytophthora (Phytophthora Root Rot)
- **Nama Ilmiah:** *Phytophthora citrophthora / Phytophthora parasitica*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Phytophthora Root Rot (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/phytophthora-root-rot/)
- **ID Dokumen:** `ucipm:agriculture/citrus/phytophthora-root-rot` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Penyakit tanah yang merusak akar serabut pada batang bawah rentan sehingga penyerapan air dan hara terganggu. Pohon mengalami kemunduran perlahan, daun menguning/hijau pucat lalu rontok. Gejala di tajuk mirip kerusakan nematoda, salinitas, atau genangan air — identifikasi pasti hanya melalui analisis laboratorium.

**Gejala yang terlihat:**
- kemunduran pohon secara perlahan terutama pada tanaman baru
- daun berubah hijau pucat atau menguning dan dapat rontok
- korteks akar serabut menjadi lunak dan terkelupas dari silinder tengah akar (stele)
- pertumbuhan tajuk melemah dan produksi buah menurun

**Faktor lingkungan / pemicu:**
- tanah terlalu basah atau drainase buruk yang memudahkan zoospora berenang ke akar
- pengairan berlebihan (over-irrigation)
- penggunaan batang bawah (rootstock) yang rentan

**Rekomendasi penanganan (non-dosis):**
- Perbaiki drainase tanah dan hindari penyiraman berlebihan (mis. perpanjang interval irigasi atau evaluasi sistem irigasi).
- Gali sampel tanah dan akar serabut di area garis tajuk (drip line) pada pohon yang tampak stres untuk memeriksa kondisi akar.
- Lakukan uji laboratorium untuk memastikan penyebab karena gejala mirip genangan air, salinitas, atau nematoda.
- Untuk penanaman ulang, pertimbangkan batang bawah yang lebih toleran (seperti citrange, swingle citrumelo, atau trifoliate orange sesuai kesesuaian lahan).

> **Keterbatasan:** Gejala visual tajuk sangat mirip stres air, garam, atau nematoda sehingga tidak dapat dipastikan dari foto daun saja. Tidak mencantumkan dosis fungisida.

### Busuk Cokelat Buah (Brown Rot)
- **Nama Ilmiah:** *Phytophthora spp.*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Brown Rot (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/brown-rot/)
- **ID Dokumen:** `ucipm:agriculture/citrus/brown-rot` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Infeksi Phytophthora spp. pada buah jeruk matang atau hampir matang, terutama yang tumbuh dekat permukaan tanah akibat percikan air hujan yang membawa spora dari tanah. Menimbulkan bercak keras seperti kulit berwarna cokelat kekuningan hingga cokelat zaitun berbau menyengat; buah dapat gugur dan menular saat penyimpanan.

**Gejala yang terlihat:**
- bercak keras seperti kulit (leathery) pada buah matang/hampir matang yang awalnya tampak berair
- warna lesi cokelat muda hingga cokelat zaitun dengan bau menyengat
- buah dapat melunak karena infeksi sekunder lalu gugur
- sesekali ranting, daun, atau bunga ikut berubah cokelat dan mati

**Faktor lingkungan / pemicu:**
- kondisi cuaca sejuk dan basah/hujan berkepanjangan
- buah tumbuh rendah dekat tanah sehingga terkena percikan tanah saat hujan
- penyimpanan buah tahap awal infeksi bersama buah sehat

**Rekomendasi penanganan (non-dosis):**
- Pangkas cabang bawah (skirt pruning) agar buah tidak menggantung terlalu dekat tanah (panduan UC IPM menyebut sekitar 60 cm / 24 inci atau lebih di atas tanah).
- Kelola kebersihan area bawah tajuk dan hindari memanen buah dengan gejala bercak basah/cokelat agar tidak menular di penyimpanan.
- Lakukan pemantauan ekstra saat musim hujan dan kelembapan tinggi; gunakan fungisida preventif (mis. tembaga) hanya sesuai jadwal lokal dan aturan dosis terverifikasi.

> **Keterbatasan:** Waktu aplikasi preventif (Okt–Des pada UC IPM) mengikuti musim hujan California dan harus disesuaikan dengan musim hujan di wilayah kebun Indonesia. Tanpa dosis kimia.

### Busuk Akar Armillaria (Oak Root Fungus)
- **Nama Ilmiah:** *Armillaria mellea*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Armillaria Root Rot (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/armillaria-root-rot/)
- **ID Dokumen:** `ucipm:agriculture/citrus/armillaria-root-rot` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Jamur tanah yang menyerang akar dan leher akar jeruk hingga dapat melingkari dan mematikan seluruh sistem perakaran. Gejala sering baru terlihat saat infeksi sudah lanjut. Menyebar lewat kontak akar atau rizomorf (benang miselium hitam) di tanah.

**Gejala yang terlihat:**
- pertumbuhan tajuk terhambat atau mati pucuk (dieback)
- daun mengecil, menguning, dan rontok prematur
- benang miselium hitam (rizomorf) pada permukaan akar di dalam tanah
- leher akar dan akar lateral rusak/tergirdling saat infeksi lanjut

**Faktor lingkungan / pemicu:**
- lahan bekas kebun/pohon berkayu yang mungkin menyimpan inokulum Armillaria
- kontak akar antarpohon yang rapat di dalam tanah

**Rekomendasi penanganan (non-dosis):**
- Utamakan pencegahan karena pohon yang sudah bergejala lanjut sangat sulit diselamatkan.
- Hindari penanaman di lahan yang diketahui terinfestasi Armillaria.
- Bongkar pohon terinfeksi secara menyeluruh beserta akar-akarnya dan keringkan sebelum dibuang; periksa pula pohon sehat di sekitarnya.
- Sebelum tanam ulang di lokasi bekas serangan, bersihkan tunggul dan sisa akar besar dari tanah.

> **Keterbatasan:** Gejala tajuk mirip gangguan perakaran lain sehingga perlu pemeriksaan akar langsung. Informasi disusun dari konteks UC IPM (AS).

### Busuk Akar Kering (Dry Root Rot)
- **Nama Ilmiah:** *Fusarium solani*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Dry Root Rot (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/dry-root-rot/)
- **ID Dokumen:** `ucipm:agriculture/citrus/dry-root-rot` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Penyakit jamur tanah yang dimulai dari akar besar lalu meluas ke pangkal batang/leher akar. Gejala umum mirip Phytophthora (penurunan vigor, daun hijau kusam, mati ranting), tetapi pada kerusakan akar berat daun dapat layu mendadak dan mengering di pohon; kayu di bawah kulit mati tampak keras, kering, dan berwarna cokelat keabu-abuan hingga keunguan.

**Gejala yang terlihat:**
- penurunan vigor pohon, daun hijau kusam, tunas baru lemah, dan mati ranting
- daun layu mendadak dan mengering tetap menempel di pohon pada kerusakan akar berat
- kulit pangkal batang/leher akar di bawah tanah membusuk basah lalu mengering dan menempel kuat ke kayu
- kayu di bawah kulit mati keras, kering, dan berubah warna cokelat keabu-abuan hingga ungu

**Faktor lingkungan / pemicu:**
- tanah di sekitar leher akar dan perakaran jenuh air terlalu lama
- drainase buruk atau genangan air di sekitar pangkal batang
- perpindahan tanah lewat peralatan pertanian yang tidak dibersihkan

**Rekomendasi penanganan (non-dosis):**
- Kelola irigasi secara tepat sesuai kebutuhan pohon dan atur arah pancaran air agar pangkal batang tetap kering.
- Pastikan drainase baik sehingga air tidak menggenangi area leher akar terlalu lama.
- Bersihkan peralatan kebun sebelum dipindahkan antarblok/antarkebun untuk mengurangi penyebaran patogen.

> **Keterbatasan:** Gejala tajuk sulit dibedakan dari Phytophthora hanya dari foto daun; perlu pengecekan kulit leher akar dan konfirmasi ahli/laboratorium.

### Bercak Septoria Buah (Septoria Spot)
- **Nama Ilmiah:** *Septoria citri*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Septoria Spot (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/septoria-spot/)
- **ID Dokumen:** `ucipm:agriculture/citrus/septoria-spot` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Infeksi jamur Septoria citri pada buah jeruk (terutama saat cuaca sejuk dan lembap). Awalnya berupa cekungan kecil cokelat muda hingga cokelat kemerahan (1–2 mm) lalu meluas menjadi bercak kehitaman cekung (20–30 mm) yang dapat membesar selama penyimpanan atau pengiriman.

**Gejala yang terlihat:**
- cekungan kecil 1–2 mm cokelat muda sampai cokelat kemerahan pada kulit buah
- bercak lanjut cekung kehitaman hingga 20–30 mm mencapai lapisan putih kulit buah (albedo)
- titik-titik badan buah jamur cokelat tua/hitam di dalam bercak
- bercak semakin jelas setelah warna buah berubah dari hijau ke kuning/oranye

**Faktor lingkungan / pemicu:**
- cuaca sejuk dan lembap dengan curah hujan atau embun
- penyebaran konidia melalui percikan air hujan di dalam tajuk
- buah mengalami luka mekanis atau cedera dingin

**Rekomendasi penanganan (non-dosis):**
- Kurangi risiko luka mekanis pada buah dan pantau buah saat periode cuaca sejuk-lembap atau hujan berkepanjangan.
- Sortir buah berbercak agar tidak memburuk menjadi bercak cokelat besar selama penyimpanan dan distribusi.
- Jika fungisida preventif (mis. tembaga) dipertimbangkan, sesuaikan waktu aplikasi dengan musim hujan setempat dan rujuk aturan dosis terverifikasi.

> **Keterbatasan:** Detail takaran dan jadwal ekspor pada UC IPM khusus untuk California/ekspor ke Korea sehingga sengaja tidak disalin sebagai dosis umum.

### Exocortis (Viroid Kulit Batang Mengelupas)
- **Nama Ilmiah:** *Citrus exocortis viroid (CEVd)*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Exocortis (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/exocortis/)
- **ID Dokumen:** `ucipm:agriculture/citrus/exocortis` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Penyakit yang disebabkan viroid (CEVd) dan menular lewat bahan sambung/okulasi atau alat yang terkontaminasi. Gejala khas berupa kulit batang bawah (rootstock) rentan yang mengering, retak, dan mengelupas dalam lembaran tipis (shelling), sering disertai tetesan getah di bawah kulit longgar.

**Gejala yang terlihat:**
- kulit batang bawah (rootstock) rentan mengering, retak, dan mengelupas seperti lembaran tipis (shelling)
- tetesan getah (gum) di bawah kulit batang yang mulai terkelupas

**Faktor lingkungan / pemicu:**
- penggunaan mata tempel/entres (budwood) yang tidak bebas penyakit
- penggunaan batang bawah (rootstock) yang rentan

**Rekomendasi penanganan (non-dosis):**
- Gunakan selalu bahan tanam/entres bersertifikat yang bebas patogen.
- Terapkan kebersihan dan sterilisasi alat pemangkasan/okulasi agar tidak menularkan viroid antar-pohon.
- Lakukan evaluasi laboratorium/ahli bila ditemukan gejala pengelupasan khas pada batang bawah.

> **Keterbatasan:** Panduan UC IPM menyatakan kasus ini relatif jarang di California berkat regulasi entres ketat; konfirmasi lapangan diperlukan karena retak kulit bisa mirip penyebab lain.

### Psorosis (Penyakit Sisik Kulit Batang Jeruk)
- **Nama Ilmiah:** *Citrus psorosis ophiovirus*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Psorosis (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/psorosis/)
- **ID Dokumen:** `ucipm:agriculture/citrus/psorosis` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2019-01

Penyakit virus yang menular lewat sambung pucuk/okulasi dan menyebabkan kemunduran pohon bertahap serta matinya cabang utama. Gejala lapang paling khas adalah kulit batang atas (scion) bersisik dan mengelupas disertai getah di tepi lesi; pada daun muda dapat muncul bintik kuning di antara tulang daun.

**Gejala yang terlihat:**
- bintik/lepuhan kecil di kulit batang atas atau cabang utama yang membesar menjadi sisik mengelupas
- keluarnya getah (gumming) di sekitar tepi lesi kulit batang
- bintik-bintik kuning halus di antara tulang daun muda (interveinal flecking)
- cabang utama mati bertahap dan produktivitas pohon menurun

**Faktor lingkungan / pemicu:**
- penggunaan mata tempel/entres (budwood) terinfeksi pada perbanyakan vegetatif

**Rekomendasi penanganan (non-dosis):**
- Pencegahan utama adalah memakai bibit dan entres bersertifikat bebas penyakit.
- Pada pohon tua bergejala, pengerokan jaringan kulit sakit dapat merangsang kalus sementara, tetapi umumnya pohon tetap kurang produktif sehingga penggantian pohon sehat perlu dipertimbangkan.

> **Keterbatasan:** Gejala kulit mengelupas dan bergetah perlu dibedakan dari blendok/Phytophthora atau cedera fisik melalui pemeriksaan ahli lapangan.

### Virus Tristeza Jeruk (Citrus Tristeza Virus / CTV)
- **Nama Ilmiah:** *Closterovirus tristezae*
- **Sumber:** EPPO Global Database — [Closterovirus tristezae (CTV000) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/CTV000)
- **ID Dokumen:** `eppo:CTV000` | **Diakses:** 2026-12-27

Entri resmi EPPO Global Database untuk virus penyebab tristeza pada jeruk dengan kode EPPO CTV000 (sinonim: Citrus tristeza closterovirus, Citrus tristeza virus, CTV). Nama umum pada basis data mencakup bud-union decline, quick decline, seedling yellows, stem pitting of grapefruit, dan die-back of lime.

**Rekomendasi penanganan (non-dosis):**
- Karena halaman EPPO overview yang diverifikasi hanya memuat taksonomi, kode EPPO (CTV000), dan nama umum, jangan menyimpulkan detail gejala lapangan atau dosis pengendalian hanya dari entri ini.
- Jika terdapat dugaan infeksi virus tristeza, konsultasikan untuk uji diagnostik laboratorium dan pemeriksaan vektor kutu daun (aphids) bersama ahli perlindungan tanaman.

> **Keterbatasan:** Halaman EPPO Overview yang berhasil dibuka hanya memuat taksonomi, kode EPPO, sinonim, dan nama umum — detail gejala lapangan serta protokol penanganan tidak tercantum di halaman tersebut.

### Melanose / Busuk Pangkal Buah Phomopsis
- **Nama Ilmiah:** *Diaporthe citri*
- **Sumber:** EPPO Global Database — [Diaporthe citri (DIAPCI) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/DIAPCI)
- **ID Dokumen:** `eppo:DIAPCI` | **Diakses:** 2026-12-27

Entri resmi EPPO Global Database untuk jamur Diaporthe citri (kode EPPO DIAPCI; sinonim: Phomopsis citri, Phomopsis californica). Nama umum meliputi melanose of citrus, phomopsis stem-end rot, dan gummosis of citrus.

**Rekomendasi penanganan (non-dosis):**
- Halaman EPPO overview hanya memverifikasi taksonomi dan kode patogen (DIAPCI); jangan mengarang rincian gejala atau dosis fungisida dari entri ini.
- Lakukan pemeriksaan langsung di lapangan atau rujuk panduan teknis resmi/laboratorium bila dicurigai infeksi melanose atau busuk tangkai buah.

> **Keterbatasan:** Halaman EPPO Overview yang diakses hanya memuat taksonomi, kode EPPO, sinonim, dan nama umum — rincian gejala dan panduan penanganan tidak dicantumkan pada halaman tersebut.

### Kudis / Scab Jeruk (Citrus Scab)
- **Nama Ilmiah:** *Elsinoë fawcettii*
- **Sumber:** EPPO Global Database — [Elsinoë fawcettii (ELSIFA) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/ELSIFA)
- **ID Dokumen:** `eppo:ELSIFA` | **Diakses:** 2026-12-27

Entri resmi EPPO Global Database untuk jamur penyebab kudis/scab pada jeruk (kode EPPO ELSIFA; sinonim: Sphaceloma fawcettii, Sphaceloma citri, Elsinoe fawcettii). Nama umum meliputi scab of citrus dan common scab of orange.

**Rekomendasi penanganan (non-dosis):**
- Halaman EPPO overview hanya memverifikasi taksonomi dan kode patogen (ELSIFA); jangan mengarang gejala rinci maupun dosis kimia dari entri ini.
- Konfirmasikan dugaan penyakit kudis jeruk melalui pemeriksaan lapangan atau uji laboratorium resmi.

> **Keterbatasan:** Halaman EPPO Overview yang diakses hanya memuat taksonomi, kode EPPO, sinonim, dan nama umum — rincian gejala dan penanganan lapangan tidak tersedia pada halaman tersebut.

### Antraknosa Jeruk (Anthracnose)
- **Nama Ilmiah:** *Colletotrichum gloeosporioides*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Anthracnose (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/anthracnose/)
- **ID Dokumen:** `ucipm:agriculture/citrus/anthracnose` | **Diakses:** 2026-12-29 | **Pembaruan Sumber:** 2019-01

Penyakit jamur Colletotrichum gloeosporioides pada jeruk yang umumnya menyerang ranting lemah/mati pada pohon tertekan. Saat musim basah atau berkabut, spora menetes ke buah dan menimbulkan coretan gelap menyerupai jejak air mata (tear stains) serta pembusukan pascapanen.

**Gejala yang terlihat:**
- mati pucuk/ranting (twig dieback) dan gugur daun dini
- daun dan ranting yang mengering tertutup spora jamur gelap
- coretan kusam kemerahan hingga kehijauan pada buah muda (tear stains)
- coretan cokelat hingga hitam pada kulit buah matang yang tidak bisa dicuci
- pembusukan buah pascapanen (postharvest fruit decay)

**Faktor lingkungan / pemicu:**
- periode basah berkepanjangan atau hujan besar di akhir musim
- cuaca lembap atau berkabut yang meneteskan spora dari ranting mati ke buah
- pohon mengalami stres dengan banyak kayu/ranting mati tua
- penggunaan sabun insektisida yang merusak lapisan lilin pelindung kulit buah

**Rekomendasi penanganan (non-dosis):**
- Pangkas dan bersihkan ranting tua atau mati serta jaga vigor pohon untuk mengurangi sumber spora di dalam tajuk.
- Hindari perlakuan yang merusak lapisan lilin alami kulit buah (mis. sabun insektisida berlebih) karena dapat memperparah bercak.
- Pantau kemunculan bercak bersama gejala Septoria spot saat periode basah/berkabut; bila fungisida dipertimbangkan, rujuk panduan resmi dan aturan dosis terverifikasi setempat.

> **Keterbatasan:** Panduan UC IPM disusun untuk kondisi California (AS) sehingga nama bahan aktif, jadwal musim gugur, dan takaran kimia sengaja tidak disalin sebagai dosis umum di Indonesia.

### Jamur Hijau Pascapanen Jeruk (Green Mould / Penicillium digitatum)
- **Nama Ilmiah:** *Penicillium digitatum*
- **Sumber:** EPPO Global Database — [Penicillium digitatum (PENIDI) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/PENIDI)
- **ID Dokumen:** `eppo:PENIDI` | **Diakses:** 2026-12-29

Entri resmi EPPO Global Database untuk jamur penyebab busuk hijau / green mould pada buah jeruk (kode EPPO PENIDI; sinonim: Penicillium olivaceum). Nama umum mencakup green mould of citrus fruits, moisissure verte des agrumes, dan podredumbre verde de los agrios. Catatan: halaman overview publik hanya memuat taksonomi dan nama umum, bukan rincian gejala atau dosis perlakuan pascapanen.

**Rekomendasi penanganan (non-dosis):**
- Karena halaman EPPO overview yang diverifikasi hanya memuat taksonomi dan kode patogen (PENIDI), pisahkan dulu buah yang tampak berjamur hijau dari buah sehat untuk mencegah kontaminasi silang sembari memeriksa sumber pascapanen resmi.
- Jangan mengarang dosis fungisida pascapanen atau prosedur kimia hanya dari entri taksonomi ini.

> **Keterbatasan:** Halaman EPPO Overview yang berhasil dibuka hanya memuat taksonomi, kode EPPO, sinonim ilmiah, dan nama umum — rincian gejala, kondisi penyimpanan, serta protokol pascapanen tidak tercantum di halaman tersebut dan tidak dikarang di sini.

### Jamur Biru Pascapanen Jeruk (Blue Mould / Penicillium italicum)
- **Nama Ilmiah:** *Penicillium italicum*
- **Sumber:** EPPO Global Database — [Penicillium italicum (PENIIT) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/PENIIT)
- **ID Dokumen:** `eppo:PENIIT` | **Diakses:** 2026-12-29

Entri resmi EPPO Global Database untuk jamur penyebab busuk biru / blue mould pada buah jeruk (kode EPPO PENIIT). Nama umum mencakup blue mould of citrus fruits, blue contact mould of citrus fruits, moisissure bleue des agrumes, dan podredumbre azul de los agrios. Catatan: halaman overview publik hanya memuat taksonomi dan nama umum.

**Rekomendasi penanganan (non-dosis):**
- Karena halaman EPPO overview yang diverifikasi hanya memuat taksonomi dan kode patogen (PENIIT), pisahkan buah bergejala dari tumpukan buah sehat dan konfirmasikan prosedur sanitasi pascapanen melalui panduan resmi setempat.
- Jangan mengarang dosis perlakuan kimia atau ambang suhu penyimpanan dari entri taksonomi ini.

> **Keterbatasan:** Halaman EPPO Overview yang berhasil dibuka hanya memuat taksonomi, kode EPPO, dan nama umum — rincian gejala dan penanganan pascapanen tidak tercantum di halaman tersebut.

### Bercak Berminyak Jeruk (Greasy Spot of Citrus)
- **Nama Ilmiah:** *Zasmidium citri-griseum*
- **Sumber:** EPPO Global Database — [Zasmidium citri-griseum (MYCOCI) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/MYCOCI)
- **ID Dokumen:** `eppo:MYCOCI` | **Diakses:** 2026-12-29

Entri resmi EPPO Global Database untuk jamur penyebab greasy spot / black melanose pada jeruk (kode EPPO MYCOCI; sinonim: Mycosphaerella citri, Cercospora citri-grisea, Stenella citri-grisea). Nama umum meliputi greasy spot of citrus, greasy melanose, black melanose, rind blotch, dan pink pitting of citrus.

**Rekomendasi penanganan (non-dosis):**
- Halaman EPPO overview hanya memverifikasi taksonomi dan kode patogen (MYCOCI); jangan mengarang gejala rinci atau dosis fungisida dari entri ini.
- Konfirmasikan dugaan penyakit bercak berminyak melalui pemeriksaan lapangan atau rujukan ekstensi pertanian resmi.

> **Keterbatasan:** Halaman EPPO Overview yang diakses hanya memuat taksonomi, kode EPPO, sinonim ilmiah, dan nama umum — rincian gejala dan panduan penanganan lapangan tidak tersedia di halaman tersebut.


## 2. Vektor Penyakit (1 Entri)

### Kutu Loncat Jeruk (Asian Citrus Psyllid / ACP)
- **Nama Ilmiah:** *Diaphorina citri*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Asian Citrus Psyllid (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/asian-citrus-psyllid/)
- **ID Dokumen:** `ucipm:agriculture/citrus/asian-citrus-psyllid` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2024-11

Serangga kecil sekitar 3 mm berwarna cokelat berbintik seukuran kutu daun. Imago makan dengan posisi kepala menunduk dan tubuh terangkat sekitar 45 derajat. Selain merusak tunas muda, ACP adalah vektor utama bakteri penyebab Huanglongbing (HLB/CVPD). Telur kuning-oranye diletakkan pada lipatan daun muda (feather flush) dan nimfa menghasilkan tabung lilin berisi embun madu.

**Gejala yang terlihat:**
- serangga kecil cokelat berbintik sekitar 3 mm bertengger miring 45 derajat pada daun/tunas
- telur kecil kuning-oranye berbentuk almond pada lipatan tunas muda
- nimfa kuning-oranye/kehijauan berkumpul pada batang dan ketiak tunas muda
- tabung lilin putih berisi embun madu di tunas muda
- ujung daun muda melengkung atau terpilin akibat racun air liur saat menghisap cairan

**Faktor lingkungan / pemicu:**
- munculnya tunas daun muda (feather flush) yang menjadi lokasi tunggal perkembangan nimfa
- suhu sangat tinggi (sekitar 40 C memperlambat perkembangan nimfa; >= 42.2 C berjam-jam dapat membunuh nimfa)
- keberadaan tanaman inang Rutaceae di sekitar kebun seperti kemuning (Murraya spp.)

**Rekomendasi penanganan (non-dosis):**
- Lakukan pemantauan rutin pada tunas daun muda (feather flush) karena nimfa hanya dapat hidup di sana.
- Singkirkan atau kelola tanaman inang alternatif genus Murraya (mis. kemuning) di sekitar kebun agar populasi tidak berkembang cepat.
- Lakukan konfirmasi identitas serangga dan tindak lanjuti sesuai protokol pengendalian vektor setempat bila terdeteksi, terutama untuk mencegah penularan HLB.
- Jangan menentukan dosis insektisida tanpa label resmi atau aturan dosis terverifikasi.

> **Keterbatasan:** Detail tabel perlakuan kimia UC IPM ditujukan untuk regulasi California dan sengaja tidak disalin sebagai resep dosis. Gunakan hanya aturan dosis terverifikasi milik pengelola/label resmi.


## 3. Patogen Karantina (Taksonomi Resmi EPPO) (2 Entri)

### Kanker Jeruk (Asiatic Citrus Canker)
- **Nama Ilmiah:** *Xanthomonas citri pv. citri*
- **Sumber:** EPPO Global Database — [Xanthomonas citri pv. citri (XANTCI) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/XANTCI)
- **ID Dokumen:** `eppo:XANTCI` | **Diakses:** 2026-12-27

Entri resmi EPPO Global Database untuk bakteri penyebab kanker jeruk (Asiatic citrus canker / cancrosis A) dengan kode EPPO XANTCI (sinonim lama: Xanthomonas axonopodis pv. citri, Xanthomonas campestris pv. citri, Xanthomonas citri subsp. citri). Catatan: halaman overview publik yang diakses hanya memuat informasi taksonomi dan nama umum, bukan deskripsi gejala atau panduan dosis lapangan.

**Rekomendasi penanganan (non-dosis):**
- Karena halaman EPPO overview yang diverifikasi hanya memuat taksonomi dan kode patogen (XANTCI), jangan menyimpulkan gejala atau pengendalian detail hanya dari entri ini.
- Jika ada dugaan penyakit karantina/kanker jeruk di lapangan, isolasi sampel dan konsultasikan dengan laboratorium diagnostik atau otoritas perlindungan tanaman setempat.

> **Keterbatasan:** Halaman publik EPPO Overview yang berhasil dibuka hanya memuat taksonomi, kode EPPO, sinonim ilmiah, dan nama umum — gejala rinci dan prosedur penanganan lapangan tidak tercantum pada halaman tersebut dan tidak dikarang di sini.

### Bercak Hitam Jeruk (Citrus Black Spot / CBS)
- **Nama Ilmiah:** *Phyllosticta citricarpa*
- **Sumber:** EPPO Global Database — [Phyllosticta citricarpa (GUIGCI) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/GUIGCI)
- **ID Dokumen:** `eppo:GUIGCI` | **Diakses:** 2026-12-29

Entri resmi EPPO Global Database untuk jamur penyebab citrus black spot / CBS (kode EPPO GUIGCI; sinonim: Guignardia citricarpa, Phoma citricarpa, Phyllostictina citricarpa, Phyllosticta paracitricarpa). Nama umum meliputi black spot of citrus, hard spot, freckle spot, speckled blotch, dan virulent spot of citrus.

**Rekomendasi penanganan (non-dosis):**
- Karena halaman EPPO overview hanya memverifikasi taksonomi dan kode patogen (GUIGCI), jangan menyimpulkan gejala atau protokol pengendalian detail hanya dari entri ini.
- Jika terdapat dugaan bercak hitam karantina pada buah jeruk, isolasi sampel dan konsultasikan dengan laboratorium diagnostik atau otoritas karantina pertanian setempat.

> **Keterbatasan:** Halaman EPPO Overview yang berhasil dibuka hanya memuat taksonomi, kode EPPO, sinonim ilmiah, dan nama umum — gejala rinci dan prosedur penanganan lapangan tidak tercantum.


## 4. Hama Tanaman Jeruk (22 Entri)

### Penggerek / Ulat Peliang Daun Jeruk (Citrus Leafminer)
- **Nama Ilmiah:** *Phyllocnistis citrella*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citrus Leafminer (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citrus-leafminer/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citrus-leafminer` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2025-02

Ngengat sangat kecil yang larvanya menggali liang dangkal berkelok-kelok di permukaan atas atau bawah daun muda jeruk. Daun tampak menggulung dan terdistorsi. Pohon jeruk dewasa (>4 tahun) umumnya toleran tanpa menurunkan hasil secara nyata, sedangkan bibit dan pohon muda (<4 tahun) dapat terhambat pertumbuhannya.

**Gejala yang terlihat:**
- alur atau liang dangkal berkelok-kelok keperakan pada permukaan daun muda
- jejak kotoran larva tipis memanjang di tengah liang
- daun muda menggulung, keriting, dan berubah bentuk
- tepi daun terlipat tempat pupa berlindung dengan benang sutra

**Faktor lingkungan / pemicu:**
- periode pertunasan daun muda (flush) yang menjadi lokasi bertelur utama
- siklus hidup 2 sampai 7 minggu bergantung pada suhu dan cuaca
- hilangnya musuh alami akibat penyemprotan insektisida berspektrum luas

**Rekomendasi penanganan (non-dosis):**
- Bedakan umur pohon: pada pohon dewasa (>4 tahun), kerusakan daun muda umumnya tidak memerlukan penyemprotan insektisida.
- Hindari penyemprotan insektisida berspektrum luas yang dapat mengganggu tawon parasitoid musuh alami (mis. Cirrospilus dan Pnigalio spp.).
- Prioritaskan pemantauan dan perlindungan pada pembibitan atau pohon muda (<4 tahun) saat muncul tunas baru.
- Rujuk rekomendasi resmi/aturan dosis terverifikasi bila perlindungan kimia memang dibutuhkan pada pohon muda.

> **Keterbatasan:** Ambang tindakan dan pilihan insektisida perlu disesuaikan dengan umur pohon dan regulasi setempat; tidak mencantumkan dosis bahan kimia.

### Kutu Daun Jeruk (Aphids)
- **Nama Ilmiah:** *Aphis spiraecola / Aphis gossypii / Toxoptera aurantii*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Aphids (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/aphids/)
- **ID Dokumen:** `ucipm:agriculture/citrus/aphids` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2020-07

Kutu daun menyerang kuncup bunga, tunas, dan sisi bawah daun muda sehingga daun menggulung ke arah batang. Beberapa spesies dapat menularkan virus tristeza (CTV). Kutu daun juga mengeluarkan embun madu lengket yang menarik semut dan memicu embun jelaga. Pada pohon dewasa, musuh alami biasanya mampu mengendalikannya secara efektif.

**Gejala yang terlihat:**
- koloni serangga kecil lunak (hijau terang, hitam mengilap, atau kuning-hijau-hitam) di tunas dan sisi bawah daun muda
- daun muda menggulung ke arah batang
- permukaan daun lengket akibat embun madu
- kehadiran semut di sekitar koloni atau lapisan hitam embun jelaga

**Faktor lingkungan / pemicu:**
- munculnya tunas daun muda secara terus-menerus atau pada pohon muda
- kondisi populasi dapat meningkat cepat saat musim bertunas sebelum daun mengeras

**Rekomendasi penanganan (non-dosis):**
- Andalkan dan jaga musuh alami (tawon parasitoid braconid/chalcidoid, kepik/lady beetle, larva lacewing, dan lalat syrphid) yang umumnya menekan populasi dalam beberapa minggu.
- Pada pohon dewasa, keberadaan kutu daun dalam jumlah sedang jarang memerlukan insektisida karena jumlahnya turun saat daun mengeras.
- Prioritaskan pengawasan pada bibit, pohon muda, atau varietas yang terus bertunas.
- Perhatikan keberadaan embun madu dan semut karena berpotensi memicu embun jelaga.

> **Keterbatasan:** Panduan menyebut catatan resistensi spesifik di San Joaquin Valley (AS); nama spesies lokal di kebun Indonesia perlu dikonfirmasi lewat pemeriksaan lapangan. Tidak mencantumkan dosis.

### Trips Jeruk (Citrus Thrips)
- **Nama Ilmiah:** *Scirtothrips citri*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citrus Thrips (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citrus-thrips/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citrus-thrips` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2025-01

Serangga kecil kuning-oranye yang larva instar keduanya memakan sel epidermis buah muda terutama di bawah kelopak. Seiring pembesaran buah, luka berubah menjadi jaringan parut keabu-abuan atau keperakan berbentuk cincin (ring scar). Kerusakan paling rentan terjadi dari gugur kelopak bunga hingga ukuran buah sekitar 3,7 cm.

**Gejala yang terlihat:**
- bekas luka parut kasar keabu-abuan atau keperakan berbentuk cincin di sekitar pangkal buah (ring scar)
- luka parut lebih halus di ujung bawah (stylar end) buah
- bentuk buah terdistorsi/tidak simetris bila luka parah
- serangga kecil kuning-oranye pada daun muda, ranting hijau, atau di bawah kelopak buah muda

**Faktor lingkungan / pemicu:**
- buah berada di bagian luar tajuk (juga rentan angin dan sunburn)
- tahap paling rentan dari gugur kelopak hingga diameter buah ~3,7 cm
- tidak berkembang di bawah suhu sekitar 14 C

**Rekomendasi penanganan (non-dosis):**
- Pantau buah muda secara rutin sejak gugur kelopak hingga ukuran ~3,7 cm karena populasi trips sangat bervariasi tiap tahun.
- Bedakan luka parut akibat trips dengan gesekan angin atau sengatan matahari (sunburn) pada sisi luar tajuk.
- Jaga musuh alami (seperti tungau predator) dan hindari penggunaan insektisida berulang tanpa pemantauan karena trips mudah mengalami resistensi.
- Rujuk aturan dosis terverifikasi dan ketentuan resistensi setempat jika pengendalian kimia diperlukan.

> **Keterbatasan:** Spesies Scirtothrips citri merujuk pedoman UC IPM; pada kebun tropis spesies trips bisa berbeda. Identifikasi spesimen lapangan diperlukan sebelum perlakuan.

### Kutu Kebul Jeruk (Whiteflies)
- **Nama Ilmiah:** *Dialeurodes citri / Aleurothrixus floccosus / Siphoninus phillyreae / Parabemisia myricae*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Whiteflies (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/whiteflies/)
- **ID Dokumen:** `ucipm:agriculture/citrus/whiteflies` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2025-02

Serangga terbang sangat kecil bersayap putih bertepung yang menghisap cairan floem pada sisi bawah daun. Dampak utamanya adalah ekskresi embun madu yang menempelkan debu dan memicu embun jelaga hitam menutupi daun dan buah, mengganggu fotosintesis, serta menarik semut.

**Gejala yang terlihat:**
- serangga kecil bersayap putih bertepung beterbangan bila daun digoyang
- nimfa/pupa berserabut lilin keriting atau berbingkai lilin di sisi bawah daun
- daun dan buah lengket akibat embun madu lalu menghitam tertutup embun jelaga
- kehadiran semut di tajuk; pada populasi sangat tinggi daun bisa layu dan rontok

**Faktor lingkungan / pemicu:**
- gangguan musuh alami akibat penyemprotan insektisida non-selektif
- kehadiran semut pemakan gula yang melindungi kutu kebul dari predator
- akumulasi debu tebal di permukaan daun

**Rekomendasi penanganan (non-dosis):**
- Umumnya insektisida tidak diperlukan bila musuh alami berjalan baik; lindungi parasitoid dan predator dengan menghindari insektisida berspektrum luas.
- Kendalikan semut pemakan gula agar pengendalian hayati alami bekerja efektif.
- Kurangi debu pada daun dan pantau perkembangan embun madu/embun jelaga di tajuk.

> **Keterbatasan:** Panduan UC IPM mencakup empat spesies utama di California; identifikasi jenis kutu kebul spesifik di kebun lokal Indonesia tetap perlu pengecekan langsung.

### Kutu Putih / Kutu Dompolan Jeruk (Mealybugs)
- **Nama Ilmiah:** *Planococcus citri / Pseudococcus spp.*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Mealybugs (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/mealybugs/)
- **ID Dokumen:** `ucipm:agriculture/citrus/mealybugs` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2017-02

Serangga lunak berbentuk oval bersegmen yang tertutup lapisan lilin putih seperti tepung dengan filamen di tepi tubuh. Menghisap cairan tanaman sehingga menurunkan vigor, menyebabkan buah gugur bila bergerombol di tangkai buah, benjolan keras pada kulit buah, serta menghasilkan embun madu pemicu embun jelaga.

**Gejala yang terlihat:**
- serangga putih bertepung lunak bergerombol pada tangkai buah, ketiak daun, atau sela buah
- embun madu lengket dan lapisan hitam embun jelaga pada daun/buah
- buah gugur bila koloni makan di sekitar tangkai buah
- kulit buah jeruk tampak bernoda atau berbenjol keras dengan mutu menurun

**Faktor lingkungan / pemicu:**
- aktivitas semut yang melindungi koloni kutu putih dari predator/parasitoid
- masalah debu dan penggunaan insektisida yang memusnahkan musuh alami

**Rekomendasi penanganan (non-dosis):**
- Konservasi musuh alami (kepik, lacewing, lalat syrphid, parasitoid, serta predator Cryptolaemus montrouzieri bila tersedia).
- Kendalikan semut dan tekan debu di sekitar blok kebun; aplikasi insektisida umumnya jarang diperlukan bila kontrol hayati terjaga.
- Bersihkan sisa embun jelaga/koloni pada buah saat penanganan pascapanen.

> **Keterbatasan:** Tanggal pembaruan sumber UC IPM terakhir adalah 2017-02. Tanpa resep dosis kimia; fokus pada pencegahan, semut, dan musuh alami.

### Tungau Merah Jeruk (Citrus Red Mite)
- **Nama Ilmiah:** *Panonychus citri*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citrus Red Mite (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citrus-red-mite/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citrus-red-mite` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2025-01

Tungau kecil berbentuk oval yang memakan daun muda yang sudah mengembang penuh dan buah. Menyebabkan bintik-bintik pucat (stippling) terutama pada permukaan atas daun; pada serangan berat dapat meluas menjadi bercak nekrotik kering, daun rontok, dan mati ranting. Populasi melonjak saat panas, kering, dan pohon stres air.

**Gejala yang terlihat:**
- bintik-bintik pucat halus (stippling) di permukaan atas daun
- bercak kering nekrotik (mesophyll collapse) pada infestasi berat
- bintik pucat/keperakan pada buah hijau muda
- daun rontok dan mati ranting jika serangan sangat parah

**Faktor lingkungan / pemicu:**
- cuaca panas dan kering
- pohon mengalami stres kekurangan air
- siklus hidup sangat singkat (~12 hari saat cuaca hangat) mengikuti munculnya tunas baru

**Rekomendasi penanganan (non-dosis):**
- Jaga kecukupan irigasi untuk mencegah stres air karena tungau merah lebih bermasalah pada pohon yang kekurangan air saat panas dan kering.
- Di kebun sehat dengan pengendalian hayati, pohon jeruk umumnya cukup toleran sehingga pestisida sering kali tidak diperlukan.
- Lakukan pemantauan rutin menggunakan kaca pembesar pada daun muda yang baru mengembang penuh sebelum mengambil keputusan tindakan.

> **Keterbatasan:** Mirip gejala kerusakan tungau lain atau defisiensi ringan; diperlukan pengamatan dengan kaca pembesar di lapangan.

### Tungau Kuning / Broad Mite
- **Nama Ilmiah:** *Polyphagotarsonemus latus*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Broad Mite (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/broad-mite/)
- **ID Dokumen:** `ucipm:agriculture/citrus/broad-mite` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2025-01

Tungau mikroskopis (perlu kaca pembesar) berwarna kekuningan yang lebih menyukai buah muda (~2,5 cm) di bagian dalam tajuk atau sisi dalam buah. Makan pada kulit buah menimbulkan jaringan parut yang retak saat buah membesar. Berkembang paling pesat pada kondisi hangat dan lembap.

**Gejala yang terlihat:**
- jaringan parut pada kulit buah muda yang retak membentuk pola parut dan jaringan baru saat buah membesar
- kerusakan umumnya di bagian dalam tajuk atau sisi buah menghadap ke dalam
- telur bening berbintik putih di lekukan buah (hanya terlihat dengan kaca pembesar)

**Faktor lingkungan / pemicu:**
- kondisi lingkungan hangat dan lembap
- kehadiran semut yang dapat memperparah infestasi
- sering muncul bersamaan dengan tungau karat (citrus rust mite)

**Rekomendasi penanganan (non-dosis):**
- Gunakan kaca pembesar saat memeriksa lekukan buah muda di bagian dalam tajuk karena tungau terlalu kecil dilihat mata telanjang.
- Pantau terutama saat cuaca hangat dan lembap serta kelola semut di kebun.
- UC IPM mencatat belum ada ambang perlakuan baku untuk tungau ini sehingga keputusan tindakan harus berdasarkan evaluasi lapangan bersama ahli.

> **Keterbatasan:** Sering disalahartikan sebagai luka mekanis atau trips; memerlukan pemeriksaan mikro/kaca pembesar dan tidak tersedia ambang dosis baku di sumber ini.

### Kutu Perisai Hitam (Black Scale)
- **Nama Ilmiah:** *Saissetia oleae*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Black Scale (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/black-scale/)
- **ID Dokumen:** `ucipm:agriculture/citrus/black-scale` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2017-02

Salah satu kutu lunak (soft scale) yang menghisap cairan tanaman dari ranting dan daun. Serangan berat dapat menyebabkan daun layu, buah gugur, pertumbuhan kerdil, mati ranting, hingga penurunan vigor dan munculnya embun jelaga akibat embun madu.

**Gejala yang terlihat:**
- kutu berbentuk cangkang gelap/hitam menempel di ranting atau daun
- daun layu, buah gugur, dan mati ranting pada infestasi berat
- embun madu lengket dan pertumbuhan embun jelaga hitam
- tanaman tampak lemah dan rentan stres kekeringan atau penyakit lain

**Faktor lingkungan / pemicu:**
- aktivitas parasitoid terganggu oleh semut, debu, atau penyemprotan insektisida
- berdekatan dengan tanaman inang lain seperti zaitun (konteks California)

**Rekomendasi penanganan (non-dosis):**
- Periksa lubang keluar parasitoid pada cangkang kutu sebelum memutuskan penyemprotan agar tidak memusnahkan populasi yang sudah banyak diparasit.
- Kendalikan semut dan kurangi debu supaya musuh alami bekerja optimal.
- Hanya lakukan intervensi terarah sesuai kondisi kebun dan aturan dosis terverifikasi bila kontrol hayati gagal.

> **Keterbatasan:** Sumber UC IPM terakhir diperbarui 2017-02 dan bersifat siklus 5–10 tahun di California; sesuaikan dengan pengamatan hama lokal.

### Kutu Lunak Cokelat (Brown Soft Scale)
- **Nama Ilmiah:** *Coccus hesperidum*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Brown Soft Scale (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/brown-soft-scale/)
- **ID Dokumen:** `ucipm:agriculture/citrus/brown-soft-scale` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2017-02

Kutu lunak bercangkang bulat kekuningan-cokelat berbintik yang menetap terutama di daun dan ranting (jarang di buah). Memiliki beberapa generasi tumpang tindih per tahun. Mirip citricola scale dan memicu embun madu/embun jelaga.

**Gejala yang terlihat:**
- benjolan cangkang lunak bulat kekuningan/cokelat berbintik di permukaan daun atau ranting
- lapisan lengket embun madu dan embun jelaga hitam
- jarang ditemukan langsung di permukaan buah

**Faktor lingkungan / pemicu:**
- penggunaan berulang insektisida berspektrum luas yang merusak musuh alami
- keberadaan semut yang melindungi koloni kutu lunak

**Rekomendasi penanganan (non-dosis):**
- Fokus utama adalah melestarikan musuh alami dan mengendalikan semut.
- Hindari penyemprotan insektisida berspektrum luas berulang untuk hama lain.
- Perlakuan khusus umumnya jarang diperlukan; jika tidak terkendali oleh musuh alami, konsultasikan penanganan terbatas (spot treatment) berbasis aturan terverifikasi.

> **Keterbatasan:** Mirip dengan citricola scale di lapangan; perlu pengamatan koloni dan tahap larva untuk memastikan jenisnya.

### Kutu Perisai Berbantal Kapas (Cottony Cushion Scale)
- **Nama Ilmiah:** *Icerya purchasi*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Cottony Cushion Scale (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/cottony-cushion-scale/)
- **ID Dokumen:** `ucipm:agriculture/citrus/cottony-cushion-scale` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2017-02

Hama kutu yang sangat mudah dikenali dari kantung telur putih bergerigi menyerupai kapas pada betina dewasa. Menghisap cairan daun, ranting, dan cabang sehingga menurunkan vigor pohon, memicu gugur daun/buah, mati ranting, serta menghasilkan embun madu dan embun jelaga.

**Gejala yang terlihat:**
- kantung telur putih bergerigi seperti kapas menempel pada cabang/batang/ranting
- nimfa merah bertungkai gelap di sekitar tulang daun dan ranting
- daun dan buah gugur serta mati ranting pada serangan berat
- embun madu lengket dan embun jelaga

**Faktor lingkungan / pemicu:**
- terganggunya musuh alami oleh insektisida seperti piretroid, neonikotinoid, atau pengatur tumbuh serangga

**Rekomendasi penanganan (non-dosis):**
- Pertahankan dan hindari merusak musuh alami karena hama ini merupakan contoh klasik keberhasilan pengendalian hayati.
- Tinjau ulang riwayat penggunaan insektisida berspektrum luas bila tiba-tiba muncul lonjakan populasi.
- Pantau penyebaran di cabang dan batang serta kelola semut bila ada.

> **Keterbatasan:** Sumber UC IPM terakhir diperbarui 2017-02; tidak menyertakan dosis pestisida.

### Kutu Sisik Citricola (Citricola Scale)
- **Nama Ilmiah:** *Coccus pseudomagnoliarum*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citricola Scale (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citricola-scale/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citricola-scale` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2025-01

Kutu lunak yang menetap terutama di sisi bawah daun dan ranting (jarang di buah). Serangan parah dapat menurunkan vigor pohon, mematikan ranting, mengurangi pembungaan dan pembentukan buah, serta memicu embun jelaga yang menurunkan mutu buah saat pengepakan.

**Gejala yang terlihat:**
- kutu pipih hampir tembus pandang di sisi bawah daun (tahap muda)
- pada infestasi parah juga menutupi permukaan atas daun dan ranting
- embun madu lengket, embun jelaga hitam, mati ranting, dan berkurangnya bunga/buah

**Faktor lingkungan / pemicu:**
- ketidakhadiran atau terganggunya tawon parasitoid (Metaphycus dan Coccophagus spp.)

**Rekomendasi penanganan (non-dosis):**
- Dukung keberadaan tawon parasitoid alami yang terbukti efektif mengendalikan populasi di banyak wilayah.
- Bedakan dengan brown soft scale karena keduanya dapat hidup pada pohon yang sama.
- Lakukan pemantauan rutin pada sisi bawah daun dan ranting sebelum menentukan tindakan.

> **Keterbatasan:** Konteks distribusi UC IPM merujuk wilayah California; pastikan identitas spesies di kebun Indonesia bersama ahli hama.

### Penggerek Kulit Buah Jeruk (Citrus Peelminer)
- **Nama Ilmiah:** *Marmara gulosa*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citrus Peelminer (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citrus-peelminer/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citrus-peelminer` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2017-02

Larva ngengat yang menggali liang berkelok di permukaan kulit buah (terutama jeruk besar/grapefruit, pomelo, dan varietas berkulit halus). Kerusakan bersifat kosmetik namun cukup mengganggu nilai jual buah segar. Jarang menyerang daun kecuali pada populasi sangat tinggi.

**Gejala yang terlihat:**
- liang/terowongan berkelok-kelok yang makin melebar di permukaan kulit buah
- kerusakan lebih sering ditemukan pada buah di bagian bawah dan dalam tajuk
- pada infestasi sangat tinggi liang juga dapat muncul di daun

**Faktor lingkungan / pemicu:**
- buah berada di bagian bawah dan dalam tajuk yang terlindung
- kerentanan berbeda antarvarietas (kulit halus lebih rentan)

**Rekomendasi penanganan (non-dosis):**
- Waspadai keterbatasan pestisida karena sulit menjangkau buah di bagian dalam tajuk dan menembus ke dalam liang kulit buah.
- Jaga tawon parasitoid alami (mis. Cirrospilus coachellae) yang membantu menekan populasi.
- Pantau buah bagian bawah/dalam tajuk terutama pada varietas berkulit halus.

> **Keterbatasan:** Spesies Marmara gulosa merupakan hama khas wilayah California/AS; mirip gejala leafminer namun menyerang kulit buah.

### Siput Kebun Cokelat (Brown Garden Snail)
- **Nama Ilmiah:** *Cantareus aspersus (= Helix aspersa)*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Brown Garden Snail (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/brown-garden-snail/)
- **ID Dokumen:** `ucipm:agriculture/citrus/brown-garden-snail` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2017-02

Siput berukuran sekitar 2,5 cm yang aktif pada malam dan pagi hari saat lembap. Memakan buah matang/hampir matang (luka gigitan melingkar di kulit buah), tepi daun pohon muda, serta kulit batang bibit.

**Gejala yang terlihat:**
- bekas gigitan melingkar pada kulit buah matang atau hampir matang
- bagian tepi daun pohon muda tampak berlubang/tergerogoti lebar
- kerusakan kulit batang pada bibit/pohon muda di persemaian
- jejak siput terlihat saat malam atau pagi hari yang lembap

**Faktor lingkungan / pemicu:**
- kondisi malam/pagi yang lembap dan basah
- irigasi sprinkler/volume rendah dan keberadaan gulma penutup tanah yang lembap

**Rekomendasi penanganan (non-dosis):**
- Pangkas ranting bawah (skirt pruning) agar buah tidak menggantung dekat tanah sehingga menyulitkan siput memanjat.
- Pasang penghalang pada batang pohon (mis. pita tembaga atau bubur tembaga sesuai panduan setempat) untuk mencegah siput naik.
- Kelola kebersihan gulma bawah tajuk dan hindari mencampur umpan racun dengan pelepasan siput predator.

> **Keterbatasan:** Spesies lokal di Indonesia dapat berbeda (mis. jenis bekicot/siput lain), tetapi prinsip pencegahan fisik (pangkas bawah tajuk & sanitasi) serupa. Tanpa dosis umpan.

### Nematoda Jeruk (Citrus Slow Decline)
- **Nama Ilmiah:** *Tylenchulus semipenetrans / Hemicycliophora arenaria*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Nematodes (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/nematodes/)
- **ID Dokumen:** `ucipm:agriculture/citrus/nematodes` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2018-08

Cacing mikroskopis parasit tanaman di dalam tanah yang merusak perakaran sehingga menimbulkan kemunduran lambat (citrus slow decline). Gejala tajuk tidak khas karena mirip gangguan akar/hara lain; diagnosis pasti memerlukan analisis tanah dan akar di laboratorium.

**Gejala yang terlihat:**
- ukuran daun dan buah mengecil secara bertahap
- daun menguning, menggulung, dan mati ranting akibat gangguan serapan akar
- kemunduran pohon perlahan (slow decline) tanpa sebab jelas di bagian atas tanah

**Faktor lingkungan / pemicu:**
- kelembapan tanah, suhu tanah hangat (~30 C optimal bagi perkembangan tertentu), dan riwayat lahan bekas jeruk
- penggunaan batang bawah (rootstock) yang rentan

**Rekomendasi penanganan (non-dosis):**
- Jangan mendiagnosis nematoda hanya dari foto daun karena gejala menyerupai stres air, garam, atau busuk akar.
- Lakukan evaluasi tanah/akar melalui uji laboratorium untuk memastikan populasi nematoda.
- Pada penanaman ulang, pilih batang bawah yang tahan atau toleran terhadap nematoda jeruk sesuai kesesuaian lahan.

> **Keterbatasan:** Gejala visual tidak bersifat diagnostik pasti; konfirmasi wajib lewat uji laboratorium tanah dan akar.

### Lalat Buah Oriental (Oriental Fruit Fly)
- **Nama Ilmiah:** *Bactrocera dorsalis*
- **Sumber:** EPPO Global Database — [Bactrocera dorsalis (DACUDO) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/DACUDO)
- **ID Dokumen:** `eppo:DACUDO` | **Diakses:** 2026-12-27

Entri resmi EPPO Global Database untuk lalat buah oriental (kode EPPO DACUDO; catatan taksonomi: Bactrocera invadens, B. papayae, dan B. philippinensis dianggap sebagai sinonim dari B. dorsalis).

**Rekomendasi penanganan (non-dosis):**
- Halaman EPPO overview hanya memverifikasi taksonomi, sinonim, dan kode EPPO (DACUDO); jangan mengarang dosis atraktan atau pestisida dari entri ini.
- Bila dicurigai serangan lalat buah pada kebun jeruk, lakukan pemeriksaan spesimen lapangan dan ikuti panduan resmi dinas pertanian/karantina setempat.

> **Keterbatasan:** Halaman EPPO Overview yang diakses hanya memuat taksonomi, kode EPPO, sinonim, dan nama umum — prosedur pengendalian dan gejala rinci tidak tercantum di halaman tersebut.

### Kutu Perisai Ungu (Purple Scale)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Purple Scale (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/purple-scale/)
- **ID Dokumen:** `ucipm:agriculture/citrus/purple-scale` | **Diakses:** 2026-12-29 | **Pembaruan Sumber:** 2017-02

Hama kutu perisai berperisai keras mirip cangkang kerang berwarna cokelat keunguan yang menyerang cabang, ranting, daun, dan buah di bagian pohon yang teduh dan lembap.

**Gejala yang terlihat:**
- perisai cokelat bernuansa keunguan berbentuk seperti cangkang kerang pada daun, ranting, atau buah
- lingkaran/halo kekuningan pada daun di titik isapan hama
- bercak tetap hijau pada buah muda di lokasi kutu mengisap
- pada serangan berat terjadi gugur daun dan mati ranting di sisi pohon yang teduh

**Faktor lingkungan / pemicu:**
- bagian tajuk pohon yang sejuk dan teduh
- iklim sejuk dan lembap mendukung peningkatan populasi
- suhu di atas sekitar 27°C (80°F) menekan jumlah kutu perisai
- pohon berdebu (mis. di dekat jalan tanah) dan kehadiran semut mengganggu musuh alami

**Rekomendasi penanganan (non-dosis):**
- Jaga populasi musuh alami (tawon parasitoid dan kumbang predator Chilocorus/Rhyzobius) serta kendalikan semut yang menghambat parasitoid.
- Cuci debu pada pohon di tepi jalan tanah dengan air agar musuh alami bekerja optimal.
- Jika pengendalian tambahan diperlukan, pertimbangkan perlakuan selektif (spot treat) hanya pada pohon dengan infestasi tinggi sesuai aturan resmi setempat.

> **Keterbatasan:** Sumber UC IPM tidak mencantumkan nama spesies ilmiah pada paragraf pembuka yang dikutip; referensi nama ilmiah tidak diperluas melampaui isi panduan kecuali diverifikasi. Dosis insektisida tidak disalin.

### Tungau Datar Jeruk (Citrus Flat Mite)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citrus Flat Mite (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citrus-flat-mite/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citrus-flat-mite` | **Diakses:** 2026-12-29 | **Pembaruan Sumber:** 2025-01

Hama minor jeruk berukuran sangat kecil, pipih, dan umumnya berwarna kemerahan salmon. Biasanya menjadi penyerang sekunder pada jaringan kulit buah yang sebelumnya terluka oleh trips, wereng daun, atau gesekan angin.

**Gejala yang terlihat:**
- jaringan parut/keropeng (scabbing) pada luka kulit buah akibat trips, wereng, atau angin
- bekas luka pada kulit buah tidak memudar saat buah berubah warna
- keberadaan tungau sangat kecil, pipih, berwarna salmon di celah kulit atau kuncup

**Faktor lingkungan / pemicu:**
- toleran panas sehingga populasi bertahan pada periode panas
- didahului luka mekanis angin atau gigitan hama pengisap lain
- bersembunyi di celah kulit dan kuncup saat cuaca dingin

**Rekomendasi penanganan (non-dosis):**
- Pantau kemunculan bekas parut pada kulit buah dan populasi tungau terutama saat periode panas.
- Lestarikan predator alami seperti tungau predator, lacewings, dan trips predator.
- Belum ada ambang kendali baku di UC IPM; lakukan tindakan hanya bila populasi tinggi disertai peningkatan luka buah, dengan merujuk aturan resmi setempat.

> **Keterbatasan:** Konteks UC IPM berasal dari daerah gurun/lembah pedalaman California; nama ilmiah tidak tertera pada potongan teks utama yang diverifikasi sehingga dibiarkan null. Tanpa resep dosis kimia.

### Tungau Kuncup Jeruk (Citrus Bud Mite)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Citrus Bud Mite (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/citrus-bud-mite/)
- **ID Dokumen:** `ucipm:agriculture/citrus/citrus-bud-mite` | **Diakses:** 2026-12-29 | **Pembaruan Sumber:** 2025-01

Tungau mikroskopis memanjang yang hidup dan makan di dalam sisik kuncup tunas baru jeruk. Kerusakan dapat menyebabkan kuncup mati, pertumbuhan daun membentuk roset, serta kelainan bentuk bunga dan buah.

**Gejala yang terlihat:**
- pertumbuhan daun baru menyerupai roset (rosettelike growth)
- kelainan bentuk (distorsi) pada bunga dan buah
- kuncup tunas baru mengering atau mati
- keberadaan tungau hidup di bawah kelopak/tangkai buah (button) atau dalam kuncup saat diperiksa dengan kaca pembesar 20x

**Faktor lingkungan / pemicu:**
- populasi umumnya memuncak saat cuaca hangat/musim panas
- pembungaan pada musim panas dan gugur lebih rentan mengalami kerusakan
- umum dijumpai terutama pada lemon wilayah pesisir dan sebagian area pedalaman

**Rekomendasi penanganan (non-dosis):**
- Lakukan pengamatan kuncup tunas muda atau pangkal kelopak buah (button) menggunakan kaca pembesar 20x sebelum melakukan tindakan.
- Perhitungkan manfaat vs risiko fitotoksisitas perlakuan minyak karena UC IPM mencatat ambang kerugian ekonomi belum pasti bahkan pada infestasi kuncup tinggi.
- Konsultasikan pilihan pengendalian resmi bila distorsi bunga/buah nyata dan menurunkan mutu hasil.

> **Keterbatasan:** Penelitian UC IPM berfokus terutama pada lemon di California; nama ilmiah tidak tertera pada potongan teks utama yang diverifikasi sehingga dibiarkan null. Tanpa dosis kimia.

### Tungau Laba-laba Bintik Dua (Twospotted Spider Mite)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Twospotted Spider Mite (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/twospotted-spider-mite/)
- **ID Dokumen:** `ucipm:agriculture/citrus/twospotted-spider-mite` | **Diakses:** 2026-12-29 | **Pembaruan Sumber:** 2025-01

Tungau kecil yang mula-mula hidup di permukaan bawah daun lalu menyebar ke permukaan atas daun dan buah, membentuk jaring halus (webbing) yang jelas pada serangan berat dan diperparah oleh stres air serta panas.

**Gejala yang terlihat:**
- bintik kuning atau cokelat di antara tulang daun (serangan ringan)
- kelompok daun mengering dan berwarna cokelat (serangan berat)
- jaring halus menyerupai sarang laba-laba pada daun dan buah
- risiko gugur daun dan buah bila disertai stres kekurangan air

**Faktor lingkungan / pemicu:**
- cuaca panas dan stres kekurangan air mempercepat kerusakan
- aktivitas meningkat di musim hangat dan dapat bertahan di tempat terlindung (pangkal buah/navel) saat suhu sejuk
- sering tidak disadari di awal karena bersembunyi di sisi bawah daun

**Rekomendasi penanganan (non-dosis):**
- Pastikan irigasi memadai untuk menekan tingkat kerusakan akibat serangan tungau.
- Lakukan pemantauan rutin pada sisi bawah daun dan tunas terbaru untuk mendeteksi bintik kuning-cokelat serta jaring lebih dini.
- Lestarikan predator alami (trips predator Scolothrips, kumbang Stethorus, kepik Orius, tungau predator Euseius) dan gunakan pengendalian selektif sesuai panduan resmi bila diperlukan.

> **Keterbatasan:** Nama ilmiah tidak tertera pada potongan teks utama UC IPM yang dikutip sehingga dibiarkan null. Ambang kendali baku belum ditetapkan oleh UC IPM dan dosis mitisida tidak disalin.

### Belalang Daun Jeruk (Katydids)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Katydids (Citrus Pest Management Guidelines)](https://ipm.ucanr.edu/agriculture/citrus/katydids/)
- **ID Dokumen:** `ucipm:agriculture/citrus/katydids` | **Diakses:** 2026-12-29 | **Pembaruan Sumber:** 2025-01

Serangga mirip belalang berantena panjang (forktailed dan angularwinged katydid). Nimfa forktailed katydid memakan daun muda saat berbunga dan menggigit buah muda sehingga meninggalkan jaringan parut bulat/oval atau lubang dangkal hingga dalam saat buah membesar.

**Gejala yang terlihat:**
- bekas gigitan pada daun tunas baru di sekitar fase berbunga
- jaringan parut (scar tissue) bulat atau oval serta distorsi pada buah yang membesar
- pada kultivar clementine tertentu, bekas gigitan dalam membentuk parut berjaring yang dapat memicu buah pecah di akhir musim
- telur pipih oval abu-abu di tepi daun atau tersusun dua baris tumpang tindih pada ranting

**Faktor lingkungan / pemicu:**
- risiko tertinggi saat fase pembungaan dan gugur kelopak bunga (petal fall) ketika buah muda baru terbentuk
- tingkat kerusakan bervariasi antar kultivar jeruk (relatif rendah pada mandarin 'Tango'/'W. Murcott', tinggi pada clementine tertentu)

**Rekomendasi penanganan (non-dosis):**
- Lakukan pengamatan perlahan pada tunas muda sejak awal berbunga (sekitar 3 menit per pohon pada sampel acak) karena belalang mudah bersembunyi di balik daun.
- Catat adanya daun berlubang dan periksa buah muda untuk membedakan bekas gigitan katydid dari ulat atau hama lain.
- Pertimbangkan konservasi tawon parasitoid telur; belum ada ambang kendali baku sehingga rujuk panduan resmi setempat bila kerusakan buah mulai meningkat.

> **Keterbatasan:** Fokus data UC IPM adalah spesies dan kultivar komersial di California; jenis belalang dan kepekaan varietas jeruk lokal di Indonesia dapat berbeda. Tanpa resep dosis.

### Kutu Perisai Merah California (California Red Scale)
- **Nama Ilmiah:** *Aonidiella aurantii*
- **Sumber:** EPPO Global Database — [Aonidiella aurantii (AONDAU) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/AONDAU)
- **ID Dokumen:** `eppo:AONDAU` | **Diakses:** 2026-12-29

Entri resmi EPPO Global Database untuk hama kutu perisai merah pada jeruk (kode EPPO AONDAU; sinonim: Aspidiotus aurantii, Chrysomphalus aurantii). Nama umum meliputi California red scale, red scale, dan orange scale. Mengisi kekosongan akibat halaman UC IPM california-red-scale yang belum dipublikasikan.

**Rekomendasi penanganan (non-dosis):**
- Halaman EPPO overview hanya memverifikasi taksonomi dan kode hama (AONDAU); lakukan pengamatan langsung pada ranting/buah dan konfirmasikan identifikasi spesies sebelum mengambil tindakan kimia.
- Jangan mengarang ambang kendali atau dosis dari entri taksonomi ini.

> **Keterbatasan:** Halaman EPPO Overview yang diakses hanya memuat taksonomi, kode EPPO, sinonim, dan nama umum — rincian gejala serta panduan pengendalian tidak tercantum.

### Lalat Buah Mediterania (Mediterranean Fruit Fly / Medfly)
- **Nama Ilmiah:** *Ceratitis capitata*
- **Sumber:** EPPO Global Database — [Ceratitis capitata (CERTCA) [Overview] — EPPO Global Database](https://gd.eppo.int/taxon/CERTCA)
- **ID Dokumen:** `eppo:CERTCA` | **Diakses:** 2026-12-29

Entri resmi EPPO Global Database untuk hama lalat buah Mediterania / medfly (kode EPPO CERTCA; sinonim: Ceratitis citriperda, Tephritis capitata, dll.). Famili Tephritidae yang menyerang berbagai buah termasuk jeruk.

**Rekomendasi penanganan (non-dosis):**
- Halaman EPPO overview hanya memverifikasi taksonomi dan kode hama (CERTCA); bila ditemukan dugaan lalat buah di kebun, lakukan pemantauan perangkap dan laporkan/konsultasikan dengan otoritas perlindungan tanaman setempat.
- Jangan mengarang dosis umpan atau insektisida dari entri taksonomi ini.

> **Keterbatasan:** Halaman EPPO Overview yang diakses hanya memuat taksonomi, kode EPPO, sinonim, dan nama umum — rincian gejala dan panduan penanganan tidak tercantum pada halaman tersebut.


## 5. Kondisi Sekunder (1 Entri)

### Embun Jelaga (Sooty Mold)
- **Nama Ilmiah:** *Capnodium / Fumago / Scorias spp.*
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Sooty Mold (UC IPM Pest Notes 74108)](https://ipm.ucanr.edu/PMG/PESTNOTES/pn74108.html)
- **ID Dokumen:** `ucipm:pestnotes/pn74108` | **Diakses:** 2026-12-27 | **Pembaruan Sumber:** 2020-09

Embun jelaga adalah lapisan jamur berwarna hitam menyerupai jelaga yang tumbuh di permukaan daun/ranting/buah di atas cairan manis lengket (embun madu). Jamur ini tidak langsung menginfeksi jaringan tanaman, tetapi lapisan tebalnya menghalangi cahaya matahari sehingga mengganggu fotosintesis dan dapat menghambat pertumbuhan.

**Gejala yang terlihat:**
- lapisan hitam seperti jelaga/arang pada permukaan atas daun, ranting, atau buah
- permukaan tanaman terasa lengket (embun madu)
- terlihat serangga penghisap (kutu daun, kutu kebul, kutu perisai, psyllid, atau kutu putih) di sekitar tajuk
- kehadiran semut yang memanfaatkan embun madu

**Faktor lingkungan / pemicu:**
- keberadaan populasi serangga penghisap penghasil embun madu
- pertumbuhan tunas lunak berlebihan akibat pemupukan/penyiraman yang terlalu agresif

**Rekomendasi penanganan (non-dosis):**
- Fokus utama pengendalian adalah mengatasi serangga penghisap penghasil embun madu (kutu daun, psyllid, kutu kebul, kutu perisai/putih), bukan hanya jamurnya.
- Periksa tunas muda secara rutin untuk menemukan sumber embun madu.
- Kelola semut agar predator dan parasitoid alami dapat memangsa serangga penghasil embun madu.
- Lakukan pemangkasan terarah pada bagian yang parah serta atur pemupukan dan penyiraman secara seimbang; pada kasus tertentu semprotan air kuat dapat membantu merontokkan serangga.

> **Keterbatasan:** Pest Note 74108 bersifat umum untuk tanaman pekarangan/lanskap (mencakup jeruk dan tanaman lain). Pengendalian serangga penghisap tetap mengikuti kondisi kebun dan aturan dosis terverifikasi.


## 6. Defisiensi & Toksisitas Hara (1 Entri)

### Defisiensi dan Toksisitas Mineral pada Jeruk (Hara Makro/Mikro)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Mineral Deficiencies and Toxicities (UC IPM Home and Landscape)](https://ipm.ucanr.edu/home-and-landscape/mineral-deficiencies-and-toxicities/)
- **ID Dokumen:** `ucipm:home-and-landscape/mineral-deficiencies-and-toxicities` | **Diakses:** 2026-12-27

Kekurangan maupun kelebihan mineral umumnya tampak pertama kali pada daun sebelum akhirnya menurunkan ukuran, mutu, dan hasil buah. Daun bisa pucat hingga putih/kuning, berbercak klorosis di sepanjang tulang daun, atau belang (mottled) — halaman ini menyoroti contoh defisiensi mangan, magnesium, seng, serta potensi toksisitas natrium, boron, atau belerang.

**Gejala yang terlihat:**
- daun tampak pucat hingga putih atau kuning (klorosis)
- bercak klorosis di sepanjang tulang daun atau belang (mottling) pada daun
- gejala defisiensi mangan berupa mottling pada daun
- gejala defisiensi magnesium berupa penguningan daun
- gejala defisiensi seng berupa area klorotik pada daun

**Faktor lingkungan / pemicu:**
- ketidakseimbangan program pemupukan atau waktu aplikasi yang kurang tepat
- kelebihan garam/mineral alami di tanah (mis. natrium, boron, belerang)
- drainase tanah buruk sehingga garam menumpuk di zona perakaran

**Rekomendasi penanganan (non-dosis):**
- Terapkan pemupukan dan irigasi teratur sesuai kebutuhan serta waktu fase pertunasan.
- Lakukan analisis daun/laboratorium untuk membedakan defisiensi hara dengan penyakit sistemik (seperti HLB/CVPD) maupun toksisitas natrium, boron, atau belerang.
- Perbaiki drainase tanah dan berikan irigasi pembilasan ekstra bila terdapat kelebihan garam di zona perakaran.
- Untuk koreksi kekurangan hara mikro atau magnesium/kalium, rujuk panduan pemupukan atau dosis terverifikasi milik pengelola.

> **Keterbatasan:** Halaman ringkas UC IPM Home and Landscape bersifat umum tanpa tabel ambang dosis lokal atau angka analisis daun; konfirmasi penyebab kuningnya daun tetap memerlukan analisis daun/tanah.


## 7. Gangguan Fisiologis (1 Entri)

### Luka Bakar Matahari pada Kulit Batang & Cabang (Sunburn)
- **Nama Ilmiah:** —
- **Sumber:** UC Statewide IPM Program (UC ANR) — [Sunburn (Fruits and Nuts) — UC IPM Home and Landscape](https://ipm.ucanr.edu/home-and-landscape/sunburn-fruits-and-nuts/)
- **ID Dokumen:** `ucipm:home-and-landscape/sunburn-fruits-and-nuts` | **Diakses:** 2026-12-27

Kulit batang pohon muda dan cabang terbuka pada pohon tua sensitif terhadap sengatan matahari langsung. Kulit batang yang terbakar matahari menjadi retak dan agak cekung sehingga rentan terserang hama penggerek kayu maupun jamur pelapuk kayu.

**Gejala yang terlihat:**
- kulit batang atau cabang terbuka tampak retak dan agak cekung
- kerusakan terutama pada sisi yang langsung terpapar sinar matahari terik
- jaringan luka berpotensi diikuti serangan hama penggerek atau jamur kayu

**Faktor lingkungan / pemicu:**
- paparan sinar matahari langsung pada batang pohon muda atau cabang yang terbuka pascapangkas

**Rekomendasi penanganan (non-dosis):**
- Lindungi batang pohon muda menggunakan pelindung batang (tree wrap) atau pelapisan cat putih berbahan dasar air/whitewash khusus batang.
- Hindari pemangkasan berlebihan yang mendadak membuka cabang bagian dalam ke paparan matahari terik.
- Periksa kulit batang retak secara berkala untuk membedakannya dari luka penyakit seperti blendok/Phytophthora.

> **Keterbatasan:** Halaman UC IPM ini bersifat umum untuk tanaman buah dan kacang; fokus pada sunburn kulit batang/cabang dan bukan panduan dosis.

---

## Catatan Sumber yang Diuji tetapi Tidak Dimasukkan

- `https://edis.ifas.ufl.edu/publication/PP274` — mengembalikan `HTTP 410 Gone`.
- `https://hgic.clemson.edu/factsheet/citrus-diseases-disorders/` — mengembalikan `HTTP 404`.
- `https://ipm.ucanr.edu/PMG/C107/m107fpblugrmold.html` & `m107fpdothrot.html` & `m107fpdiseases.html` — mengembalikan `HTTP 404`.
- Beberapa halaman UC IPM baru (`california-red-scale`, `citrus-red-scale`, `alternaria-brown-spot`, `botrytis`, `blue-and-green-mold`, `dothiorella-rot`, `dothiorella-blight`, `sour-rot`, `citrus-black-spot`, `greasy-spot`, `citrus-blast`, `bacterial-blast`, `black-rot`, `penicillium-rot`, `phytophthora-brown-rot`, `citrus-rust-mite`, `citrus-tristeza-virus`, `citrus-stubborn-disease`, `ants`, `citrus-nematode`, `earwigs`, `cutworms`, `yellow-scale`, `glover-scale`) hanya mengembalikan halaman *"No record found. Page not published."* sehingga tidak dimasukkan.
- `https://distan.bulelengkab.go.id/` — gagal diakses (DNS `getaddrinfo failed`).
- **CABI PlantwisePlus** dan **PlantVillage** belum dibuka/diverifikasi akses serta lisensinya, sehingga tidak diklaim masuk ke dokumen ini.
- Panduan **UC IPM** disusun dalam konteks pertanian California (AS); regulasi karantina, musim hujan, dan spesies lokal di Indonesia perlu disesuaikan oleh pengelola atau penyuluh setempat.
