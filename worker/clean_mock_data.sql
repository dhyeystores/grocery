DELETE FROM curated_lists WHERE id IN ('daily-essentials', 'tea-snacks');
UPDATE stores SET product_ids_json = '[]', product_quantities_json = '{}' WHERE product_ids_json LIKE '%common-%';
