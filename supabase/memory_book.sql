-- 📖 Memory book: a private guest book where people add memories and photos without an account.
-- Safe to run again. Needs the edge function supabase/functions/memory-book, which does ALL the reading and
-- writing: these tables have row level security on and no policies, so the website's public key can't touch them.
--
-- To make a book, pick two long random strings (never put them in this repo) and run:
--   insert into public.memory_books (key, admin_hash, title)
--   values ('<book key>', encode(sha256('<owner key>'::bytea), 'hex'), '<title>');
-- Guests:  <site>/#k=<book key>        Owner:  <site>/#k=<book key>&admin=<owner key>

create table if not exists public.memory_books (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[A-Za-z0-9_-]{12,64}$'),
  admin_hash text not null,
  title text not null check (char_length(title) between 1 and 80),
  intro text not null default '' check (char_length(intro) <= 600),
  cover_path text,
  open boolean not null default true,          -- false: everyone can still read, but nobody can add or change
  created_at timestamptz not null default now()
);

create table if not exists public.memory_entries (
  id uuid primary key,                          -- made on the phone, so trying again never adds it twice
  book_id uuid not null references public.memory_books (id) on delete cascade,
  author_hash text not null,                    -- sha256 of the secret kept on the writer's phone
  name text not null check (char_length(name) between 1 and 60),
  relation text not null default '' check (char_length(relation) <= 80),
  body text not null default '' check (char_length(body) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memory_entries_book on public.memory_entries (book_id, created_at);

create table if not exists public.memory_photos (
  id uuid primary key,
  entry_id uuid not null references public.memory_entries (id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists memory_photos_entry on public.memory_photos (entry_id);

alter table public.memory_books enable row level security;
alter table public.memory_entries enable row level security;
alter table public.memory_photos enable row level security;
revoke all on public.memory_books, public.memory_entries, public.memory_photos from anon, authenticated;
grant all on public.memory_books, public.memory_entries, public.memory_photos to service_role;

-- Photos: each has a long random file name and there are no storage policies, so files can't be listed,
-- added or removed with the public key; a photo opens only for someone who has its address from the book.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memory-book', 'memory-book', true, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

-- ---- added later (safe to run again): captions, voice recordings, hearts, approval
alter table public.memory_books add column if not exists approve boolean not null default false;   -- true: new and changed memories wait for the owner
alter table public.memory_entries add column if not exists approved boolean not null default true;
alter table public.memory_entries add column if not exists audio_path text;
alter table public.memory_entries add column if not exists audio_secs int not null default 0;
alter table public.memory_photos add column if not exists caption text not null default '' check (char_length(caption) <= 200);

create table if not exists public.memory_hearts (
  entry_id uuid not null references public.memory_entries (id) on delete cascade,
  who_hash text not null,                       -- same kind of hash as memory_entries.author_hash
  primary key (entry_id, who_hash)
);
alter table public.memory_hearts enable row level security;
revoke all on public.memory_hearts from anon, authenticated;
grant all on public.memory_hearts to service_role;

update storage.buckets set file_size_limit = 6291456, allowed_mime_types = array['image/jpeg', 'audio/mp4', 'audio/webm']
where id = 'memory-book';

-- ---- 🌳 family tree (safe to run again)
alter table public.memory_books add column if not exists tree_open boolean not null default true;   -- guests can add people

create table if not exists public.memory_people (
  id uuid primary key,
  book_id uuid not null references public.memory_books (id) on delete cascade,
  author_hash text not null,                    -- who added them ('owner' = only the owner can change them)
  name text not null check (char_length(name) between 1 and 60),
  maiden text not null default '' check (char_length(maiden) <= 40),
  nick text not null default '' check (char_length(nick) <= 40),
  sex text not null default '' check (sex in ('', 'f', 'm')),        -- only for words like aunt or uncle
  passed boolean not null default false,
  born text not null default '' check (born ~ '^([0-9]{4})?$'),      -- years are kept only for people who have passed away
  died text not null default '' check (died ~ '^([0-9]{4})?$'),
  note text not null default '' check (char_length(note) <= 200),
  photo_path text,
  created_at timestamptz not null default now(),
  check (passed or (born = '' and died = ''))
);
create index if not exists memory_people_book on public.memory_people (book_id, created_at);

create table if not exists public.memory_links (
  id uuid primary key,
  book_id uuid not null references public.memory_books (id) on delete cascade,
  author_hash text not null,
  kind text not null check (kind in ('parent', 'partner')),           -- parent: a is a parent of b
  type text not null,
  a uuid not null references public.memory_people (id) on delete cascade,
  b uuid not null references public.memory_people (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (kind, a, b),
  check (a <> b),
  check ((kind = 'parent' and type in ('birth', 'adopted', 'step')) or (kind = 'partner' and type in ('married', 'partner', 'former') and a < b))
);
create index if not exists memory_links_book on public.memory_links (book_id);
create index if not exists memory_links_b on public.memory_links (b);

create table if not exists public.memory_fixes (   -- corrections people suggest, for the owner
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.memory_books (id) on delete cascade,
  person_id uuid not null references public.memory_people (id) on delete cascade,
  who text not null default '' check (char_length(who) <= 60),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists memory_fixes_book on public.memory_fixes (book_id);

alter table public.memory_entries add column if not exists person_id uuid references public.memory_people (id) on delete set null;   -- the writer, on the tree

alter table public.memory_people enable row level security;
alter table public.memory_links enable row level security;
alter table public.memory_fixes enable row level security;
revoke all on public.memory_people, public.memory_links, public.memory_fixes from anon, authenticated;
grant all on public.memory_people, public.memory_links, public.memory_fixes to service_role;

-- birthdays and anniversaries as MM-DD (never a year), a yahrzeit as '<Hebrew month> <day>', see dates.js
alter table public.memory_people add column if not exists bday text not null default '' check (bday ~ '^([0-9]{2}-[0-9]{2})?$');
alter table public.memory_people add column if not exists yahrzeit text not null default '' check (char_length(yahrzeit) <= 20);
-- age order among brothers and sisters: 1 is the oldest, 0 is not set
alter table public.memory_people add column if not exists rank smallint not null default 0 check (rank between 0 and 200);
alter table public.memory_links add column if not exists day text not null default '' check (day ~ '^([0-9]{2}-[0-9]{2})?$');
-- opens only the calendar feed, so the book's own key isn't handed to calendar apps
alter table public.memory_books add column if not exists cal_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
create unique index if not exists memory_books_cal_key on public.memory_books (cal_key);

-- what a person or a connection was before each change or removal, so a mistake can be put back
create table if not exists public.memory_undo (id bigserial primary key, at timestamptz not null default now(), what text not null, did text not null, was jsonb not null);
-- a copy of everything, every night
create table if not exists public.memory_snapshots (id bigserial primary key, at timestamptz not null default now(), data jsonb not null);
alter table public.memory_undo enable row level security;
alter table public.memory_snapshots enable row level security;
revoke all on public.memory_undo, public.memory_snapshots from anon, authenticated;
grant all on public.memory_undo, public.memory_snapshots to service_role;
create or replace function public.memory_keep_old() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or to_jsonb(old) is distinct from to_jsonb(new) then
    insert into memory_undo (what, did, was) values (tg_table_name, tg_op, to_jsonb(old));
  end if;
  return null;
end $$;
drop trigger if exists memory_people_undo on public.memory_people;
create trigger memory_people_undo after update or delete on public.memory_people for each row execute function public.memory_keep_old();
drop trigger if exists memory_links_undo on public.memory_links;
create trigger memory_links_undo after update or delete on public.memory_links for each row execute function public.memory_keep_old();
create or replace function public.memory_snapshot() returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  insert into memory_snapshots (data) values (jsonb_build_object(
    'books', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_books t),
    'entries', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_entries t),
    'photos', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_photos t),
    'hearts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_hearts t),
    'people', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_people t),
    'links', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_links t),
    'fixes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from memory_fixes t))) returning id into n;
  delete from memory_snapshots where at < now() - interval '30 days';
  delete from memory_undo where at < now() - interval '30 days';
  return n;
end $$;
revoke all on function public.memory_snapshot(), public.memory_keep_old() from public, anon, authenticated;
select cron.schedule('memory-book-nightly', '17 9 * * *', 'select public.memory_snapshot()');

-- the family lock: the family link carries family_key; the password (hashed) gives it too
alter table public.memory_books add column if not exists family_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table public.memory_books add column if not exists family_pass text not null default '';
create table if not exists public.memory_tries (id bigserial primary key, book_id uuid not null references public.memory_books (id) on delete cascade, at timestamptz not null default now());
create index if not exists memory_tries_book on public.memory_tries (book_id, at);
alter table public.memory_tries enable row level security;
revoke all on public.memory_tries from anon, authenticated;
grant all on public.memory_tries to service_role;
grant usage on sequence public.memory_tries_id_seq to service_role;
grant execute on function public.memory_snapshot() to service_role;
-- years: only for people who have passed away, '~1881' means about 1881
alter table public.memory_people drop constraint if exists memory_people_born_check, drop constraint if exists memory_people_died_check;
alter table public.memory_people add constraint memory_people_born_check check (born ~ '^(~?[0-9]{4})?$'), add constraint memory_people_died_check check (died ~ '^(~?[0-9]{4})?$');

-- phone alerts used another site's accounts, so they were taken out
alter table public.memory_books drop column if exists alerts, drop column if exists owner_id;

-- ---- accounts for this book only: a name and a password (hashed), what to be alerted about, and which devices.
-- Alerts are only ever about dates on the calendar, and only go to people who turned them on. 'prefs' is checked by cleanPrefs() in the function.
create table if not exists public.memory_accounts (
  id uuid primary key default gen_random_uuid(), book_id uuid not null references public.memory_books (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60), name_key text not null, pass text not null, fam_key text not null,   -- fam_key: the family key it last had; after "Lock everyone out" it needs the new one
  prefs jsonb not null, created_at timestamptz not null default now(), unique (book_id, name_key));
create table if not exists public.memory_sessions (hash text primary key, account_id uuid not null references public.memory_accounts (id) on delete cascade, created_at timestamptz not null default now());
create index if not exists memory_sessions_account on public.memory_sessions (account_id);
create table if not exists public.memory_devices (endpoint text primary key check (char_length(endpoint) <= 1000), account_id uuid not null references public.memory_accounts (id) on delete cascade, p256dh text not null, auth text not null, created_at timestamptz not null default now());
create index if not exists memory_devices_account on public.memory_devices (account_id);
create table if not exists public.memory_alerted (account_id uuid not null references public.memory_accounts (id) on delete cascade, day date not null, primary key (account_id, day));   -- one alert a day at most
create table if not exists public.memory_push_key (id int primary key check (id = 1), public_key text, private_jwk jsonb, due_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));   -- the function makes the key pair the first time
insert into public.memory_push_key (id) values (1) on conflict do nothing;
alter table public.memory_accounts enable row level security;
alter table public.memory_sessions enable row level security;
alter table public.memory_devices enable row level security;
alter table public.memory_alerted enable row level security;
alter table public.memory_push_key enable row level security;
revoke all on public.memory_accounts, public.memory_sessions, public.memory_devices, public.memory_alerted, public.memory_push_key from anon, authenticated;
grant all on public.memory_accounts, public.memory_sessions, public.memory_devices, public.memory_alerted, public.memory_push_key to service_role;
-- every hour: send what is due (each person picks their own hour)
select cron.schedule('memory-book-alerts', '3 * * * *', $job$
  select net.http_post(url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/memory-book', headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object('action', 'alerts_due', 'secret', (select due_secret from public.memory_push_key where id = 1)), timeout_milliseconds := 60000);
$job$);

-- ---- 👪 each person's own view, and people kept to one side of the family (rules in kin.js)
-- seen: '' everyone in the family, 'side' only relatives and their husbands and wives, 'me' only the account that keeps them (and the owner)
alter table public.memory_people add column if not exists seen text not null default '' check (seen in ('', 'side', 'me'));
alter table public.memory_people add column if not exists keeper uuid references public.memory_accounts (id) on delete set null;
create index if not exists memory_people_keeper on public.memory_people (keeper);
-- who an account is on the tree; it only opens private sides of the family once the owner confirmed it (person_ok)
alter table public.memory_accounts add column if not exists person_id uuid references public.memory_people (id) on delete set null;
alter table public.memory_accounts add column if not exists person_ok boolean not null default false;
alter table public.memory_accounts add column if not exists view jsonb not null default '{"far": 2, "add": [], "hide": []}';
alter table public.memory_accounts add column if not exists cal_key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
create index if not exists memory_accounts_person on public.memory_accounts (person_id);
