-- Null reads as visible, so existing rows need no update (features/competitor-record.md §3).
ALTER TABLE persons ADD COLUMN public_page_visible boolean;
