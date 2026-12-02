# Runbook — dari nol sampai gate lulus

Ikuti berurutan. Setiap langkah punya perintah yang bisa Anda jalankan dan hasil yang harus
Anda lihat. Jangan lanjut kalau hasilnya tidak sesuai.

Semua perintah dijalankan di PowerShell, dari `D:\Hackathon Project\ambang`.

---

## Langkah 0 — Isi kunci API

File `.env` sudah dibuat dengan `COINGECKO_API_KEY=` kosong. Buka dan isi:

```
COINGECKO_API_KEY=CG-xxxxxxxxxxxxxxxxxxxxxxxx
```

Tanpa tanda kutip, tanpa spasi setelah `=`.

Verifikasi bahwa kunci terbaca dan file tidak akan ter-commit:

```powershell
cd "D:\Hackathon Project\ambang"
node -e "process.loadEnvFile('.env'); const k = process.env.COINGECKO_API_KEY; console.log('key length:', k.length); console.log('prefix:', k.slice(0,3))"
git check-ignore -v .env
```

Harus keluar: `key length: <panjang>` (bukan 0), dan `.gitignore:4:.env  .env`.

Kalau panjangnya 0, kuncinya belum tersimpan. Kalau `git check-ignore` kosong, **berhenti** —
jangan pernah `git add -A` sebelum itu benar.

---

## Langkah 1 — Pasang resource resmi Coingecko

Dua hal, keduanya dari dokumentasi resmi:

**1a. Agent Skill** — mengajari agen membaca docs live setiap kali, sehingga endpoint dan
parameter selalu terbaru.

```powershell
npm install -g skills
npx skills add coingecko/skills -g -y
```

**1b. MCP server docs** — supaya agen bisa mencari dokumentasi tanpa menebak.

Repo sudah punya `opencode.jsonc` yang hanya mendaftarkan server docs. Alasannya tertulis di
file itu: semua panggilan API terjadi di `scripts/`, jadi server data tidak diperlukan dan
hanya memakan konteks.

Kalau `opencode` tidak dikenali di terminal Anda, tambahkan dulu ke PATH. Binernya biasanya
di `~\.bun\bin` atau `%APPDATA%\npm`. Lalu:

```powershell
opencode mcp list
```

Kalau statusnya `needs authentication`, buka opencode, jalankan `/mcps`, pilih
`coingecko-docs`, dan login.

Verifikasi MCP hidup: di dalam opencode, minta `"cari dokumentasi endpoint pool ohlcv"`. Kalau
agen mengutip `docs.coingecko.com/reference/pool-ohlcv-contract-address`, MCP bekerja.

---

## Langkah 2 — Sesi 1: skrip gate

Buka sesi **baru** di opencode, working directory `D:\Hackathon Project\ambang`.

Tempel berurutan:

1. Isi `docs/prompts/PRELUDE.md`
2. Isi `docs/prompts/s01-gates.md`

Agen akan mengumumkan daftar file sebelum membuatnya. Yang benar: **satu file**,
`scripts/gates.mjs`. Kalau ia menyebut lebih dari satu file, hentikan dan tanya kenapa.

Setelah selesai, agen wajib menempel output `npm run lint` mentah. Bukan ringkasan.

Verifikasi sendiri:

```powershell
npm run lint
```

Harus `exit 0`.

---

## Langkah 3 — Jalankan gate (Anda, bukan agen)

```powershell
npm run gates
```

Baca outputnya. Yang harus Anda cari:

| Gate | Yang menentukan lulus | Hasil terukur 2 Des 2026 |
|---|---|---|
| G1 | `ratio` antara 0,3 dan 3,0 — volume OHLCV memang USD | **PASS**, ratio 1,0340 |
| G2 | minimal 5 dari 10 pool punya `pool_fee_percentage` tidak null | **FAIL**, 0 dari 12 pool di 7 DEX |
| G3 | minimal 3 pool punya ≥730 candle harian | **FAIL**, terdalam 625 candle |
| G4 | minimal 3 pool saham tokenized dengan TVL >$50k dan ≥90 hari | **PASS**, 20 pool |
| G5 | minimal 100 trade dalam 30 hari | **PASS**, 300 trade |

File `docs/gates.json` akan berisi semua angka mentahnya. Itu bukti, bukan ringkasan.

Kelima gate sudah saya jalankan sendiri dan verdict-nya ada di `docs/gates.md`. Skrip
`scripts/gates.mjs` tetap ditulis di sesi 1 supaya bisa dijalankan ulang kalau API berubah —
tapi kalau hasil ulangannya berbeda dari tabel di atas, itu temuan, bukan alasan mengubah
kriteria.

**Berhenti di sini kalau G1 gagal.** Fee engine tidak valid, dan seluruh narasi produk harus
ditulis ulang sebagai IL-only planner sebelum sesi 9. Jangan lewati ini — G1 adalah satu-satunya
gate yang mengubah kategori produk. G1 sudah PASS.

---

## Langkah 4 — `docs/gates.md` sudah ditulis

Sudah selesai, dengan angka konkret dan URL persis. Yang perlu Anda lakukan: baca, dan
pastikan Anda setuju dengan dua konsekuensi desainnya.

- **G2 gagal** → fee tier bukan hasil pengukuran API, tapi input yang sudah terisi dan bisa
  diedit. Setiap angka fee menyebut sumbernya: `dari default DEX` atau `dari input Anda`.
  Tidak pernah `dari API`.
- **G3 gagal** → jendela analisis sekitar 6 bulan, bukan multi-tahun. Semua klaim "5 tahun"
  atau "multi-regime" dihapus. `lookbackDays` maksimum 730 di config, dan hampir selalu
  dibatasi `availableDays` yang jauh lebih kecil.

Kalau ada gate yang gagal, tulis apa adanya. Di track ini, mengakui batasan menaikkan
kredibilitas; menyembunyikannya menghancurkannya.

---

## Langkah 5 — Sesi 2: scaffold + penjaga arsitektur

Tempel `PRELUDE.md`, lalu `docs/prompts/s02-scaffold.md`.

Hasilnya sembilan file: `config/config.json`, `config/load-config.ts`, enam file di
`core/types/`, dan `scripts/check-arch.mjs`.

Ini sesi yang menegakkan **clean code** secara mekanis, bukan lewat niat baik:

```powershell
npm run check:arch
```

Harus lulus dengan output seperti `core files: 0, tested: 0, exempt: 6`.

---

## Langkah 6 — Sesi 3 sampai 16: mesin

Satu sesi per modul, urut sesuai `docs/prompts/README.md`. Jangan gabung, jangan lompat.

Setiap sesi diakhiri dengan:

```powershell
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Kelima-limanya harus hijau sebelum lanjut. Kalau satu merah, perbaiki dulu — jangan menumpuk
utang ke sesi berikutnya.

`check:guards` yang merah adalah alarm paling serius: artinya agen melonggarkan
`eslint.config.js` supaya kodenya lolos. Periksa `git diff eslint.config.js` sebelum melakukan
apa pun yang lain.

---

## Cara clean code ditegakkan (dan cara memeriksanya sendiri)

Ini bukan sekadar konvensi. Ada lima lapis penegakan:

| Lapis | Menangkap | Perintah |
|---|---|---|
| `eslint.config.js` | file >150 baris, fungsi >40 baris, >4 parameter, kompleksitas >8, kedalaman >3, impor terlarang | `npm run lint` |
| `scripts/check-arch.mjs` | impor antar-lapis, file kebesaran, file `core/` tanpa test | `npm run check:arch` |
| `scripts/check-guards.mjs` | **konfigurasi itu sendiri** — memastikan pagar belum dilonggarkan | `npm run check:guards` |
| `tsconfig.json` | `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` | `npm run typecheck` |
| Test | perilaku yang salah | `npm run test` |

### Kenapa ada `check:guards`

`npm run lint` membuktikan kode Anda mematuhi aturan. `check:guards` membuktikan **aturannya
masih ada dan masih menggigit**. Itu dua klaim berbeda.

Agen yang mentok bisa mengubah `eslint.config.js` — menaikkan `maxParams: 4` jadi `9`,
menurunkan `max-lines` dari `error` ke `warn`, atau menghapus blok `core/` sama sekali. Setelah
itu setiap `npm run lint` tetap hijau, dan arsitektur membusuk tanpa satu pun sinyal.

`check:guards` menutup celah itu. Ia menjalankan 13 snippet yang **harus** ditolak, masing-masing
menuntut rule ID yang spesifik, plus 5 kontrol positif yang **harus** lolos.

Yang saya buktikan sendiri, dengan menyabotase konfigurasi:

| Sabotase | Hasil |
|---|---|
| `max-lines` error → warn | `OPEN limit-max-lines — max-lines is not firing` |
| Nama rule dibuat tidak ada | `OPEN — eslint.config.js could not be loaded` |
| Hapus aturan `Date.now` di `core/` | `OPEN core-no-clock — no-restricted-properties is not firing` |
| `maxParams` 4 → 9 | `OPEN limit-max-params — max-params is not firing` |
| Hapus seluruh blok `core/` | `OPEN core-no-node-imports — no-restricted-imports is not firing` |

Kelima-limanya exit 1 tanpa stack trace. Guard yang selalu hijau tidak membuktikan apa pun;
yang ini terbukti bisa gagal.

Biaya menjalankannya 3,7 detik. Saya pakai ESLint Node API, bukan spawn CLI, karena spawn
memakan ~5 detik per panggilan dan membuat suite ini butuh 90 detik — cukup lambat untuk
membuat orang berhenti menjalankannya.

### Menjalankan semuanya

```powershell
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Kelima-limanya harus hijau sebelum lanjut ke sesi berikutnya.

Kalau `check:guards` merah, **jangan lanjut menulis kode**. Kembalikan `eslint.config.js` ke
versi commit terakhir:

```powershell
git diff eslint.config.js
git checkout -- eslint.config.js
npm run check:guards
```

---

## Yang tidak boleh Anda lewatkan

1. **Jangan jalankan `npm run gates` lewat agen.** Kunci ada di `.env` Anda, dan keputusan
   G1 adalah keputusan Anda.
2. **Jangan `git add -A` sebelum `git check-ignore .env` terbukti.** Satu kebocoran kunci
   mendiskualifikasi submission.
3. **Jangan mulai sesi 9 sebelum `docs/gates.md` ada lima verdict.**
4. **Jangan terima "semua tes lulus" tanpa output mentah.** Minta selalu output penuh.
5. **Jangan biarkan sesi melebihi 6 file.** Kalau daftarnya lebih panjang, sesi itu terlalu
   besar — pecah.
