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

-- ---- added later (safe to run again): captions, voice recordings, hearts, approval, alerts
alter table public.memory_books add column if not exists approve boolean not null default false;   -- true: new and changed memories wait for the owner
alter table public.memory_books add column if not exists alerts boolean not null default true;     -- phone alerts to the owner
alter table public.memory_books add column if not exists owner_id uuid;                            -- whose devices in jg_push_subs get the alerts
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
