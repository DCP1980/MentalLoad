alter table quotes
  add column pdf_checked_at timestamptz;

create table quote_pdfs (
  id bigint generated always as identity primary key,
  quote_id bigint not null references quotes (id) on delete cascade,
  filename text not null default 'quote.pdf',
  content_type text not null default 'application/pdf',
  byte_size integer not null,
  pdf_bytes bytea not null,
  created_at timestamptz not null default now(),
  constraint quote_pdfs_filename_not_blank check (length(trim(filename)) > 0),
  constraint quote_pdfs_byte_size_positive check (byte_size > 0),
  constraint quote_pdfs_content_type_pdf check (content_type = 'application/pdf')
);

create index quote_pdfs_quote_id_idx on quote_pdfs (quote_id);
