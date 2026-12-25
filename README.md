# @shifyannnn/pantry-sdk

### Project URL

URL project berbentuk:

```text
https://pantry.example.com/v1/projects/<projectID>
```

Nilai ini dapat ditemukan di halaman Connect project. Jangan tempel URL instance
telanjang tanpa project path kecuali Anda memang memakai opsi `projectID` yang
didukung client.

### Dua jenis client

- `createClient(url, anonKey)` untuk browser/aplikasi publik. Anon key memang
  boleh terekspos di publik, tetapi policy tetap menentukan data apa yang boleh
  dibaca/ditulis. Anon key bukan bypass.
- `createServiceClient(url, serviceKey)` hanya untuk server tepercaya. Service
  key melewati policy dan memberi akses administratif. Jangan pernah mengirim
  service key ke browser, aplikasi mobile publik, atau repo.

### End-user token

Setelah end-user login, SDK mempertahankan sesi melalui cookie browser atau token
pair untuk client non-browser/mobile. Token end-user adalah identitas pengguna
aplikasi Anda. Ia berbeda dari anon key dan dari sesi console dashboard pengelola.

---

## Install

```bash
npm install @shifyannnn/pantry-sdk
# or
bun add @shifyannnn/pantry-sdk
```

## Quickstart

```ts
import { createClient } from "@shifyannnn/pantry-sdk";

// Project URL + anon (publishable) key from the console Connect page.
const client = createClient(
  "https://pantry.example.com/v1/projects/prj_…",
  ANON_KEY,
);

// Database
const { data: tasks } = await client
  .from("tasks")
  .select()
  .eq("done", false)
  .order("title")
  .limit(10);

await client.from("tasks").insert({ title: "Ship SDK", done: false });
await client.from("tasks").update({ done: true }).eq("title", "Ship SDK");

// Auth (cookie di browser; token pair di body untuk SDK/mobile)
await client.auth.signUp({ email, password });
await client.auth.signIn({ email, password });
const user = await client.auth.getUser();
await client.auth.signOut();

// Storage
await client.storage.from("assets").upload("img/logo.png", file);
const blob = await client.storage.from("assets").download("img/logo.png");
const { signedUrl } = await client.storage
  .from("assets")
  .signedUrl("img/logo.png", 3600);
```

---

## Database

`client.from(collection)` membuat query builder untuk satu collection.

Operasi yang tersedia mengikuti pola yang familiar dari Supabase/Appwrite:

```ts
// Baca
await client.from("tasks").select().eq("status", "active").limit(25);
await client.from("tasks").select().order("title", { ascending: false });

// Tulis
await client.from("tasks").insert({ title: "Baru", done: false });
await client.from("tasks").update({ done: true }).eq("title", "Baru");
await client.from("tasks").delete().eq("done", true);
```

Batasan yang penting:

- Nama collection dan field harus sudah ada di schema Pantry. Field yang tidak
  dikenal menghasilkan 422.
- `_id`, `_created_at`, dan `_updated_at` read-only. Jangan menulisnya manual.
- `update` pada SDK menyelesaikan row yang cocok lalu memPATCH satu per satu;
  API tidak menyediakan bulk update. `insert` dengan array juga membuat row satu
  per satu (POST per row, berurutan). Jika row ke-n gagal, error dilempar dan
  row-row sebelumnya tetap tersimpan — tidak ada transaksi rollback.
- Hasil select membawa `count`, yaitu total baris yang cocok dengan filter dari
  envelope server (`total`), bukan jumlah baris pada halaman ini. `.count()`
  dipertahankan untuk kompatibilitas rantai gaya Supabase; total selalu ada.
- Tidak ada `upsert()`: API tidak menyediakan endpoint upsert. Gunakan
  `insert()` untuk membuat dan `update()`/`byId()` untuk mengubah.
- `delete()` memerlukan filter atau cara menargetkan row yang didukung builder.
  Jangan panggil delete tanpa syarat pada collection production kecuali Anda yakin
  hasilnya.

Collection dibuat dari dashboard, API, atau SDK dengan service key. SQL editor
tidak membuat collection. Model ini didokumentasikan di ADR 0012.

### Schema & permissions (service client)

Method bertipe untuk mengelola schema dan grant collection (server
menolak anon/client key untuk semua ini):

```ts
await service.createCollection("notes", [{ name: "body", type: "string", required: true }]);
await service.addField("notes", { name: "pinned", type: "boolean" });
const collections = await service.listCollections();
await service.setPermissions("notes", {
  subjectType: "anon",
  actions: ["read"],
  // using/check: row-filter group opsional, mis. pemilik hanya bisa...
});
await service.deletePermissions("notes", "anon"); // subject_id tersimpan "*"
await service.deleteCollection("notes");
```

Filter builder mendukung satu grup datar: semua kondisi digabung AND, atau
OR setelah `.or()`. API tidak punya AND/OR campuran bersarang.

### Policy tetap berlaku

SDK tidak mengubah otorisasi server. Jika anon key tidak memiliki grant, request
tetap 401/403. Jika pengguna login hanya boleh datanya sendiri, policy server-side
dan row filter yang menegakkannya. Menyembunyikan tombol di UI bukan pengganti
policy.

---

## SQL read-only untuk service client

SQL editor tersedia hanya pada service client:

```ts
import { createServiceClient } from "@shifyannnn/pantry-sdk";

const admin = createServiceClient(PROJECT_URL, SERVICE_KEY);
const { columns, rows } = await admin.sql(
  "SELECT _id, title FROM c_tasks LIMIT 10",
);
```

Aturan:

- Hanya satu statement `SELECT` atau `WITH ... SELECT`.
- Server key wajib. Anon/client biasa menolak `sql()` secara lokal dengan pesan
  yang jelas, tanpa mengirim request.
- Hasil dibatasi dan statement dijalankan read-only di server.
- Ini bukan jalur untuk insert/update/delete massal atau DDL.

Gunakan `sql()` untuk inspeksi dan query baca yang tidak nyaman diekspresikan
sebagai query builder. Gunakan row API untuk mutasi normal agar policy dan audit
tetap berjalan.

---

## Auth

```ts
await client.auth.signUp({ email, password, name });
await client.auth.signIn({ email, password });
const user = await client.auth.getUser();
await client.auth.signOut();
```

Hal yang perlu diingat:

- Di browser, cookie `pantry_auth_token` yang httpOnly diteruskan oleh browser
  bila request dibuat dengan credential yang benar. SDK dikonfigurasi mengikuti
  pola tersebut.
- Di non-browser/mobile, respons login/signup memberi `access_token`,
  `refresh_token`, dan expiry. Simpan refresh token di penyimpanan aman aplikasi
  Anda, lalu pakai refresh client bila tersedia.
- Token yang sama dapat dipakai pada route database/storage sesuai grant user/team.
- Reset password dan magic link memerlukan SMTP yang dikonfigurasi operator.
  Tanpa itu, email sungguhan tidak terkirim.

Jangan memakai token end-user untuk mengelola schema project. Operasi schema
memerlukan service key atau sesi console owner melalui bridge.

---

## Storage

Bucket adalah tempat file. Path object dapat berisi folder:

```ts
await client.storage.from("assets").upload("images/2026/logo.png", file);
const blob = await client.storage
  .from("assets")
  .download("images/2026/logo.png");

// URL terbatas waktu untuk satu object; siapa pun yang memegang URL dapat membaca
// sampai kedaluwarsa, jadi jangan buat masa berlaku sangat panjang untuk file sensitif.
const { signedUrl } = await client.storage
  .from("assets")
  .signedUrl("images/2026/logo.png", 3600);
```

Perilaku yang sering mengejutkan:

- Upload adalah file mentah ke path object, bukan JSON.
- Bucket `public` mengizinkan read publik, tetapi write/delete tetap memerlukan grant.
- Rename object tidak menimpa target yang sudah ada.
- Signed URL dibuat dari service client/server yang berhak membaca object, lalu URL
  dapat dibuka publik sampai expiry.
- Operator dapat menjalankan backend lokal atau S3-compatible; SDK tidak berubah.

Untuk endpoint persis dan status code, buka tab Storage di halaman Docs console.

---

## Realtime

Bila modul realtime project aktif dan database mengizinkannya, client dapat membuka
channel perubahan. Realtime Pantry saat ini berbasis SSE dan hub dalam satu proses
server.

```ts
const channel = client.channel("tasks");
await channel.subscribe(/* handler sesuai API client Anda */);
```

Periksa README/Docs console pada versi SDK yang Anda pakai untuk bentuk subscribe
persis. Batasan produk yang harus Anda ketahui:

- subscribe memerlukan read grant; wildcard memerlukan service key;
- presence dan broadcast process-local;
- event tidak dijamin replay setelah reconnect;
- deployment multi-instance belum mempunyai broker bersama.

Jangan jadikan event realtime satu-satunya cara menyamakan state untuk data kritis.
Ambil ulang data dari query bila koneksi putus.

---

## Typed tables

Generate types from your collections (see `pantry types generate`), then:

```ts
import type { Database } from "./database.types";
const client = createClient<Database>(url, anonKey);
const { data } = await client.from("tasks").select(); // data: Task[]
```

TypeScript membantu menemukan kesalahan nama collection/field lebih awal, tetapi
server tetap sumber kebenaran. Jika schema berubah, generate ulang types.

---

## Errors

Failures throw `PantryError` with `.status`, `.code`, `.requestId`, and a message
from the server envelope. Tangani berdasarkan status, bukan menebak dari teks
pesan:

- `401`: belum ada credential yang cukup;
- `403`: policy/IP/scope menolak;
- `404`: resource tidak ditemukan atau sengaja disembunyikan;
- `409`: konflik unik/nama target rename;
- `422`: body/query tidak valid untuk schema;
- `429`: rate limit.

`requestId` berguna saat melapor ke operator: sertakan status, path, waktu dalam
UTC, dan request ID.

---

## API notes

- `from(table).update(...).eq(...)` resolves matching rows first, then PATCHes
  each one (the API has no bulk update). `insert` accepts an array and creates
  row by row. `delete()` needs a filter (or `byId`) and deletes matches.
- Credentials: browsers keep the `pantry_auth_token` cookie (`credentials:
"include"`). Non-browser clients can pass `accessToken` or persist the
  `refresh_token` from sign-in and call refresh according to the SDK version you
  use.
- No CORS setup is needed for the default project URL: data-plane responses
  from Pantry reflect the caller's origin unless the project sets an origin
  allowlist.
- Jangan memakai service client di kode yang dikirim ke browser. Pisahkan kode
  berisi service key di server Anda sendiri.
- Pembaca pertama kali sebaiknya mulai dari
  [getting-started.md](../../docs/getting-started.md), lalu [user-guide.md](../../docs/user-guide.md)
  untuk alur dashboard.

---

## Troubleshooting SDK singkat

**`sql() requires a service key`** — Anda memakai anon client. Gunakan
`createServiceClient` di server tepercaya.

**401 setelah login berhasil di tempat lain** — cookie/token tidak diteruskan,
kedaluwarsa, atau terikat sesi yang sudah dicabut. Login ulang dari aplikasi yang
sama.

**403 pada collection yang terlihat di dashboard** — dashboard memakai sesi owner
melalui console bridge; aplikasi Anda memakai anon/user credential dan policy.
Atur grant untuk subjek yang benar.

**Data terbaru tidak muncul setelah realtime reconnect** — ambil ulang query.
Realtime tidak menjamin replay setelah putus.

**Signed URL langsung 404/403** — buat URL baru, pastikan path sama persis, dan cek
expiry. Jangan memodifikasi query `exp`/`sig` secara manual.
