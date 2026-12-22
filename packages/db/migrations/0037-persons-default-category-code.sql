-- The person's saved default category, a category code (features/registration.md BR-REG-008).
ALTER TABLE persons ADD COLUMN default_category_code text;
