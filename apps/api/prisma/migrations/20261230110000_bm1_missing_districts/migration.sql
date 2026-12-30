INSERT INTO "district" ("code", "name", "province_id", "is_remote") VALUES
  ('648', 'Huyện Cư M''gar', (SELECT id FROM province WHERE code = 'DL'), true),
  ('DL-EH', 'Huyện Ea H''leo', (SELECT id FROM province WHERE code = 'DL'), false),
  ('652', 'Huyện M''Đrắk', (SELECT id FROM province WHERE code = 'DL'), false),
  ('666', 'Huyện Đắk R''Lấp', (SELECT id FROM province WHERE code = 'LD'), false),
  ('618', 'Huyện Ia H'' Drai', (SELECT id FROM province WHERE code = 'QNG'), false)
ON CONFLICT ("code") DO NOTHING;
